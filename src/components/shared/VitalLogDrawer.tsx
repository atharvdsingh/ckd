"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  HeartPulse,
  Scale,
  Trash2,
} from "lucide-react";
import { StepProgressHeader } from "@/components/shared/StepProgressHeader";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  combineDateAndHHmm,
  getCurrentHHmm,
  isoToHHmm,
} from "@/lib/clinical";
import { createId, db } from "@/lib/db";
import { formatAppError } from "@/lib/errors";
import { triggerHaptic } from "@/lib/native";
import {
  BOWEL_MOVEMENT_STATUSES,
  VITAL_CONTEXT_TAGS,
  type AbdomenState,
  type ActiveActorContext,
  type BowelMovementStatus,
  type VitalContextTag,
  type VitalLog,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export interface VitalDrawerRequest {
  dateStr: string;
  existingLog?: VitalLog;
  presetContext?: VitalContextTag;
  focusWeight?: boolean;
}

const VITAL_STEPS = [
  { id: 1, title: "BP & Pulse" },
  { id: 2, title: "Weight & BM" },
  { id: 3, title: "Save" },
] as const;

function VitalLogForm({
  request,
  actor,
  onClose,
}: {
  request: VitalDrawerRequest;
  actor: ActiveActorContext;
  onClose: () => void;
}) {
  const existing = request.existingLog;
  const [step, setStep] = useState<1 | 2 | 3>(() =>
    request.focusWeight ? 2 : 1
  );
  const [systolic, setSystolic] = useState(() =>
    existing?.systolic !== undefined ? String(existing.systolic) : ""
  );
  const [diastolic, setDiastolic] = useState(() =>
    existing?.diastolic !== undefined ? String(existing.diastolic) : ""
  );
  const [pulse, setPulse] = useState(() =>
    existing?.pulse !== undefined ? String(existing.pulse) : ""
  );
  const [weightKg, setWeightKg] = useState(() =>
    existing?.weightKg !== undefined ? String(existing.weightKg) : ""
  );
  const [abdomenState, setAbdomenState] = useState<AbdomenState | null>(
    () => existing?.abdomenState ?? null
  );
  const [tempCelsius, setTempCelsius] = useState(() =>
    existing?.tempCelsius !== undefined ? String(existing.tempCelsius) : ""
  );
  const [bowelMovement, setBowelMovement] =
    useState<BowelMovementStatus | null>(() => existing?.bowelMovement ?? null);
  const [contextTag, setContextTag] = useState<VitalContextTag>(
    () => existing?.contextTag ?? request.presetContext ?? "Morning"
  );
  const [recordedHHmm, setRecordedHHmm] = useState(() =>
    existing ? isoToHHmm(existing.recordedAt) : getCurrentHHmm()
  );
  const [notes, setNotes] = useState(() => existing?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const hasWeight = weightKg.trim() !== "";

  function handleNextStep() {
    setError(null);
    if (step === 1) {
      const sysNum = systolic.trim() ? Number(systolic) : undefined;
      const diaNum = diastolic.trim() ? Number(diastolic) : undefined;
      const pulseNum = pulse.trim() ? Number(pulse) : undefined;

      if ((sysNum !== undefined) !== (diaNum !== undefined)) {
        setError("Please enter both Systolic and Diastolic BP.");
        return;
      }
      if (
        sysNum !== undefined &&
        (!Number.isFinite(sysNum) || sysNum < 50 || sysNum > 280)
      ) {
        setError("Please enter a valid Systolic BP (50–280 mmHg).");
        return;
      }
      if (
        diaNum !== undefined &&
        (!Number.isFinite(diaNum) || diaNum < 30 || diaNum > 180)
      ) {
        setError("Please enter a valid Diastolic BP (30–180 mmHg).");
        return;
      }
      if (
        pulseNum !== undefined &&
        (!Number.isFinite(pulseNum) || pulseNum < 30 || pulseNum > 240)
      ) {
        setError("Please enter a valid Pulse rate (30–240 bpm).");
        return;
      }

      void triggerHaptic("light");
      setStep(2);
      return;
    }

    if (step === 2) {
      const wtNum = weightKg.trim() ? Number(weightKg) : undefined;
      if (wtNum !== undefined) {
        if (!Number.isFinite(wtNum) || wtNum < 15 || wtNum > 250) {
          setError("Please enter a valid Weight in kg (15–250).");
          return;
        }
        if (!abdomenState) {
          setError(
            "Please select Empty Abdomen (Dry) or Full Abdomen (Wet) for this weight."
          );
          return;
        }
      }
      void triggerHaptic("light");
      setStep(3);
    }
  }

  async function handleSave() {
    setError(null);

    const sysNum = systolic.trim() ? Number(systolic) : undefined;
    const diaNum = diastolic.trim() ? Number(diastolic) : undefined;
    const pulseNum = pulse.trim() ? Number(pulse) : undefined;
    const wtNum = weightKg.trim() ? Number(weightKg) : undefined;
    const tempNum = tempCelsius.trim() ? Number(tempCelsius) : undefined;

    if (
      sysNum === undefined &&
      diaNum === undefined &&
      pulseNum === undefined &&
      wtNum === undefined &&
      tempNum === undefined &&
      bowelMovement === null
    ) {
      setError(
        "Please enter BP, Pulse (bpm), Weight, Temperature, or Bowel Movement (BM)."
      );
      return;
    }

    if ((sysNum !== undefined) !== (diaNum !== undefined)) {
      setError("Please enter both Systolic and Diastolic BP.");
      setStep(1);
      return;
    }

    if (
      sysNum !== undefined &&
      (!Number.isFinite(sysNum) || sysNum < 50 || sysNum > 280)
    ) {
      setError("Please enter a valid Systolic BP (50–280 mmHg).");
      setStep(1);
      return;
    }
    if (
      diaNum !== undefined &&
      (!Number.isFinite(diaNum) || diaNum < 30 || diaNum > 180)
    ) {
      setError("Please enter a valid Diastolic BP (30–180 mmHg).");
      setStep(1);
      return;
    }
    if (
      pulseNum !== undefined &&
      (!Number.isFinite(pulseNum) || pulseNum < 30 || pulseNum > 240)
    ) {
      setError("Please enter a valid Pulse rate (30–240 bpm).");
      setStep(1);
      return;
    }

    if (wtNum !== undefined) {
      if (!Number.isFinite(wtNum) || wtNum < 15 || wtNum > 250) {
        setError("Please enter a valid Weight in kg.");
        setStep(2);
        return;
      }
      if (!abdomenState) {
        setError(
          "Please select Empty Abdomen (Dry) or Full Abdomen (Wet) for this weight."
        );
        setStep(2);
        return;
      }
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const record: VitalLog = {
        id: existing?.id ?? createId(),
        patientId: actor.patientId,
        dateStr: request.dateStr,
        recordedAt: combineDateAndHHmm(request.dateStr, recordedHHmm),
        systolic: sysNum !== undefined ? Math.round(sysNum) : undefined,
        diastolic: diaNum !== undefined ? Math.round(diaNum) : undefined,
        pulse: pulseNum !== undefined ? Math.round(pulseNum) : undefined,
        weightKg: wtNum !== undefined ? Number(wtNum.toFixed(1)) : undefined,
        abdomenState: wtNum !== undefined ? (abdomenState ?? undefined) : undefined,
        bowelMovement: bowelMovement ?? undefined,
        tempCelsius:
          tempNum !== undefined ? Number(tempNum.toFixed(1)) : undefined,
        contextTag,
        notes: notes.trim() || undefined,
        loggedByUserId: actor.userId,
        loggedByName: actor.displayName,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      };

      await db.vitalLogs.put(record);
      await triggerHaptic(
        (sysNum ?? 0) >= 160 || (diaNum ?? 0) >= 100 || (sysNum ?? 120) <= 90
          ? "warning"
          : "success"
      );
      onClose();
    } catch (err) {
      setError(formatAppError(err, "Could not save vital sign reading."));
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
      await db.vitalLogs.update(existing.id, {
        deletedAt: nowIso,
        updatedAt: nowIso,
        syncStatus: "pending",
      });
      await triggerHaptic("medium");
      onClose();
    } catch (err) {
      setError(formatAppError(err, "Could not delete entry."));
      setSaving(false);
    }
  }

  return (
    <>
      <DrawerHeader className="space-y-3">
        <div>
          <DrawerTitle className="flex items-center gap-2">
            <HeartPulse className="size-5 text-primary" />
            {existing ? "Edit BP, Weight & BM" : "Log BP, Weight & BM"}
          </DrawerTitle>
          <DrawerDescription>
            Move step by step — leave any unused section blank if not needed.
          </DrawerDescription>
        </div>

        <StepProgressHeader
          steps={VITAL_STEPS}
          currentStep={step}
          onSelectStep={(s) => {
            setError(null);
            setStep(s as 1 | 2 | 3);
          }}
        />
      </DrawerHeader>

      <div className="space-y-4 py-2">
        {step === 1 && (
          <div className="grid grid-cols-3 gap-2.5">
            <div className="space-y-1">
              <Label htmlFor="vital-sys" className="text-xs">
                Systolic BP
              </Label>
              <Input
                id="vital-sys"
                type="number"
                inputMode="numeric"
                placeholder="130"
                value={systolic}
                onChange={(e) => setSystolic(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="vital-dia" className="text-xs">
                Diastolic BP
              </Label>
              <Input
                id="vital-dia"
                type="number"
                inputMode="numeric"
                placeholder="80"
                value={diastolic}
                onChange={(e) => setDiastolic(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="vital-pulse" className="text-xs">
                Pulse (bpm)
              </Label>
              <Input
                id="vital-pulse"
                type="number"
                inputMode="numeric"
                placeholder="74"
                value={pulse}
                onChange={(e) => setPulse(e.target.value)}
              />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="space-y-2.5 rounded-2xl border border-border bg-secondary/40 p-3">
              <div className="space-y-1">
                <Label
                  htmlFor="vital-weight"
                  className="flex items-center gap-1.5 text-xs"
                >
                  <Scale className="size-3.5 text-primary" />
                  Weight (kg)
                </Label>
                <Input
                  id="vital-weight"
                  type="number"
                  step="0.1"
                  inputMode="decimal"
                  placeholder="68.5"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">
                  Abdomen State{" "}
                  {hasWeight && (
                    <span className="text-rose-600 dark:text-rose-400">
                      * (Required for weight)
                    </span>
                  )}
                </Label>
                <ToggleGroup
                  type="single"
                  value={abdomenState ?? ""}
                  onValueChange={(v) => {
                    if (v) setAbdomenState(v as AbdomenState);
                  }}
                  className="grid grid-cols-2 gap-2"
                >
                  <ToggleGroupItem
                    value="EMPTY_DRY"
                    className="w-full font-bold"
                  >
                    Empty Abdomen (Dry)
                  </ToggleGroupItem>
                  <ToggleGroupItem value="FULL_WET" className="w-full font-bold">
                    Full Abdomen (Wet)
                  </ToggleGroupItem>
                  <ToggleGroupItem value="PARTIAL" className="col-span-2 w-full">
                    Partial Dwell
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs">Bowel Movement (BM)</Label>
                <span className="text-[11px] text-muted-foreground">
                  Checks PD drain risk
                </span>
              </div>
              <ToggleGroup
                type="single"
                value={bowelMovement ?? ""}
                onValueChange={(v) =>
                  setBowelMovement(v ? (v as BowelMovementStatus) : null)
                }
                className="grid grid-cols-2 gap-2 sm:grid-cols-4"
              >
                {BOWEL_MOVEMENT_STATUSES.map((status) => (
                  <ToggleGroupItem
                    key={status}
                    value={status}
                    className={cn(
                      "w-full",
                      (status === "Constipated" || status === "None") &&
                        "data-[state=on]:border-amber-600 data-[state=on]:bg-amber-100 data-[state=on]:text-amber-950 dark:data-[state=on]:border-amber-700 dark:data-[state=on]:bg-amber-950/60 dark:data-[state=on]:text-amber-200"
                    )}
                  >
                    {status}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <div className="rounded-xl border border-border bg-secondary/50 p-3 text-xs text-muted-foreground">
              <span className="font-bold text-foreground">Summary: </span>
              {[
                systolic && diastolic ? `BP ${systolic}/${diastolic}` : null,
                pulse ? `${pulse} bpm` : null,
                weightKg ? `${weightKg} kg (${abdomenState ?? ""})` : null,
                bowelMovement ? `BM ${bowelMovement}` : null,
              ]
                .filter(Boolean)
                .join(" • ") || "Add Temp °C or go Back to enter vitals"}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="vital-context-select">Context Tag</Label>
                <Select
                  value={contextTag}
                  onValueChange={(v) => setContextTag(v as VitalContextTag)}
                >
                  <SelectTrigger id="vital-context-select">
                    <SelectValue placeholder="Select context" />
                  </SelectTrigger>
                  <SelectContent>
                    {VITAL_CONTEXT_TAGS.map((tag) => (
                      <SelectItem key={tag} value={tag}>
                        {tag}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vital-temp">Temp °C (optional)</Label>
                <Input
                  id="vital-temp"
                  type="number"
                  step="0.1"
                  inputMode="decimal"
                  placeholder="36.7"
                  value={tempCelsius}
                  onChange={(e) => setTempCelsius(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="vital-time">Recorded Time</Label>
                <Input
                  id="vital-time"
                  type="time"
                  value={recordedHHmm}
                  onChange={(e) => setRecordedHHmm(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vital-notes">Notes (optional)</Label>
                <Input
                  id="vital-notes"
                  placeholder="e.g. Dizzy, swelling..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>
          </div>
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
              Save Vitals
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
            Delete Entry
          </Button>
        )}
        <Button variant="ghost" disabled={saving} onClick={onClose}>
          Cancel
        </Button>
      </DrawerFooter>
    </>
  );
}

export function VitalLogDrawer({
  request,
  actor,
  onClose,
}: {
  request: VitalDrawerRequest | null;
  actor: ActiveActorContext;
  onClose: () => void;
}) {
  const formKey = request
    ? `${request.dateStr}-${request.existingLog?.id ?? "new"}-${request.presetContext ?? "Morning"}-${request.focusWeight ? "w" : "b"}`
    : "empty";

  return (
    <Drawer open={Boolean(request)} onOpenChange={(open) => !open && onClose()}>
      <DrawerContent>
        {request && (
          <VitalLogForm
            key={formKey}
            request={request}
            actor={actor}
            onClose={onClose}
          />
        )}
      </DrawerContent>
    </Drawer>
  );
}
