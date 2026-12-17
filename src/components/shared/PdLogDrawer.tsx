"use client";

import { useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Droplets, Trash2 } from "lucide-react";
import { StepProgressHeader } from "@/components/shared/StepProgressHeader";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  calculatePdUf,
  combineDateAndHHmm,
  computeDwellMinutes,
  formatDurationMinutes,
  formatSignedNumber,
  getCurrentHHmm,
  isoToHHmm,
} from "@/lib/clinical";
import { createId, db } from "@/lib/db";
import { formatAppError } from "@/lib/errors";
import { triggerHaptic } from "@/lib/native";
import {
  EFFLUENT_CLARITIES,
  EXIT_SITE_STATUSES,
  SOLUTION_TYPES,
  type ActiveActorContext,
  type EffluentClarity,
  type ExitSiteStatus,
  type PdLog,
  type PdMode,
  type ScheduleSlot,
  type SolutionType,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export interface PdDrawerRequest {
  dateStr: string;
  slot?: ScheduleSlot;
  existingLog?: PdLog;
  defaultModality: "CAPD" | "APD";
  allowModalitySwitch?: boolean;
}

const PD_STEPS = [
  { id: 1, title: "Bag & Vol" },
  { id: 2, title: "Times" },
  { id: 3, title: "Clarity" },
] as const;

function PdLogForm({
  request,
  pdMode,
  actor,
  onClose,
}: {
  request: PdDrawerRequest;
  pdMode: PdMode;
  actor: ActiveActorContext;
  onClose: () => void;
}) {
  const existing = request.existingLog;
  const slot = request.slot;
  const initialModality: "CAPD" | "APD" = existing
    ? existing.modality
    : slot?.slotType === "APD_SESSION"
      ? "APD"
      : slot?.slotType === "CAPD_EXCHANGE"
        ? "CAPD"
        : request.defaultModality;

  const defaultFill =
    slot?.defaultFillMl ?? (initialModality === "APD" ? 10000 : 2000);
  const nowHHmm = getCurrentHHmm();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [modality, setModality] = useState<"CAPD" | "APD">(initialModality);
  const [solutionType, setSolutionType] = useState<SolutionType>(
    () => existing?.solutionType ?? slot?.defaultDextrose ?? "1.5%"
  );
  const [fillVolumeMl, setFillVolumeMl] = useState(() =>
    existing ? String(existing.fillVolumeMl) : String(defaultFill)
  );
  const [drainVolumeMl, setDrainVolumeMl] = useState(() =>
    existing
      ? String(existing.drainVolumeMl)
      : String(defaultFill + (initialModality === "APD" ? 800 : 200))
  );
  const [fillStartHHmm, setFillStartHHmm] = useState(() =>
    existing
      ? isoToHHmm(existing.fillStartedAt)
      : initialModality === "APD"
        ? (slot?.scheduledTime ?? "21:30")
        : (slot?.scheduledTime ?? nowHHmm)
  );
  const [drainStartHHmm, setDrainStartHHmm] = useState(() =>
    existing
      ? isoToHHmm(existing.drainStartedAt)
      : initialModality === "APD"
        ? "06:15"
        : nowHHmm
  );
  const [drainEndHHmm, setDrainEndHHmm] = useState(() =>
    existing
      ? isoToHHmm(existing.drainEndedAt)
      : initialModality === "APD"
        ? "06:45"
        : nowHHmm
  );
  const [apdCyclesCount, setApdCyclesCount] = useState(() =>
    existing ? String(existing.apdCyclesCount ?? 4) : "4"
  );
  const [apdLastFillMl, setApdLastFillMl] = useState(() =>
    existing
      ? String(existing.apdLastFillMl ?? 0)
      : pdMode === "HYBRID"
        ? "1500"
        : "0"
  );
  const [effluentClarity, setEffluentClarity] = useState<EffluentClarity>(
    () => existing?.effluentClarity ?? "Clear"
  );
  const [exitSiteStatus, setExitSiteStatus] = useState<ExitSiteStatus>(
    () => existing?.exitSiteStatus ?? "Normal"
  );
  const [notes, setNotes] = useState(() => existing?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fillNum = Number(fillVolumeMl) || 0;
  const drainNum = Number(drainVolumeMl) || 0;
  const liveUf = calculatePdUf(drainNum, fillNum);
  const liveDwellMins = computeDwellMinutes(
    combineDateAndHHmm(request.dateStr, fillStartHHmm),
    combineDateAndHHmm(
      request.dateStr,
      modality === "APD" ? drainEndHHmm : drainStartHHmm
    )
  );

  function handleNextStep() {
    setError(null);
    if (step === 1) {
      if (!Number.isFinite(fillNum) || fillNum <= 0) {
        setError("Please enter a valid Fill Volume (ml).");
        return;
      }
      if (!Number.isFinite(drainNum) || drainNum < 0) {
        setError("Please enter a valid Drain Volume (ml).");
        return;
      }
      void triggerHaptic("light");
      setStep(2);
      return;
    }

    if (step === 2) {
      if (modality === "APD") {
        const cycles = Number(apdCyclesCount);
        if (!Number.isFinite(cycles) || cycles < 1 || cycles > 30) {
          setError("Please enter a valid APD cycle count (1–30).");
          return;
        }
      }
      void triggerHaptic("light");
      setStep(3);
    }
  }

  async function handleSave() {
    setError(null);
    if (!Number.isFinite(fillNum) || fillNum <= 0) {
      setError("Please enter a valid Fill Volume (ml).");
      setStep(1);
      return;
    }
    if (!Number.isFinite(drainNum) || drainNum < 0) {
      setError("Please enter a valid Drain Volume (ml).");
      setStep(1);
      return;
    }

    setSaving(true);
    try {
      const fillIso = combineDateAndHHmm(request.dateStr, fillStartHHmm);
      const drainStartIso = combineDateAndHHmm(
        request.dateStr,
        modality === "APD" ? drainEndHHmm : drainStartHHmm
      );
      const drainEndIso = combineDateAndHHmm(request.dateStr, drainEndHHmm);

      const resolvedSlotId = existing?.slotId ?? slot?.id;
      let existingForSlotId = existing?.id;
      if (!existingForSlotId && resolvedSlotId) {
        const dupe = (
          await db.pdLogs.where("dateStr").equals(request.dateStr).toArray()
        ).find(
          (l) =>
            !l.deletedAt &&
            l.patientId === actor.patientId &&
            l.slotId === resolvedSlotId
        );
        if (dupe) existingForSlotId = dupe.id;
      }

      const nowIso = new Date().toISOString();
      const record: PdLog = {
        id: existingForSlotId ?? createId(),
        patientId: actor.patientId,
        dateStr: request.dateStr,
        slotId: resolvedSlotId,
        modality,
        solutionType,
        fillVolumeMl: Math.round(fillNum),
        drainVolumeMl: Math.round(drainNum),
        ultrafiltrationMl: liveUf,
        fillStartedAt: fillIso,
        drainStartedAt: drainStartIso,
        drainEndedAt: drainEndIso,
        apdCyclesCount:
          modality === "APD" ? Number(apdCyclesCount) || 1 : undefined,
        apdLastFillMl:
          modality === "APD" ? Number(apdLastFillMl) || 0 : undefined,
        effluentClarity,
        exitSiteStatus,
        notes: notes.trim() || undefined,
        loggedByUserId: actor.userId,
        loggedByName: actor.displayName,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      };

      await db.pdLogs.put(record);
      await triggerHaptic(
        effluentClarity === "Cloudy" || effluentClarity === "Blood-tinged"
          ? "warning"
          : "success"
      );
      onClose();
    } catch (err) {
      setError(formatAppError(err, "Could not save PD log. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!existing) return;
    setSaving(true);
    setError(null);
    try {
      const nowIso = new Date().toISOString();
      await db.pdLogs.update(existing.id, {
        deletedAt: nowIso,
        updatedAt: nowIso,
        syncStatus: "pending",
      });
      await triggerHaptic("medium");
      onClose();
    } catch (err) {
      setError(formatAppError(err, "Could not delete PD log."));
      setSaving(false);
    }
  }

  const showAbnormalEffluentAlert =
    effluentClarity === "Cloudy" || effluentClarity === "Blood-tinged";

  return (
    <>
      <DrawerHeader className="space-y-3">
        <div>
          <DrawerTitle className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <Droplets className="size-5 text-primary" />
              {existing
                ? `Edit ${modality} Log`
                : slot
                  ? slot.label
                  : `Log Extra ${modality} Exchange`}
            </span>
            <Badge variant={liveUf >= 0 ? "success" : "warning"}>
              UF {formatSignedNumber(liveUf, " ml")}
            </Badge>
          </DrawerTitle>
          <DrawerDescription>
            Step through bag details, times, and clarity one section at a time.
          </DrawerDescription>
        </div>

        <StepProgressHeader
          steps={PD_STEPS}
          currentStep={step}
          onSelectStep={(s) => {
            setError(null);
            setStep(s as 1 | 2 | 3);
          }}
        />
      </DrawerHeader>

      <div className="space-y-4 py-2">
        {step === 1 && (
          <>
            {(request.allowModalitySwitch || pdMode === "HYBRID") &&
              !slot &&
              !existing && (
                <div className="space-y-1.5">
                  <Label>Dialysis Mode</Label>
                  <ToggleGroup
                    type="single"
                    value={modality}
                    onValueChange={(v) => {
                      if (!v) return;
                      const m = v as "CAPD" | "APD";
                      setModality(m);
                      setFillVolumeMl(m === "APD" ? "10000" : "2000");
                      setDrainVolumeMl(m === "APD" ? "10800" : "2200");
                    }}
                    className="grid grid-cols-2 gap-2"
                  >
                    <ToggleGroupItem value="CAPD" className="w-full font-bold">
                      CAPD Manual
                    </ToggleGroupItem>
                    <ToggleGroupItem value="APD" className="w-full font-bold">
                      APD Cycler
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>
              )}

            <div className="space-y-1.5">
              <Label>Dialysate Bag Concentration</Label>
              <ToggleGroup
                type="single"
                value={solutionType}
                onValueChange={(v) => {
                  if (v) setSolutionType(v as SolutionType);
                }}
                className="grid grid-cols-4 gap-2"
              >
                {SOLUTION_TYPES.map((sol) => (
                  <ToggleGroupItem
                    key={sol}
                    value={sol}
                    className="w-full font-bold"
                  >
                    {sol}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="pd-fill-vol">
                  {modality === "APD" ? "Total Fill (ml)" : "Fill Volume (ml)"}
                </Label>
                <Input
                  id="pd-fill-vol"
                  type="number"
                  inputMode="numeric"
                  value={fillVolumeMl}
                  onChange={(e) => setFillVolumeMl(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pd-drain-vol">
                  {modality === "APD"
                    ? "Total Drain (ml)"
                    : "Drain Volume (ml)"}
                </Label>
                <Input
                  id="pd-drain-vol"
                  type="number"
                  inputMode="numeric"
                  value={drainVolumeMl}
                  onChange={(e) => setDrainVolumeMl(e.target.value)}
                />
              </div>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            {modality === "APD" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="apd-cycles">Number of Cycles</Label>
                  <Input
                    id="apd-cycles"
                    type="number"
                    inputMode="numeric"
                    value={apdCyclesCount}
                    onChange={(e) => setApdCyclesCount(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="apd-last-fill">
                    Last Fill / Day Dwell (ml)
                  </Label>
                  <Input
                    id="apd-last-fill"
                    type="number"
                    inputMode="numeric"
                    value={apdLastFillMl}
                    onChange={(e) => setApdLastFillMl(e.target.value)}
                  />
                </div>
              </div>
            )}

            {modality === "CAPD" ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="capd-fill-start" className="text-xs">
                      Fill Start
                    </Label>
                    <Input
                      id="capd-fill-start"
                      type="time"
                      value={fillStartHHmm}
                      onChange={(e) => setFillStartHHmm(e.target.value)}
                      className="px-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="capd-drain-start" className="text-xs">
                      Drain Start
                    </Label>
                    <Input
                      id="capd-drain-start"
                      type="time"
                      value={drainStartHHmm}
                      onChange={(e) => setDrainStartHHmm(e.target.value)}
                      className="px-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="capd-drain-end" className="text-xs">
                      Drain End
                    </Label>
                    <Input
                      id="capd-drain-end"
                      type="time"
                      value={drainEndHHmm}
                      onChange={(e) => setDrainEndHHmm(e.target.value)}
                      className="px-2 text-sm"
                    />
                  </div>
                </div>
                <div className="rounded-xl bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
                  Dwell Duration:{" "}
                  <span className="font-bold text-foreground">
                    {formatDurationMinutes(liveDwellMins)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="apd-connect-time" className="text-xs">
                      Cycler Connect Time
                    </Label>
                    <Input
                      id="apd-connect-time"
                      type="time"
                      value={fillStartHHmm}
                      onChange={(e) => setFillStartHHmm(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="apd-disconnect-time" className="text-xs">
                      Disconnect Time
                    </Label>
                    <Input
                      id="apd-disconnect-time"
                      type="time"
                      value={drainEndHHmm}
                      onChange={(e) => setDrainEndHHmm(e.target.value)}
                    />
                  </div>
                </div>
                <div className="rounded-xl bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
                  Total Cycler Duration:{" "}
                  <span className="font-bold text-foreground">
                    {formatDurationMinutes(liveDwellMins)}
                  </span>
                </div>
              </div>
            )}
          </>
        )}

        {step === 3 && (
          <>
            <div className="space-y-1.5">
              <Label>Effluent (Drain) Clarity</Label>
              <ToggleGroup
                type="single"
                value={effluentClarity}
                onValueChange={(v) => {
                  if (v) setEffluentClarity(v as EffluentClarity);
                }}
                className="grid grid-cols-2 gap-2"
              >
                {EFFLUENT_CLARITIES.map((clarity) => {
                  const isDanger =
                    clarity === "Cloudy" || clarity === "Blood-tinged";
                  return (
                    <ToggleGroupItem
                      key={clarity}
                      value={clarity}
                      className={cn(
                        "w-full",
                        isDanger &&
                          "data-[state=on]:border-rose-600 data-[state=on]:bg-rose-600 data-[state=on]:text-white"
                      )}
                    >
                      {clarity}
                    </ToggleGroupItem>
                  );
                })}
              </ToggleGroup>

              {showAbnormalEffluentAlert && (
                <Alert variant="destructive">
                  <AlertTriangle />
                  <AlertDescription>
                    Cloudy or blood-tinged effluent can indicate peritonitis.
                    Save the drain bag if instructed and contact your PD nurse
                    immediately.
                  </AlertDescription>
                </Alert>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Catheter Exit Site Status</Label>
              <ToggleGroup
                type="single"
                value={exitSiteStatus}
                onValueChange={(v) => {
                  if (v) setExitSiteStatus(v as ExitSiteStatus);
                }}
                className="grid grid-cols-4 gap-2"
              >
                {EXIT_SITE_STATUSES.map((status) => (
                  <ToggleGroupItem
                    key={status}
                    value={status}
                    className={cn(
                      "w-full px-2",
                      status !== "Normal" &&
                        "data-[state=on]:border-amber-600 data-[state=on]:bg-amber-100 data-[state=on]:text-amber-950 dark:data-[state=on]:border-amber-700 dark:data-[state=on]:bg-amber-950/60 dark:data-[state=on]:text-amber-200"
                    )}
                  >
                    {status}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pd-notes">Notes (optional)</Label>
              <Input
                id="pd-notes"
                placeholder="e.g. Slow drain, fibrin strands, cramping..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertTriangle />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </div>

      <DrawerFooter>
        {step < 3 ? (
          <div className="flex gap-2">
            {step > 1 && (
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => {
                  setError(null);
                  setStep((s) => (s - 1) as 1 | 2 | 3);
                }}
              >
                <ArrowLeft className="size-4" />
                Back
              </Button>
            )}
            <Button
              type="button"
              size="lg"
              disabled={saving}
              onClick={handleNextStep}
              className="flex-1"
            >
              Save &amp; Next ({step}/3)
              <ArrowRight className="size-4" />
            </Button>
          </div>
        ) : (
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => {
                setError(null);
                setStep(2);
              }}
            >
              <ArrowLeft className="size-4" />
              Back
            </Button>
            <Button
              size="lg"
              loading={saving}
              loadingText="Saving..."
              onClick={handleSave}
              className="flex-1"
            >
              Save PD Exchange
            </Button>
          </div>
        )}
        {existing && (
          <Button
            variant="outline"
            disabled={saving}
            onClick={handleDelete}
            className="border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/40"
          >
            <Trash2 className="size-4" />
            Delete Log
          </Button>
        )}
        <Button variant="ghost" disabled={saving} onClick={onClose}>
          Cancel
        </Button>
      </DrawerFooter>
    </>
  );
}

export function PdLogDrawer({
  request,
  pdMode,
  actor,
  onClose,
}: {
  request: PdDrawerRequest | null;
  pdMode: PdMode;
  actor: ActiveActorContext;
  onClose: () => void;
}) {
  const formKey = request
    ? `${request.dateStr}-${request.slot?.id ?? "extra"}-${request.existingLog?.id ?? "new"}-${request.defaultModality}`
    : "empty";

  return (
    <Drawer open={Boolean(request)} onOpenChange={(open) => !open && onClose()}>
      <DrawerContent>
        {request && (
          <PdLogForm
            key={formKey}
            request={request}
            pdMode={pdMode}
            actor={actor}
            onClose={onClose}
          />
        )}
      </DrawerContent>
    </Drawer>
  );
}
