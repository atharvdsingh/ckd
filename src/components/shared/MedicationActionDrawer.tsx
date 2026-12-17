"use client";

import { useState } from "react";
import { Pill, Trash2 } from "lucide-react";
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
  hhmmToDisplay,
  isoToHHmm,
} from "@/lib/clinical";
import { createId, db } from "@/lib/db";
import { triggerHaptic } from "@/lib/native";
import {
  SKIP_REASONS,
  type ActiveActorContext,
  type Medication,
  type MedicationDoseTime,
  type MedicationLog,
  type MedicationLogStatus,
  type SkipReason,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export interface MedicationActionRequest {
  dateStr: string;
  medication: Medication;
  doseTime: MedicationDoseTime;
  existingLog?: MedicationLog;
  initialStatus: MedicationLogStatus;
}

function MedicationActionForm({
  request,
  actor,
  onClose,
}: {
  request: MedicationActionRequest;
  actor: ActiveActorContext;
  onClose: () => void;
}) {
  const existing = request.existingLog;
  const [status, setStatus] = useState<MedicationLogStatus>(() =>
    existing ? (request.initialStatus ?? existing.status) : request.initialStatus
  );
  const [skipReason, setSkipReason] = useState<SkipReason>(
    () => existing?.skipReason ?? "BP too low"
  );
  const [actionHHmm, setActionHHmm] = useState(() =>
    existing ? isoToHHmm(existing.actionAt) : getCurrentHHmm()
  );
  const [notes, setNotes] = useState(() => existing?.notes ?? "");
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      let existingId = existing?.id;
      if (!existingId) {
        const dupe = (
          await db.medicationLogs
            .where("dateStr")
            .equals(request.dateStr)
            .toArray()
        ).find(
          (l) =>
            !l.deletedAt &&
            l.patientId === actor.patientId &&
            l.doseTimeId === request.doseTime.id
        );
        if (dupe) existingId = dupe.id;
      }

      const nowIso = new Date().toISOString();
      const record: MedicationLog = {
        id: existingId ?? createId(),
        patientId: actor.patientId,
        dateStr: request.dateStr,
        medicationId: request.medication.id,
        doseTimeId: request.doseTime.id,
        scheduledFor: request.doseTime.scheduledTime,
        status,
        actionAt: combineDateAndHHmm(request.dateStr, actionHHmm),
        skipReason: status === "SKIPPED" ? skipReason : undefined,
        notes: notes.trim() || undefined,
        loggedByUserId: actor.userId,
        loggedByName: actor.displayName,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      };
      await db.medicationLogs.put(record);
      await triggerHaptic(status === "SKIPPED" ? "warning" : "success");
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleClearToPending() {
    if (!existing) return;
    const nowIso = new Date().toISOString();
    await db.medicationLogs.update(existing.id, {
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
          <Pill className="size-5 text-primary" />
          {request.medication.name} ({request.medication.dosage})
        </DrawerTitle>
        <DrawerDescription>
          Scheduled for {hhmmToDisplay(request.doseTime.scheduledTime)}
          {request.medication.instructions
            ? ` • ${request.medication.instructions}`
            : ""}
        </DrawerDescription>
      </DrawerHeader>

      <div className="space-y-4 py-2">
        <div className="space-y-1.5">
          <Label>Dose Status</Label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { value: "TAKEN", label: "Taken" },
                { value: "SKIPPED", label: "Skipped" },
                { value: "DELAYED", label: "Delayed" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatus(opt.value)}
                className={cn(
                  "min-h-[44px] rounded-xl border text-sm font-bold transition-colors",
                  status === opt.value && opt.value === "TAKEN"
                    ? "border-primary bg-primary text-primary-foreground"
                    : status === opt.value && opt.value === "SKIPPED"
                      ? "border-destructive bg-destructive text-destructive-foreground"
                      : status === opt.value && opt.value === "DELAYED"
                        ? "border-amber-600 bg-amber-600 text-white"
                        : "border-border bg-card text-foreground"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {status === "SKIPPED" && (
          <div className="space-y-1.5">
            <Label>Why was this dose skipped?</Label>
            <div className="grid grid-cols-2 gap-2">
              {SKIP_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setSkipReason(reason)}
                  className={cn(
                    "min-h-[44px] rounded-xl border px-3 text-xs font-semibold transition-colors",
                    skipReason === reason
                      ? "border-red-500 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200"
                      : "border-border bg-card text-foreground"
                  )}
                >
                  {reason}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="med-action-time">Recorded Time</Label>
            <Input
              id="med-action-time"
              type="time"
              value={actionHHmm}
              onChange={(e) => setActionHHmm(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="med-action-notes">Note (optional)</Label>
            <Input
              id="med-action-notes"
              placeholder="e.g. BP was 98/64..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>
      </div>

      <DrawerFooter>
        <Button size="lg" disabled={saving} onClick={handleSave}>
          {saving ? "Saving..." : `Save as ${status}`}
        </Button>
        {existing && (
          <Button
            variant="outline"
            onClick={handleClearToPending}
            className="border-border text-foreground"
          >
            <Trash2 className="size-4" />
            Reset to Pending
          </Button>
        )}
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </DrawerFooter>
    </>
  );
}

export function MedicationActionDrawer({
  request,
  actor,
  onClose,
}: {
  request: MedicationActionRequest | null;
  actor: ActiveActorContext;
  onClose: () => void;
}) {
  const formKey = request
    ? `${request.dateStr}-${request.doseTime.id}-${request.existingLog?.id ?? "new"}-${request.initialStatus}`
    : "empty";

  return (
    <Drawer open={Boolean(request)} onOpenChange={(open) => !open && onClose()}>
      <DrawerContent>
        {request && (
          <MedicationActionForm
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
