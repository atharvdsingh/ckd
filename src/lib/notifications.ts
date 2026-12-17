import {
  LocalNotifications,
  type LocalNotificationSchema,
} from "@capacitor/local-notifications";
import { db } from "./db";
import { isNativePlatform } from "./native";
import type { RoomRole } from "./types";

const CHANNEL_ID = "pd-routine-reminders";

export function hashIdToNumeric(rawId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < rawId.length; i++) {
    hash ^= rawId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const positive = (hash >>> 0) % 2147483646;
  return positive + 1;
}

function parseHHmm(hhmm: string): { hour: number; minute: number } | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

export interface NotificationSyncResult {
  supported: boolean;
  permissionGranted: boolean;
  scheduledCount: number;
  disabledByRole?: boolean;
}

export async function syncRoutineNotifications(options?: {
  patientId?: string;
  role?: RoomRole;
  caregiverAlarmsOptIn?: boolean;
}): Promise<NotificationSyncResult> {
  const role = options?.role ?? "OWNER";
  const shouldRing =
    role === "OWNER" ||
    (role === "CAREGIVER" && Boolean(options?.caregiverAlarmsOptIn));

  const [slotsAll, medsAll, doseTimesAll] = await Promise.all([
    db.scheduleSlots.toArray(),
    db.medications.toArray(),
    db.medicationDoseTimes.toArray(),
  ]);

  const pid = options?.patientId;
  const slots = slotsAll.filter(
    (s) => !s.deletedAt && (!pid || !s.patientId || s.patientId === pid)
  );
  const meds = medsAll.filter(
    (m) => !m.deletedAt && (!pid || !m.patientId || m.patientId === pid)
  );
  const doseTimes = doseTimesAll.filter(
    (dt) => !dt.deletedAt && (!pid || !dt.patientId || dt.patientId === pid)
  );

  const activeMedsById = new Map(
    meds.filter((m) => m.isActive).map((m) => [m.id, m])
  );

  const desired: LocalNotificationSchema[] = [];

  if (shouldRing) {
    for (const slot of slots) {
      if (!slot.isActive || !slot.reminderEnabled) continue;
      const parsed = parseHHmm(slot.scheduledTime);
      if (!parsed) continue;

      let body = "Scheduled daily kidney care checkpoint.";
      if (slot.slotType === "CAPD_EXCHANGE") {
        body = `CAPD Exchange (${slot.defaultDextrose ?? "1.5%"} • ${slot.defaultFillMl ?? 2000} ml)`;
      } else if (slot.slotType === "APD_SESSION") {
        body = `Start Overnight APD Cycler (${slot.defaultFillMl ?? 10000} ml)`;
      } else if (slot.slotType === "BP_CHECK") {
        body = "Record seated Blood Pressure & Pulse.";
      } else if (slot.slotType === "WEIGHT_CHECK") {
        body = "Record Empty-Abdomen (Dry) Morning Weight.";
      }

      desired.push({
        id: hashIdToNumeric(`slot:${slot.id}`),
        title: slot.label,
        body,
        channelId: CHANNEL_ID,
        schedule: {
          on: { hour: parsed.hour, minute: parsed.minute },
          allowWhileIdle: true,
          repeats: true,
        },
      });
    }

    for (const dt of doseTimes) {
      if (!dt.reminderEnabled) continue;
      const med = activeMedsById.get(dt.medicationId);
      if (!med) continue;
      const parsed = parseHHmm(dt.scheduledTime);
      if (!parsed) continue;

      desired.push({
        id: hashIdToNumeric(`med:${dt.id}`),
        title: `Medication: ${med.name} (${med.dosage})`,
        body: med.instructions?.trim()
          ? med.instructions
          : "Tap to log Taken or Skipped.",
        channelId: CHANNEL_ID,
        schedule: {
          on: { hour: parsed.hour, minute: parsed.minute },
          allowWhileIdle: true,
          repeats: true,
        },
      });
    }
  }

  if (!isNativePlatform()) {
    return {
      supported: false,
      permissionGranted: false,
      scheduledCount: desired.length,
      disabledByRole: !shouldRing,
    };
  }

  try {
    if (shouldRing) {
      let perm = await LocalNotifications.checkPermissions();
      if (perm.display !== "granted") {
        perm = await LocalNotifications.requestPermissions();
      }
      if (perm.display !== "granted") {
        return {
          supported: true,
          permissionGranted: false,
          scheduledCount: 0,
        };
      }

      try {
        await LocalNotifications.createChannel({
          id: CHANNEL_ID,
          name: "PD & Medication Reminders",
          description:
            "Daily peritoneal dialysis, blood pressure, weight, and medication alarms",
          importance: 4,
          visibility: 1,
          vibration: true,
        });
      } catch {
        // Ignore if unsupported
      }
    }

    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }

    if (shouldRing && desired.length > 0) {
      await LocalNotifications.schedule({
        notifications: desired,
      });
    }

    return {
      supported: true,
      permissionGranted: true,
      scheduledCount: desired.length,
      disabledByRole: !shouldRing,
    };
  } catch {
    return {
      supported: true,
      permissionGranted: false,
      scheduledCount: 0,
    };
  }
}
