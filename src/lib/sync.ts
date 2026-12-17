import type { Table } from "dexie";
import { db, getAppMeta, setAppMeta } from "./db";
import { getSupabaseClient, isSupabaseConfigured } from "./supabase";
import type {
  AllDatabaseRecords,
  DoctorShareLinkInfo,
  FluidLog,
  Medication,
  MedicationDoseTime,
  MedicationLog,
  PatientProfile,
  PdLog,
  PdMode,
  RoomInviteInfo,
  RoomMemberInfo,
  RoomMembership,
  RoomRole,
  ScheduleSlot,
  VitalLog,
} from "./types";

export interface SyncSummary {
  status: "synced" | "offline" | "pending" | "local";
  pendingCount: number;
  lastSyncedAt?: string;
}

export async function countPendingSyncItems(
  patientId: string
): Promise<number> {
  const counts = await Promise.all([
    db.patientProfile
      .where("id")
      .equals(patientId)
      .filter((r) => r.syncStatus === "pending")
      .count(),
    db.scheduleSlots
      .where("patientId")
      .equals(patientId)
      .filter((r) => r.syncStatus === "pending")
      .count(),
    db.medications
      .where("patientId")
      .equals(patientId)
      .filter((r) => r.syncStatus === "pending")
      .count(),
    db.medicationDoseTimes
      .where("patientId")
      .equals(patientId)
      .filter((r) => r.syncStatus === "pending")
      .count(),
    db.pdLogs
      .where("patientId")
      .equals(patientId)
      .filter((r) => r.syncStatus === "pending")
      .count(),
    db.vitalLogs
      .where("patientId")
      .equals(patientId)
      .filter((r) => r.syncStatus === "pending")
      .count(),
    db.fluidLogs
      .where("patientId")
      .equals(patientId)
      .filter((r) => r.syncStatus === "pending")
      .count(),
    db.medicationLogs
      .where("patientId")
      .equals(patientId)
      .filter((r) => r.syncStatus === "pending")
      .count(),
  ]);
  return counts.reduce((a, b) => a + b, 0);
}

export async function fetchAndCacheUserRooms(
  userId: string
): Promise<RoomMembership[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return db.roomMemberships.toArray();

  const { data, error } = await supabase
    .from("patient_members")
    .select(
      "patient_id, role, display_name, joined_at, patients:patient_id (id, full_name, age, target_dry_weight_kg, pd_mode, bp_target_sys, bp_target_dia, daily_fluid_limit_ml, disclaimer_accepted_at, created_by, updated_at, deleted_at)"
    )
    .eq("user_id", userId);

  if (error) throw error;

  const memberships: RoomMembership[] = [];
  const profiles: PatientProfile[] = [];

  for (const row of data ?? []) {
    const pRaw = Array.isArray(row.patients) ? row.patients[0] : row.patients;
    if (!pRaw || pRaw.deleted_at) continue;

    const pdMode = pRaw.pd_mode as PdMode;
    const role = row.role as RoomRole;

    memberships.push({
      patientId: pRaw.id as string,
      patientName: pRaw.full_name as string,
      pdMode,
      role,
      displayName: row.display_name as string,
      joinedAt: row.joined_at as string,
    });

    profiles.push({
      id: pRaw.id as string,
      fullName: pRaw.full_name as string,
      age: pRaw.age ?? undefined,
      targetDryWeightKg: Number(pRaw.target_dry_weight_kg),
      pdMode,
      bpTargetSys: Number(pRaw.bp_target_sys),
      bpTargetDia: Number(pRaw.bp_target_dia),
      dailyFluidLimitMl: Number(pRaw.daily_fluid_limit_ml),
      disclaimerAcceptedAt: pRaw.disclaimer_accepted_at as string,
      createdBy: pRaw.created_by as string,
      updatedAt: pRaw.updated_at as string,
      deletedAt: pRaw.deleted_at ?? null,
      syncStatus: "synced",
    });
  }

  await db.transaction(
    "rw",
    [db.roomMemberships, db.patientProfile],
    async () => {
      const existingProfiles = await db.patientProfile.toArray();
      const pendingProfileIds = new Set(
        existingProfiles
          .filter((p) => p.syncStatus === "pending")
          .map((p) => p.id)
      );

      await db.roomMemberships.clear();
      if (memberships.length > 0) {
        await db.roomMemberships.bulkPut(memberships);
      }
      for (const p of profiles) {
        if (!pendingProfileIds.has(p.id)) {
          await db.patientProfile.put(p);
        }
      }
    }
  );

  return memberships;
}

export async function createRemotePatientRoom(
  profile: PatientProfile,
  ownerDisplayName: string
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase.rpc("create_patient_room", {
    p_patient_id: profile.id,
    p_full_name: profile.fullName,
    p_age: profile.age ?? null,
    p_target_dry_weight_kg: profile.targetDryWeightKg,
    p_pd_mode: profile.pdMode,
    p_bp_target_sys: profile.bpTargetSys,
    p_bp_target_dia: profile.bpTargetDia,
    p_daily_fluid_limit_ml: profile.dailyFluidLimitMl,
    p_owner_display_name: ownerDisplayName,
  });
  if (error) throw error;

  await db.patientProfile.update(profile.id, { syncStatus: "synced" });
  await pushPendingChanges(profile.id, "OWNER");
}

async function mergeServerRows<
  T extends { id: string; updatedAt?: string; syncStatus?: string },
>(table: Table<T, string>, serverRows: T[]): Promise<void> {
  const existing = await table.bulkGet(serverRows.map((r) => r.id));
  const toPut: T[] = [];

  serverRows.forEach((row, idx) => {
    const local = existing[idx];
    if (
      local &&
      local.syncStatus === "pending" &&
      local.updatedAt &&
      row.updatedAt &&
      local.updatedAt > row.updatedAt
    ) {
      return;
    }
    toPut.push({ ...row, syncStatus: "synced" });
  });

  if (toPut.length > 0) {
    await table.bulkPut(toPut);
  }
}

export async function pushPendingChanges(
  patientId: string,
  role: RoomRole
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase || role === "VIEWER") return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;

  const nowIso = new Date().toISOString();

  // Only OWNER pushes patient profile, schedule slots, medications, dose times
  if (role === "OWNER") {
    const pendingProfile = await db.patientProfile.get(patientId);
    if (pendingProfile && pendingProfile.syncStatus === "pending") {
      const { error } = await supabase
        .from("patients")
        .update({
          full_name: pendingProfile.fullName,
          age: pendingProfile.age ?? null,
          target_dry_weight_kg: pendingProfile.targetDryWeightKg,
          pd_mode: pendingProfile.pdMode,
          bp_target_sys: pendingProfile.bpTargetSys,
          bp_target_dia: pendingProfile.bpTargetDia,
          daily_fluid_limit_ml: pendingProfile.dailyFluidLimitMl,
          updated_at: pendingProfile.updatedAt ?? nowIso,
          deleted_at: pendingProfile.deletedAt ?? null,
        })
        .eq("id", patientId);
      if (!error) {
        await db.patientProfile.update(patientId, { syncStatus: "synced" });
      }
    }

    const pendingSlots = (
      await db.scheduleSlots.where("patientId").equals(patientId).toArray()
    ).filter((s) => s.syncStatus === "pending");

    if (pendingSlots.length > 0) {
      const { error } = await supabase.from("schedule_slots").upsert(
        pendingSlots.map((s) => ({
          id: s.id,
          patient_id: patientId,
          slot_type: s.slotType,
          label: s.label,
          scheduled_time: s.scheduledTime,
          reminder_enabled: s.reminderEnabled,
          default_dextrose: s.defaultDextrose ?? null,
          default_fill_ml: s.defaultFillMl ?? null,
          sort_order: s.sortOrder,
          is_active: s.isActive,
          updated_at: s.updatedAt ?? nowIso,
          deleted_at: s.deletedAt ?? null,
        })),
        { onConflict: "id" }
      );
      if (!error) {
        await db.scheduleSlots.bulkPut(
          pendingSlots.map((s) => ({ ...s, syncStatus: "synced" }))
        );
      }
    }

    const pendingMeds = (
      await db.medications.where("patientId").equals(patientId).toArray()
    ).filter((m) => m.syncStatus === "pending");

    if (pendingMeds.length > 0) {
      const { error } = await supabase.from("medications").upsert(
        pendingMeds.map((m) => ({
          id: m.id,
          patient_id: patientId,
          name: m.name,
          dosage: m.dosage,
          category: m.category,
          instructions: m.instructions ?? null,
          is_active: m.isActive,
          updated_at: m.updatedAt ?? nowIso,
          deleted_at: m.deletedAt ?? null,
        })),
        { onConflict: "id" }
      );
      if (!error) {
        await db.medications.bulkPut(
          pendingMeds.map((m) => ({ ...m, syncStatus: "synced" }))
        );
      }
    }

    const pendingDoseTimes = (
      await db.medicationDoseTimes
        .where("patientId")
        .equals(patientId)
        .toArray()
    ).filter((dt) => dt.syncStatus === "pending");

    if (pendingDoseTimes.length > 0) {
      const { error } = await supabase.from("medication_dose_times").upsert(
        pendingDoseTimes.map((dt) => ({
          id: dt.id,
          patient_id: patientId,
          medication_id: dt.medicationId,
          scheduled_time: dt.scheduledTime,
          reminder_enabled: dt.reminderEnabled,
          updated_at: dt.updatedAt ?? nowIso,
          deleted_at: dt.deletedAt ?? null,
        })),
        { onConflict: "id" }
      );
      if (!error) {
        await db.medicationDoseTimes.bulkPut(
          pendingDoseTimes.map((dt) => ({ ...dt, syncStatus: "synced" }))
        );
      }
    }
  }

  // OWNER & CAREGIVER push clinical logs
  const pendingPd = (
    await db.pdLogs.where("patientId").equals(patientId).toArray()
  ).filter((l) => l.syncStatus === "pending");

  for (const l of pendingPd) {
    const payload = {
      id: l.id,
      patient_id: patientId,
      date_str: l.dateStr,
      slot_id: l.slotId ?? null,
      modality: l.modality,
      solution_type: l.solutionType,
      fill_volume_ml: l.fillVolumeMl,
      drain_volume_ml: l.drainVolumeMl,
      ultrafiltration_ml: l.ultrafiltrationMl,
      fill_started_at: l.fillStartedAt,
      drain_started_at: l.drainStartedAt,
      drain_ended_at: l.drainEndedAt,
      apd_cycles_count: l.apdCyclesCount ?? null,
      apd_last_fill_ml: l.apdLastFillMl ?? null,
      effluent_clarity: l.effluentClarity,
      exit_site_status: l.exitSiteStatus,
      notes: l.notes ?? null,
      logged_by_user_id: l.loggedByUserId ?? null,
      logged_by_name: l.loggedByName ?? null,
      updated_at: l.updatedAt ?? nowIso,
      deleted_at: l.deletedAt ?? null,
    };

    const { error } = await supabase
      .from("pd_logs")
      .upsert(payload, { onConflict: "id" });

    if (!error) {
      await db.pdLogs.update(l.id, { syncStatus: "synced" });
    } else if (error.code === "23505" && l.slotId) {
      // Another caregiver already logged this exact slot today -> discard local duplicate on next pull
      await db.pdLogs.delete(l.id);
    }
  }

  const pendingVitals = (
    await db.vitalLogs.where("patientId").equals(patientId).toArray()
  ).filter((v) => v.syncStatus === "pending");

  if (pendingVitals.length > 0) {
    const { error } = await supabase.from("vital_logs").upsert(
      pendingVitals.map((v) => ({
        id: v.id,
        patient_id: patientId,
        date_str: v.dateStr,
        recorded_at: v.recordedAt,
        systolic: v.systolic ?? null,
        diastolic: v.diastolic ?? null,
        pulse: v.pulse ?? null,
        weight_kg: v.weightKg ?? null,
        abdomen_state: v.abdomenState ?? null,
        bowel_movement: v.bowelMovement ?? null,
        temp_celsius: v.tempCelsius ?? null,
        context_tag: v.contextTag,
        notes: v.notes ?? null,
        logged_by_user_id: v.loggedByUserId ?? null,
        logged_by_name: v.loggedByName ?? null,
        updated_at: v.updatedAt ?? nowIso,
        deleted_at: v.deletedAt ?? null,
      })),
      { onConflict: "id" }
    );
    if (!error) {
      await db.vitalLogs.bulkPut(
        pendingVitals.map((v) => ({ ...v, syncStatus: "synced" }))
      );
    }
  }

  const pendingFluids = (
    await db.fluidLogs.where("patientId").equals(patientId).toArray()
  ).filter((f) => f.syncStatus === "pending");

  if (pendingFluids.length > 0) {
    const { error } = await supabase.from("fluid_logs").upsert(
      pendingFluids.map((f) => ({
        id: f.id,
        patient_id: patientId,
        date_str: f.dateStr,
        recorded_at: f.recordedAt,
        direction: f.direction,
        volume_ml: f.volumeMl,
        category: f.category,
        logged_by_user_id: f.loggedByUserId ?? null,
        logged_by_name: f.loggedByName ?? null,
        updated_at: f.updatedAt ?? nowIso,
        deleted_at: f.deletedAt ?? null,
      })),
      { onConflict: "id" }
    );
    if (!error) {
      await db.fluidLogs.bulkPut(
        pendingFluids.map((f) => ({ ...f, syncStatus: "synced" }))
      );
    }
  }

  const pendingMedLogs = (
    await db.medicationLogs.where("patientId").equals(patientId).toArray()
  ).filter((ml) => ml.syncStatus === "pending");

  for (const ml of pendingMedLogs) {
    const { error } = await supabase.from("medication_logs").upsert(
      {
        id: ml.id,
        patient_id: patientId,
        date_str: ml.dateStr,
        medication_id: ml.medicationId,
        dose_time_id: ml.doseTimeId,
        scheduled_for: ml.scheduledFor,
        status: ml.status,
        action_at: ml.actionAt,
        skip_reason: ml.skipReason ?? null,
        notes: ml.notes ?? null,
        logged_by_user_id: ml.loggedByUserId ?? null,
        logged_by_name: ml.loggedByName ?? null,
        updated_at: ml.updatedAt ?? nowIso,
        deleted_at: ml.deletedAt ?? null,
      },
      { onConflict: "id" }
    );

    if (!error) {
      await db.medicationLogs.update(ml.id, { syncStatus: "synced" });
    } else if (error.code === "23505") {
      // Another caregiver logged this dose first -> remove duplicate so pull reflects winning record
      await db.medicationLogs.delete(ml.id);
    }
  }
}

export async function pullPatientData(patientId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;

  const [
    patientRes,
    slotsRes,
    medsRes,
    doseTimesRes,
    pdRes,
    vitalsRes,
    fluidsRes,
    medLogsRes,
  ] = await Promise.all([
    supabase.from("patients").select("*").eq("id", patientId).maybeSingle(),
    supabase.from("schedule_slots").select("*").eq("patient_id", patientId),
    supabase.from("medications").select("*").eq("patient_id", patientId),
    supabase
      .from("medication_dose_times")
      .select("*")
      .eq("patient_id", patientId),
    supabase.from("pd_logs").select("*").eq("patient_id", patientId),
    supabase.from("vital_logs").select("*").eq("patient_id", patientId),
    supabase.from("fluid_logs").select("*").eq("patient_id", patientId),
    supabase.from("medication_logs").select("*").eq("patient_id", patientId),
  ]);

  if (patientRes.data) {
    const p = patientRes.data;
    const mappedProfile: PatientProfile = {
      id: p.id,
      fullName: p.full_name,
      age: p.age ?? undefined,
      targetDryWeightKg: Number(p.target_dry_weight_kg),
      pdMode: p.pd_mode as PdMode,
      bpTargetSys: Number(p.bp_target_sys),
      bpTargetDia: Number(p.bp_target_dia),
      dailyFluidLimitMl: Number(p.daily_fluid_limit_ml),
      disclaimerAcceptedAt: p.disclaimer_accepted_at,
      createdBy: p.created_by,
      updatedAt: p.updated_at,
      deletedAt: p.deleted_at ?? null,
    };
    await mergeServerRows(db.patientProfile, [mappedProfile]);
  }

  if (slotsRes.data) {
    const mapped: ScheduleSlot[] = slotsRes.data.map((s) => ({
      id: s.id,
      patientId: s.patient_id,
      slotType: s.slot_type,
      label: s.label,
      scheduledTime: s.scheduled_time,
      reminderEnabled: Boolean(s.reminder_enabled),
      defaultDextrose: s.default_dextrose ?? undefined,
      defaultFillMl: s.default_fill_ml ?? undefined,
      sortOrder: Number(s.sort_order),
      isActive: Boolean(s.is_active),
      updatedAt: s.updated_at,
      deletedAt: s.deleted_at ?? null,
    }));
    await mergeServerRows(db.scheduleSlots, mapped);
  }

  if (medsRes.data) {
    const mapped: Medication[] = medsRes.data.map((m) => ({
      id: m.id,
      patientId: m.patient_id,
      name: m.name,
      dosage: m.dosage,
      category: m.category,
      instructions: m.instructions ?? undefined,
      isActive: Boolean(m.is_active),
      updatedAt: m.updated_at,
      deletedAt: m.deleted_at ?? null,
    }));
    await mergeServerRows(db.medications, mapped);
  }

  if (doseTimesRes.data) {
    const mapped: MedicationDoseTime[] = doseTimesRes.data.map((dt) => ({
      id: dt.id,
      patientId: dt.patient_id,
      medicationId: dt.medication_id,
      scheduledTime: dt.scheduled_time,
      reminderEnabled: Boolean(dt.reminder_enabled),
      updatedAt: dt.updated_at,
      deletedAt: dt.deleted_at ?? null,
    }));
    await mergeServerRows(db.medicationDoseTimes, mapped);
  }

  if (pdRes.data) {
    const mapped: PdLog[] = pdRes.data.map((l) => ({
      id: l.id,
      patientId: l.patient_id,
      dateStr: l.date_str,
      slotId: l.slot_id ?? undefined,
      modality: l.modality,
      solutionType: l.solution_type,
      fillVolumeMl: Number(l.fill_volume_ml),
      drainVolumeMl: Number(l.drain_volume_ml),
      ultrafiltrationMl: Number(l.ultrafiltration_ml),
      fillStartedAt: l.fill_started_at,
      drainStartedAt: l.drain_started_at,
      drainEndedAt: l.drain_ended_at,
      apdCyclesCount: l.apd_cycles_count ?? undefined,
      apdLastFillMl: l.apd_last_fill_ml ?? undefined,
      effluentClarity: l.effluent_clarity,
      exitSiteStatus: l.exit_site_status,
      notes: l.notes ?? undefined,
      loggedByUserId: l.logged_by_user_id ?? undefined,
      loggedByName: l.logged_by_name ?? undefined,
      updatedAt: l.updated_at,
      deletedAt: l.deleted_at ?? null,
    }));
    await mergeServerRows(db.pdLogs, mapped);
  }

  if (vitalsRes.data) {
    const mapped: VitalLog[] = vitalsRes.data.map((v) => ({
      id: v.id,
      patientId: v.patient_id,
      dateStr: v.date_str,
      recordedAt: v.recorded_at,
      systolic: v.systolic ?? undefined,
      diastolic: v.diastolic ?? undefined,
      pulse: v.pulse ?? undefined,
      weightKg: v.weight_kg !== null ? Number(v.weight_kg) : undefined,
      abdomenState: v.abdomen_state ?? undefined,
      bowelMovement: v.bowel_movement ?? undefined,
      tempCelsius:
        v.temp_celsius !== null ? Number(v.temp_celsius) : undefined,
      contextTag: v.context_tag,
      notes: v.notes ?? undefined,
      loggedByUserId: v.logged_by_user_id ?? undefined,
      loggedByName: v.logged_by_name ?? undefined,
      updatedAt: v.updated_at,
      deletedAt: v.deleted_at ?? null,
    }));
    await mergeServerRows(db.vitalLogs, mapped);
  }

  if (fluidsRes.data) {
    const mapped: FluidLog[] = fluidsRes.data.map((f) => ({
      id: f.id,
      patientId: f.patient_id,
      dateStr: f.date_str,
      recordedAt: f.recorded_at,
      direction: f.direction,
      volumeMl: Number(f.volume_ml),
      category: f.category,
      loggedByUserId: f.logged_by_user_id ?? undefined,
      loggedByName: f.logged_by_name ?? undefined,
      updatedAt: f.updated_at,
      deletedAt: f.deleted_at ?? null,
    }));
    await mergeServerRows(db.fluidLogs, mapped);
  }

  if (medLogsRes.data) {
    const mapped: MedicationLog[] = medLogsRes.data.map((ml) => ({
      id: ml.id,
      patientId: ml.patient_id,
      dateStr: ml.date_str,
      medicationId: ml.medication_id,
      doseTimeId: ml.dose_time_id,
      scheduledFor: ml.scheduled_for,
      status: ml.status,
      actionAt: ml.action_at,
      skipReason: ml.skip_reason ?? undefined,
      notes: ml.notes ?? undefined,
      loggedByUserId: ml.logged_by_user_id ?? undefined,
      loggedByName: ml.logged_by_name ?? undefined,
      updatedAt: ml.updated_at,
      deletedAt: ml.deleted_at ?? null,
    }));
    await mergeServerRows(db.medicationLogs, mapped);
  }

  await setAppMeta(`lastSynced:${patientId}`, new Date().toISOString());
}

export async function syncPatientRoom(
  patientId: string,
  role: RoomRole
): Promise<SyncSummary> {
  if (!isSupabaseConfigured()) {
    return { status: "local", pendingCount: 0 };
  }
  const pendingBefore = await countPendingSyncItems(patientId);
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { status: "offline", pendingCount: pendingBefore };
  }

  try {
    await pushPendingChanges(patientId, role);
    await pullPatientData(patientId);
  } catch {
    const pendingNow = await countPendingSyncItems(patientId);
    return { status: "offline", pendingCount: pendingNow };
  }

  const pendingAfter = await countPendingSyncItems(patientId);
  const lastSyncedAt = (await getAppMeta(`lastSynced:${patientId}`)) ?? undefined;
  return {
    status: pendingAfter > 0 ? "pending" : "synced",
    pendingCount: pendingAfter,
    lastSyncedAt,
  };
}

export function subscribeToPatientRoom(
  patientId: string,
  onPullNeeded: () => void
): () => void {
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  let timer: ReturnType<typeof setTimeout> | null = null;
  const triggerDebounced = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      onPullNeeded();
    }, 350);
  };

  const tables = [
    "schedule_slots",
    "medications",
    "medication_dose_times",
    "pd_logs",
    "vital_logs",
    "fluid_logs",
    "medication_logs",
  ];

  const channel = supabase.channel(`room-${patientId}`);
  for (const table of tables) {
    channel.on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table,
        filter: `patient_id=eq.${patientId}`,
      },
      triggerDebounced
    );
  }
  channel.on(
    "postgres_changes",
    {
      event: "*",
      schema: "public",
      table: "patients",
      filter: `id=eq.${patientId}`,
    },
    triggerDebounced
  );

  channel.subscribe();

  return () => {
    if (timer) clearTimeout(timer);
    void supabase.removeChannel(channel);
  };
}

export async function createRemoteInvite(
  patientId: string,
  role: "CAREGIVER" | "VIEWER",
  hoursValid = 24,
  maxUses: number | null = 5
): Promise<RoomInviteInfo> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Cloud backend not configured.");
  const { data, error } = await supabase.rpc("create_caregiver_invite", {
    p_patient_id: patientId,
    p_role: role,
    p_hours_valid: hoursValid,
    p_max_uses: maxUses,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return {
    id: row.id,
    patientId,
    code: row.code,
    role: row.role,
    maxUses,
    usesCount: 0,
    expiresAt: row.expires_at,
    revokedAt: null,
    createdAt: new Date().toISOString(),
  };
}

export async function redeemRemoteInvite(
  code: string,
  displayName: string
): Promise<{ patientId: string; patientName: string; role: RoomRole }> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Cloud backend not configured.");
  const { data, error } = await supabase.rpc("redeem_caregiver_invite", {
    p_code: code.trim(),
    p_display_name: displayName.trim(),
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return {
    patientId: row.patient_id,
    patientName: row.patient_name,
    role: row.role as RoomRole,
  };
}

export async function listRemoteInvites(
  patientId: string
): Promise<RoomInviteInfo[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("patient_invites")
    .select("*")
    .eq("patient_id", patientId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    patientId: r.patient_id,
    code: r.code,
    role: r.role,
    maxUses: r.max_uses,
    usesCount: r.uses_count,
    expiresAt: r.expires_at,
    revokedAt: r.revoked_at,
    createdAt: r.created_at,
  }));
}

export async function revokeRemoteInvite(inviteId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase
    .from("patient_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", inviteId);
  if (error) throw error;
}

export async function listRemoteMembers(
  patientId: string
): Promise<RoomMemberInfo[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("patient_members")
    .select("id, patient_id, user_id, role, display_name, joined_at")
    .eq("patient_id", patientId)
    .order("joined_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((m) => ({
    id: m.id,
    patientId: m.patient_id,
    userId: m.user_id,
    role: m.role as RoomRole,
    displayName: m.display_name,
    joinedAt: m.joined_at,
  }));
}

export async function removeRemoteMember(memberId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase
    .from("patient_members")
    .delete()
    .eq("id", memberId);
  if (error) throw error;
}

export async function createRemoteDoctorLink(
  patientId: string,
  label: string,
  daysValid: number | null
): Promise<DoctorShareLinkInfo> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Cloud backend not configured.");
  const { data, error } = await supabase.rpc("create_doctor_share_link", {
    p_patient_id: patientId,
    p_label: label.trim() || "Doctor Review",
    p_days_valid: daysValid,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return {
    id: row.id,
    patientId,
    token: row.token,
    label: row.label,
    expiresAt: row.expires_at,
    revokedAt: null,
    lastAccessedAt: null,
    createdAt: new Date().toISOString(),
  };
}

export async function listRemoteDoctorLinks(
  patientId: string
): Promise<DoctorShareLinkInfo[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("doctor_share_links")
    .select("*")
    .eq("patient_id", patientId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    patientId: r.patient_id,
    token: r.token,
    label: r.label,
    expiresAt: r.expires_at,
    revokedAt: r.revoked_at,
    lastAccessedAt: r.last_accessed_at,
    createdAt: r.created_at,
  }));
}

export async function revokeRemoteDoctorLink(linkId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase
    .from("doctor_share_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", linkId);
  if (error) throw error;
}

export async function fetchSharedDoctorReport(token: string): Promise<{
  shareLabel: string;
  expiresAt: string | null;
  profile: PatientProfile;
  records: AllDatabaseRecords;
}> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error(
      "Supabase is not configured on this deployment. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }
  const { data, error } = await supabase.rpc("get_shared_doctor_report", {
    p_token: token.trim(),
  });
  if (error) throw error;

  const p = data.patient as PatientProfile;
  const records: AllDatabaseRecords = {
    patientProfile: [p],
    scheduleSlots: [],
    medications: data.medications ?? [],
    medicationDoseTimes: data.medicationDoseTimes ?? [],
    pdLogs: data.pdLogs ?? [],
    vitalLogs: data.vitalLogs ?? [],
    fluidLogs: data.fluidLogs ?? [],
    medicationLogs: data.medicationLogs ?? [],
  };

  return {
    shareLabel: data.shareLabel ?? "Doctor Review",
    expiresAt: data.expiresAt ?? null,
    profile: p,
    records,
  };
}

export async function deleteRemoteAccount(): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.rpc("delete_my_account");
  if (error) throw error;
  await supabase.auth.signOut();
}
