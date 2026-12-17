"use client";

import { useState } from "react";
import { AlertTriangle, Clock } from "lucide-react";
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
  combineDateAndHHmm,
  computeDwellMinutes,
  formatDurationMinutes,
  getCurrentHHmm,
  isoToHHmm,
} from "@/lib/clinical";
import { formatAppError } from "@/lib/errors";
import { triggerHaptic } from "@/lib/native";

export type TimeEditTarget =
  | {
      kind: "single";
      title: string;
      subtitle?: string;
      dateStr: string;
      currentIso: string;
      onSave: (newIso: string) => Promise<void>;
    }
  | {
      kind: "pd";
      title: string;
      modality: "CAPD" | "APD";
      dateStr: string;
      fillStartedAt: string;
      drainStartedAt: string;
      drainEndedAt: string;
      onSave: (times: {
        fillStartedAt: string;
        drainStartedAt: string;
        drainEndedAt: string;
      }) => Promise<void>;
    };

function shiftHHmm(hhmm: string, deltaMinutes: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = ((h || 0) * 60 + (m || 0) + deltaMinutes + 1440) % 1440;
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
}

function TimeEditForm({
  target,
  onClose,
}: {
  target: TimeEditTarget;
  onClose: () => void;
}) {
  const [singleTime, setSingleTime] = useState(() =>
    target.kind === "single" ? isoToHHmm(target.currentIso) : "08:00"
  );
  const [fillStart, setFillStart] = useState(() =>
    target.kind === "pd" ? isoToHHmm(target.fillStartedAt) : "08:00"
  );
  const [drainStart, setDrainStart] = useState(() =>
    target.kind === "pd" ? isoToHHmm(target.drainStartedAt) : "12:00"
  );
  const [drainEnd, setDrainEnd] = useState(() =>
    target.kind === "pd" ? isoToHHmm(target.drainEndedAt) : "12:20"
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setError(null);
    setSaving(true);
    try {
      if (target.kind === "single") {
        const nextIso = combineDateAndHHmm(target.dateStr, singleTime);
        await target.onSave(nextIso);
      } else {
        await target.onSave({
          fillStartedAt: combineDateAndHHmm(target.dateStr, fillStart),
          drainStartedAt: combineDateAndHHmm(target.dateStr, drainStart),
          drainEndedAt: combineDateAndHHmm(target.dateStr, drainEnd),
        });
      }
      await triggerHaptic("success");
      onClose();
    } catch (err) {
      setError(formatAppError(err, "Could not update timestamps."));
    } finally {
      setSaving(false);
    }
  }

  const liveDwellMinutes =
    target.kind === "pd"
      ? computeDwellMinutes(
          combineDateAndHHmm(target.dateStr, fillStart),
          combineDateAndHHmm(target.dateStr, drainStart)
        )
      : 0;

  return (
    <>
      <DrawerHeader>
        <DrawerTitle className="flex items-center gap-2">
          <Clock className="size-5 text-primary" />
          {target.title}
        </DrawerTitle>
        <DrawerDescription>
          {target.kind === "single"
            ? target.subtitle ??
              "Adjust the exact time this event actually happened."
            : "Adjust Fill, Drain Start, and Drain End timestamps independently."}
        </DrawerDescription>
      </DrawerHeader>

      {target.kind === "single" && (
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="single-time-input">Actual Recorded Time</Label>
            <Input
              id="single-time-input"
              type="time"
              value={singleTime}
              onChange={(e) => setSingleTime(e.target.value)}
              className="text-lg font-bold"
            />
          </div>
          <div className="grid grid-cols-4 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSingleTime(getCurrentHHmm())}
            >
              Now
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSingleTime(shiftHHmm(singleTime, -15))}
            >
              -15m
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSingleTime(shiftHHmm(singleTime, -30))}
            >
              -30m
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSingleTime(shiftHHmm(singleTime, -60))}
            >
              -1h
            </Button>
          </div>
        </div>
      )}

      {target.kind === "pd" && (
        <div className="space-y-3 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="pd-fill-start">
              {target.modality === "APD"
                ? "Cycler Connect Time"
                : "Fill Start Time"}
            </Label>
            <Input
              id="pd-fill-start"
              type="time"
              value={fillStart}
              onChange={(e) => setFillStart(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pd-drain-start">Drain Start Time</Label>
              <Input
                id="pd-drain-start"
                type="time"
                value={drainStart}
                onChange={(e) => setDrainStart(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pd-drain-end">
                {target.modality === "APD"
                  ? "Disconnect Time"
                  : "Drain End Time"}
              </Label>
              <Input
                id="pd-drain-end"
                type="time"
                value={drainEnd}
                onChange={(e) => setDrainEnd(e.target.value)}
              />
            </div>
          </div>

          <div className="rounded-xl bg-secondary px-3 py-2 text-xs font-medium text-secondary-foreground">
            Calculated Dwell / Session Duration:{" "}
            <span className="font-bold text-foreground">
              {formatDurationMinutes(liveDwellMinutes)}
            </span>
          </div>
        </div>
      )}

      {error && (
        <Alert variant="destructive" className="my-2">
          <AlertTriangle />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <DrawerFooter>
        <Button
          size="lg"
          loading={saving}
          loadingText="Saving..."
          onClick={handleSave}
        >
          Save Timestamp
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </DrawerFooter>
    </>
  );
}

export function TimeEditDrawer({
  target,
  onClose,
}: {
  target: TimeEditTarget | null;
  onClose: () => void;
}) {
  const formKey = target
    ? target.kind === "single"
      ? `${target.title}-${target.dateStr}-${target.currentIso}`
      : `${target.title}-${target.dateStr}-${target.fillStartedAt}-${target.drainStartedAt}-${target.drainEndedAt}`
    : "empty";

  return (
    <Drawer open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
      <DrawerContent>
        {target && <TimeEditForm key={formKey} target={target} onClose={onClose} />}
      </DrawerContent>
    </Drawer>
  );
}
