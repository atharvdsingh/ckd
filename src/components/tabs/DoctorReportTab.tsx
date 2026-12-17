"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  HeartPulse,
  Pill,
  Scale,
  Share2,
} from "lucide-react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  buildReportSummary,
  formatSignedNumber,
  getTodayDateStr,
  hhmmToDisplay,
  shiftDateStr,
} from "@/lib/clinical";
import { exportDoctorCsv } from "@/lib/csv-export";
import { formatAppError } from "@/lib/errors";
import { triggerHaptic } from "@/lib/native";
import { exportAndShareDoctorPdf } from "@/lib/pdf-export";
import type { AllDatabaseRecords, PatientProfile } from "@/lib/types";

type PresetRange = "7d" | "14d" | "30d" | "custom";

const BP_CHART_CONFIG: ChartConfig = {
  systolicAvg: { label: "Systolic", color: "var(--chart-4)" },
  diastolicAvg: { label: "Diastolic", color: "var(--chart-1)" },
};

const WEIGHT_UF_CHART_CONFIG: ChartConfig = {
  dryWeightKg: { label: "Dry Wt (kg)", color: "var(--chart-1)" },
  pdUfMl: { label: "PD UF (ml)", color: "var(--chart-2)" },
};

export function DoctorReportTab({
  profile,
  records,
}: {
  profile: PatientProfile;
  records: AllDatabaseRecords;
}) {
  const todayStr = getTodayDateStr();
  const [preset, setPreset] = useState<PresetRange>("7d");
  const [customStart, setCustomStart] = useState(() => shiftDateStr(todayStr, -6));
  const [customEnd, setCustomEnd] = useState(todayStr);
  const [exportAction, setExportAction] = useState<"pdf" | "csv" | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const exporting = exportAction !== null;

  const { startDateStr, endDateStr } = useMemo(() => {
    if (preset === "7d") {
      return { startDateStr: shiftDateStr(todayStr, -6), endDateStr: todayStr };
    }
    if (preset === "14d") {
      return {
        startDateStr: shiftDateStr(todayStr, -13),
        endDateStr: todayStr,
      };
    }
    if (preset === "30d") {
      return {
        startDateStr: shiftDateStr(todayStr, -29),
        endDateStr: todayStr,
      };
    }
    return {
      startDateStr: customStart <= customEnd ? customStart : customEnd,
      endDateStr: customEnd >= customStart ? customEnd : customStart,
    };
  }, [preset, todayStr, customStart, customEnd]);

  const report = useMemo(
    () => buildReportSummary(startDateStr, endDateStr, records, profile),
    [startDateStr, endDateStr, records, profile]
  );

  async function handleExportPdf() {
    setExportAction("pdf");
    setExportMsg(null);
    setExportError(null);
    try {
      const res = await exportAndShareDoctorPdf(profile, report);
      await triggerHaptic("success");
      setExportMsg(
        res.mode === "native_share"
          ? `Report ready to share: ${res.fileName}`
          : `Downloaded ${res.fileName}`
      );
    } catch (err) {
      setExportError(formatAppError(err, "Could not generate PDF report."));
    } finally {
      setExportAction(null);
    }
  }

  async function handleExportCsv() {
    setExportAction("csv");
    setExportMsg(null);
    setExportError(null);
    try {
      const res = await exportDoctorCsv(profile, report);
      await triggerHaptic("success");
      setExportMsg(
        res.mode === "native_share"
          ? `CSV ready to share: ${res.fileName}`
          : `Downloaded ${res.fileName}`
      );
    } catch (err) {
      setExportError(formatAppError(err, "Could not export CSV ledger."));
    } finally {
      setExportAction(null);
    }
  }

  const { kpis } = report;

  return (
    <div className="space-y-4 pb-6">
      {/* Primary Export CTA */}
      <Card className="border-teal-200/80 bg-gradient-to-br from-teal-50/90 via-card to-cyan-50/70 shadow-sm dark:border-teal-900/70 dark:from-teal-950/40 dark:via-card dark:to-cyan-950/30">
        <CardContent className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-foreground">
                Nephrology Visit Summary
              </h2>
              <p className="text-xs text-muted-foreground">
                Export multi-page A4 PDF or spreadsheet CSV for physician
                review.
              </p>
            </div>
            <Badge variant="default">{report.daysCount} Days</Badge>
          </div>
          <div className="flex flex-col gap-2">
            <Button
              size="lg"
              disabled={exporting}
              loading={exportAction === "pdf"}
              loadingText="Generating PDF..."
              onClick={handleExportPdf}
              className="w-full shadow-sm"
            >
              <Share2 className="size-4" />
              Export &amp; Share PDF for Doctor
            </Button>
            <Button
              variant="outline"
              disabled={exporting}
              loading={exportAction === "csv"}
              loadingText="Exporting CSV..."
              onClick={handleExportCsv}
              className="w-full"
            >
              <Download className="size-4" />
              Export CSV Ledger
            </Button>
          </div>
          {exportMsg && (
            <Alert variant="success">
              <CheckCircle2 />
              <AlertDescription className="font-semibold">
                {exportMsg}
              </AlertDescription>
            </Alert>
          )}
          {exportError && (
            <Alert variant="destructive">
              <AlertTriangle />
              <AlertTitle>Export Failed</AlertTitle>
              <AlertDescription>{exportError}</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Date Range Selector */}
      <Card>
        <CardContent className="space-y-3 p-3.5">
          <ToggleGroup
            type="single"
            value={preset}
            onValueChange={(v) => {
              if (v) setPreset(v as PresetRange);
            }}
            className="grid grid-cols-4 gap-1.5"
          >
            {(
              [
                { id: "7d", label: "7 Days" },
                { id: "14d", label: "14 Days" },
                { id: "30d", label: "30 Days" },
                { id: "custom", label: "Custom" },
              ] as const
            ).map((opt) => (
              <ToggleGroupItem
                key={opt.id}
                value={opt.id}
                className="w-full font-bold"
              >
                {opt.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          {preset === "custom" && (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label htmlFor="rep-start" className="text-xs">
                  Start Date
                </Label>
                <Input
                  id="rep-start"
                  type="date"
                  value={customStart}
                  max={todayStr}
                  onChange={(e) => setCustomStart(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rep-end" className="text-xs">
                  End Date
                </Label>
                <Input
                  id="rep-end"
                  type="date"
                  value={customEnd}
                  max={todayStr}
                  onChange={(e) => setCustomEnd(e.target.value)}
                />
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Clinical Highlights & Auto-Alerts Card */}
      <Card>
        <CardHeader>
          <CardTitle>Clinical Highlights &amp; Auto-Alerts</CardTitle>
          <CardDescription>
            {startDateStr} to {endDateStr} • {profile.fullName} (
            {profile.pdMode})
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-rose-200/80 bg-rose-50/60 p-3 dark:border-rose-900/60 dark:bg-rose-950/25">
              <div className="text-[11px] font-semibold text-rose-800 dark:text-rose-300">
                Avg Blood Pressure
              </div>
              <div className="mt-0.5 text-lg font-extrabold text-foreground">
                {kpis.avgSys !== null
                  ? `${kpis.avgSys}/${kpis.avgDia}`
                  : "--/--"}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {kpis.minSys !== null
                  ? `Range ${kpis.minSys}-${kpis.maxSys} / ${kpis.minDia}-${kpis.maxDia}`
                  : "No readings"}
              </div>
            </div>

            <div className="rounded-xl border border-teal-200/80 bg-teal-50/60 p-3 dark:border-teal-900/60 dark:bg-teal-950/25">
              <div className="text-[11px] font-semibold text-teal-800 dark:text-teal-300">
                Avg Dry Weight
              </div>
              <div className="mt-0.5 text-lg font-extrabold text-foreground">
                {kpis.avgDryWeightKg !== null
                  ? `${kpis.avgDryWeightKg.toFixed(1)} kg`
                  : "-- kg"}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Target {profile.targetDryWeightKg.toFixed(1)} kg
                {kpis.avgWeightDeltaKg !== null &&
                  ` (${formatSignedNumber(kpis.avgWeightDeltaKg, " kg")})`}
              </div>
            </div>

            <div className="rounded-xl border border-sky-200/80 bg-sky-50/60 p-3 dark:border-sky-900/60 dark:bg-sky-950/25">
              <div className="text-[11px] font-semibold text-sky-800 dark:text-sky-300">
                Avg Daily PD UF
              </div>
              <div className="mt-0.5 text-lg font-extrabold text-foreground">
                {kpis.avgDailyUfMl !== null
                  ? formatSignedNumber(kpis.avgDailyUfMl, " ml")
                  : "-- ml"}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Net Fluid Avg: {formatSignedNumber(kpis.avgNetFluidMl, " ml/d")}
              </div>
            </div>

            <div className="rounded-xl border border-violet-200/80 bg-violet-50/60 p-3 dark:border-violet-900/60 dark:bg-violet-950/25">
              <div className="text-[11px] font-semibold text-violet-800 dark:text-violet-300">
                Med Adherence
              </div>
              <div className="mt-0.5 text-lg font-extrabold text-foreground">
                {kpis.overallMedAdherencePct !== null
                  ? `${kpis.overallMedAdherencePct}%`
                  : "--%"}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {kpis.totalTakenDoses}/{kpis.totalScheduledDoses} taken •{" "}
                {kpis.totalSkippedDoses} skipped
              </div>
            </div>
          </div>

          {report.alerts.length > 0 ? (
            <Alert variant="destructive">
              <AlertTriangle />
              <AlertTitle>
                Flagged Clinical Events ({report.alerts.length})
              </AlertTitle>
              <AlertDescription className="space-y-1 pt-1">
                {report.alerts.map((alert, i) => (
                  <div key={i}>
                    <span className="font-bold">{alert.title}:</span>{" "}
                    {alert.detail}
                  </div>
                ))}
              </AlertDescription>
            </Alert>
          ) : (
            <Alert variant="success">
              <CheckCircle2 />
              <AlertDescription className="font-medium">
                No cloudy effluent, negative UF days, or severe BP spikes flagged
                in this range.
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Chart 1: Systolic & Diastolic BP Trend */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HeartPulse className="size-5 text-foreground" />
            Blood Pressure Trend (mmHg)
          </CardTitle>
          <CardDescription>
            Daily average Systolic &amp; Diastolic vs target (
            {profile.bpTargetSys}/{profile.bpTargetDia})
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ChartContainer config={BP_CHART_CONFIG} className="h-[220px]">
            <LineChart
              data={report.chartPoints}
              margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis
                dataKey="dateLabel"
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              />
              <YAxis
                domain={[50, 190]}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              />
              <ChartTooltip
                content={<ChartTooltipContent unitSuffix=" mmHg" />}
              />
              <ReferenceLine
                y={profile.bpTargetSys}
                stroke="var(--chart-4)"
                strokeDasharray="4 4"
                strokeOpacity={0.5}
              />
              <Line
                type="monotone"
                dataKey="systolicAvg"
                name="Systolic"
                stroke="var(--chart-4)"
                strokeWidth={2.5}
                dot={{ r: 3 }}
                connectNulls
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="diastolicAvg"
                name="Diastolic"
                stroke="var(--chart-1)"
                strokeWidth={2.5}
                dot={{ r: 3 }}
                connectNulls
                isAnimationActive={false}
              />
            </LineChart>
          </ChartContainer>
        </CardContent>
      </Card>

      {/* Chart 2: Dry Weight & Daily PD UF Comparison */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Scale className="size-5 text-primary" />
            Dry Weight (kg) &amp; Daily Total UF (ml)
          </CardTitle>
          <CardDescription>
            Compare Empty-Abdomen Weight against Target (
            {profile.targetDryWeightKg.toFixed(1)} kg) &amp; PD fluid removal
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ChartContainer config={WEIGHT_UF_CHART_CONFIG} className="h-[220px]">
            <ComposedChart
              data={report.chartPoints}
              margin={{ top: 8, right: 0, left: -14, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis
                dataKey="dateLabel"
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              />
              <YAxis
                yAxisId="wt"
                domain={["dataMin - 1.5", "dataMax + 1.5"]}
                tick={{ fontSize: 11, fill: "var(--chart-1)" }}
              />
              <YAxis
                yAxisId="uf"
                orientation="right"
                tick={{ fontSize: 11, fill: "var(--chart-2)" }}
              />
              <ChartTooltip content={<ChartTooltipContent />} />
              <ReferenceLine
                yAxisId="wt"
                y={profile.targetDryWeightKg}
                stroke="var(--muted-foreground)"
                strokeDasharray="4 4"
                strokeOpacity={0.55}
              />
              <Bar
                yAxisId="uf"
                dataKey="pdUfMl"
                name="PD UF (ml)"
                fill="var(--chart-2)"
                fillOpacity={0.35}
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
              <Line
                yAxisId="wt"
                type="monotone"
                dataKey="dryWeightKg"
                name="Dry Wt (kg)"
                stroke="var(--chart-1)"
                strokeWidth={2.5}
                dot={{ r: 3 }}
                connectNulls
                isAnimationActive={false}
              />
            </ComposedChart>
          </ChartContainer>
        </CardContent>
      </Card>

      {/* Medication Adherence & Skipped Doses Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Pill className="size-5 text-foreground" />
            Medication Adherence &amp; Skipped Doses
          </CardTitle>
          <CardDescription>
            Shows taken percentages and exact reasons for skipped doses.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {report.medicationBreakdown.length === 0 && (
            <div className="text-xs text-muted-foreground">
              No medications configured for this period.
            </div>
          )}

          {report.medicationBreakdown.map((med) => (
            <div
              key={med.medicationId}
              className="space-y-1.5 rounded-xl border border-border bg-secondary/35 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-bold text-foreground">
                    {med.name}
                  </span>{" "}
                  <span className="text-xs text-muted-foreground">
                    {med.dosage}
                  </span>
                </div>
                <Badge
                  variant={
                    med.adherencePct >= 90
                      ? "success"
                      : med.adherencePct >= 75
                        ? "warning"
                        : "destructive"
                  }
                >
                  {med.adherencePct}% ({med.takenCount}/{med.scheduledCount})
                </Badge>
              </div>

              <Progress
                value={med.adherencePct}
                indicatorClassName={
                  med.adherencePct >= 90
                    ? "bg-emerald-600 dark:bg-emerald-500"
                    : med.adherencePct >= 75
                      ? "bg-amber-500"
                      : "bg-rose-600"
                }
              />

              {med.skippedDetails.length > 0 && (
                <Alert variant="destructive" className="py-2.5">
                  <AlertTriangle />
                  <AlertDescription className="space-y-1">
                    {med.skippedDetails.map((s, idx) => (
                      <div key={idx}>
                        <span className="font-semibold">
                          Skipped {s.dateStr} ({hhmmToDisplay(s.scheduledFor)}):
                        </span>{" "}
                        {s.skipReason}
                        {s.notes ? ` — ${s.notes}` : ""}
                      </div>
                    ))}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Daily Clinical Ledger Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="size-5 text-primary" />
            Daily Clinical Ledger
          </CardTitle>
          <CardDescription>
            Scroll horizontally to view all daily vitals, PD UF, and fluid
            totals.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table className="min-w-[680px]">
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>BP (AM/PM)</TableHead>
                <TableHead>Dry Wt</TableHead>
                <TableHead>BM</TableHead>
                <TableHead>PD &amp; UF</TableHead>
                <TableHead>In / Urine</TableHead>
                <TableHead>Net Fluid</TableHead>
                <TableHead>Meds</TableHead>
                <TableHead>Notes / Flags</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...report.dailyRows].reverse().map((row) => (
                <TableRow key={row.dateStr}>
                  <TableCell className="font-semibold whitespace-nowrap">
                    {row.dateShort}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {row.bpAmLabel}
                    {row.bpPmLabel !== "-" ? ` / ${row.bpPmLabel}` : ""}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {row.dryWeightKg !== null
                      ? `${row.dryWeightKg.toFixed(1)} kg`
                      : "-"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {row.bowelMovement}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {row.pdSummary}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {row.intakeMl} / {row.urineMl} ml
                  </TableCell>
                  <TableCell className="font-semibold whitespace-nowrap">
                    {formatSignedNumber(row.netFluidMl, " ml")}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {row.medTaken}/{row.medTotal}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {[...row.flagLabels, row.notes]
                      .filter(Boolean)
                      .join(" • ") || "-"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
