import type {
  AllDatabaseRecords,
  Medication,
  MedicationDoseTime,
  PatientProfile,
  VitalLog,
} from "./types";

export interface ClinicalFlag {
  severity: "critical" | "warning";
  title: string;
  detail: string;
}

export interface DaySummary {
  dateStr: string;
  intakeMl: number;
  urineMl: number;
  pdFillMl: number;
  pdDrainMl: number;
  pdUfMl: number;
  netFluidBalanceMl: number;
  pdCount: number;
  latestBp: VitalLog | null;
  latestDryWeight: VitalLog | null;
  latestAnyWeight: VitalLog | null;
  latestBowelMovement: VitalLog | null;
  weightDeltaKg: number | null;
  medTakenCount: number;
  medSkippedCount: number;
  medDelayedCount: number;
  medTotalCount: number;
  redFlags: ClinicalFlag[];
}

export interface DailyReportRow {
  dateStr: string;
  dateShort: string;
  bpAmLabel: string;
  bpPmLabel: string;
  systolicAvg: number | null;
  diastolicAvg: number | null;
  dryWeightKg: number | null;
  weightDeltaKg: number | null;
  bowelMovement: string;
  pdCount: number;
  pdSummary: string;
  pdUfMl: number;
  intakeMl: number;
  urineMl: number;
  netFluidMl: number;
  medTaken: number;
  medTotal: number;
  notes: string;
  flagLabels: string[];
}

export interface SkippedDoseDetail {
  dateStr: string;
  scheduledFor: string;
  skipReason: string;
  notes?: string;
}

export interface MedicationAdherenceRow {
  medicationId: string;
  name: string;
  dosage: string;
  category: string;
  scheduledCount: number;
  takenCount: number;
  skippedCount: number;
  delayedCount: number;
  adherencePct: number;
  skippedDetails: SkippedDoseDetail[];
}

export interface ReportSummary {
  startDateStr: string;
  endDateStr: string;
  daysCount: number;
  dailyRows: DailyReportRow[];
  chartPoints: {
    dateStr: string;
    dateLabel: string;
    systolicAvg: number | null;
    diastolicAvg: number | null;
    dryWeightKg: number | null;
    pdUfMl: number | null;
    targetDryWeightKg: number;
    bpTargetSys: number;
  }[];
  kpis: {
    avgSys: number | null;
    avgDia: number | null;
    minSys: number | null;
    maxSys: number | null;
    minDia: number | null;
    maxDia: number | null;
    bpReadingCount: number;
    avgDryWeightKg: number | null;
    latestDryWeightKg: number | null;
    avgWeightDeltaKg: number | null;
    avgDailyUfMl: number | null;
    totalUfMl: number;
    daysWithPd: number;
    avgIntakeMl: number;
    avgUrineMl: number;
    avgNetFluidMl: number;
    overallMedAdherencePct: number | null;
    totalScheduledDoses: number;
    totalTakenDoses: number;
    totalSkippedDoses: number;
  };
  medicationBreakdown: MedicationAdherenceRow[];
  alerts: ClinicalFlag[];
}

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseLocalDateStr(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function shiftDateStr(dateStr: string, deltaDays: number): string {
  const d = parseLocalDateStr(dateStr);
  d.setDate(d.getDate() + deltaDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getDateRangeStrings(
  startDateStr: string,
  endDateStr: string
): string[] {
  const result: string[] = [];
  if (startDateStr > endDateStr) return result;
  let cursor = startDateStr;
  let guard = 0;
  while (cursor <= endDateStr && guard < 366) {
    result.push(cursor);
    cursor = shiftDateStr(cursor, 1);
    guard += 1;
  }
  return result;
}

export function formatDateHeader(dateStr: string): string {
  const todayStr = getTodayDateStr();
  const yesterdayStr = shiftDateStr(todayStr, -1);
  const d = parseLocalDateStr(dateStr);
  const short = d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  if (dateStr === todayStr) return `Today, ${short}`;
  if (dateStr === yesterdayStr) return `Yesterday, ${short}`;
  const weekday = d.toLocaleDateString("en-US", { weekday: "short" });
  return `${weekday}, ${short}`;
}

export function formatDateShort(dateStr: string): string {
  const d = parseLocalDateStr(dateStr);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function isoToHHmm(iso: string | undefined): string {
  if (!iso) return "08:00";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "08:00";
  return `${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes()
  ).padStart(2, "0")}`;
}

export function getCurrentHHmm(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(
    now.getMinutes()
  ).padStart(2, "0")}`;
}

export function hhmmToDisplay(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(":").map(Number);
  const h = Number.isFinite(hRaw) ? hRaw : 0;
  const m = Number.isFinite(mRaw) ? mRaw : 0;
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${period}`;
}

export function formatTimePill(isoOrHHmm: string | undefined): string {
  if (!isoOrHHmm) return "--:--";
  if (/^\d{2}:\d{2}$/.test(isoOrHHmm)) {
    return hhmmToDisplay(isoOrHHmm);
  }
  return hhmmToDisplay(isoToHHmm(isoOrHHmm));
}

export function combineDateAndHHmm(dateStr: string, hhmm: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  const dt = new Date(
    y || 2026,
    (m || 1) - 1,
    d || 1,
    Number.isFinite(hh) ? hh : 0,
    Number.isFinite(mm) ? mm : 0,
    0,
    0
  );
  return dt.toISOString();
}

export function computeDwellMinutes(
  fillStartedIso: string,
  drainStartedIso: string
): number {
  const start = new Date(fillStartedIso).getTime();
  const end = new Date(drainStartedIso).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  let diffMins = Math.round((end - start) / 60000);
  if (diffMins < 0) {
    diffMins += 24 * 60;
  }
  return Math.max(0, diffMins);
}

export function formatDurationMinutes(totalMins: number): string {
  if (totalMins <= 0) return "0m";
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function calculatePdUf(drainMl: number, fillMl: number): number {
  return Math.round(drainMl - fillMl);
}

export function formatSignedNumber(val: number, suffix = ""): string {
  const prefix = val > 0 ? "+" : "";
  return `${prefix}${val}${suffix}`;
}

export function calculateDaySummary(
  dateStr: string,
  records: Pick<
    AllDatabaseRecords,
    | "pdLogs"
    | "vitalLogs"
    | "fluidLogs"
    | "medications"
    | "medicationDoseTimes"
    | "medicationLogs"
  >,
  profile: PatientProfile
): DaySummary {
  const dayPd = records.pdLogs.filter(
    (l) => !l.deletedAt && l.dateStr === dateStr
  );
  const dayVitals = records.vitalLogs
    .filter((l) => !l.deletedAt && l.dateStr === dateStr)
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  const dayFluids = records.fluidLogs.filter(
    (l) => !l.deletedAt && l.dateStr === dateStr
  );
  const dayMedLogs = records.medicationLogs.filter(
    (l) => !l.deletedAt && l.dateStr === dateStr
  );

  const intakeMl = dayFluids
    .filter((f) => f.direction === "INTAKE")
    .reduce((acc, f) => acc + f.volumeMl, 0);
  const urineMl = dayFluids
    .filter((f) => f.direction === "URINE_OUTPUT")
    .reduce((acc, f) => acc + f.volumeMl, 0);

  const pdFillMl = dayPd.reduce((acc, p) => acc + p.fillVolumeMl, 0);
  const pdDrainMl = dayPd.reduce((acc, p) => acc + p.drainVolumeMl, 0);
  const pdUfMl = dayPd.reduce((acc, p) => acc + p.ultrafiltrationMl, 0);
  const netFluidBalanceMl = intakeMl - (pdUfMl + urineMl);

  const bpReadings = dayVitals.filter(
    (v) => v.systolic !== undefined && v.diastolic !== undefined
  );
  const latestBp = bpReadings.length
    ? bpReadings[bpReadings.length - 1]
    : null;

  const dryWeights = dayVitals.filter(
    (v) => v.weightKg !== undefined && v.abdomenState === "EMPTY_DRY"
  );
  const anyWeights = dayVitals.filter((v) => v.weightKg !== undefined);
  const latestDryWeight = dryWeights.length
    ? dryWeights[dryWeights.length - 1]
    : null;
  const latestAnyWeight = anyWeights.length
    ? anyWeights[anyWeights.length - 1]
    : null;
  const bmReadings = dayVitals.filter((v) => v.bowelMovement !== undefined);
  const latestBowelMovement = bmReadings.length
    ? bmReadings[bmReadings.length - 1]
    : null;

  const weightDeltaKg =
    latestDryWeight?.weightKg !== undefined
      ? Number(
          (latestDryWeight.weightKg - profile.targetDryWeightKg).toFixed(1)
        )
      : null;

  const activeMedIds = new Set(
    records.medications
      .filter((m) => !m.deletedAt && m.isActive)
      .map((m) => m.id)
  );
  const activeDoseTimes = records.medicationDoseTimes.filter(
    (dt) => !dt.deletedAt && activeMedIds.has(dt.medicationId)
  );

  const doseKeySet = new Set<string>(activeDoseTimes.map((dt) => dt.id));
  dayMedLogs.forEach((ml) => doseKeySet.add(ml.doseTimeId));

  let medTakenCount = 0;
  let medSkippedCount = 0;
  let medDelayedCount = 0;

  for (const log of dayMedLogs) {
    if (log.status === "TAKEN") medTakenCount += 1;
    else if (log.status === "SKIPPED") medSkippedCount += 1;
    else if (log.status === "DELAYED") medDelayedCount += 1;
  }

  const redFlags: ClinicalFlag[] = [];

  for (const pd of dayPd) {
    if (
      pd.effluentClarity === "Cloudy" ||
      pd.effluentClarity === "Blood-tinged"
    ) {
      redFlags.push({
        severity: "critical",
        title: `Abnormal Effluent: ${pd.effluentClarity}`,
        detail:
          pd.effluentClarity === "Cloudy"
            ? "Cloudy PD drain can be a sign of peritonitis. Contact your PD nurse or nephrologist promptly."
            : "Blood-tinged drain logged. Monitor closely and inform your PD clinic.",
      });
    } else if (pd.effluentClarity === "Fibrin") {
      redFlags.push({
        severity: "warning",
        title: "Fibrin Noted in Effluent",
        detail:
          "Fibrin strands logged in PD drain. Follow your clinic's heparin/flush guidance if advised.",
      });
    }

    if (pd.exitSiteStatus !== "Normal") {
      redFlags.push({
        severity: pd.exitSiteStatus === "Discharge" ? "critical" : "warning",
        title: `Exit Site Flag: ${pd.exitSiteStatus}`,
        detail:
          "Catheter exit-site issue noted. Clean as instructed and report to your PD nurse.",
      });
    }
  }

  for (const bp of bpReadings) {
    const sys = bp.systolic ?? 0;
    const dia = bp.diastolic ?? 0;
    if (sys >= 160 || dia >= 100) {
      redFlags.push({
        severity: "critical",
        title: `Severe High BP (${sys}/${dia} mmHg)`,
        detail: `Recorded at ${formatTimePill(bp.recordedAt)} (${bp.contextTag}). Check fluid status and seek medical advice if symptomatic.`,
      });
    } else if (sys > 0 && sys <= 90) {
      redFlags.push({
        severity: "critical",
        title: `Low BP Alert (${sys}/${dia} mmHg)`,
        detail: `Recorded at ${formatTimePill(bp.recordedAt)} (${bp.contextTag}). Check for dizziness before taking BP medications.`,
      });
    }
  }

  if (dayPd.length > 0 && pdUfMl < 0) {
    redFlags.push({
      severity: "warning",
      title: `Negative Daily PD UF (${pdUfMl} ml)`,
      detail:
        "More fluid was absorbed than drained today. Watch dry weight and consult your PD team if persistent.",
    });
  }

  if (
    profile.dailyFluidLimitMl > 0 &&
    intakeMl > profile.dailyFluidLimitMl
  ) {
    redFlags.push({
      severity: "warning",
      title: `Oral Fluid Over Daily Limit (${intakeMl} / ${profile.dailyFluidLimitMl} ml)`,
      detail: `Exceeded daily intake limit by ${intakeMl - profile.dailyFluidLimitMl} ml.`,
    });
  }

  if (
    latestBowelMovement?.bowelMovement === "Constipated" ||
    latestBowelMovement?.bowelMovement === "None"
  ) {
    redFlags.push({
      severity: "warning",
      title: `Bowel Movement Flag (${latestBowelMovement.bowelMovement})`,
      detail:
        "Constipation can impair PD catheter drainage. Inform your PD nurse if drain slows or constipation persists.",
    });
  }

  return {
    dateStr,
    intakeMl,
    urineMl,
    pdFillMl,
    pdDrainMl,
    pdUfMl,
    netFluidBalanceMl,
    pdCount: dayPd.length,
    latestBp,
    latestDryWeight,
    latestAnyWeight,
    latestBowelMovement,
    weightDeltaKg,
    medTakenCount,
    medSkippedCount,
    medDelayedCount,
    medTotalCount: doseKeySet.size,
    redFlags,
  };
}

export function buildReportSummary(
  startDateStr: string,
  endDateStr: string,
  records: AllDatabaseRecords,
  profile: PatientProfile
): ReportSummary {
  const dates = getDateRangeStrings(startDateStr, endDateStr);
  const dailyRows: DailyReportRow[] = [];
  const chartPoints: ReportSummary["chartPoints"] = [];

  const allBpReadings: VitalLog[] = [];
  const dryWeights: number[] = [];
  const dailyUfs: number[] = [];
  let totalIntake = 0;
  let totalUrine = 0;
  let totalNetFluid = 0;

  const alerts: ClinicalFlag[] = [];
  const abnormalEffluentDates: string[] = [];
  const exitSiteDates: string[] = [];
  const negativeUfDates: string[] = [];
  const severeHighBpEvents: string[] = [];
  const lowBpEvents: string[] = [];

  for (const dateStr of dates) {
    const dayPd = records.pdLogs
      .filter((l) => !l.deletedAt && l.dateStr === dateStr)
      .sort((a, b) => a.fillStartedAt.localeCompare(b.fillStartedAt));
    const dayVitals = records.vitalLogs
      .filter((l) => !l.deletedAt && l.dateStr === dateStr)
      .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
    const daySummary = calculateDaySummary(dateStr, records, profile);

    const bpList = dayVitals.filter(
      (v) => v.systolic !== undefined && v.diastolic !== undefined
    );
    allBpReadings.push(...bpList);

    const amBp = bpList.find((v) => {
      const hour = new Date(v.recordedAt).getHours();
      return v.contextTag === "Morning" || hour < 14;
    });
    const pmBp = [...bpList].reverse().find((v) => {
      const hour = new Date(v.recordedAt).getHours();
      return v.contextTag === "Evening" || hour >= 14;
    });

    const systolicAvg = bpList.length
      ? Math.round(
          bpList.reduce((acc, v) => acc + (v.systolic ?? 0), 0) / bpList.length
        )
      : null;
    const diastolicAvg = bpList.length
      ? Math.round(
          bpList.reduce((acc, v) => acc + (v.diastolic ?? 0), 0) / bpList.length
        )
      : null;

    const dryWeightKg = daySummary.latestDryWeight?.weightKg ?? null;
    if (dryWeightKg !== null) {
      dryWeights.push(dryWeightKg);
    }

    if (dayPd.length > 0) {
      dailyUfs.push(daySummary.pdUfMl);
    }

    totalIntake += daySummary.intakeMl;
    totalUrine += daySummary.urineMl;
    totalNetFluid += daySummary.netFluidBalanceMl;

    const flagLabels: string[] = [];
    for (const pd of dayPd) {
      if (pd.effluentClarity !== "Clear") {
        abnormalEffluentDates.push(
          `${formatDateShort(dateStr)} (${pd.effluentClarity})`
        );
        flagLabels.push(`Effluent: ${pd.effluentClarity}`);
      }
      if (pd.exitSiteStatus !== "Normal") {
        exitSiteDates.push(
          `${formatDateShort(dateStr)} (${pd.exitSiteStatus})`
        );
        flagLabels.push(`Exit: ${pd.exitSiteStatus}`);
      }
    }

    for (const bp of bpList) {
      const s = bp.systolic ?? 0;
      const d = bp.diastolic ?? 0;
      if (s >= 160 || d >= 100) {
        severeHighBpEvents.push(`${formatDateShort(dateStr)} (${s}/${d})`);
        flagLabels.push(`High BP ${s}/${d}`);
      } else if (s > 0 && s <= 90) {
        lowBpEvents.push(`${formatDateShort(dateStr)} (${s}/${d})`);
        flagLabels.push(`Low BP ${s}/${d}`);
      }
    }

    if (dayPd.length > 0 && daySummary.pdUfMl < 0) {
      negativeUfDates.push(
        `${formatDateShort(dateStr)} (${daySummary.pdUfMl} ml)`
      );
      flagLabels.push(`Neg UF ${daySummary.pdUfMl}ml`);
    }

    const noteParts = [
      ...dayVitals.map((v) => v.notes).filter(Boolean),
      ...dayPd.map((p) => p.notes).filter(Boolean),
    ] as string[];

    const pdSummary =
      dayPd.length === 0
        ? "-"
        : `${dayPd.length}x (${formatSignedNumber(daySummary.pdUfMl, " ml")})`;

    dailyRows.push({
      dateStr,
      dateShort: formatDateShort(dateStr),
      bpAmLabel: amBp ? `${amBp.systolic}/${amBp.diastolic}` : "-",
      bpPmLabel:
        pmBp && pmBp.id !== amBp?.id
          ? `${pmBp.systolic}/${pmBp.diastolic}`
          : "-",
      systolicAvg,
      diastolicAvg,
      dryWeightKg,
      weightDeltaKg: daySummary.weightDeltaKg,
      bowelMovement: daySummary.latestBowelMovement?.bowelMovement ?? "-",
      pdCount: dayPd.length,
      pdSummary,
      pdUfMl: daySummary.pdUfMl,
      intakeMl: daySummary.intakeMl,
      urineMl: daySummary.urineMl,
      netFluidMl: daySummary.netFluidBalanceMl,
      medTaken: daySummary.medTakenCount,
      medTotal: daySummary.medTotalCount,
      notes: noteParts.join("; "),
      flagLabels: Array.from(new Set(flagLabels)),
    });

    chartPoints.push({
      dateStr,
      dateLabel: formatDateShort(dateStr),
      systolicAvg,
      diastolicAvg,
      dryWeightKg,
      pdUfMl: dayPd.length > 0 ? daySummary.pdUfMl : null,
      targetDryWeightKg: profile.targetDryWeightKg,
      bpTargetSys: profile.bpTargetSys,
    });
  }

  const medMap = new Map<string, Medication>();
  records.medications
    .filter((m) => !m.deletedAt)
    .forEach((m) => medMap.set(m.id, m));

  const doseTimesByMed = new Map<string, MedicationDoseTime[]>();
  records.medicationDoseTimes
    .filter((dt) => !dt.deletedAt)
    .forEach((dt) => {
      const arr = doseTimesByMed.get(dt.medicationId) ?? [];
      arr.push(dt);
      doseTimesByMed.set(dt.medicationId, arr);
    });

  const logsInRange = records.medicationLogs.filter(
    (l) => !l.deletedAt && l.dateStr >= startDateStr && l.dateStr <= endDateStr
  );

  const relevantMedIds = new Set<string>();
  records.medications.forEach((m) => {
    if (!m.deletedAt && m.isActive) relevantMedIds.add(m.id);
  });
  logsInRange.forEach((l) => relevantMedIds.add(l.medicationId));

  const medicationBreakdown: MedicationAdherenceRow[] = [];
  let totalScheduledDoses = 0;
  let totalTakenDoses = 0;
  let totalSkippedDoses = 0;

  for (const medId of relevantMedIds) {
    const med = medMap.get(medId);
    if (!med) continue;
    const medDoseTimes = doseTimesByMed.get(medId) ?? [];
    const medLogs = logsInRange.filter((l) => l.medicationId === medId);

    const scheduledCount = med.isActive
      ? medDoseTimes.length * dates.length
      : medLogs.length;

    const takenCount = medLogs.filter((l) => l.status === "TAKEN").length;
    const skippedLogs = medLogs.filter((l) => l.status === "SKIPPED");
    const delayedCount = medLogs.filter((l) => l.status === "DELAYED").length;

    const denominator = Math.max(scheduledCount, medLogs.length);
    const adherencePct =
      denominator > 0 ? Math.round((takenCount / denominator) * 100) : 100;

    totalScheduledDoses += denominator;
    totalTakenDoses += takenCount;
    totalSkippedDoses += skippedLogs.length;

    const skippedDetails: SkippedDoseDetail[] = skippedLogs
      .sort((a, b) => a.dateStr.localeCompare(b.dateStr))
      .map((l) => ({
        dateStr: l.dateStr,
        scheduledFor: l.scheduledFor,
        skipReason: l.skipReason ?? "Unspecified",
        notes: l.notes,
      }));

    if (med.category === "BP" && skippedLogs.length > 0) {
      const reasons = Array.from(
        new Set(skippedLogs.map((s) => s.skipReason ?? "Unspecified"))
      ).join(", ");
      alerts.push({
        severity: skippedLogs.length >= 2 ? "critical" : "warning",
        title: `Skipped BP Medication: ${med.name} (${skippedLogs.length}x)`,
        detail: `Logged skip reason(s): ${reasons}`,
      });
    }

    medicationBreakdown.push({
      medicationId: medId,
      name: med.name,
      dosage: med.dosage,
      category: med.category,
      scheduledCount: denominator,
      takenCount,
      skippedCount: skippedLogs.length,
      delayedCount,
      adherencePct,
      skippedDetails,
    });
  }

  if (abnormalEffluentDates.length > 0) {
    alerts.unshift({
      severity: "critical",
      title: `Abnormal Effluent Logged (${abnormalEffluentDates.length}x)`,
      detail: `Dates: ${abnormalEffluentDates.join(", ")}`,
    });
  }
  if (exitSiteDates.length > 0) {
    alerts.push({
      severity: "warning",
      title: `Exit-Site Flags (${exitSiteDates.length}x)`,
      detail: `Dates: ${exitSiteDates.join(", ")}`,
    });
  }
  if (negativeUfDates.length > 0) {
    alerts.push({
      severity: "warning",
      title: `Negative Daily PD UF (${negativeUfDates.length} day${negativeUfDates.length > 1 ? "s" : ""})`,
      detail: `Dates: ${negativeUfDates.join(", ")}`,
    });
  }
  if (severeHighBpEvents.length > 0) {
    alerts.push({
      severity: "critical",
      title: `High BP Spikes >= 160/100 (${severeHighBpEvents.length}x)`,
      detail: `Readings: ${severeHighBpEvents.join(", ")}`,
    });
  }
  if (lowBpEvents.length > 0) {
    alerts.push({
      severity: "critical",
      title: `Low BP Readings <= 90 mmHg (${lowBpEvents.length}x)`,
      detail: `Readings: ${lowBpEvents.join(", ")}`,
    });
  }

  const sysValues = allBpReadings
    .map((b) => b.systolic)
    .filter((v): v is number => v !== undefined);
  const diaValues = allBpReadings
    .map((b) => b.diastolic)
    .filter((v): v is number => v !== undefined);

  const avgSys = sysValues.length
    ? Math.round(sysValues.reduce((a, b) => a + b, 0) / sysValues.length)
    : null;
  const avgDia = diaValues.length
    ? Math.round(diaValues.reduce((a, b) => a + b, 0) / diaValues.length)
    : null;

  const avgDryWeightKg = dryWeights.length
    ? Number(
        (dryWeights.reduce((a, b) => a + b, 0) / dryWeights.length).toFixed(1)
      )
    : null;
  const latestDryWeightKg = dryWeights.length
    ? dryWeights[dryWeights.length - 1]
    : null;
  const avgWeightDeltaKg =
    avgDryWeightKg !== null
      ? Number((avgDryWeightKg - profile.targetDryWeightKg).toFixed(1))
      : null;

  const totalUfMl = dailyUfs.reduce((a, b) => a + b, 0);
  const avgDailyUfMl = dailyUfs.length
    ? Math.round(totalUfMl / dailyUfs.length)
    : null;

  const daysDivisor = Math.max(1, dates.length);
  const overallMedAdherencePct =
    totalScheduledDoses > 0
      ? Math.round((totalTakenDoses / totalScheduledDoses) * 100)
      : null;

  return {
    startDateStr,
    endDateStr,
    daysCount: dates.length,
    dailyRows,
    chartPoints,
    kpis: {
      avgSys,
      avgDia,
      minSys: sysValues.length ? Math.min(...sysValues) : null,
      maxSys: sysValues.length ? Math.max(...sysValues) : null,
      minDia: diaValues.length ? Math.min(...diaValues) : null,
      maxDia: diaValues.length ? Math.max(...diaValues) : null,
      bpReadingCount: allBpReadings.length,
      avgDryWeightKg,
      latestDryWeightKg,
      avgWeightDeltaKg,
      avgDailyUfMl,
      totalUfMl,
      daysWithPd: dailyUfs.length,
      avgIntakeMl: Math.round(totalIntake / daysDivisor),
      avgUrineMl: Math.round(totalUrine / daysDivisor),
      avgNetFluidMl: Math.round(totalNetFluid / daysDivisor),
      overallMedAdherencePct,
      totalScheduledDoses,
      totalTakenDoses,
      totalSkippedDoses,
    },
    medicationBreakdown,
    alerts,
  };
}
