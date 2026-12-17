"use client";

import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Droplets,
  KeyRound,
  Loader2,
  LogOut,
  PlusCircle,
  ShieldCheck,
  Users,
} from "lucide-react";
import { StepProgressHeader } from "@/components/shared/StepProgressHeader";
import { ThemeToggle } from "@/components/theme/ThemeProvider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  createId,
  createInitialCustomSetup,
  db,
  seedSampleData,
  setAppMeta,
} from "@/lib/db";
import { formatAppError } from "@/lib/errors";
import { triggerHaptic } from "@/lib/native";
import { signOutSupabase } from "@/lib/supabase";
import {
  createRemotePatientRoom,
  pullPatientData,
  pushPendingChanges,
  redeemRemoteInvite,
} from "@/lib/sync";
import type { PdMode, RoomMembership } from "@/lib/types";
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

const CREATE_ROOM_STEPS = [
  { id: 1, title: "Names" },
  { id: 2, title: "PD Type" },
  { id: 3, title: "Targets" },
  { id: 4, title: "Finish" },
] as const;

export function RoomHub({
  memberships,
  userId,
  isCloudMode,
  initialInviteCode,
  onRoomActivated,
  onCancel,
}: {
  memberships: RoomMembership[];
  userId?: string;
  isCloudMode: boolean;
  initialInviteCode?: string | null;
  onRoomActivated: (patientId: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"create" | "join">(
    initialInviteCode ? "join" : "create"
  );

  // Create Patient Room state
  const [createStep, setCreateStep] = useState<1 | 2 | 3 | 4>(1);
  const [ownerDisplayName, setOwnerDisplayName] = useState("Primary Owner");
  const [fullName, setFullName] = useState("");
  const [age, setAge] = useState("");
  const [pdMode, setPdMode] = useState<PdMode>("CAPD");
  const [dryWeight, setDryWeight] = useState("68.0");
  const [fluidLimit, setFluidLimit] = useState("1000");
  const [acceptedDisclaimer, setAcceptedDisclaimer] = useState(false);

  // Join Room state
  const [inviteCode, setInviteCode] = useState(initialInviteCode ?? "");
  const [memberDisplayName, setMemberDisplayName] = useState("Family Caregiver");

  const [error, setError] = useState<string | null>(null);
  const [loadingAction, setLoadingAction] = useState<
    "open" | "create" | "sample" | "join" | "signout" | null
  >(null);
  const [openingPatientId, setOpeningPatientId] = useState<string | null>(null);

  const busy = loadingAction !== null;

  function handleNextCreateStep() {
    setError(null);
    if (createStep === 1) {
      if (!fullName.trim()) {
        setError("Please enter the patient's name before moving to Step 2.");
        return;
      }
      if (age.trim()) {
        const parsedAge = Number(age);
        if (!Number.isFinite(parsedAge) || parsedAge < 1 || parsedAge > 120) {
          setError("Please enter a valid patient age (1–120).");
          return;
        }
      }
      void triggerHaptic("light");
      setCreateStep(2);
      return;
    }

    if (createStep === 2) {
      void triggerHaptic("light");
      setCreateStep(3);
      return;
    }

    if (createStep === 3) {
      const wt = Number(dryWeight);
      const fl = Number(fluidLimit);
      if (!Number.isFinite(wt) || wt <= 15 || wt > 250) {
        setError("Please enter a valid target dry weight in kg (15–250).");
        return;
      }
      if (!Number.isFinite(fl) || fl < 0 || fl > 5000) {
        setError("Please enter a valid daily fluid limit in ml (0–5000).");
        return;
      }
      void triggerHaptic("light");
      setCreateStep(4);
    }
  }

  async function handleSelectExistingRoom(patientId: string) {
    setLoadingAction("open");
    setOpeningPatientId(patientId);
    setError(null);
    try {
      await setAppMeta("activePatientId", patientId);
      if (isCloudMode) {
        await pullPatientData(patientId);
      }
      await onRoomActivated(patientId);
    } catch (err) {
      setError(formatAppError(err, "Could not open patient room."));
    } finally {
      setLoadingAction(null);
      setOpeningPatientId(null);
    }
  }

  async function handleCreateCustomRoom() {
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

    setLoadingAction("create");
    try {
      const patientId = await createInitialCustomSetup({
        patientId: createId(),
        fullName: fullName.trim(),
        age: age.trim() ? Number(age) : undefined,
        pdMode,
        targetDryWeightKg: wt,
        dailyFluidLimitMl: fl,
        ownerDisplayName: ownerDisplayName.trim() || "Primary Owner",
        ownerUserId: userId,
        replaceAllLocal: false,
      });

      if (isCloudMode) {
        const profile = await db.patientProfile.get(patientId);
        if (profile) {
          await createRemotePatientRoom(
            profile,
            ownerDisplayName.trim() || "Primary Owner"
          );
        }
      }

      await triggerHaptic("success");
      await onRoomActivated(patientId);
    } catch (err) {
      setError(formatAppError(err, "Could not create patient room."));
    } finally {
      setLoadingAction(null);
    }
  }

  async function handleCreateSampleRoom() {
    setError(null);
    if (!acceptedDisclaimer) {
      setError("Please confirm the Medical Disclaimer before continuing.");
      return;
    }

    setLoadingAction("sample");
    try {
      const patientId = await seedSampleData({
        patientId: createId(),
        ownerDisplayName: ownerDisplayName.trim() || "Primary Owner",
        ownerUserId: userId,
        replaceAllLocal: false,
      });

      if (isCloudMode) {
        const profile = await db.patientProfile.get(patientId);
        if (profile) {
          await createRemotePatientRoom(
            profile,
            ownerDisplayName.trim() || "Primary Owner"
          );
          await pushPendingChanges(patientId, "OWNER");
        }
      }

      await triggerHaptic("success");
      await onRoomActivated(patientId);
    } catch (err) {
      setError(formatAppError(err, "Could not create sample room."));
    } finally {
      setLoadingAction(null);
    }
  }

  async function handleJoinRoom() {
    setError(null);
    if (!isCloudMode) {
      setError(
        "Joining another user's room via invite code requires Supabase cloud mode."
      );
      return;
    }
    if (!inviteCode.trim()) {
      setError("Enter the invite code shared by the patient room owner.");
      return;
    }
    if (!memberDisplayName.trim()) {
      setError("Enter a display name (e.g. Son, Spouse, Nurse).");
      return;
    }

    setLoadingAction("join");
    try {
      const res = await redeemRemoteInvite(inviteCode, memberDisplayName);
      await pullPatientData(res.patientId);
      await setAppMeta("activePatientId", res.patientId);
      await triggerHaptic("success");
      await onRoomActivated(res.patientId);
    } catch (err) {
      setError(
        formatAppError(err, "Invalid, expired, or revoked invite code.")
      );
    } finally {
      setLoadingAction(null);
    }
  }

  async function handleSignOut() {
    setError(null);
    setLoadingAction("signout");
    try {
      await signOutSupabase();
    } catch (err) {
      setError(formatAppError(err, "Could not sign out."));
    } finally {
      setLoadingAction(null);
    }
  }

  return (
    <div className="min-h-dvh bg-background px-4 py-6 pt-safe pb-safe">
      <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-teal-200/80 bg-gradient-to-br from-teal-700 via-teal-600 to-cyan-700 px-4 py-4 text-white shadow-md dark:border-teal-800/80 dark:from-teal-900 dark:via-teal-800 dark:to-cyan-950">
          <div className="flex items-center gap-3">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/25">
              <Droplets className="size-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">
                Patient Care Rooms
              </h1>
              <p className="text-xs text-teal-100">
                {isCloudMode
                  ? "Create a room or join with an invite code (no emails shared)"
                  : "Local Offline Workspace"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <ThemeToggle className="border-white/20 bg-white/10 text-white hover:bg-white/20" />
            {onCancel && (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={onCancel}
                className="min-h-[44px]"
              >
                Back
              </Button>
            )}
            {isCloudMode && (
              <Button
                size="icon"
                variant="ghost"
                aria-label="Sign out"
                loading={loadingAction === "signout"}
                onClick={() => void handleSignOut()}
                className="border border-white/20 bg-white/10 text-white hover:bg-white/20"
              >
                <LogOut className="size-4" />
              </Button>
            )}
          </div>
        </div>

        {/* Existing Rooms */}
        {memberships.length > 0 && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="size-4 text-primary" />
                Your Care Rooms ({memberships.length})
              </CardTitle>
              <CardDescription>
                Tap any room to switch active patient profile.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {memberships.map((m) => (
                <button
                  key={m.patientId}
                  type="button"
                  disabled={busy}
                  onClick={() => handleSelectExistingRoom(m.patientId)}
                  className="flex min-h-[56px] w-full items-center justify-between gap-3 rounded-xl border border-border bg-secondary/50 px-3.5 py-2.5 text-left transition-colors hover:bg-accent"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar className="size-9 shrink-0">
                      <AvatarFallback>
                        {m.patientName
                          .split(/\s+/)
                          .filter(Boolean)
                          .slice(0, 2)
                          .map((w) => w[0]?.toUpperCase() ?? "")
                          .join("") || "PT"}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-bold text-foreground">
                          {m.patientName}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {m.pdMode}
                        </Badge>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Role: <span className="font-semibold">{m.role}</span> •
                        Shown as &ldquo;{m.displayName}&rdquo;
                      </div>
                    </div>
                  </div>
                  {openingPatientId === m.patientId ? (
                    <Loader2 className="size-4 shrink-0 animate-spin text-primary" />
                  ) : (
                    <ArrowRight className="size-4 shrink-0 text-primary" />
                  )}
                </button>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Create vs Join Tabs */}
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as "create" | "join")}
        >
          <TabsList>
            <TabsTrigger value="create">
              <PlusCircle className="mr-1.5 size-4" />
              Create Patient Room
            </TabsTrigger>
            <TabsTrigger value="join">
              <KeyRound className="mr-1.5 size-4" />
              Join with Code
            </TabsTrigger>
          </TabsList>

          <TabsContent value="create" className="space-y-4">
            <Card>
              <CardHeader className="space-y-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Activity className="size-5 text-primary" />
                    New Patient Room Setup
                  </CardTitle>
                  <CardDescription>
                    Answer one step at a time — your choices are saved as you
                    go.
                  </CardDescription>
                </div>
                <StepProgressHeader
                  steps={CREATE_ROOM_STEPS}
                  currentStep={createStep}
                  onSelectStep={(s) => {
                    setError(null);
                    setCreateStep(s as 1 | 2 | 3 | 4);
                  }}
                />
              </CardHeader>

              <CardContent className="space-y-4">
                {createStep === 1 && (
                  <div className="space-y-3.5">
                    <div className="space-y-1">
                      <Label htmlFor="hub-owner-name">
                        Your Display Name in Room (No Gmail Shown)
                      </Label>
                      <Input
                        id="hub-owner-name"
                        placeholder="e.g. Primary Owner / Rahul"
                        value={ownerDisplayName}
                        onChange={(e) => setOwnerDisplayName(e.target.value)}
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="col-span-2 space-y-1">
                        <Label htmlFor="hub-patient-name">Patient Name</Label>
                        <Input
                          id="hub-patient-name"
                          placeholder="e.g. Rajesh Sharma"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="hub-age">Age</Label>
                        <Input
                          id="hub-age"
                          type="number"
                          inputMode="numeric"
                          placeholder="58"
                          value={age}
                          onChange={(e) => setAge(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {createStep === 2 && (
                  <div className="space-y-2">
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
                              "flex min-h-[52px] w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                              selected
                                ? "border-primary bg-primary text-primary-foreground shadow-xs"
                                : "border-border bg-card text-foreground hover:bg-secondary/60"
                            )}
                          >
                            <div>
                              <div className="text-sm font-bold">
                                {opt.title}
                              </div>
                              <div
                                className={cn(
                                  "text-xs",
                                  selected
                                    ? "text-primary-foreground/85"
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
                )}

                {createStep === 3 && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="hub-dry-wt">Target Dry Weight (kg)</Label>
                      <Input
                        id="hub-dry-wt"
                        type="number"
                        step="0.1"
                        inputMode="decimal"
                        value={dryWeight}
                        onChange={(e) => setDryWeight(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="hub-fluid">Daily Fluid Limit (ml)</Label>
                      <Input
                        id="hub-fluid"
                        type="number"
                        inputMode="numeric"
                        value={fluidLimit}
                        onChange={(e) => setFluidLimit(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                {createStep === 4 && (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-border bg-secondary/45 p-3 text-xs">
                      <div className="font-bold text-foreground">
                        Summary: {fullName || "Patient"} ({pdMode})
                      </div>
                      <div className="mt-0.5 text-muted-foreground">
                        Owner: {ownerDisplayName || "Primary Owner"} • Dry Wt{" "}
                        {dryWeight} kg • Limit {fluidLimit} ml/day
                      </div>
                    </div>

                    <Alert variant="warning">
                      <AlertTriangle />
                      <AlertTitle>Important Medical Disclaimer</AlertTitle>
                      <AlertDescription className="space-y-2.5 pt-1">
                        <p>
                          This app is a{" "}
                          <strong>personal care-log journal</strong> — not a
                          medical device. Always contact your nephrologist or PD
                          nurse for cloudy effluent or clinical decisions.
                        </p>
                        <label
                          htmlFor="room-disclaimer-toggle"
                          className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-amber-300 bg-card px-3 py-2 dark:border-amber-800"
                        >
                          <span className="flex items-center gap-2 text-xs font-semibold text-foreground">
                            <ShieldCheck className="size-4 text-primary" />I
                            understand &amp; agree
                          </span>
                          <Switch
                            id="room-disclaimer-toggle"
                            checked={acceptedDisclaimer}
                            onCheckedChange={setAcceptedDisclaimer}
                          />
                        </label>
                      </AlertDescription>
                    </Alert>
                  </div>
                )}

                {error && (
                  <Alert variant="destructive">
                    <AlertTriangle />
                    <AlertTitle>Step {createStep} Check</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}

                {createStep < 4 ? (
                  <div className="space-y-2 pt-1">
                    <div className="flex gap-2">
                      {createStep > 1 && (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            setError(null);
                            setCreateStep((s) => (s - 1) as 1 | 2 | 3 | 4);
                          }}
                        >
                          <ArrowLeft className="size-4" />
                          Back
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="lg"
                        disabled={busy}
                        onClick={handleNextCreateStep}
                        className="flex-1"
                      >
                        Save &amp; Next ({createStep}/4)
                        <ArrowRight className="size-4" />
                      </Button>
                    </div>
                    {createStep === 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          setError(null);
                          setCreateStep(4);
                        }}
                        className="w-full text-xs text-primary"
                      >
                        Or skip to Step 4 to load 7-Day Sample Demo
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2 pt-1">
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setError(null);
                          setCreateStep(3);
                        }}
                      >
                        <ArrowLeft className="size-4" />
                        Back
                      </Button>
                      <Button
                        size="lg"
                        disabled={busy}
                        loading={loadingAction === "create"}
                        loadingText="Creating Room..."
                        onClick={handleCreateCustomRoom}
                        className="flex-1"
                      >
                        Create Patient Room
                      </Button>
                    </div>
                    <Button
                      size="lg"
                      variant="outline"
                      disabled={busy}
                      loading={loadingAction === "sample"}
                      loadingText="Setting Up Demo..."
                      onClick={handleCreateSampleRoom}
                      className="w-full"
                    >
                      Create Sample Demo Room (7-Day Data)
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="join" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <KeyRound className="size-5 text-primary" />
                  Join a Patient Care Room
                </CardTitle>
                <CardDescription>
                  Enter the invite code shared by the Room Owner. Your role
                  (Caregiver or Read-Only Viewer) is attached to that code.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3.5">
                <div className="space-y-1">
                  <Label htmlFor="join-code">Invite Code</Label>
                  <Input
                    id="join-code"
                    placeholder="e.g. PD-7K9M2A"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    className="font-mono text-base uppercase tracking-wider"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="join-display-name">
                    Your Display Name (No Gmail Shown)
                  </Label>
                  <Input
                    id="join-display-name"
                    placeholder="e.g. Spouse / Son / Dr. Mehta"
                    value={memberDisplayName}
                    onChange={(e) => setMemberDisplayName(e.target.value)}
                  />
                </div>

                {error && (
                  <Alert variant="destructive">
                    <AlertTriangle />
                    <AlertTitle>Could Not Join Room</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}

                <Button
                  size="lg"
                  disabled={busy}
                  loading={loadingAction === "join"}
                  loadingText="Joining Room..."
                  onClick={handleJoinRoom}
                  className="w-full"
                >
                  Join Care Room
                </Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
