"use client";

import { useState } from "react";
import { CupSoda, Trash2, Waves } from "lucide-react";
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
  combineDateAndHHmm,
  getCurrentHHmm,
  isoToHHmm,
} from "@/lib/clinical";
import { createId, db } from "@/lib/db";
import { triggerHaptic } from "@/lib/native";
import {
  FLUID_CATEGORIES,
  type ActiveActorContext,
  type FluidCategory,
  type FluidDirection,
  type FluidLog,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export interface FluidDrawerRequest {
  dateStr: string;
  direction: FluidDirection;
  existingLog?: FluidLog;
}

function FluidLogForm({
  request,
  actor,
  onClose,
}: {
  request: FluidDrawerRequest;
  actor: ActiveActorContext;
  onClose: () => void;
}) {
  const [volumeMl, setVolumeMl] = useState(() =>
    request.existingLog
      ? String(request.existingLog.volumeMl)
      : request.direction === "INTAKE"
        ? "200"
        : "250"
  );
  const [category, setCategory] = useState<FluidCategory>(() =>
    request.existingLog && request.existingLog.category !== "Urine"
      ? request.existingLog.category
      : "Water"
  );
  const [recordedHHmm, setRecordedHHmm] = useState(() =>
    request.existingLog
      ? isoToHHmm(request.existingLog.recordedAt)
      : getCurrentHHmm()
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function saveVolume(amountMl: number) {
    setError(null);
    if (!Number.isFinite(amountMl) || amountMl <= 0 || amountMl > 5000) {
      setError("Please enter a valid fluid volume in ml.");
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const record: FluidLog = {
        id: request.existingLog?.id ?? createId(),
        patientId: actor.patientId,
        dateStr: request.dateStr,
        recordedAt: combineDateAndHHmm(request.dateStr, recordedHHmm),
        direction: request.direction,
        volumeMl: Math.round(amountMl),
        category: request.direction === "URINE_OUTPUT" ? "Urine" : category,
        loggedByUserId: actor.userId,
        loggedByName: actor.displayName,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      };
      await db.fluidLogs.put(record);
      await triggerHaptic("success");
      onClose();
    } catch {
      setError("Could not save fluid entry.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!request.existingLog) return;
    const nowIso = new Date().toISOString();
    await db.fluidLogs.update(request.existingLog.id, {
      deletedAt: nowIso,
      updatedAt: nowIso,
      syncStatus: "pending",
    });
    await triggerHaptic("medium");
    onClose();
  }

  const isIntake = request.direction === "INTAKE";

  return (
    <>
      <DrawerHeader>
        <DrawerTitle className="flex items-center gap-2">
          {isIntake ? (
            <CupSoda className="size-5 text-foreground" />
          ) : (
            <Waves className="size-5 text-foreground" />
          )}
          {request.existingLog
            ? isIntake
              ? "Edit Oral Fluid Intake"
              : "Edit Urine Output"
            : isIntake
              ? "Log Oral Fluid Intake"
              : "Log Residual Urine Output"}
        </DrawerTitle>
        <DrawerDescription>
          {isIntake
            ? "Pick category & time, then tap an instant chip or enter custom ml."
            : "Track residual urine output to calculate true 24h net fluid balance."}
        </DrawerDescription>
      </DrawerHeader>

      <div className="space-y-4 py-2">
        {isIntake && (
          <div className="space-y-1.5">
            <Label>Drink / Liquid Type</Label>
            <div className="grid grid-cols-2 gap-2">
              {FLUID_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={cn(
                    "min-h-[44px] rounded-xl border px-3 text-sm font-semibold transition-colors",
                    category === cat
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground hover:bg-secondary"
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        )}

        {!request.existingLog && isIntake && (
          <div className="space-y-1.5">
            <Label>Instant 1-Tap Log</Label>
            <div className="grid grid-cols-3 gap-2">
              {[100, 200, 250].map((amt) => (
                <Button
                  key={amt}
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={() => saveVolume(amt)}
                  className="bg-secondary font-bold text-foreground hover:bg-accent"
                >
                  +{amt} ml
                </Button>
              ))}
            </div>
          </div>
        )}

        {!isIntake && (
          <div className="space-y-1.5">
            <Label>Quick Volume Presets</Label>
            <div className="grid grid-cols-4 gap-2">
              {[100, 200, 300, 500].map((amt) => (
                <Button
                  key={amt}
                  type="button"
                  variant="outline"
                  onClick={() => setVolumeMl(String(amt))}
                  className={cn(
                    volumeMl === String(amt) &&
                      "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
                  )}
                >
                  {amt} ml
                </Button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="fluid-vol-input">
              {isIntake ? "Custom Volume (ml)" : "Urine Volume (ml)"}
            </Label>
            <Input
              id="fluid-vol-input"
              type="number"
              inputMode="numeric"
              value={volumeMl}
              onChange={(e) => setVolumeMl(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fluid-time-input">Recorded Time</Label>
            <Input
              id="fluid-time-input"
              type="time"
              value={recordedHHmm}
              onChange={(e) => setRecordedHHmm(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
            {error}
          </div>
        )}
      </div>

      <DrawerFooter>
        <Button
          size="lg"
          disabled={saving}
          onClick={() => saveVolume(Number(volumeMl))}
        >
          {saving
            ? "Saving..."
            : isIntake
              ? `Save ${volumeMl || 0} ml Intake`
              : `Save ${volumeMl || 0} ml Urine`}
        </Button>
        {request.existingLog && (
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

export function FluidLogDrawer({
  request,
  actor,
  onClose,
}: {
  request: FluidDrawerRequest | null;
  actor: ActiveActorContext;
  onClose: () => void;
}) {
  const formKey = request
    ? `${request.direction}-${request.dateStr}-${request.existingLog?.id ?? "new"}`
    : "empty";

  return (
    <Drawer open={Boolean(request)} onOpenChange={(open) => !open && onClose()}>
      <DrawerContent>
        {request && (
          <FluidLogForm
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
