"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  CupSoda,
  Droplets,
  Edit3,
  Eye,
  HeartPulse,
  LayoutGrid,
  List,
  Pill,
  Plus,
  Scale,
  Waves,
  X,
} from "lucide-react";
import {
  FluidLogDrawer,
  type FluidDrawerRequest,
} from "@/components/shared/FluidLogDrawer";
import {
  MedicationActionDrawer,
  type MedicationActionRequest,
} from "@/components/shared/MedicationActionDrawer";
import {
  PdLogDrawer,
  type PdDrawerRequest,
} from "@/components/shared/PdLogDrawer";
import {
  TimeEditDrawer,
  type TimeEditTarget,
} from "@/components/shared/TimeEditDrawer";
import {
  VitalLogDrawer,
  type VitalDrawerRequest,
} from "@/components/shared/VitalLogDrawer";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  calculateDaySummary,
  combineDateAndHHmm,
  computeDwellMinutes,
  formatDateHeader,
  formatDurationMinutes,
  formatSignedNumber,
  formatTimePill,
  getCurrentHHmm,
  getTodayDateStr,
  hhmmToDisplay,
  isoToHHmm,
  shiftDateStr,
} from "@/lib/clinical";
import { createId, db } from "@/lib/db";
import { formatAppError } from "@/lib/errors";
import { triggerHaptic } from "@/lib/native";
import {
  BOWEL_MOVEMENT_STATUSES,
  type ActiveActorContext,
  type AllDatabaseRecords,
  type BowelMovementStatus,
  type FluidLog,
  type Medication,
  type MedicationDoseTime,
  type MedicationLog,
  type PatientProfile,
  type PdLog,
  type ScheduleSlot,
  type VitalLog,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type FeedItem =
  | {
      kind: "pd_slot";
      sortTime: string;
      key: string;
      slot: ScheduleSlot;
      log?: PdLog;
    }
  | {
      kind: "pd_extra";
      sortTime: string;
      key: string;
      log: PdLog;
    }
  | {
      kind: "med_dose";
      sortTime: string;
      key: string;
      medication: Medication;
      doseTime: MedicationDoseTime;
      log?: MedicationLog;
    }
  | {
      kind: "vital_slot";
      sortTime: string;
      key: string;
      slot: ScheduleSlot;
      log?: VitalLog;
    }
  | {
      kind: "vital_extra";
      sortTime: string;
      key: string;
      log: VitalLog;
    }
  | {
      kind: "fluid";
      sortTime: string;
      key: string;
      log: FluidLog;
    };

export function TodayTab({
  profile,
  records,
  actor,
}: {
  profile: PatientProfile;
  records: AllDatabaseRecords;
  actor: ActiveActorContext;
}) {
  const [selectedDateStr, setSelectedDateStr] = useState(getTodayDateStr);
  const [viewMode, setViewMode] = useState<"sections" | "timeline">(
    "sections"
  );
  const [timeEditTarget, setTimeEditTarget] = useState<TimeEditTarget | null>(
    null
  );
  const [pdDrawer, setPdDrawer] = useState<PdDrawerRequest | null>(null);
  const [vitalDrawer, setVitalDrawer] = useState<VitalDrawerRequest | null>(
    null
  );
  const [fluidDrawer, setFluidDrawer] = useState<FluidDrawerRequest | null>(
    null
  );
  const [medDrawer, setMedDrawer] = useState<MedicationActionRequest | null>(
    null
  );
  const [quickSys, setQuickSys] = useState("");
  const [quickDia, setQuickDia] = useState("");
  const [quickBpm, setQuickBpm] = useState("");
  const [quickBm, setQuickBm] = useState<BowelMovementStatus | null>(null);
  const [quickVitalError, setQuickVitalError] = useState<string | null>(null);
  const [quickSaving, setQuickSaving] = useState(false);
  const [medError, setMedError] = useState<string | null>(null);

  const todayStr = getTodayDateStr();
  const isToday = selectedDateStr === todayStr;
  const canEditLogs = actor.role === "OWNER" || actor.role === "CAREGIVER";

  const summary = useMemo(
    () => calculateDaySummary(selectedDateStr, records, profile),
    [selectedDateStr, records, profile]
  );

  const feedItems = useMemo(() => {
    const items: FeedItem[] = [];

    const dayPd = records.pdLogs.filter(
      (l) => !l.deletedAt && l.dateStr === selectedDateStr
    );
    const dayVitals = records.vitalLogs
      .filter((l) => !l.deletedAt && l.dateStr === selectedDateStr)
      .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
    const dayFluids = records.fluidLogs.filter(
      (l) => !l.deletedAt && l.dateStr === selectedDateStr
    );
    const dayMedLogs = records.medicationLogs.filter(
      (l) => !l.deletedAt && l.dateStr === selectedDateStr
    );

    const activeSlots = records.scheduleSlots
      .filter((s) => !s.deletedAt && s.isActive)
      .filter((s) => {
        if (s.slotType === "CAPD_EXCHANGE") {
          return profile.pdMode === "CAPD" || profile.pdMode === "HYBRID";
        }
        if (s.slotType === "APD_SESSION") {
          return profile.pdMode === "APD" || profile.pdMode === "HYBRID";
        }
        return true;
      });

    // 1. PD Slots + Extra PD logs
    const matchedPdIds = new Set<string>();
    for (const slot of activeSlots) {
      if (
        slot.slotType !== "CAPD_EXCHANGE" &&
        slot.slotType !== "APD_SESSION"
      ) {
        continue;
      }
      const match = dayPd.find((p) => p.slotId === slot.id);
      if (match) matchedPdIds.add(match.id);
      items.push({
        kind: "pd_slot",
        sortTime: match ? isoToHHmm(match.fillStartedAt) : slot.scheduledTime,
        key: `pd-slot-${slot.id}`,
        slot,
        log: match,
      });
    }

    for (const pd of dayPd) {
      if (matchedPdIds.has(pd.id)) continue;
      items.push({
        kind: "pd_extra",
        sortTime: isoToHHmm(pd.fillStartedAt),
        key: `pd-extra-${pd.id}`,
        log: pd,
      });
    }

    // 2. Medication Dose Times + Logs
    const medMap = new Map(
      records.medications.filter((m) => !m.deletedAt).map((m) => [m.id, m])
    );
    const doseMap = new Map(
      records.medicationDoseTimes
        .filter((d) => !d.deletedAt)
        .map((d) => [d.id, d])
    );
    const matchedMedLogIds = new Set<string>();

    for (const med of records.medications) {
      if (med.deletedAt || !med.isActive) continue;
      const doseTimes = records.medicationDoseTimes.filter(
        (dt) => !dt.deletedAt && dt.medicationId === med.id
      );
      for (const dt of doseTimes) {
        const log = dayMedLogs.find((ml) => ml.doseTimeId === dt.id);
        if (log) matchedMedLogIds.add(log.id);
        items.push({
          kind: "med_dose",
          sortTime: log ? isoToHHmm(log.actionAt) : dt.scheduledTime,
          key: `med-dose-${dt.id}`,
          medication: med,
          doseTime: dt,
          log,
        });
      }
    }

    for (const log of dayMedLogs) {
      if (matchedMedLogIds.has(log.id)) continue;
      const med = medMap.get(log.medicationId);
      if (!med) continue;
      const dt = doseMap.get(log.doseTimeId) ?? {
        id: log.doseTimeId,
        medicationId: log.medicationId,
        scheduledTime: log.scheduledFor,
        reminderEnabled: false,
      };
      items.push({
        kind: "med_dose",
        sortTime: isoToHHmm(log.actionAt),
        key: `med-hist-${log.id}`,
        medication: med,
        doseTime: dt,
        log,
      });
    }

    // 3. Vital Checkpoints + Extra Vitals
    const matchedVitalIds = new Set<string>();
    for (const slot of activeSlots) {
      if (slot.slotType !== "WEIGHT_CHECK" && slot.slotType !== "BP_CHECK") {
        continue;
      }
      let match: VitalLog | undefined;
      if (slot.slotType === "WEIGHT_CHECK") {
        match = dayVitals.find(
          (v) => v.weightKg !== undefined && !matchedVitalIds.has(v.id)
        );
      } else {
        const slotHour = Number(slot.scheduledTime.split(":")[0] || 8);
        const isMorningSlot = slotHour < 14;
        match = dayVitals.find((v) => {
          if (v.systolic === undefined || matchedVitalIds.has(v.id)) {
            return false;
          }
          const logHour = new Date(v.recordedAt).getHours();
          return isMorningSlot
            ? v.contextTag === "Morning" || logHour < 14
            : v.contextTag === "Evening" || logHour >= 14;
        });
      }
      if (match) matchedVitalIds.add(match.id);
      items.push({
        kind: "vital_slot",
        sortTime: match ? isoToHHmm(match.recordedAt) : slot.scheduledTime,
        key: `vital-slot-${slot.id}`,
        slot,
        log: match,
      });
    }

    for (const v of dayVitals) {
      if (matchedVitalIds.has(v.id)) continue;
      items.push({
        kind: "vital_extra",
        sortTime: isoToHHmm(v.recordedAt),
        key: `vital-extra-${v.id}`,
        log: v,
      });
    }

    // 4. Fluid Logs
    for (const fl of dayFluids) {
      items.push({
        kind: "fluid",
        sortTime: isoToHHmm(fl.recordedAt),
        key: `fluid-${fl.id}`,
        log: fl,
      });
    }

    return items.sort((a, b) => a.sortTime.localeCompare(b.sortTime));
  }, [records, selectedDateStr, profile.pdMode]);

  const vitalItems = useMemo(
    () =>
      feedItems.filter(
        (i) => i.kind === "vital_slot" || i.kind === "vital_extra"
      ),
    [feedItems]
  );

  const pdAndFluidItems = useMemo(
    () =>
      feedItems.filter(
        (i) =>
          i.kind === "pd_slot" || i.kind === "pd_extra" || i.kind === "fluid"
      ),
    [feedItems]
  );

  const medItems = useMemo(
    () => feedItems.filter((i) => i.kind === "med_dose"),
    [feedItems]
  );

  const pdVolumeTotals = useMemo(() => {
    const logs = records.pdLogs.filter(
      (l) => !l.deletedAt && l.dateStr === selectedDateStr
    );
    return {
      fillMl: logs.reduce((acc, l) => acc + l.fillVolumeMl, 0),
      drainMl: logs.reduce((acc, l) => acc + l.drainVolumeMl, 0),
    };
  }, [records.pdLogs, selectedDateStr]);

  async function handleQuickSaveBpBm() {
    if (!canEditLogs) return;
    setQuickVitalError(null);

    const sysNum = quickSys.trim() ? Number(quickSys) : undefined;
    const diaNum = quickDia.trim() ? Number(quickDia) : undefined;
    const bpmNum = quickBpm.trim() ? Number(quickBpm) : undefined;

    if (
      sysNum === undefined &&
      diaNum === undefined &&
      bpmNum === undefined &&
      quickBm === null
    ) {
      setQuickVitalError(
        "Enter Systolic/Diastolic BP, Pulse (bpm), or pick a BM status."
      );
      return;
    }

    if ((sysNum !== undefined) !== (diaNum !== undefined)) {
      setQuickVitalError("Enter both Systolic and Diastolic BP.");
      return;
    }

    if (
      sysNum !== undefined &&
      (!Number.isFinite(sysNum) || sysNum < 50 || sysNum > 280)
    ) {
      setQuickVitalError("Systolic BP must be between 50 and 280 mmHg.");
      return;
    }
    if (
      diaNum !== undefined &&
      (!Number.isFinite(diaNum) || diaNum < 30 || diaNum > 180)
    ) {
      setQuickVitalError("Diastolic BP must be between 30 and 180 mmHg.");
      return;
    }
    if (
      bpmNum !== undefined &&
      (!Number.isFinite(bpmNum) || bpmNum < 30 || bpmNum > 240)
    ) {
      setQuickVitalError("Pulse (bpm) must be between 30 and 240.");
      return;
    }

    setQuickSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const hourNow = new Date().getHours();
      const record: VitalLog = {
        id: createId(),
        patientId: actor.patientId,
        dateStr: selectedDateStr,
        recordedAt: combineDateAndHHmm(selectedDateStr, getCurrentHHmm()),
        systolic: sysNum !== undefined ? Math.round(sysNum) : undefined,
        diastolic: diaNum !== undefined ? Math.round(diaNum) : undefined,
        pulse: bpmNum !== undefined ? Math.round(bpmNum) : undefined,
        bowelMovement: quickBm ?? undefined,
        contextTag: hourNow < 14 ? "Morning" : "Evening",
        loggedByUserId: actor.userId,
        loggedByName: actor.displayName,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      };
      await db.vitalLogs.put(record);
      await triggerHaptic(
        (sysNum ?? 0) >= 160 ||
          (diaNum ?? 0) >= 100 ||
          (sysNum ?? 120) <= 90 ||
          quickBm === "Constipated" ||
          quickBm === "None"
          ? "warning"
          : "success"
      );
      setQuickSys("");
      setQuickDia("");
      setQuickBpm("");
      setQuickBm(null);
    } catch (err) {
      setQuickVitalError(formatAppError(err, "Could not save quick reading."));
    } finally {
      setQuickSaving(false);
    }
  }

  async function handleQuickTakeMedication(
    medication: Medication,
    doseTime: MedicationDoseTime,
    existingLog?: MedicationLog
  ) {
    if (!canEditLogs) return;
    setMedError(null);
    try {
      let resolvedId = existingLog?.id;
      if (!resolvedId) {
        const dupe = (
          await db.medicationLogs.where("dateStr").equals(selectedDateStr).toArray()
        ).find(
          (l) =>
            !l.deletedAt &&
            l.patientId === actor.patientId &&
            l.doseTimeId === doseTime.id
        );
        if (dupe) resolvedId = dupe.id;
      }

      const nowIso = new Date().toISOString();
      const record: MedicationLog = {
        id: resolvedId ?? createId(),
        patientId: actor.patientId,
        dateStr: selectedDateStr,
        medicationId: medication.id,
        doseTimeId: doseTime.id,
        scheduledFor: doseTime.scheduledTime,
        status: "TAKEN",
        actionAt: nowIso,
        loggedByUserId: actor.userId,
        loggedByName: actor.displayName,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      };
      await db.medicationLogs.put(record);
      await triggerHaptic("success");
    } catch (err) {
      setMedError(formatAppError(err, "Could not record medication dose."));
    }
  }

  function renderFeedItem(item: FeedItem) {
    if (item.kind === "pd_slot" || item.kind === "pd_extra") {
      const log = item.log;
      const slot = item.kind === "pd_slot" ? item.slot : undefined;
      const title = slot
        ? slot.label
        : log?.modality === "APD"
          ? "Extra APD Cycler Session"
          : "Extra CAPD Exchange";
      const modality =
        log?.modality ?? (slot?.slotType === "APD_SESSION" ? "APD" : "CAPD");
      const dwellMins = log
        ? computeDwellMinutes(
            log.fillStartedAt,
            modality === "APD" ? log.drainEndedAt : log.drainStartedAt
          )
        : 0;

      return (
        <Card
          key={item.key}
          className={cn(
            log &&
              (log.effluentClarity === "Cloudy" ||
                log.effluentClarity === "Blood-tinged")
              ? "border-red-300 bg-red-50/30 dark:border-red-900 dark:bg-red-950/30"
              : ""
          )}
        >
          <CardContent className="space-y-2.5 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-muted-foreground">
                    {slot
                      ? `Sched ${hhmmToDisplay(slot.scheduledTime)}`
                      : "Unscheduled"}
                  </span>
                  <Badge
                    variant={
                      log
                        ? log.ultrafiltrationMl >= 0
                          ? "success"
                          : "warning"
                        : "secondary"
                    }
                  >
                    {log
                      ? `Net UF ${formatSignedNumber(log.ultrafiltrationMl, " ml")}`
                      : "Pending"}
                  </Badge>
                  {log && log.effluentClarity !== "Clear" && (
                    <Badge variant="destructive">{log.effluentClarity}</Badge>
                  )}
                </div>
                <div className="text-base font-bold text-foreground">
                  {title}
                </div>
                {log ? (
                  <div className="text-xs text-muted-foreground">
                    Conc: {log.solutionType} ({log.modality}) • Vol: Fill{" "}
                    {log.fillVolumeMl} ml → Drain {log.drainVolumeMl} ml • Dwell{" "}
                    {formatDurationMinutes(dwellMins)}
                    {log.exitSiteStatus !== "Normal" &&
                      ` • Exit: ${log.exitSiteStatus}`}
                    {log.loggedByName && ` • Logged by ${log.loggedByName}`}
                  </div>
                ) : (
                  <div className="text-xs text-muted-foreground">
                    Planned Conc: {slot?.defaultDextrose ?? "1.5%"} • Vol:{" "}
                    {slot?.defaultFillMl ?? 2000} ml
                  </div>
                )}
              </div>

              {canEditLogs && (
                <Button
                  size="sm"
                  variant={log ? "outline" : "default"}
                  onClick={() =>
                    setPdDrawer({
                      dateStr: selectedDateStr,
                      slot,
                      existingLog: log,
                      defaultModality: modality,
                    })
                  }
                >
                  {log ? (
                    <>
                      <Edit3 className="size-3.5" /> Edit
                    </>
                  ) : (
                    "Log Exchange"
                  )}
                </Button>
              )}
            </div>

            {log && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                <button
                  type="button"
                  disabled={!canEditLogs}
                  onClick={() =>
                    setTimeEditTarget({
                      kind: "pd",
                      title: `Edit ${title} Times`,
                      modality: log.modality,
                      dateStr: selectedDateStr,
                      fillStartedAt: log.fillStartedAt,
                      drainStartedAt: log.drainStartedAt,
                      drainEndedAt: log.drainEndedAt,
                      onSave: async (times) => {
                        await db.pdLogs.update(log.id, {
                          ...times,
                          updatedAt: new Date().toISOString(),
                          syncStatus: "pending",
                        });
                      },
                    })
                  }
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-accent disabled:opacity-75"
                >
                  <Clock className="size-3.5" />
                  {log.modality === "APD"
                    ? `Time: Connect ${formatTimePill(log.fillStartedAt)} • Off ${formatTimePill(log.drainEndedAt)}`
                    : `Time: Fill ${formatTimePill(log.fillStartedAt)} • Drain ${formatTimePill(log.drainStartedAt)}–${formatTimePill(log.drainEndedAt)}`}
                </button>
              </div>
            )}
          </CardContent>
        </Card>
      );
    }

    if (item.kind === "med_dose") {
      const { medication, doseTime, log } = item;
      const status = log?.status;
      return (
        <Card key={item.key}>
          <CardContent className="flex flex-col gap-2.5 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Sched {hhmmToDisplay(doseTime.scheduledTime)}
                  </span>
                  <Badge variant="outline" className="text-[11px]">
                    {medication.category.replace("_", " ")}
                  </Badge>
                  {status === "TAKEN" && <Badge variant="success">Taken</Badge>}
                  {status === "SKIPPED" && (
                    <Badge variant="destructive">
                      Skipped: {log?.skipReason ?? "Other"}
                    </Badge>
                  )}
                  {status === "DELAYED" && (
                    <Badge variant="warning">Delayed</Badge>
                  )}
                  {!status && <Badge variant="secondary">Pending</Badge>}
                </div>
                <div className="text-base font-bold text-foreground">
                  {medication.name}{" "}
                  <span className="font-semibold text-muted-foreground">
                    {medication.dosage}
                  </span>
                </div>
                {medication.instructions && (
                  <div className="text-xs text-muted-foreground">
                    {medication.instructions}
                  </div>
                )}
                {log?.loggedByName && (
                  <div className="text-[11px] text-muted-foreground">
                    Logged by {log.loggedByName}
                    {log.notes ? ` • Note: ${log.notes}` : ""}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              {log ? (
                <>
                  <button
                    type="button"
                    disabled={!canEditLogs}
                    onClick={() =>
                      setTimeEditTarget({
                        kind: "single",
                        title: `${medication.name} Time`,
                        subtitle: "Update actual dose time.",
                        dateStr: selectedDateStr,
                        currentIso: log.actionAt,
                        onSave: async (newIso) => {
                          await db.medicationLogs.update(log.id, {
                            actionAt: newIso,
                            updatedAt: new Date().toISOString(),
                            syncStatus: "pending",
                          });
                        },
                      })
                    }
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-accent disabled:opacity-75"
                  >
                    <Clock className="size-3.5" />
                    {formatTimePill(log.actionAt)}
                  </button>
                  {canEditLogs && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setMedDrawer({
                          dateStr: selectedDateStr,
                          medication,
                          doseTime,
                          existingLog: log,
                          initialStatus: log.status,
                        })
                      }
                    >
                      <Edit3 className="size-3.5" />
                      Edit
                    </Button>
                  )}
                </>
              ) : canEditLogs ? (
                <div className="grid w-full grid-cols-2 gap-2">
                  <Button
                    size="sm"
                    onClick={() =>
                      handleQuickTakeMedication(medication, doseTime, log)
                    }
                    className="bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    <Check className="size-4" />
                    Taken
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setMedDrawer({
                        dateStr: selectedDateStr,
                        medication,
                        doseTime,
                        existingLog: log,
                        initialStatus: "SKIPPED",
                      })
                    }
                    className="border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
                  >
                    <X className="size-4" />
                    Skip
                  </Button>
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>
      );
    }

    if (item.kind === "vital_slot" || item.kind === "vital_extra") {
      const log = item.log;
      const slot = item.kind === "vital_slot" ? item.slot : undefined;
      const title = slot
        ? slot.label
        : log?.systolic !== undefined
          ? `BP Reading (${log.contextTag})`
          : log?.weightKg !== undefined
            ? `Weight Check (${log.contextTag})`
            : log?.bowelMovement
              ? `BM & Vitals (${log.contextTag})`
              : `Vital Check (${log?.contextTag ?? "Ad-hoc"})`;

      const abdomenBadge =
        log?.abdomenState === "EMPTY_DRY"
          ? "Empty (Dry)"
          : log?.abdomenState === "FULL_WET"
            ? "Full (Wet)"
            : log?.abdomenState === "PARTIAL"
              ? "Partial"
              : null;

      return (
        <Card key={item.key}>
          <CardContent className="flex flex-col gap-2.5 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-muted-foreground">
                    {slot
                      ? `Sched ${hhmmToDisplay(slot.scheduledTime)}`
                      : (log?.contextTag ?? "Vitals")}
                  </span>
                  <Badge variant={log ? "success" : "secondary"}>
                    {log ? "Logged" : "Pending"}
                  </Badge>
                  {abdomenBadge && (
                    <Badge variant="outline">{abdomenBadge}</Badge>
                  )}
                  {log?.bowelMovement && (
                    <Badge
                      variant={
                        log.bowelMovement === "Constipated" ||
                        log.bowelMovement === "None"
                          ? "warning"
                          : "outline"
                      }
                    >
                      BM: {log.bowelMovement}
                    </Badge>
                  )}
                </div>
                <div className="text-base font-bold text-foreground">
                  {title}
                </div>
                {log && (
                  <div className="text-xs text-muted-foreground">
                    {[
                      log.systolic !== undefined
                        ? `BP ${log.systolic}/${log.diastolic} mmHg`
                        : null,
                      log.pulse !== undefined ? `${log.pulse} bpm` : null,
                      log.bowelMovement ? `BM: ${log.bowelMovement}` : null,
                      log.weightKg !== undefined
                        ? `Weight ${log.weightKg.toFixed(1)} kg`
                        : null,
                      log.tempCelsius !== undefined
                        ? `${log.tempCelsius}°C`
                        : null,
                      log.loggedByName
                        ? `Logged by ${log.loggedByName}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" • ")}
                  </div>
                )}
                {log?.notes && (
                  <div className="text-xs italic text-muted-foreground">
                    {log.notes}
                  </div>
                )}
              </div>

              {canEditLogs && (
                <Button
                  size="sm"
                  variant={log ? "outline" : "default"}
                  onClick={() =>
                    setVitalDrawer({
                      dateStr: selectedDateStr,
                      existingLog: log,
                      presetContext:
                        slot?.scheduledTime &&
                        Number(slot.scheduledTime.split(":")[0]) >= 14
                          ? "Evening"
                          : "Morning",
                      focusWeight: slot?.slotType === "WEIGHT_CHECK",
                    })
                  }
                >
                  {log ? (
                    <>
                      <Edit3 className="size-3.5" /> Edit
                    </>
                  ) : (
                    "Log Now"
                  )}
                </Button>
              )}
            </div>

            {log && (
              <div>
                <button
                  type="button"
                  disabled={!canEditLogs}
                  onClick={() =>
                    setTimeEditTarget({
                      kind: "single",
                      title: "Edit Vital Timestamp",
                      dateStr: selectedDateStr,
                      currentIso: log.recordedAt,
                      onSave: async (newIso) => {
                        await db.vitalLogs.update(log.id, {
                          recordedAt: newIso,
                          updatedAt: new Date().toISOString(),
                          syncStatus: "pending",
                        });
                      },
                    })
                  }
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-accent disabled:opacity-75"
                >
                  <Clock className="size-3.5" />
                  {formatTimePill(log.recordedAt)}
                </button>
              </div>
            )}
          </CardContent>
        </Card>
      );
    }

    const fl = item.log;
    const isIntake = fl.direction === "INTAKE";
    return (
      <Card key={item.key}>
        <CardContent className="flex items-center justify-between gap-2 p-3.5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={isIntake ? "outline" : "success"}>
                {isIntake ? fl.category : "Urine Output"}
              </Badge>
              <span className="text-sm font-bold text-foreground">
                {isIntake ? "+" : ""}
                {fl.volumeMl} ml
              </span>
              {fl.loggedByName && (
                <span className="text-[11px] text-muted-foreground">
                  • {fl.loggedByName}
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={!canEditLogs}
              onClick={() =>
                setTimeEditTarget({
                  kind: "single",
                  title: isIntake
                    ? "Edit Fluid Intake Time"
                    : "Edit Urine Output Time",
                  dateStr: selectedDateStr,
                  currentIso: fl.recordedAt,
                  onSave: async (newIso) => {
                    await db.fluidLogs.update(fl.id, {
                      recordedAt: newIso,
                      updatedAt: new Date().toISOString(),
                      syncStatus: "pending",
                    });
                  },
                })
              }
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-accent disabled:opacity-75"
            >
              <Clock className="size-3.5" />
              {formatTimePill(fl.recordedAt)}
            </button>
          </div>

          {canEditLogs && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setFluidDrawer({
                  dateStr: selectedDateStr,
                  direction: fl.direction,
                  existingLog: fl,
                })
              }
            >
              <Edit3 className="size-3.5" />
              Edit
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  const fluidRatio =
    profile.dailyFluidLimitMl > 0
      ? summary.intakeMl / profile.dailyFluidLimitMl
      : 0;

  return (
    <div className="space-y-4 pb-6">
      {!canEditLogs && (
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-secondary px-3.5 py-2.5 text-xs font-medium text-foreground">
          <Eye className="size-4 shrink-0 text-primary" />
          <span>
            <strong>Read-Only View:</strong> You can inspect logs and export
            reports in Doctor Report, but cannot edit entries.
          </span>
        </div>
      )}

      {/* Date Switcher Header */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-card px-2 py-1.5 shadow-xs">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Previous day"
          onClick={() =>
            setSelectedDateStr((prev) => shiftDateStr(prev, -1))
          }
        >
          <ChevronLeft className="size-5" />
        </Button>

        <div className="flex flex-col items-center text-center">
          <div className="flex items-center gap-1.5 text-sm font-bold text-foreground">
            <CalendarDays className="size-4 text-primary" />
            {formatDateHeader(selectedDateStr)}
          </div>
          {!isToday && (
            <button
              type="button"
              onClick={() => setSelectedDateStr(todayStr)}
              className="text-xs font-semibold text-primary underline underline-offset-2"
            >
              Jump back to Today
            </button>
          )}
        </div>

        <Button
          variant="ghost"
          size="icon"
          aria-label="Next day"
          disabled={selectedDateStr >= todayStr}
          onClick={() =>
            setSelectedDateStr((prev) => shiftDateStr(prev, 1))
          }
        >
          <ChevronRight className="size-5" />
        </Button>
      </div>

      {/* Clinical Red-Flag Banner */}
      {summary.redFlags.length > 0 && (
        <div
          className={cn(
            "space-y-2 rounded-2xl border p-3.5 shadow-xs",
            summary.redFlags.some((f) => f.severity === "critical")
              ? "border-red-300 bg-red-50 text-red-950 dark:border-red-900 dark:bg-red-950/50 dark:text-red-100"
              : "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
          )}
        >
          <div className="flex items-center gap-2 text-sm font-bold">
            <AlertTriangle className="size-4 shrink-0 text-red-600 dark:text-red-400" />
            Clinical Alert{summary.redFlags.length > 1 ? "s" : ""} for{" "}
            {formatDateHeader(selectedDateStr)}
          </div>
          <div className="space-y-1.5">
            {summary.redFlags.map((flag, i) => (
              <div key={i} className="text-xs leading-snug">
                <span className="font-bold">{flag.title}:</span> {flag.detail}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Top 4-Card Summary Grid */}
      <div className="grid grid-cols-2 gap-2.5">
        <Card
          className={cn(
            fluidRatio > 1
              ? "border-amber-300 bg-amber-50/50 dark:border-amber-800 dark:bg-amber-950/30"
              : "border-sky-200/80 bg-gradient-to-br from-sky-50/70 to-card dark:border-sky-900/60 dark:from-sky-950/30 dark:to-card"
          )}
        >
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between text-xs font-semibold text-sky-900 dark:text-sky-200">
              <span>Net Fluid Balance</span>
              <span className="flex size-6 items-center justify-center rounded-lg bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-300">
                <Droplets className="size-3.5" />
              </span>
            </div>
            <div
              className={cn(
                "mt-1 text-xl font-extrabold tracking-tight",
                summary.netFluidBalanceMl > 300
                  ? "text-amber-700 dark:text-amber-300"
                  : "text-foreground"
              )}
            >
              {formatSignedNumber(summary.netFluidBalanceMl, " ml")}
            </div>
            <div className="mt-1.5 space-y-1 text-[11px] leading-tight text-muted-foreground">
              <div>
                In:{" "}
                <span className="font-semibold text-foreground">
                  {summary.intakeMl}
                </span>
                /{profile.dailyFluidLimitMl} ml
              </div>
              <Progress
                value={Math.min(100, fluidRatio * 100)}
                className="h-1.5 bg-sky-200/70 dark:bg-sky-900/50"
                indicatorClassName={
                  fluidRatio > 1
                    ? "bg-amber-600 dark:bg-amber-500"
                    : "bg-sky-600 dark:bg-sky-400"
                }
              />
              <div>
                UF {formatSignedNumber(summary.pdUfMl)} + Urine {summary.urineMl}{" "}
                ml
              </div>
            </div>
          </CardContent>
        </Card>

        <Card
          className={cn(
            summary.latestBp &&
              ((summary.latestBp.systolic ?? 0) >= 160 ||
                (summary.latestBp.diastolic ?? 0) >= 100 ||
                (summary.latestBp.systolic ?? 120) <= 90)
              ? "border-rose-300 bg-rose-50/60 dark:border-rose-900 dark:bg-rose-950/35"
              : "border-rose-200/80 bg-gradient-to-br from-rose-50/60 to-card dark:border-rose-900/60 dark:from-rose-950/25 dark:to-card"
          )}
        >
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between text-xs font-semibold text-rose-900 dark:text-rose-200">
              <span>Latest BP</span>
              <span className="flex size-6 items-center justify-center rounded-lg bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300">
                <HeartPulse className="size-3.5" />
              </span>
            </div>
            <div className="mt-1 text-xl font-extrabold tracking-tight text-foreground">
              {summary.latestBp
                ? `${summary.latestBp.systolic}/${summary.latestBp.diastolic}`
                : "--/--"}
            </div>
            <div className="mt-1 text-[11px] leading-tight text-muted-foreground">
              {summary.latestBp ? (
                <>
                  {summary.latestBp.pulse
                    ? `Pulse ${summary.latestBp.pulse} bpm • `
                    : ""}
                  {formatTimePill(summary.latestBp.recordedAt)}
                </>
              ) : (
                `Target <${profile.bpTargetSys}/${profile.bpTargetDia} mmHg`
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="border-teal-200/80 bg-gradient-to-br from-teal-50/70 to-card dark:border-teal-900/60 dark:from-teal-950/30 dark:to-card">
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between text-xs font-semibold text-teal-900 dark:text-teal-200">
              <span>Dry Weight</span>
              <span className="flex size-6 items-center justify-center rounded-lg bg-teal-100 text-teal-700 dark:bg-teal-900/60 dark:text-teal-300">
                <Scale className="size-3.5" />
              </span>
            </div>
            <div className="mt-1 text-xl font-extrabold tracking-tight text-foreground">
              {summary.latestDryWeight?.weightKg !== undefined
                ? `${summary.latestDryWeight.weightKg.toFixed(1)} kg`
                : summary.latestAnyWeight?.weightKg !== undefined
                  ? `${summary.latestAnyWeight.weightKg.toFixed(1)} kg*`
                  : "-- kg"}
            </div>
            <div className="mt-1 text-[11px] leading-tight text-muted-foreground">
              {summary.weightDeltaKg !== null ? (
                <>
                  Target {profile.targetDryWeightKg.toFixed(1)} kg (
                  <span
                    className={cn(
                      "font-bold",
                      summary.weightDeltaKg > 1
                        ? "text-amber-700 dark:text-amber-300"
                        : "text-foreground"
                    )}
                  >
                    {formatSignedNumber(summary.weightDeltaKg, " kg")}
                  </span>
                  )
                </>
              ) : summary.latestAnyWeight ? (
                "Full/Partial abdomen only"
              ) : (
                `Target ${profile.targetDryWeightKg.toFixed(1)} kg (Dry)`
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="border-violet-200/80 bg-gradient-to-br from-violet-50/70 to-card dark:border-violet-900/60 dark:from-violet-950/25 dark:to-card">
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between text-xs font-semibold text-violet-900 dark:text-violet-200">
              <span>Medications</span>
              <span className="flex size-6 items-center justify-center rounded-lg bg-violet-100 text-violet-700 dark:bg-violet-900/60 dark:text-violet-300">
                <Pill className="size-3.5" />
              </span>
            </div>
            <div className="mt-1 text-xl font-extrabold tracking-tight text-foreground">
              {summary.medTakenCount} / {summary.medTotalCount}
            </div>
            <div className="mt-1.5 space-y-1 text-[11px] leading-tight text-muted-foreground">
              {summary.medTotalCount > 0 && (
                <Progress
                  value={Math.round(
                    (summary.medTakenCount / summary.medTotalCount) * 100
                  )}
                  className="h-1.5 bg-violet-200/70 dark:bg-violet-900/50"
                  indicatorClassName="bg-violet-600 dark:bg-violet-400"
                />
              )}
              {summary.medSkippedCount > 0 ? (
                <span className="font-semibold text-rose-700 dark:text-rose-300">
                  {summary.medSkippedCount} skipped today
                </span>
              ) : summary.medTotalCount === 0 ? (
                "Add meds in My Routine"
              ) : (
                "Taken out of scheduled"
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Quick-Log Action Row (Owner & Caregiver only) */}
      {canEditLogs && (
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            onClick={() =>
              setFluidDrawer({ dateStr: selectedDateStr, direction: "INTAKE" })
            }
            className="justify-start bg-card text-foreground hover:bg-secondary"
          >
            <CupSoda className="size-4" />+ Oral Fluid
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              setFluidDrawer({
                dateStr: selectedDateStr,
                direction: "URINE_OUTPUT",
              })
            }
            className="justify-start bg-card text-foreground hover:bg-secondary"
          >
            <Waves className="size-4" />+ Urine Output
          </Button>
          <Button
            variant="outline"
            onClick={() => setVitalDrawer({ dateStr: selectedDateStr })}
            className="justify-start bg-card text-foreground hover:bg-secondary"
          >
            <HeartPulse className="size-4" />+ BP / Wt / BM
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              setPdDrawer({
                dateStr: selectedDateStr,
                defaultModality: profile.pdMode === "APD" ? "APD" : "CAPD",
                allowModalitySwitch: true,
              })
            }
            className="justify-start bg-card text-foreground hover:bg-secondary"
          >
            <Plus className="size-4" />+ Extra PD Exchange
          </Button>
        </div>
      )}

      {/* View Mode Switcher: Sections vs Chronological Timeline */}
      <Tabs
        value={viewMode}
        onValueChange={(v) => setViewMode(v as "sections" | "timeline")}
        className="w-full"
      >
        <TabsList className="grid grid-cols-2 border border-border">
          <TabsTrigger value="sections" className="gap-1.5 text-xs font-bold">
            <LayoutGrid className="size-3.5" />
            Clinical Sections
          </TabsTrigger>
          <TabsTrigger value="timeline" className="gap-1.5 text-xs font-bold">
            <List className="size-3.5" />
            Time Order ({feedItems.length})
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {viewMode === "sections" ? (
        <div className="space-y-5">
          {/* Section 1: BP, Pulse (bpm), Weight & BM */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                  BP, Pulse (bpm) &amp; BM
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Systolic / Diastolic BP, heart rate (bpm), Bowel Movement (BM)
                  &amp; Dry/Wet Weight
                </p>
              </div>
              {summary.latestBowelMovement?.bowelMovement && (
                <Badge
                  variant={
                    summary.latestBowelMovement.bowelMovement ===
                      "Constipated" ||
                    summary.latestBowelMovement.bowelMovement === "None"
                      ? "warning"
                      : "outline"
                  }
                >
                  BM: {summary.latestBowelMovement.bowelMovement}
                </Badge>
              )}
            </div>

            {canEditLogs && (
              <Card>
                <CardContent className="space-y-3 p-3.5">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="quick-sys" className="text-[11px]">
                        Systolic BP
                      </Label>
                      <Input
                        id="quick-sys"
                        type="number"
                        inputMode="numeric"
                        placeholder="130"
                        value={quickSys}
                        onChange={(e) => setQuickSys(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="quick-dia" className="text-[11px]">
                        Diastolic BP
                      </Label>
                      <Input
                        id="quick-dia"
                        type="number"
                        inputMode="numeric"
                        placeholder="80"
                        value={quickDia}
                        onChange={(e) => setQuickDia(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="quick-bpm" className="text-[11px]">
                        Pulse (bpm)
                      </Label>
                      <Input
                        id="quick-bpm"
                        type="number"
                        inputMode="numeric"
                        placeholder="74"
                        value={quickBpm}
                        onChange={(e) => setQuickBpm(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-foreground">
                        Bowel Movement (BM)
                      </span>
                      <span className="text-muted-foreground">
                        Tracks PD drain clearance
                      </span>
                    </div>
                    <ToggleGroup
                      type="single"
                      value={quickBm ?? ""}
                      onValueChange={(v) =>
                        setQuickBm(v ? (v as BowelMovementStatus) : null)
                      }
                      className="grid grid-cols-4 gap-1.5"
                    >
                      {BOWEL_MOVEMENT_STATUSES.map((status) => (
                        <ToggleGroupItem
                          key={status}
                          value={status}
                          className={cn(
                            "w-full px-1.5 text-[11px]",
                            (status === "Constipated" || status === "None") &&
                              "data-[state=on]:border-amber-600 data-[state=on]:bg-amber-100 data-[state=on]:text-amber-950 dark:data-[state=on]:border-amber-700 dark:data-[state=on]:bg-amber-950/60 dark:data-[state=on]:text-amber-200"
                          )}
                        >
                          {status}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </div>

                  {quickVitalError && (
                    <Alert variant="destructive">
                      <AlertTriangle />
                      <AlertDescription>{quickVitalError}</AlertDescription>
                    </Alert>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      loading={quickSaving}
                      loadingText="Saving..."
                      onClick={handleQuickSaveBpBm}
                      className="flex-1"
                    >
                      Save BP &amp; BM
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setVitalDrawer({
                          dateStr: selectedDateStr,
                          focusWeight: true,
                        })
                      }
                    >
                      <Scale className="size-3.5" />+ Weight / Full
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            {vitalItems.length === 0 ? (
              <Card>
                <CardContent className="p-4 text-center text-xs text-muted-foreground">
                  No BP, weight, or BM readings logged for this date yet.
                </CardContent>
              </Card>
            ) : (
              vitalItems.map(renderFeedItem)
            )}
          </section>

          {/* Section 2: PD Fluid & Bag Measurement */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                  Fluid &amp; PD Bag Measurement
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Time, bag concentration (1.5%–4.25% / Ico), fill &amp; drain
                  volumes, oral intake &amp; urine
                </p>
              </div>
              {canEditLogs && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setPdDrawer({
                      dateStr: selectedDateStr,
                      defaultModality:
                        profile.pdMode === "APD" ? "APD" : "CAPD",
                      allowModalitySwitch: true,
                    })
                  }
                >
                  <Plus className="size-3.5" />+ PD Bag
                </Button>
              )}
            </div>

            <Card>
              <CardContent className="grid grid-cols-2 gap-2 p-3 text-xs sm:grid-cols-4">
                <div className="rounded-xl bg-secondary/60 px-2.5 py-2">
                  <div className="text-[10px] font-semibold uppercase text-muted-foreground">
                    PD Fill / Drain
                  </div>
                  <div className="font-bold text-foreground">
                    {pdVolumeTotals.fillMl} / {pdVolumeTotals.drainMl} ml
                  </div>
                </div>
                <div className="rounded-xl bg-secondary/60 px-2.5 py-2">
                  <div className="text-[10px] font-semibold uppercase text-muted-foreground">
                    Total PD UF
                  </div>
                  <div className="font-bold text-foreground">
                    {formatSignedNumber(summary.pdUfMl, " ml")}
                  </div>
                </div>
                <div className="rounded-xl bg-secondary/60 px-2.5 py-2">
                  <div className="text-[10px] font-semibold uppercase text-muted-foreground">
                    Oral In / Urine
                  </div>
                  <div className="font-bold text-foreground">
                    {summary.intakeMl} / {summary.urineMl} ml
                  </div>
                </div>
                <div className="rounded-xl bg-secondary/60 px-2.5 py-2">
                  <div className="text-[10px] font-semibold uppercase text-muted-foreground">
                    Net Fluid Bal
                  </div>
                  <div className="font-bold text-foreground">
                    {formatSignedNumber(summary.netFluidBalanceMl, " ml")}
                  </div>
                </div>
              </CardContent>
            </Card>

            {pdAndFluidItems.length === 0 ? (
              <Card>
                <CardContent className="p-4 text-center text-xs text-muted-foreground">
                  No PD bags, oral fluid, or urine logs recorded for this date
                  yet.
                </CardContent>
              </Card>
            ) : (
              pdAndFluidItems.map(renderFeedItem)
            )}
          </section>

          {/* Section 3: Medications */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                  Medications &amp; Doses
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  {summary.medTakenCount} of {summary.medTotalCount} taken today
                </p>
              </div>
              {summary.medSkippedCount > 0 && (
                <Badge variant="destructive">
                  {summary.medSkippedCount} skipped
                </Badge>
              )}
            </div>

            {medError && (
              <Alert variant="destructive">
                <AlertTriangle />
                <AlertDescription>{medError}</AlertDescription>
              </Alert>
            )}

            {medItems.length === 0 ? (
              <Card>
                <CardContent className="p-4 text-center text-xs text-muted-foreground">
                  No medication doses scheduled for this date.
                </CardContent>
              </Card>
            ) : (
              medItems.map(renderFeedItem)
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
              Daily Treatment Timeline
            </h2>
            {canEditLogs && (
              <span className="text-xs text-muted-foreground">
                Tap any time pill to adjust
              </span>
            )}
          </div>

          {feedItems.length === 0 && (
            <Card>
              <CardContent className="p-6 text-center text-sm text-muted-foreground">
                No scheduled items or logs for this date yet.
              </CardContent>
            </Card>
          )}

          {feedItems.map(renderFeedItem)}
        </div>
      )}

      {/* Drawers */}
      <TimeEditDrawer
        target={timeEditTarget}
        onClose={() => setTimeEditTarget(null)}
      />
      <PdLogDrawer
        request={pdDrawer}
        pdMode={profile.pdMode}
        actor={actor}
        onClose={() => setPdDrawer(null)}
      />
      <VitalLogDrawer
        request={vitalDrawer}
        actor={actor}
        onClose={() => setVitalDrawer(null)}
      />
      <FluidLogDrawer
        request={fluidDrawer}
        actor={actor}
        onClose={() => setFluidDrawer(null)}
      />
      <MedicationActionDrawer
        request={medDrawer}
        actor={actor}
        onClose={() => setMedDrawer(null)}
      />
    </div>
  );
}
