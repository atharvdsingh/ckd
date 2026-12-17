"use client";

import { useState } from "react";
import { AlertTriangle, HeartPulse, Scale, Trash2 } from "lucide-react";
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

    if (wtNum !== undefined) {
      if (!Number.isFinite(wtNum) || wtNum < 15 || wtNum > 250) {
        setError("Please enter a valid Weight in kg.");
        return;
      }
      if (!abdomenState) {
        setError(
          "Please select Empty Abdomen (Dry) or Full Abdomen (Wet) for this weight."
        );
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
    const nowIso = new Date().toISOString();
    await db.vitalLogs.update(existing.id, {
      deletedAt: nowIso,
      updatedAt: nowIso,
      syncStatus: "pending",
    });
    await triggerHaptic("medium");
    onClose();
  }

  return (
    <>
      <DrawerHeader>
        <DrawerTitle className="flex items-center gap-2">
          <HeartPulse className="size-5 text-primary" />
          {existing ? "Edit BP, Weight & BM" : "Log BP, Weight & BM"}
        </DrawerTitle>
        <DrawerDescription>
          Record Systolic/Diastolic BP, Pulse (bpm), Bowel Movement (BM), and
          Dry/Wet Weight.
        </DrawerDescription>
      </DrawerHeader>

      <div className="space-y-4 py-2">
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

        <div className="space-y-2 rounded-2xl border border-border bg-secondary/40 p-3">
          <div className="grid grid-cols-2 gap-3">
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
            <div className="space-y-1">
              <Label htmlFor="vital-temp" className="text-xs">
                Temp °C (optional)
              </Label>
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
              <ToggleGroupItem value="EMPTY_DRY" className="w-full font-bold">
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

        {error && (
          <Alert variant="destructive">
            <AlertTriangle />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </div>

      <DrawerFooter>
        <Button
          size="lg"
          loading={saving}
          loadingText="Saving..."
          onClick={handleSave}
        >
          Save BP / Weight
        </Button>
        {existing && (
          <Button
            variant="outline"
            onClick={handleDelete}
            className="border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
          >
            <Trash2 className="size-4" />
            Delete Entry
          </Button>
        )}
        <Button variant="ghost" onClick={onClose}>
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
    ? `${request.dateStr}-${request.existingLog?.id ?? "new"}-${request.presetContext ?? "Morning"}`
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
