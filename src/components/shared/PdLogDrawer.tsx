"use client";

import { useState } from "react";
import { AlertTriangle, Droplets, Trash2 } from "lucide-react";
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

  async function handleSave() {
    setError(null);
    if (!Number.isFinite(fillNum) || fillNum <= 0) {
      setError("Please enter a valid Fill Volume (ml).");
      return;
    }
    if (!Number.isFinite(drainNum) || drainNum < 0) {
      setError("Please enter a valid Drain Volume (ml).");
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
    } catch {
      setError("Could not save PD log. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!existing) return;
    const nowIso = new Date().toISOString();
    await db.pdLogs.update(existing.id, {
      deletedAt: nowIso,
      updatedAt: nowIso,
      syncStatus: "pending",
    });
    await triggerHaptic("medium");
    onClose();
  }

  const showAbnormalEffluentAlert =
    effluentClarity === "Cloudy" || effluentClarity === "Blood-tinged";

  return (
    <>
      <DrawerHeader>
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
          Ultrafiltration = Drain Volume - Fill Volume. Dwell duration updates
          automatically.
        </DrawerDescription>
      </DrawerHeader>

      <div className="space-y-4 py-2">
        {(request.allowModalitySwitch || pdMode === "HYBRID") &&
          !slot &&
          !existing && (
            <div className="grid grid-cols-2 gap-2">
              {(["CAPD", "APD"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setModality(m);
                    setFillVolumeMl(m === "APD" ? "10000" : "2000");
                    setDrainVolumeMl(m === "APD" ? "10800" : "2200");
                  }}
                  className={cn(
                    "min-h-[44px] rounded-xl border text-sm font-bold transition-colors",
                    modality === m
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground"
                  )}
                >
                  {m === "CAPD" ? "CAPD Manual" : "APD Cycler"}
                </button>
              ))}
            </div>
          )}

        <div className="space-y-1.5">
          <Label>Dialysate Solution / Strength</Label>
          <div className="grid grid-cols-4 gap-2">
            {SOLUTION_TYPES.map((sol) => (
              <button
                key={sol}
                type="button"
                onClick={() => setSolutionType(sol)}
                className={cn(
                  "min-h-[44px] rounded-xl border px-2 text-xs font-bold transition-colors",
                  solutionType === sol
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-secondary"
                )}
              >
                {sol}
              </button>
            ))}
          </div>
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
              {modality === "APD" ? "Total Drain (ml)" : "Drain Volume (ml)"}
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
              <Label htmlFor="apd-last-fill">Last Fill / Day Dwell (ml)</Label>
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
          <div className="space-y-2">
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
            <div className="text-xs text-muted-foreground">
              Dwell Duration:{" "}
              <span className="font-semibold text-foreground">
                {formatDurationMinutes(liveDwellMins)}
              </span>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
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
            <div className="text-xs text-muted-foreground">
              Total Cycler Duration:{" "}
              <span className="font-semibold text-foreground">
                {formatDurationMinutes(liveDwellMins)}
              </span>
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <Label>Effluent (Drain) Clarity</Label>
          <div className="grid grid-cols-2 gap-2">
            {EFFLUENT_CLARITIES.map((clarity) => {
              const selected = effluentClarity === clarity;
              const isDanger =
                clarity === "Cloudy" || clarity === "Blood-tinged";
              return (
                <button
                  key={clarity}
                  type="button"
                  onClick={() => setEffluentClarity(clarity)}
                  className={cn(
                    "min-h-[44px] rounded-xl border px-3 text-sm font-semibold transition-colors",
                    selected && isDanger
                      ? "border-red-600 bg-red-600 text-white"
                      : selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground"
                  )}
                >
                  {clarity}
                </button>
              );
            })}
          </div>
          {showAbnormalEffluentAlert && (
            <div className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-2.5 text-xs font-medium text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>
                Cloudy or blood-tinged effluent can be a sign of peritonitis.
                Save the drain bag if instructed and contact your PD nurse
                immediately.
              </span>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <Label>Catheter Exit Site Status</Label>
          <div className="grid grid-cols-4 gap-2">
            {EXIT_SITE_STATUSES.map((status) => {
              const selected = exitSiteStatus === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setExitSiteStatus(status)}
                  className={cn(
                    "min-h-[44px] rounded-xl border px-2 text-xs font-semibold transition-colors",
                    selected && status !== "Normal"
                      ? "border-amber-600 bg-amber-100 text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
                      : selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground"
                  )}
                >
                  {status}
                </button>
              );
            })}
          </div>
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

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
            {error}
          </div>
        )}
      </div>

      <DrawerFooter>
        <Button size="lg" disabled={saving} onClick={handleSave}>
          {saving ? "Saving..." : "Save PD Exchange"}
        </Button>
        {existing && (
          <Button
            variant="outline"
            onClick={handleDelete}
            className="border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
          >
            <Trash2 className="size-4" />
            Delete Log
          </Button>
        )}
        <Button variant="ghost" onClick={onClose}>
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
