import Dexie, { type Table } from "dexie";
import type {
  AllDatabaseRecords,
  AppMetaEntry,
  FluidLog,
  Medication,
  MedicationDoseTime,
  MedicationLog,
  PatientProfile,
  PdLog,
  PdMode,
  RoomMembership,
  ScheduleSlot,
  VitalLog,
} from "./types";

export const DEFAULT_PROFILE_ID = "default";

class RenalCareDB extends Dexie {
  patientProfile!: Table<PatientProfile, string>;
  roomMemberships!: Table<RoomMembership, string>;
  scheduleSlots!: Table<ScheduleSlot, string>;
  pdLogs!: Table<PdLog, string>;
  vitalLogs!: Table<VitalLog, string>;
  fluidLogs!: Table<FluidLog, string>;
  medications!: Table<Medication, string>;
  medicationDoseTimes!: Table<MedicationDoseTime, string>;
  medicationLogs!: Table<MedicationLog, string>;
  appMeta!: Table<AppMetaEntry, string>;

  constructor() {
    super("RenalCarePDTrackerDB");
    this.version(1).stores({
      patientProfile: "id",
      scheduleSlots: "id, slotType, sortOrder, isActive",
      pdLogs: "id, dateStr, slotId, modality, fillStartedAt",
      vitalLogs: "id, dateStr, recordedAt, abdomenState",
      fluidLogs: "id, dateStr, recordedAt, direction",
      medications: "id, category, isActive",
      medicationDoseTimes: "id, medicationId, scheduledTime",
      medicationLogs: "id, dateStr, medicationId, doseTimeId, status",
    });

    this.version(2).stores({
      patientProfile: "id, syncStatus",
      roomMemberships: "patientId, role",
      scheduleSlots: "id, patientId, slotType, sortOrder, isActive, syncStatus",
      pdLogs: "id, patientId, dateStr, slotId, modality, fillStartedAt, syncStatus",
      vitalLogs: "id, patientId, dateStr, recordedAt, abdomenState, syncStatus",
      fluidLogs: "id, patientId, dateStr, recordedAt, direction, syncStatus",
      medications: "id, patientId, category, isActive, syncStatus",
      medicationDoseTimes: "id, patientId, medicationId, scheduledTime, syncStatus",
      medicationLogs: "id, patientId, dateStr, medicationId, doseTimeId, status, syncStatus",
      appMeta: "key",
    });
  }
}

export const db = new RenalCareDB();

export function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function getAppMeta(key: string): Promise<string | null> {
  const row = await db.appMeta.get(key);
  return row?.value ?? null;
}

export async function setAppMeta(key: string, value: string | null): Promise<void> {
  if (value === null) {
    await db.appMeta.delete(key);
  } else {
    await db.appMeta.put({ key, value });
  }
}

function toLocalDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function makeIsoAt(dateStr: string, hhmm: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  const local = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0);
  return local.toISOString();
}

export async function clearPatientData(patientId: string): Promise<void> {
  await db.transaction(
    "rw",
    [
      db.patientProfile,
      db.roomMemberships,
      db.scheduleSlots,
      db.pdLogs,
      db.vitalLogs,
      db.fluidLogs,
      db.medications,
      db.medicationDoseTimes,
      db.medicationLogs,
    ],
    async () => {
      await db.patientProfile.delete(patientId);
      await db.roomMemberships.delete(patientId);
      await db.scheduleSlots.where("patientId").equals(patientId).delete();
      await db.pdLogs.where("patientId").equals(patientId).delete();
      await db.vitalLogs.where("patientId").equals(patientId).delete();
      await db.fluidLogs.where("patientId").equals(patientId).delete();
      await db.medications.where("patientId").equals(patientId).delete();
      await db.medicationDoseTimes.where("patientId").equals(patientId).delete();
      await db.medicationLogs.where("patientId").equals(patientId).delete();
    }
  );
}

export async function clearAllData(): Promise<void> {
  await db.transaction(
    "rw",
    [
      db.patientProfile,
      db.roomMemberships,
      db.scheduleSlots,
      db.pdLogs,
      db.vitalLogs,
      db.fluidLogs,
      db.medications,
      db.medicationDoseTimes,
      db.medicationLogs,
    ],
    async () => {
      await db.patientProfile.clear();
      await db.roomMemberships.clear();
      await db.scheduleSlots.clear();
      await db.pdLogs.clear();
      await db.vitalLogs.clear();
      await db.fluidLogs.clear();
      await db.medications.clear();
      await db.medicationDoseTimes.clear();
      await db.medicationLogs.clear();
    }
  );
}

export async function createInitialCustomSetup(input: {
  patientId?: string;
  fullName: string;
  age?: number;
  pdMode: PdMode;
  targetDryWeightKg: number;
  dailyFluidLimitMl: number;
  bpTargetSys?: number;
  bpTargetDia?: number;
  ownerDisplayName?: string;
  ownerUserId?: string;
  replaceAllLocal?: boolean;
}): Promise<string> {
  const patientId = input.patientId ?? createId();
  const nowIso = new Date().toISOString();

  if (input.replaceAllLocal) {
    await clearAllData();
  }

  const profile: PatientProfile = {
    id: patientId,
    fullName: input.fullName.trim() || "Patient",
    age: input.age,
    targetDryWeightKg: input.targetDryWeightKg,
    pdMode: input.pdMode,
    bpTargetSys: input.bpTargetSys ?? 130,
    bpTargetDia: input.bpTargetDia ?? 80,
    dailyFluidLimitMl: input.dailyFluidLimitMl,
    disclaimerAcceptedAt: nowIso,
    createdBy: input.ownerUserId,
    updatedAt: nowIso,
    deletedAt: null,
    syncStatus: "pending",
  };

  const membership: RoomMembership = {
    patientId,
    patientName: profile.fullName,
    pdMode: profile.pdMode,
    role: "OWNER",
    displayName: input.ownerDisplayName?.trim() || "Primary Owner",
    joinedAt: nowIso,
  };

  const slots: ScheduleSlot[] = [
    {
      id: createId(),
      patientId,
      slotType: "WEIGHT_CHECK",
      label: "Morning Dry Weight",
      scheduledTime: "07:00",
      reminderEnabled: true,
      sortOrder: 1,
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
    {
      id: createId(),
      patientId,
      slotType: "BP_CHECK",
      label: "Morning Blood Pressure",
      scheduledTime: "08:00",
      reminderEnabled: true,
      sortOrder: 2,
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
    {
      id: createId(),
      patientId,
      slotType: "BP_CHECK",
      label: "Evening Blood Pressure",
      scheduledTime: "20:30",
      reminderEnabled: true,
      sortOrder: 9,
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
  ];

  if (input.pdMode === "CAPD" || input.pdMode === "HYBRID") {
    slots.push({
      id: createId(),
      patientId,
      slotType: "CAPD_EXCHANGE",
      label:
        input.pdMode === "HYBRID"
          ? "Daytime Manual Exchange"
          : "Morning Exchange",
      scheduledTime: input.pdMode === "HYBRID" ? "13:00" : "07:30",
      reminderEnabled: true,
      defaultDextrose: "1.5%",
      defaultFillMl: 2000,
      sortOrder: 3,
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    });
  }

  if (input.pdMode === "CAPD") {
    slots.push(
      {
        id: createId(),
        patientId,
        slotType: "CAPD_EXCHANGE",
        label: "Afternoon Exchange",
        scheduledTime: "12:30",
        reminderEnabled: true,
        defaultDextrose: "2.5%",
        defaultFillMl: 2000,
        sortOrder: 4,
        isActive: true,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      },
      {
        id: createId(),
        patientId,
        slotType: "CAPD_EXCHANGE",
        label: "Evening Exchange",
        scheduledTime: "17:30",
        reminderEnabled: true,
        defaultDextrose: "1.5%",
        defaultFillMl: 2000,
        sortOrder: 5,
        isActive: true,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      },
      {
        id: createId(),
        patientId,
        slotType: "CAPD_EXCHANGE",
        label: "Night Bedtime Exchange",
        scheduledTime: "22:00",
        reminderEnabled: true,
        defaultDextrose: "2.5%",
        defaultFillMl: 2000,
        sortOrder: 6,
        isActive: true,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      }
    );
  }

  if (input.pdMode === "APD" || input.pdMode === "HYBRID") {
    slots.push({
      id: createId(),
      patientId,
      slotType: "APD_SESSION",
      label: "Overnight APD Cycler",
      scheduledTime: "21:30",
      reminderEnabled: true,
      defaultDextrose: "1.5%",
      defaultFillMl: 10000,
      sortOrder: 10,
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    });
  }

  await db.transaction(
    "rw",
    [db.patientProfile, db.roomMemberships, db.scheduleSlots],
    async () => {
      await db.patientProfile.put(profile);
      await db.roomMemberships.put(membership);
      await db.scheduleSlots.bulkPut(slots);
    }
  );
  await setAppMeta("activePatientId", patientId);
  return patientId;
}

export async function seedSampleData(options?: {
  patientId?: string;
  ownerDisplayName?: string;
  ownerUserId?: string;
  replaceAllLocal?: boolean;
}): Promise<string> {
  const patientId = options?.patientId ?? createId();
  const nowIso = new Date().toISOString();
  const loggedByName = options?.ownerDisplayName?.trim() || "Primary Owner";

  if (options?.replaceAllLocal ?? true) {
    await clearAllData();
  }

  const profile: PatientProfile = {
    id: patientId,
    fullName: "Rajesh Sharma",
    age: 58,
    targetDryWeightKg: 68.5,
    pdMode: "CAPD",
    bpTargetSys: 130,
    bpTargetDia: 80,
    dailyFluidLimitMl: 1000,
    disclaimerAcceptedAt: nowIso,
    createdBy: options?.ownerUserId,
    updatedAt: nowIso,
    deletedAt: null,
    syncStatus: "pending",
  };

  const membership: RoomMembership = {
    patientId,
    patientName: profile.fullName,
    pdMode: profile.pdMode,
    role: "OWNER",
    displayName: loggedByName,
    joinedAt: nowIso,
  };

  const slotCapd1 = createId();
  const slotCapd2 = createId();
  const slotCapd3 = createId();
  const slotCapd4 = createId();

  const scheduleSlots: ScheduleSlot[] = [
    {
      id: createId(),
      patientId,
      slotType: "WEIGHT_CHECK",
      label: "Morning Dry Weight",
      scheduledTime: "07:00",
      reminderEnabled: true,
      sortOrder: 1,
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
    {
      id: slotCapd1,
      patientId,
      slotType: "CAPD_EXCHANGE",
      label: "Morning Exchange",
      scheduledTime: "07:30",
      reminderEnabled: true,
      defaultDextrose: "1.5%",
      defaultFillMl: 2000,
      sortOrder: 2,
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
    {
      id: createId(),
      patientId,
      slotType: "BP_CHECK",
      label: "Morning Blood Pressure",
      scheduledTime: "08:00",
      reminderEnabled: true,
      sortOrder: 3,
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
    {
      id: slotCapd2,
      patientId,
      slotType: "CAPD_EXCHANGE",
      label: "Afternoon Exchange",
      scheduledTime: "12:30",
      reminderEnabled: true,
      defaultDextrose: "2.5%",
      defaultFillMl: 2000,
      sortOrder: 4,
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
    {
      id: slotCapd3,
      patientId,
      slotType: "CAPD_EXCHANGE",
      label: "Evening Exchange",
      scheduledTime: "17:30",
      reminderEnabled: true,
      defaultDextrose: "1.5%",
      defaultFillMl: 2000,
      sortOrder: 5,
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
    {
      id: createId(),
      patientId,
      slotType: "BP_CHECK",
      label: "Evening Blood Pressure",
      scheduledTime: "20:30",
      reminderEnabled: true,
      sortOrder: 6,
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
    {
      id: slotCapd4,
      patientId,
      slotType: "CAPD_EXCHANGE",
      label: "Bedtime Exchange",
      scheduledTime: "22:00",
      reminderEnabled: true,
      defaultDextrose: "2.5%",
      defaultFillMl: 2000,
      sortOrder: 7,
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
  ];

  const medAmlo = createId();
  const medTelmi = createId();
  const medNifed = createId();
  const medTorse = createId();
  const medSevel = createId();
  const medCalci = createId();

  const medications: Medication[] = [
    {
      id: medAmlo,
      patientId,
      name: "Amlodipine",
      dosage: "10 mg",
      category: "BP",
      instructions: "Take after breakfast",
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
    {
      id: medTelmi,
      patientId,
      name: "Telmisartan",
      dosage: "40 mg",
      category: "BP",
      instructions: "Morning BP control",
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
    {
      id: medNifed,
      patientId,
      name: "Nifedipine Retard",
      dosage: "20 mg",
      category: "BP",
      instructions: "Evening dose — hold if systolic < 105 mmHg",
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
    {
      id: medTorse,
      patientId,
      name: "Torsemide",
      dosage: "40 mg",
      category: "DIURETIC",
      instructions: "Morning dose for residual urine output",
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
    {
      id: medSevel,
      patientId,
      name: "Sevelamer Carbonate",
      dosage: "800 mg",
      category: "PHOSPHATE_BINDER",
      instructions: "Take strictly with meals",
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
    {
      id: medCalci,
      patientId,
      name: "Calcitriol",
      dosage: "0.25 mcg",
      category: "SUPPLEMENT",
      instructions: "Take after dinner",
      isActive: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
  ];

  const dtAmlo1 = createId();
  const dtTelmi1 = createId();
  const dtTorse1 = createId();
  const dtSevel1 = createId();
  const dtSevel2 = createId();
  const dtNifed1 = createId();
  const dtSevel3 = createId();
  const dtCalci1 = createId();

  const medicationDoseTimes: MedicationDoseTime[] = [
    { id: dtAmlo1, patientId, medicationId: medAmlo, scheduledTime: "08:30", reminderEnabled: true, updatedAt: nowIso, deletedAt: null, syncStatus: "pending" },
    { id: dtTelmi1, patientId, medicationId: medTelmi, scheduledTime: "08:30", reminderEnabled: true, updatedAt: nowIso, deletedAt: null, syncStatus: "pending" },
    { id: dtTorse1, patientId, medicationId: medTorse, scheduledTime: "08:30", reminderEnabled: true, updatedAt: nowIso, deletedAt: null, syncStatus: "pending" },
    { id: dtSevel1, patientId, medicationId: medSevel, scheduledTime: "09:00", reminderEnabled: true, updatedAt: nowIso, deletedAt: null, syncStatus: "pending" },
    { id: dtSevel2, patientId, medicationId: medSevel, scheduledTime: "13:30", reminderEnabled: true, updatedAt: nowIso, deletedAt: null, syncStatus: "pending" },
    { id: dtNifed1, patientId, medicationId: medNifed, scheduledTime: "20:45", reminderEnabled: true, updatedAt: nowIso, deletedAt: null, syncStatus: "pending" },
    { id: dtSevel3, patientId, medicationId: medSevel, scheduledTime: "21:00", reminderEnabled: true, updatedAt: nowIso, deletedAt: null, syncStatus: "pending" },
    { id: dtCalci1, patientId, medicationId: medCalci, scheduledTime: "21:15", reminderEnabled: true, updatedAt: nowIso, deletedAt: null, syncStatus: "pending" },
  ];

  const pdLogs: PdLog[] = [];
  const vitalLogs: VitalLog[] = [];
  const fluidLogs: FluidLog[] = [];
  const medicationLogs: MedicationLog[] = [];
  const today = new Date();

  for (let offset = 6; offset >= 1; offset--) {
    const d = new Date(today);
    d.setDate(today.getDate() - offset);
    const dateStr = toLocalDateStr(d);
    const isHighBpDay = offset === 3;
    const isLowBpSkipDay = offset === 2;
    const dryWeight = Number((68.6 + (offset % 3) * 0.25 + (isHighBpDay ? 0.6 : 0)).toFixed(1));

    vitalLogs.push(
      {
        id: createId(),
        patientId,
        dateStr,
        recordedAt: makeIsoAt(dateStr, "07:05"),
        weightKg: dryWeight,
        abdomenState: "EMPTY_DRY",
        bowelMovement: offset === 3 ? "Constipated" : "Normal",
        contextTag: "Morning",
        loggedByUserId: options?.ownerUserId,
        loggedByName,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      },
      {
        id: createId(),
        patientId,
        dateStr,
        recordedAt: makeIsoAt(dateStr, "08:05"),
        systolic: isHighBpDay ? 162 : isLowBpSkipDay ? 104 : 134 + (offset % 4) * 3,
        diastolic: isHighBpDay ? 98 : isLowBpSkipDay ? 68 : 82 + (offset % 3) * 2,
        pulse: 74 + offset,
        contextTag: "Morning",
        notes: isHighBpDay ? "Mild ankle puffiness noticed" : undefined,
        loggedByUserId: options?.ownerUserId,
        loggedByName,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      },
      {
        id: createId(),
        patientId,
        dateStr,
        recordedAt: makeIsoAt(dateStr, "20:35"),
        systolic: isHighBpDay ? 154 : isLowBpSkipDay ? 96 : 128 + (offset % 3) * 4,
        diastolic: isHighBpDay ? 94 : isLowBpSkipDay ? 64 : 78 + (offset % 2) * 3,
        pulse: 72 + offset,
        contextTag: "Evening",
        notes: isLowBpSkipDay ? "Felt slightly lightheaded before bedtime pill" : undefined,
        loggedByUserId: options?.ownerUserId,
        loggedByName,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      }
    );

    const drains = isHighBpDay ? [2100, 2150, 1950, 2250] : [2250, 2350, 2150, 2400];
    const slotMeta = [
      { id: slotCapd1, dex: "1.5%" as const, fillStart: "07:30", drainStart: "11:45", drainEnd: "12:05" },
      { id: slotCapd2, dex: "2.5%" as const, fillStart: "12:30", drainStart: "16:45", drainEnd: "17:05" },
      { id: slotCapd3, dex: "1.5%" as const, fillStart: "17:30", drainStart: "21:15", drainEnd: "21:35" },
      { id: slotCapd4, dex: "2.5%" as const, fillStart: "22:00", drainStart: "06:30", drainEnd: "06:55" },
    ];

    slotMeta.forEach((s, idx) => {
      const drainVol = drains[idx];
      pdLogs.push({
        id: createId(),
        patientId,
        dateStr,
        slotId: s.id,
        modality: "CAPD",
        solutionType: s.dex,
        fillVolumeMl: 2000,
        drainVolumeMl: drainVol,
        ultrafiltrationMl: drainVol - 2000,
        fillStartedAt: makeIsoAt(dateStr, s.fillStart),
        drainStartedAt: makeIsoAt(dateStr, s.drainStart),
        drainEndedAt: makeIsoAt(dateStr, s.drainEnd),
        effluentClarity: "Clear",
        exitSiteStatus: "Normal",
        loggedByUserId: options?.ownerUserId,
        loggedByName,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      });
    });

    fluidLogs.push(
      { id: createId(), patientId, dateStr, recordedAt: makeIsoAt(dateStr, "08:40"), direction: "INTAKE", volumeMl: 200, category: "Tea/Coffee", loggedByUserId: options?.ownerUserId, loggedByName, updatedAt: nowIso, deletedAt: null, syncStatus: "pending" },
      { id: createId(), patientId, dateStr, recordedAt: makeIsoAt(dateStr, "13:15"), direction: "INTAKE", volumeMl: 250, category: "Water", loggedByUserId: options?.ownerUserId, loggedByName, updatedAt: nowIso, deletedAt: null, syncStatus: "pending" },
      { id: createId(), patientId, dateStr, recordedAt: makeIsoAt(dateStr, "16:30"), direction: "INTAKE", volumeMl: 200, category: "Soup/Dal", loggedByUserId: options?.ownerUserId, loggedByName, updatedAt: nowIso, deletedAt: null, syncStatus: "pending" },
      { id: createId(), patientId, dateStr, recordedAt: makeIsoAt(dateStr, "20:10"), direction: "INTAKE", volumeMl: isHighBpDay ? 450 : 250, category: "Water", loggedByUserId: options?.ownerUserId, loggedByName, updatedAt: nowIso, deletedAt: null, syncStatus: "pending" },
      { id: createId(), patientId, dateStr, recordedAt: makeIsoAt(dateStr, "21:45"), direction: "URINE_OUTPUT", volumeMl: 350 + (offset % 3) * 50, category: "Urine", loggedByUserId: options?.ownerUserId, loggedByName, updatedAt: nowIso, deletedAt: null, syncStatus: "pending" }
    );

    for (const dt of medicationDoseTimes) {
      let status: MedicationLog["status"] = "TAKEN";
      let skipReason: MedicationLog["skipReason"];
      let notes: string | undefined;

      if (isLowBpSkipDay && dt.id === dtNifed1) {
        status = "SKIPPED";
        skipReason = "BP too low";
        notes = "Evening BP was 96/64 mmHg";
      } else if (offset === 4 && dt.id === dtSevel2) {
        status = "SKIPPED";
        skipReason = "Forgot";
        notes = "Missed afternoon meal dose while traveling";
      }

      medicationLogs.push({
        id: createId(),
        patientId,
        dateStr,
        medicationId: dt.medicationId,
        doseTimeId: dt.id,
        scheduledFor: dt.scheduledTime,
        status,
        actionAt: makeIsoAt(dateStr, dt.scheduledTime),
        skipReason,
        notes,
        loggedByUserId: options?.ownerUserId,
        loggedByName,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      });
    }
  }

  const todayStr = toLocalDateStr(today);
  vitalLogs.push(
    {
      id: createId(),
      patientId,
      dateStr: todayStr,
      recordedAt: makeIsoAt(todayStr, "07:04"),
      weightKg: 68.8,
      abdomenState: "EMPTY_DRY",
      bowelMovement: "Normal",
      contextTag: "Morning",
      loggedByUserId: options?.ownerUserId,
      loggedByName,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    },
    {
      id: createId(),
      patientId,
      dateStr: todayStr,
      recordedAt: makeIsoAt(todayStr, "08:08"),
      systolic: 136,
      diastolic: 84,
      pulse: 76,
      contextTag: "Morning",
      loggedByUserId: options?.ownerUserId,
      loggedByName,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    }
  );

  pdLogs.push({
    id: createId(),
    patientId,
    dateStr: todayStr,
    slotId: slotCapd1,
    modality: "CAPD",
    solutionType: "1.5%",
    fillVolumeMl: 2000,
    drainVolumeMl: 2280,
    ultrafiltrationMl: 280,
    fillStartedAt: makeIsoAt(todayStr, "07:32"),
    drainStartedAt: makeIsoAt(todayStr, "11:40"),
    drainEndedAt: makeIsoAt(todayStr, "12:02"),
    effluentClarity: "Clear",
    exitSiteStatus: "Normal",
    loggedByUserId: options?.ownerUserId,
    loggedByName,
    updatedAt: nowIso,
    deletedAt: null,
    syncStatus: "pending",
  });

  fluidLogs.push(
    { id: createId(), patientId, dateStr: todayStr, recordedAt: makeIsoAt(todayStr, "08:45"), direction: "INTAKE", volumeMl: 200, category: "Tea/Coffee", loggedByUserId: options?.ownerUserId, loggedByName, updatedAt: nowIso, deletedAt: null, syncStatus: "pending" },
    { id: createId(), patientId, dateStr: todayStr, recordedAt: makeIsoAt(todayStr, "11:30"), direction: "INTAKE", volumeMl: 200, category: "Water", loggedByUserId: options?.ownerUserId, loggedByName, updatedAt: nowIso, deletedAt: null, syncStatus: "pending" },
    { id: createId(), patientId, dateStr: todayStr, recordedAt: makeIsoAt(todayStr, "12:15"), direction: "URINE_OUTPUT", volumeMl: 200, category: "Urine", loggedByUserId: options?.ownerUserId, loggedByName, updatedAt: nowIso, deletedAt: null, syncStatus: "pending" }
  );

  for (const dt of medicationDoseTimes.filter((d) => d.scheduledTime <= "09:30")) {
    medicationLogs.push({
      id: createId(),
      patientId,
      dateStr: todayStr,
      medicationId: dt.medicationId,
      doseTimeId: dt.id,
      scheduledFor: dt.scheduledTime,
      status: "TAKEN",
      actionAt: makeIsoAt(todayStr, dt.scheduledTime),
      loggedByUserId: options?.ownerUserId,
      loggedByName,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    });
  }

  await db.transaction(
    "rw",
    [
      db.patientProfile,
      db.roomMemberships,
      db.scheduleSlots,
      db.pdLogs,
      db.vitalLogs,
      db.fluidLogs,
      db.medications,
      db.medicationDoseTimes,
      db.medicationLogs,
    ],
    async () => {
      await db.patientProfile.put(profile);
      await db.roomMemberships.put(membership);
      await db.scheduleSlots.bulkPut(scheduleSlots);
      await db.pdLogs.bulkPut(pdLogs);
      await db.vitalLogs.bulkPut(vitalLogs);
      await db.fluidLogs.bulkPut(fluidLogs);
      await db.medications.bulkPut(medications);
      await db.medicationDoseTimes.bulkPut(medicationDoseTimes);
      await db.medicationLogs.bulkPut(medicationLogs);
    }
  );
  await setAppMeta("activePatientId", patientId);
  return patientId;
}

export async function exportBackupJson(patientId?: string): Promise<string> {
  const filterByPatient = <T extends { patientId?: string; deletedAt?: string | null }>(
    rows: T[]
  ) =>
    rows.filter(
      (r) =>
        !r.deletedAt &&
        (!patientId || !r.patientId || r.patientId === patientId)
    );

  const profiles = (await db.patientProfile.toArray()).filter(
    (p) => !p.deletedAt && (!patientId || p.id === patientId)
  );

  const payload: {
    version: number;
    exportedAt: string;
    data: AllDatabaseRecords;
  } = {
    version: 2,
    exportedAt: new Date().toISOString(),
    data: {
      patientProfile: profiles,
      scheduleSlots: filterByPatient(await db.scheduleSlots.toArray()),
      pdLogs: filterByPatient(await db.pdLogs.toArray()),
      vitalLogs: filterByPatient(await db.vitalLogs.toArray()),
      fluidLogs: filterByPatient(await db.fluidLogs.toArray()),
      medications: filterByPatient(await db.medications.toArray()),
      medicationDoseTimes: filterByPatient(
        await db.medicationDoseTimes.toArray()
      ),
      medicationLogs: filterByPatient(await db.medicationLogs.toArray()),
    },
  };
  return JSON.stringify(payload, null, 2);
}

export async function importBackupJson(
  rawJson: string,
  targetPatientId?: string
): Promise<void> {
  const parsed = JSON.parse(rawJson) as {
    version?: number;
    data?: Partial<AllDatabaseRecords>;
  };

  if (!parsed || typeof parsed !== "object" || !parsed.data) {
    throw new Error("Invalid backup file format.");
  }

  const data = parsed.data;
  if (!Array.isArray(data.patientProfile) || data.patientProfile.length === 0) {
    throw new Error("Backup is missing patient profile data.");
  }

  const nowIso = new Date().toISOString();
  const importedProfile = data.patientProfile[0];
  const resolvedPatientId = targetPatientId ?? importedProfile.id ?? createId();

  const attachPatient = <T extends { patientId?: string }>(
    rows: T[] | undefined
  ) =>
    (rows ?? []).map((r) => ({
      ...r,
      patientId: resolvedPatientId,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending" as const,
    }));

  if (targetPatientId) {
    await db.transaction(
      "rw",
      [
        db.patientProfile,
        db.scheduleSlots,
        db.pdLogs,
        db.vitalLogs,
        db.fluidLogs,
        db.medications,
        db.medicationDoseTimes,
        db.medicationLogs,
      ],
      async () => {
        await db.scheduleSlots.where("patientId").equals(resolvedPatientId).delete();
        await db.pdLogs.where("patientId").equals(resolvedPatientId).delete();
        await db.vitalLogs.where("patientId").equals(resolvedPatientId).delete();
        await db.fluidLogs.where("patientId").equals(resolvedPatientId).delete();
        await db.medications.where("patientId").equals(resolvedPatientId).delete();
        await db.medicationDoseTimes.where("patientId").equals(resolvedPatientId).delete();
        await db.medicationLogs.where("patientId").equals(resolvedPatientId).delete();
      }
    );
  } else {
    await clearAllData();
  }

  await db.transaction(
    "rw",
    [
      db.patientProfile,
      db.roomMemberships,
      db.scheduleSlots,
      db.pdLogs,
      db.vitalLogs,
      db.fluidLogs,
      db.medications,
      db.medicationDoseTimes,
      db.medicationLogs,
    ],
    async () => {
      await db.patientProfile.put({
        ...importedProfile,
        id: resolvedPatientId,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      });
      if (!targetPatientId) {
        await db.roomMemberships.put({
          patientId: resolvedPatientId,
          patientName: importedProfile.fullName,
          pdMode: importedProfile.pdMode,
          role: "OWNER",
          displayName: "Primary Owner",
          joinedAt: nowIso,
        });
      }
      const slots = attachPatient(data.scheduleSlots);
      const pd = attachPatient(data.pdLogs);
      const vitals = attachPatient(data.vitalLogs);
      const fluids = attachPatient(data.fluidLogs);
      const meds = attachPatient(data.medications);
      const dts = attachPatient(data.medicationDoseTimes);
      const medLogs = attachPatient(data.medicationLogs);

      if (slots.length) await db.scheduleSlots.bulkPut(slots);
      if (pd.length) await db.pdLogs.bulkPut(pd);
      if (vitals.length) await db.vitalLogs.bulkPut(vitals);
      if (fluids.length) await db.fluidLogs.bulkPut(fluids);
      if (meds.length) await db.medications.bulkPut(meds);
      if (dts.length) await db.medicationDoseTimes.bulkPut(dts);
      if (medLogs.length) await db.medicationLogs.bulkPut(medLogs);
    }
  );
  await setAppMeta("activePatientId", resolvedPatientId);
}
