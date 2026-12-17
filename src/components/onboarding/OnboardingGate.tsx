"use client";

import { useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Droplets, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { createInitialCustomSetup, seedSampleData } from "@/lib/db";
import { triggerHaptic } from "@/lib/native";
import { syncRoutineNotifications } from "@/lib/notifications";
import type { PdMode } from "@/lib/types";
import { cn } from "@/lib/utils";

const PD_MODE_OPTIONS: {
  value: PdMode;
  title: string;
  subtitle: string;
}[] = [
  {
    value: "CAPD",
    title: "CAPD",
    subtitle: "Manual daytime bag exchanges (3–4x/day)",
  },
  {
    value: "APD",
    title: "APD (Cycler)",
    subtitle: "Automated overnight cycler machine",
  },
  {
    value: "HYBRID",
    title: "Hybrid / CCPD",
    subtitle: "Overnight cycler + daytime manual exchange",
  },
];

export function OnboardingGate() {
  const [fullName, setFullName] = useState("");
  const [age, setAge] = useState("");
  const [pdMode, setPdMode] = useState<PdMode>("CAPD");
  const [dryWeight, setDryWeight] = useState("68.0");
  const [fluidLimit, setFluidLimit] = useState("1000");
  const [acceptedDisclaimer, setAcceptedDisclaimer] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleCustomStart() {
    setError(null);
    if (!acceptedDisclaimer) {
      setError("Please confirm the Medical Disclaimer before continuing.");
      return;
    }
    const wt = Number(dryWeight);
    const fl = Number(fluidLimit);
    if (!fullName.trim()) {
      setError("Please enter the patient's name.");
      return;
    }
    if (!Number.isFinite(wt) || wt <= 15 || wt > 250) {
      setError("Please enter a valid target dry weight in kg.");
      return;
    }
    if (!Number.isFinite(fl) || fl < 0 || fl > 5000) {
      setError("Please enter a valid daily fluid limit in ml.");
      return;
    }

    setBusy(true);
    try {
      await createInitialCustomSetup({
        fullName: fullName.trim(),
        age: age.trim() ? Number(age) : undefined,
        pdMode,
        targetDryWeightKg: wt,
        dailyFluidLimitMl: fl,
      });
      await syncRoutineNotifications();
      await triggerHaptic("success");
    } catch {
      setError("Failed to save profile. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSampleStart() {
    setError(null);
    if (!acceptedDisclaimer) {
      setError("Please confirm the Medical Disclaimer before continuing.");
      return;
    }
    setBusy(true);
    try {
      await seedSampleData();
      await syncRoutineNotifications();
      await triggerHaptic("success");
    } catch {
      setError("Could not initialize sample data. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh bg-background px-4 py-6 pt-safe pb-safe">
      <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
        {/* Brand Header */}
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-4 shadow-xs">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Droplets className="size-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              PD &amp; Kidney Care Log
            </h1>
            <p className="text-xs text-muted-foreground">
              Offline CKD Stage 5, Peritoneal Dialysis &amp; BP Companion
            </p>
          </div>
        </div>

        {/* Medical Disclaimer Compliance Card */}
        <Card className="border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/35">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-amber-950 dark:text-amber-200">
              <AlertTriangle className="size-5 shrink-0 text-amber-600 dark:text-amber-400" />
              Important Medical Disclaimer
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-amber-950/90 dark:text-amber-100/90">
            <p className="leading-relaxed">
              This app is a <strong>personal care-log journal</strong> designed to
              record peritoneal dialysis exchanges, blood pressure, weight, fluid
              balance, and medication adherence on your device.
            </p>
            <p className="leading-relaxed">
              It is <strong>not a medical device</strong>, does not diagnose,
              treat, or prescribe, and never replaces clinical judgment. Always
              consult your nephrologist or PD nurse before changing dialysate
              strength, dry weight, or medications. Seek immediate medical care
              if effluent looks cloudy or you feel unwell.
            </p>
            <label
              htmlFor="disclaimer-toggle"
              className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-amber-300 bg-card px-3 py-2 dark:border-amber-800"
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <ShieldCheck className="size-4 text-primary" />
                I understand &amp; agree to continue
              </span>
              <Switch
                id="disclaimer-toggle"
                checked={acceptedDisclaimer}
                onCheckedChange={setAcceptedDisclaimer}
              />
            </label>
          </CardContent>
        </Card>

        {/* Patient Setup Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="size-5 text-primary" />
              Patient Profile Setup
            </CardTitle>
            <CardDescription>
              All records stay offline in local device storage. You can adjust
              any setting later in My Routine.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="onboard-name">Patient Name</Label>
                <Input
                  id="onboard-name"
                  placeholder="e.g. Rajesh Sharma"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="onboard-age">Age</Label>
                <Input
                  id="onboard-age"
                  type="number"
                  inputMode="numeric"
                  placeholder="58"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Peritoneal Dialysis Modality</Label>
              <div className="grid grid-cols-1 gap-2">
                {PD_MODE_OPTIONS.map((opt) => {
                  const selected = pdMode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPdMode(opt.value)}
                      className={cn(
                        "flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                        selected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:bg-secondary/60"
                      )}
                    >
                      <div>
                        <div className="text-sm font-bold">{opt.title}</div>
                        <div
                          className={cn(
                            "text-xs",
                            selected
                              ? "text-primary-foreground/80"
                              : "text-muted-foreground"
                          )}
                        >
                          {opt.subtitle}
                        </div>
                      </div>
                      {selected && (
                        <CheckCircle2 className="size-5 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="onboard-dry-weight">Target Dry Weight (kg)</Label>
                <Input
                  id="onboard-dry-weight"
                  type="number"
                  step="0.1"
                  inputMode="decimal"
                  value={dryWeight}
                  onChange={(e) => setDryWeight(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="onboard-fluid-limit">Daily Fluid Limit (ml)</Label>
                <Input
                  id="onboard-fluid-limit"
                  type="number"
                  step="50"
                  inputMode="numeric"
                  value={fluidLimit}
                  onChange={(e) => setFluidLimit(e.target.value)}
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
                {error}
              </div>
            )}

            <div className="flex flex-col gap-2.5 pt-1">
              <Button
                size="lg"
                disabled={busy}
                onClick={handleCustomStart}
                className="w-full"
              >
                Save &amp; Start My Routine
              </Button>
              <Button
                size="lg"
                variant="outline"
                disabled={busy}
                onClick={handleSampleStart}
                className="w-full"
              >
                Start with Sample Routine (7-Day Demo)
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
