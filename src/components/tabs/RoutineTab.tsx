"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  BellOff,
  CheckCircle2,
  Database,
  Download,
  Droplets,
  Edit3,
  FileText,
  HeartPulse,
  Lock,
  Pill,
  Plus,
  RotateCcw,
  ShieldCheck,
  SunMoon,
  Trash2,
  Upload,
  User,
} from "lucide-react";
import { RoomSharingCard } from "@/components/rooms/RoomSharingCard";
import { StepProgressHeader } from "@/components/shared/StepProgressHeader";
import { ThemeModeSelector } from "@/components/theme/ThemeProvider";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { createId, db, exportBackupJson, importBackupJson, seedSampleData } from "@/lib/db";
import { formatAppError } from "@/lib/errors";
import { isNativePlatform, triggerHaptic } from "@/lib/native";
import {
  syncRoutineNotifications,
  type NotificationSyncResult,
} from "@/lib/notifications";
import {
  MEDICATION_CATEGORIES,
  SOLUTION_TYPES,
  type ActiveActorContext,
  type AllDatabaseRecords,
  type Medication,
  type MedicationCategory,
  type PatientProfile,
  type PdMode,
  type ScheduleSlot,
  type SolutionType,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

const PD_SLOT_STEPS = [
  { id: 1, title: "Slot Info" },
  { id: 2, title: "Bag & Time" },
] as const;

const MED_STEPS = [
  { id: 1, title: "Medicine" },
  { id: 2, title: "Schedule" },
] as const;

function PatientSettingsCard({
  profile,
  isOwner,
  onSaved,
}: {
  profile: PatientProfile;
  isOwner: boolean;
  onSaved: () => Promise<void>;
}) {
  const [fullName, setFullName] = useState(profile.fullName);
  const [age, setAge] = useState(profile.age ? String(profile.age) : "");
  const [pdMode, setPdMode] = useState<PdMode>(profile.pdMode);
  const [dryWeight, setDryWeight] = useState(String(profile.targetDryWeightKg));
  const [bpSys, setBpSys] = useState(String(profile.bpTargetSys));
  const [bpDia, setBpDia] = useState(String(profile.bpTargetDia));
  const [fluidLimit, setFluidLimit] = useState(String(profile.dailyFluidLimitMl));
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);

  async function handleSaveProfile() {
    if (!isOwner) return;
    const wt = Number(dryWeight);
    const sys = Number(bpSys);
    const dia = Number(bpDia);
    const fl = Number(fluidLimit);
    if (!fullName.trim() || !Number.isFinite(wt) || wt <= 15) {
      setProfileSavedMsg("Please enter a valid patient name and dry weight.");
      return;
    }

    const nowIso = new Date().toISOString();
    await db.patientProfile.put({
      ...profile,
      fullName: fullName.trim(),
      age: age.trim() ? Number(age) : undefined,
      pdMode,
      targetDryWeightKg: Number(wt.toFixed(1)),
      bpTargetSys: Number.isFinite(sys) && sys > 60 ? Math.round(sys) : 130,
      bpTargetDia: Number.isFinite(dia) && dia > 40 ? Math.round(dia) : 80,
      dailyFluidLimitMl: Number.isFinite(fl) && fl >= 0 ? Math.round(fl) : 1000,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    });

    await db.roomMemberships.update(profile.id, {
      patientName: fullName.trim(),
      pdMode,
    });

    const existingSlots = (
      await db.scheduleSlots.where("patientId").equals(profile.id).toArray()
    ).filter((s) => !s.deletedAt);

    if (
      (pdMode === "APD" || pdMode === "HYBRID") &&
      !existingSlots.some((s) => s.slotType === "APD_SESSION" && s.isActive)
    ) {
      await db.scheduleSlots.put({
        id: createId(),
        patientId: profile.id,
        slotType: "APD_SESSION",
        label: "Overnight APD Cycler",
        scheduledTime: "21:30",
        reminderEnabled: true,
        defaultDextrose: "1.5%",
        defaultFillMl: 10000,
        sortOrder: 10,
        isActive: true,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      });
    }
    if (
      (pdMode === "CAPD" || pdMode === "HYBRID") &&
      !existingSlots.some((s) => s.slotType === "CAPD_EXCHANGE" && s.isActive)
    ) {
      await db.scheduleSlots.put({
        id: createId(),
        patientId: profile.id,
        slotType: "CAPD_EXCHANGE",
        label:
          pdMode === "HYBRID"
            ? "Daytime Manual Exchange"
            : "Morning Exchange",
        scheduledTime: pdMode === "HYBRID" ? "13:00" : "07:30",
        reminderEnabled: true,
        defaultDextrose: "1.5%",
        defaultFillMl: 2000,
        sortOrder: 3,
        isActive: true,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      });
    }

    await onSaved();
    await triggerHaptic("success");
    setProfileSavedMsg("Profile settings saved.");
    setTimeout(() => setProfileSavedMsg(null), 3000);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <User className="size-5 text-primary" />
            Patient Settings
          </span>
          {!isOwner && (
            <Badge variant="outline" className="text-[10px]">
              <Lock className="mr-1 size-3" /> Owner Only
            </Badge>
          )}
        </CardTitle>
        <CardDescription>
          Targets used across Today summary and Doctor Reports.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-3 gap-2.5">
          <div className="col-span-2 space-y-1">
            <Label htmlFor="rt-name" className="text-xs">
              Patient Name
            </Label>
            <Input
              id="rt-name"
              disabled={!isOwner}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rt-age" className="text-xs">
              Age
            </Label>
            <Input
              id="rt-age"
              type="number"
              inputMode="numeric"
              disabled={!isOwner}
              value={age}
              onChange={(e) => setAge(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1">
          <Label className="text-xs">PD Modality</Label>
          <ToggleGroup
            type="single"
            value={pdMode}
            onValueChange={(v) => {
              if (v) setPdMode(v as PdMode);
            }}
            disabled={!isOwner}
            className="grid grid-cols-3 gap-2"
          >
            {(["CAPD", "APD", "HYBRID"] as const).map((m) => (
              <ToggleGroupItem
                key={m}
                value={m}
                className="w-full font-bold"
              >
                {m}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <Label htmlFor="rt-drywt" className="text-xs">
              Target Dry Weight (kg)
            </Label>
            <Input
              id="rt-drywt"
              type="number"
              step="0.1"
              inputMode="decimal"
              disabled={!isOwner}
              value={dryWeight}
              onChange={(e) => setDryWeight(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rt-fluid-limit" className="text-xs">
              Daily Fluid Limit (ml)
            </Label>
            <Input
              id="rt-fluid-limit"
              type="number"
              inputMode="numeric"
              disabled={!isOwner}
              value={fluidLimit}
              onChange={(e) => setFluidLimit(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <Label htmlFor="rt-bp-sys" className="text-xs">
              BP Target Systolic (&lt;)
            </Label>
            <Input
              id="rt-bp-sys"
              type="number"
              inputMode="numeric"
              disabled={!isOwner}
              value={bpSys}
              onChange={(e) => setBpSys(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rt-bp-dia" className="text-xs">
              BP Target Diastolic (&lt;)
            </Label>
            <Input
              id="rt-bp-dia"
              type="number"
              inputMode="numeric"
              disabled={!isOwner}
              value={bpDia}
              onChange={(e) => setBpDia(e.target.value)}
            />
          </div>
        </div>

        {isOwner && (
          <Button onClick={handleSaveProfile} className="w-full">
            <CheckCircle2 className="size-4" />
            Save Patient Settings
          </Button>
        )}
        {profileSavedMsg && (
          <div className="text-center text-xs font-semibold text-primary">
            {profileSavedMsg}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function RoutineTab({
  profile,
  records,
  actor,
  caregiverAlarmsOptIn,
  onToggleCaregiverAlarms,
  onRoomRemoved,
  onAccountDeleted,
}: {
  profile: PatientProfile;
  records: AllDatabaseRecords;
  actor: ActiveActorContext;
  caregiverAlarmsOptIn: boolean;
  onToggleCaregiverAlarms: (enabled: boolean) => Promise<void>;
  onRoomRemoved: () => Promise<void>;
  onAccountDeleted: () => Promise<void>;
}) {
  const isOwner = actor.role === "OWNER";
  const [notifStatus, setNotifStatus] = useState<NotificationSyncResult | null>(
    null
  );

  // Add / Edit PD Slot Drawer
  const [pdSlotDrawerOpen, setPdSlotDrawerOpen] = useState(false);
  const [pdSlotStep, setPdSlotStep] = useState<1 | 2>(1);
  const [pdSlotError, setPdSlotError] = useState<string | null>(null);
  const [editingSlot, setEditingSlot] = useState<ScheduleSlot | null>(null);
  const [slotTypeDraft, setSlotTypeDraft] = useState<
    "CAPD_EXCHANGE" | "APD_SESSION"
  >("CAPD_EXCHANGE");
  const [slotLabelDraft, setSlotLabelDraft] = useState("");
  const [slotTimeDraft, setSlotTimeDraft] = useState("13:00");
  const [slotDextroseDraft, setSlotDextroseDraft] =
    useState<SolutionType>("1.5%");
  const [slotFillDraft, setSlotFillDraft] = useState("2000");
  const [slotReminderDraft, setSlotReminderDraft] = useState(true);

  // Add / Edit Medicine Drawer
  const [medDrawerOpen, setMedDrawerOpen] = useState(false);
  const [medStep, setMedStep] = useState<1 | 2>(1);
  const [medError, setMedError] = useState<string | null>(null);
  const [editingMed, setEditingMed] = useState<Medication | null>(null);
  const [medNameDraft, setMedNameDraft] = useState("");
  const [medDosageDraft, setMedDosageDraft] = useState("");
  const [medCategoryDraft, setMedCategoryDraft] =
    useState<MedicationCategory>("BP");
  const [medInstructionsDraft, setMedInstructionsDraft] = useState("");
  const [medInitialTimeDraft, setMedInitialTimeDraft] = useState("08:30");

  // Legal & Confirmation Modals
  const [legalModal, setLegalModal] = useState<
    "disclaimer" | "privacy" | null
  >(null);
  const [confirmSampleOpen, setConfirmSampleOpen] = useState(false);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function refreshNotifications() {
    const res = await syncRoutineNotifications({
      patientId: profile.id,
      role: actor.role,
      caregiverAlarmsOptIn,
    });
    setNotifStatus(res);
  }

  function openAddPdSlot() {
    if (!isOwner) return;
    setEditingSlot(null);
    setPdSlotStep(1);
    setPdSlotError(null);
    const defaultType =
      profile.pdMode === "APD" ? "APD_SESSION" : "CAPD_EXCHANGE";
    setSlotTypeDraft(defaultType);
    setSlotLabelDraft(
      defaultType === "APD_SESSION" ? "Overnight APD Cycler" : "PD Exchange"
    );
    setSlotTimeDraft(defaultType === "APD_SESSION" ? "21:30" : "14:00");
    setSlotDextroseDraft("1.5%");
    setSlotFillDraft(defaultType === "APD_SESSION" ? "10000" : "2000");
    setSlotReminderDraft(true);
    setPdSlotDrawerOpen(true);
  }

  function openEditPdSlot(slot: ScheduleSlot) {
    if (!isOwner) return;
    setEditingSlot(slot);
    setPdSlotStep(1);
    setPdSlotError(null);
    setSlotTypeDraft(
      slot.slotType === "APD_SESSION" ? "APD_SESSION" : "CAPD_EXCHANGE"
    );
    setSlotLabelDraft(slot.label);
    setSlotTimeDraft(slot.scheduledTime);
    setSlotDextroseDraft(slot.defaultDextrose ?? "1.5%");
    setSlotFillDraft(String(slot.defaultFillMl ?? 2000));
    setSlotReminderDraft(slot.reminderEnabled);
    setPdSlotDrawerOpen(true);
  }

  async function handleSavePdSlot() {
    if (!isOwner) return;
    setPdSlotError(null);
    const fill = Number(slotFillDraft) || 2000;
    try {
      const nowIso = new Date().toISOString();
      const record: ScheduleSlot = {
        id: editingSlot?.id ?? createId(),
        patientId: profile.id,
        slotType: slotTypeDraft,
        label:
          slotLabelDraft.trim() ||
          (slotTypeDraft === "APD_SESSION" ? "APD Session" : "PD Exchange"),
        scheduledTime: slotTimeDraft || "08:00",
        reminderEnabled: slotReminderDraft,
        defaultDextrose: slotDextroseDraft,
        defaultFillMl: Math.round(fill),
        sortOrder: editingSlot?.sortOrder ?? records.scheduleSlots.length + 1,
        isActive: true,
        updatedAt: nowIso,
        deletedAt: null,
        syncStatus: "pending",
      };
      await db.scheduleSlots.put(record);
      await refreshNotifications();
      await triggerHaptic("success");
      setPdSlotDrawerOpen(false);
    } catch (err) {
      setPdSlotError(formatAppError(err, "Could not save PD schedule slot."));
    }
  }

  async function handleUpdateSlotField(
    slot: ScheduleSlot,
    patch: Partial<ScheduleSlot>
  ) {
    if (!isOwner) return;
    await db.scheduleSlots.update(slot.id, {
      ...patch,
      updatedAt: new Date().toISOString(),
      syncStatus: "pending",
    });
    await refreshNotifications();
  }

  async function handleDeleteSlot(slot: ScheduleSlot) {
    if (!isOwner) return;
    const nowIso = new Date().toISOString();
    const hasLogs = records.pdLogs.some(
      (l) => !l.deletedAt && l.slotId === slot.id
    );
    if (hasLogs) {
      await db.scheduleSlots.update(slot.id, {
        isActive: false,
        reminderEnabled: false,
        updatedAt: nowIso,
        syncStatus: "pending",
      });
    } else {
      await db.scheduleSlots.update(slot.id, {
        isActive: false,
        reminderEnabled: false,
        deletedAt: nowIso,
        updatedAt: nowIso,
        syncStatus: "pending",
      });
    }
    await refreshNotifications();
    await triggerHaptic("medium");
  }

  function openAddMed() {
    if (!isOwner) return;
    setEditingMed(null);
    setMedStep(1);
    setMedError(null);
    setMedNameDraft("");
    setMedDosageDraft("");
    setMedCategoryDraft("BP");
    setMedInstructionsDraft("");
    setMedInitialTimeDraft("08:30");
    setMedDrawerOpen(true);
  }

  function openEditMed(med: Medication) {
    if (!isOwner) return;
    setEditingMed(med);
    setMedStep(1);
    setMedError(null);
    setMedNameDraft(med.name);
    setMedDosageDraft(med.dosage);
    setMedCategoryDraft(med.category);
    setMedInstructionsDraft(med.instructions ?? "");
    setMedDrawerOpen(true);
  }

  async function handleSaveMed() {
    if (!isOwner) return;
    setMedError(null);
    if (!medNameDraft.trim()) {
      setMedError("Please enter a medicine name.");
      setMedStep(1);
      return;
    }
    try {
      const nowIso = new Date().toISOString();
      if (editingMed) {
        await db.medications.update(editingMed.id, {
          name: medNameDraft.trim(),
          dosage: medDosageDraft.trim() || "1 tab",
          category: medCategoryDraft,
          instructions: medInstructionsDraft.trim() || undefined,
          updatedAt: nowIso,
          syncStatus: "pending",
        });
      } else {
        const medId = createId();
        await db.medications.put({
          id: medId,
          patientId: profile.id,
          name: medNameDraft.trim(),
          dosage: medDosageDraft.trim() || "1 tab",
          category: medCategoryDraft,
          instructions: medInstructionsDraft.trim() || undefined,
          isActive: true,
          updatedAt: nowIso,
          deletedAt: null,
          syncStatus: "pending",
        });
        await db.medicationDoseTimes.put({
          id: createId(),
          patientId: profile.id,
          medicationId: medId,
          scheduledTime: medInitialTimeDraft || "08:30",
          reminderEnabled: true,
          updatedAt: nowIso,
          deletedAt: null,
          syncStatus: "pending",
        });
      }
      await refreshNotifications();
      await triggerHaptic("success");
      setMedDrawerOpen(false);
    } catch (err) {
      setMedError(formatAppError(err, "Could not save medication."));
    }
  }

  async function handleDeleteMed(med: Medication) {
    if (!isOwner) return;
    const nowIso = new Date().toISOString();
    const hasLogs = records.medicationLogs.some(
      (l) => !l.deletedAt && l.medicationId === med.id
    );
    if (hasLogs) {
      await db.medications.update(med.id, {
        isActive: false,
        updatedAt: nowIso,
        syncStatus: "pending",
      });
    } else {
      await db.medications.update(med.id, {
        isActive: false,
        deletedAt: nowIso,
        updatedAt: nowIso,
        syncStatus: "pending",
      });
      const dts = records.medicationDoseTimes.filter(
        (d) => d.medicationId === med.id && !d.deletedAt
      );
      for (const dt of dts) {
        await db.medicationDoseTimes.update(dt.id, {
          deletedAt: nowIso,
          updatedAt: nowIso,
          syncStatus: "pending",
        });
      }
    }
    await refreshNotifications();
    await triggerHaptic("medium");
  }

  async function handleAddDoseTime(medId: string) {
    if (!isOwner) return;
    const existing = records.medicationDoseTimes.filter(
      (d) => !d.deletedAt && d.medicationId === medId
    );
    const suggested =
      existing.length === 0
        ? "08:30"
        : existing.length === 1
          ? "20:30"
          : "14:00";
    const nowIso = new Date().toISOString();
    await db.medicationDoseTimes.put({
      id: createId(),
      patientId: profile.id,
      medicationId: medId,
      scheduledTime: suggested,
      reminderEnabled: true,
      updatedAt: nowIso,
      deletedAt: null,
      syncStatus: "pending",
    });
    await refreshNotifications();
    await triggerHaptic("light");
  }

  async function handleUpdateDoseTime(
    doseTimeId: string,
    patch: { scheduledTime?: string; reminderEnabled?: boolean }
  ) {
    if (!isOwner) return;
    await db.medicationDoseTimes.update(doseTimeId, {
      ...patch,
      updatedAt: new Date().toISOString(),
      syncStatus: "pending",
    });
    await refreshNotifications();
  }

  async function handleDeleteDoseTime(doseTimeId: string) {
    if (!isOwner) return;
    const nowIso = new Date().toISOString();
    await db.medicationDoseTimes.update(doseTimeId, {
      deletedAt: nowIso,
      updatedAt: nowIso,
      syncStatus: "pending",
    });
    await refreshNotifications();
    await triggerHaptic("light");
  }

  async function handleExportJson() {
    const json = await exportBackupJson(profile.id);
    const fileName = `pd-kidney-backup-${new Date().toISOString().slice(0, 10)}.json`;

    if (isNativePlatform()) {
      const writeRes = await Filesystem.writeFile({
        path: fileName,
        data: json,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      await Share.share({
        title: "PD & Kidney Care JSON Backup",
        url: writeRes.uri,
        dialogTitle: "Save or Share JSON Backup",
      });
      setBackupMessage(`Shared backup: ${fileName}`);
    } else {
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
      setBackupMessage(`Downloaded ${fileName}`);
    }
    await triggerHaptic("success");
    setTimeout(() => setBackupMessage(null), 4000);
  }

  async function handleImportJsonFile(file: File | undefined) {
    if (!file || !isOwner) return;
    try {
      const text = await file.text();
      await importBackupJson(text, profile.id);
      await refreshNotifications();
      await triggerHaptic("success");
      setBackupMessage("Backup restored to this patient room.");
    } catch (err) {
      setBackupMessage(
        err instanceof Error ? err.message : "Failed to import JSON backup."
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
      setTimeout(() => setBackupMessage(null), 5000);
    }
  }

  async function handleLoadSampleConfirm() {
    if (!isOwner) return;
    await seedSampleData({
      patientId: profile.id,
      ownerDisplayName: actor.displayName,
      ownerUserId: actor.userId,
      replaceAllLocal: false,
    });
    await refreshNotifications();
    await triggerHaptic("success");
    setConfirmSampleOpen(false);
    setBackupMessage("Sample CKD5 + PD routine loaded.");
    setTimeout(() => setBackupMessage(null), 4000);
  }

  const pdSlots = records.scheduleSlots
    .filter(
      (s) =>
        !s.deletedAt &&
        s.isActive &&
        (s.slotType === "CAPD_EXCHANGE" || s.slotType === "APD_SESSION")
    )
    .sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));

  const vitalSlots = records.scheduleSlots
    .filter(
      (s) =>
        !s.deletedAt &&
        s.isActive &&
        (s.slotType === "WEIGHT_CHECK" || s.slotType === "BP_CHECK")
    )
    .sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));

  const activeMeds = records.medications.filter(
    (m) => !m.deletedAt && m.isActive
  );

  return (
    <div className="space-y-4 pb-6">
      {notifStatus && (
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-secondary px-3.5 py-2.5 text-xs font-medium text-foreground">
          <Bell className="size-4 shrink-0 text-primary" />
          <span>
            {notifStatus.disabledByRole
              ? "Routine alarms are muted on this device."
              : notifStatus.supported
                ? notifStatus.permissionGranted
                  ? `${notifStatus.scheduledCount} daily Android alarms synced.`
                  : "Notification permission not granted yet — enable in Android Settings."
                : `Routine saved (${notifStatus.scheduledCount} active alarms will schedule automatically on Android).`}
          </span>
        </div>
      )}

      {/* Room Sharing, Invite Codes, Doctor Share Links & Account Controls */}
      <RoomSharingCard
        profile={profile}
        actor={actor}
        caregiverAlarmsOptIn={caregiverAlarmsOptIn}
        onToggleCaregiverAlarms={onToggleCaregiverAlarms}
        onRoomRemoved={onRoomRemoved}
        onAccountDeleted={onAccountDeleted}
      />

      {/* 1. Patient Settings Card */}
      <PatientSettingsCard
        key={`${profile.id}-${profile.fullName}-${profile.age ?? ""}-${profile.pdMode}-${profile.targetDryWeightKg}-${profile.bpTargetSys}-${profile.bpTargetDia}-${profile.dailyFluidLimitMl}`}
        profile={profile}
        isOwner={isOwner}
        onSaved={refreshNotifications}
      />

      {/* 2. PD Schedule Slots Card */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Droplets className="size-5 text-primary" />
              PD Schedule Slots
            </CardTitle>
            <CardDescription>
              {isOwner
                ? "Edit each exchange time, dextrose, and alarm independently."
                : "Managed by Room Owner."}
            </CardDescription>
          </div>
          {isOwner && (
            <Button size="sm" onClick={openAddPdSlot}>
              <Plus className="size-4" /> Add PD Slot
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          {pdSlots.length === 0 && (
            <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              No PD schedule slots configured yet.
            </div>
          )}
          {pdSlots.map((slot) => (
            <div
              key={slot.id}
              className="space-y-2.5 rounded-xl border border-border bg-secondary/35 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-foreground">
                      {slot.label}
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {slot.slotType === "APD_SESSION" ? "APD" : "CAPD"}
                    </Badge>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Default Fill: {slot.defaultFillMl ?? 2000} ml
                  </div>
                </div>

                {isOwner && (
                  <div className="flex items-center gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Edit ${slot.label}`}
                      onClick={() => openEditPdSlot(slot)}
                    >
                      <Edit3 className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Delete ${slot.label}`}
                      onClick={() => handleDeleteSlot(slot)}
                      className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="time"
                  disabled={!isOwner}
                  aria-label={`${slot.label} scheduled time`}
                  value={slot.scheduledTime}
                  onChange={(e) =>
                    handleUpdateSlotField(slot, {
                      scheduledTime: e.target.value,
                    })
                  }
                />
                <div className="flex min-h-[44px] items-center justify-between rounded-xl border border-input bg-card px-3">
                  <span className="flex items-center gap-1.5 text-xs font-semibold">
                    {slot.reminderEnabled ? (
                      <Bell className="size-3.5 text-primary" />
                    ) : (
                      <BellOff className="size-3.5 text-muted-foreground" />
                    )}
                    Alarm
                  </span>
                  <Switch
                    disabled={!isOwner}
                    checked={slot.reminderEnabled}
                    onCheckedChange={(checked) =>
                      handleUpdateSlotField(slot, { reminderEnabled: checked })
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {SOLUTION_TYPES.map((dex) => (
                  <button
                    key={dex}
                    type="button"
                    disabled={!isOwner}
                    onClick={() =>
                      handleUpdateSlotField(slot, { defaultDextrose: dex })
                    }
                    className={cn(
                      "min-h-[44px] rounded-lg border text-xs font-bold transition-colors disabled:opacity-75",
                      slot.defaultDextrose === dex
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground"
                    )}
                  >
                    {dex}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* 3. Medications & Per-Dose Timings Card */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Pill className="size-5 text-foreground" />
              Medications &amp; Dose Times
            </CardTitle>
            <CardDescription>
              {isOwner
                ? "Each dose time can be edited, toggled, or deleted independently."
                : "Prescribed schedule (Owner edits only)."}
            </CardDescription>
          </div>
          {isOwner && (
            <Button size="sm" onClick={openAddMed}>
              <Plus className="size-4" /> Add Medicine
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          {activeMeds.length === 0 && (
            <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              No medications added yet.
            </div>
          )}

          {activeMeds.map((med) => {
            const doseTimes = records.medicationDoseTimes
              .filter((dt) => !dt.deletedAt && dt.medicationId === med.id)
              .sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));

            return (
              <div
                key={med.id}
                className="space-y-2.5 rounded-xl border border-border bg-secondary/35 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-foreground">
                        {med.name}
                      </span>
                      <Badge variant="secondary">{med.dosage}</Badge>
                      <Badge variant="outline" className="text-[10px]">
                        {med.category.replace("_", " ")}
                      </Badge>
                    </div>
                    {med.instructions && (
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {med.instructions}
                      </div>
                    )}
                  </div>

                  {isOwner && (
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Edit ${med.name}`}
                        onClick={() => openEditMed(med)}
                      >
                        <Edit3 className="size-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Delete ${med.name}`}
                        onClick={() => handleDeleteMed(med)}
                        className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  {doseTimes.map((dt, idx) => (
                    <div
                      key={dt.id}
                      className="flex items-center gap-2 rounded-xl border border-border bg-card p-2"
                    >
                      <span className="w-12 shrink-0 text-xs font-semibold text-muted-foreground">
                        Dose {idx + 1}
                      </span>
                      <Input
                        type="time"
                        disabled={!isOwner}
                        aria-label={`${med.name} dose ${idx + 1} time`}
                        value={dt.scheduledTime}
                        onChange={(e) =>
                          handleUpdateDoseTime(dt.id, {
                            scheduledTime: e.target.value,
                          })
                        }
                        className="flex-1 px-2 text-sm"
                      />
                      <div className="flex items-center gap-1.5 px-1">
                        {dt.reminderEnabled ? (
                          <Bell className="size-3.5 text-primary" />
                        ) : (
                          <BellOff className="size-3.5 text-muted-foreground" />
                        )}
                        <Switch
                          disabled={!isOwner}
                          checked={dt.reminderEnabled}
                          aria-label={`Alarm for ${med.name} dose ${idx + 1}`}
                          onCheckedChange={(checked) =>
                            handleUpdateDoseTime(dt.id, {
                              reminderEnabled: checked,
                            })
                          }
                        />
                      </div>
                      {isOwner && (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Remove dose time ${idx + 1}`}
                          disabled={doseTimes.length <= 1}
                          onClick={() => handleDeleteDoseTime(dt.id)}
                          className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>

                {isOwner && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleAddDoseTime(med.id)}
                    className="w-full border-dashed"
                  >
                    <Plus className="size-3.5" /> Add Dose Time
                  </Button>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* 4. Vitals Reminders Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HeartPulse className="size-5 text-foreground" />
            Vitals Reminders
          </CardTitle>
          <CardDescription>
            Independent daily check times for Dry Weight, Morning BP, and
            Evening BP.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {vitalSlots.map((slot) => (
            <div
              key={slot.id}
              className="flex items-center gap-2 rounded-xl border border-border bg-secondary/35 p-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-foreground">
                  {slot.label}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {slot.slotType === "WEIGHT_CHECK"
                    ? "Empty Abdomen (Dry)"
                    : "Seated BP & Pulse"}
                </div>
              </div>
              <Input
                type="time"
                disabled={!isOwner}
                aria-label={`${slot.label} time`}
                value={slot.scheduledTime}
                onChange={(e) =>
                  handleUpdateSlotField(slot, {
                    scheduledTime: e.target.value,
                  })
                }
                className="w-32 px-2 text-sm"
              />
              <Switch
                disabled={!isOwner}
                checked={slot.reminderEnabled}
                aria-label={`${slot.label} alarm`}
                onCheckedChange={(checked) =>
                  handleUpdateSlotField(slot, { reminderEnabled: checked })
                }
              />
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Appearance (Day / Night / Auto) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <SunMoon className="size-5 text-primary" />
            Appearance (Day &amp; Night Mode)
          </CardTitle>
          <CardDescription>
            Switch between crisp Day light, high-contrast Night dark, or Auto
            system theme.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ThemeModeSelector />
        </CardContent>
      </Card>

      {/* 5. Data Backup & Legal Footer */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="size-5 text-primary" />
            Data Backup, App Link &amp; Legal
          </CardTitle>
          <CardDescription>
            Export local JSON backups or share the Android app install link.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <div className={cn("grid gap-2", isOwner ? "grid-cols-2" : "grid-cols-1")}>
            <Button variant="outline" onClick={handleExportJson}>
              <Download className="size-4" />
              Export JSON Backup
            </Button>
            {isOwner && (
              <Button
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="size-4" />
                Import JSON Backup
              </Button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => handleImportJsonFile(e.target.files?.[0])}
            />
          </div>

          {isOwner && (
            <Button
              variant="outline"
              onClick={() => setConfirmSampleOpen(true)}
              className="w-full"
            >
              <RotateCcw className="size-4" />
              Load Sample CKD5 + PD Routine
            </Button>
          )}

          <Link
            href="/download"
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-border bg-secondary px-4 text-sm font-semibold text-foreground hover:bg-accent"
          >
            <Download className="size-4" />
            App Download &amp; Share Page
          </Link>

          {backupMessage && (
            <div className="rounded-xl border border-border bg-secondary px-3 py-2 text-center text-xs font-semibold text-foreground">
              {backupMessage}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setLegalModal("disclaimer")}
            >
              <FileText className="size-4" />
              Medical Disclaimer
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setLegalModal("privacy")}
            >
              <ShieldCheck className="size-4" />
              Privacy Policy
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Add / Edit PD Slot Drawer */}
      <Drawer
        open={pdSlotDrawerOpen}
        onOpenChange={(o) => !o && setPdSlotDrawerOpen(false)}
      >
        <DrawerContent>
          <DrawerHeader className="space-y-3">
            <div>
              <DrawerTitle>
                {editingSlot ? "Edit PD Slot" : "Add PD Schedule Slot"}
              </DrawerTitle>
              <DrawerDescription>
                Step 1 sets slot type &amp; name; Step 2 sets time, concentration,
                and alarm.
              </DrawerDescription>
            </div>
            <StepProgressHeader
              steps={PD_SLOT_STEPS}
              currentStep={pdSlotStep}
              onSelectStep={(s) => {
                setPdSlotError(null);
                setPdSlotStep(s as 1 | 2);
              }}
            />
          </DrawerHeader>

          <div className="space-y-3 py-2">
            {pdSlotStep === 1 && (
              <>
                <div className="space-y-1">
                  <Label>Slot Modality</Label>
                  <ToggleGroup
                    type="single"
                    value={slotTypeDraft}
                    onValueChange={(v) => {
                      if (!v) return;
                      const st = v as "CAPD_EXCHANGE" | "APD_SESSION";
                      setSlotTypeDraft(st);
                      if (!editingSlot) {
                        setSlotFillDraft(st === "APD_SESSION" ? "10000" : "2000");
                      }
                    }}
                    className="grid grid-cols-2 gap-2"
                  >
                    <ToggleGroupItem
                      value="CAPD_EXCHANGE"
                      className="w-full font-bold"
                    >
                      CAPD Exchange
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value="APD_SESSION"
                      className="w-full font-bold"
                    >
                      APD Cycler
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="slot-label">Slot Label</Label>
                  <Input
                    id="slot-label"
                    value={slotLabelDraft}
                    onChange={(e) => setSlotLabelDraft(e.target.value)}
                    placeholder="e.g. Afternoon Exchange"
                  />
                </div>
              </>
            )}

            {pdSlotStep === 2 && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="slot-time">Scheduled Time</Label>
                    <Input
                      id="slot-time"
                      type="time"
                      value={slotTimeDraft}
                      onChange={(e) => setSlotTimeDraft(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="slot-fill">Default Fill (ml)</Label>
                    <Input
                      id="slot-fill"
                      type="number"
                      inputMode="numeric"
                      value={slotFillDraft}
                      onChange={(e) => setSlotFillDraft(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label>Default Dextrose</Label>
                  <ToggleGroup
                    type="single"
                    value={slotDextroseDraft}
                    onValueChange={(v) => {
                      if (v) setSlotDextroseDraft(v as SolutionType);
                    }}
                    className="grid grid-cols-4 gap-2"
                  >
                    {SOLUTION_TYPES.map((dex) => (
                      <ToggleGroupItem
                        key={dex}
                        value={dex}
                        className="w-full font-bold"
                      >
                        {dex}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </div>

                <label className="flex min-h-[44px] items-center justify-between rounded-xl border border-border px-3">
                  <span className="text-sm font-semibold">
                    Enable Daily Alarm Reminder
                  </span>
                  <Switch
                    checked={slotReminderDraft}
                    onCheckedChange={setSlotReminderDraft}
                  />
                </label>
              </>
            )}

            {pdSlotError && (
              <Alert variant="destructive">
                <AlertTriangle />
                <AlertDescription>{pdSlotError}</AlertDescription>
              </Alert>
            )}
          </div>

          <DrawerFooter>
            {pdSlotStep === 1 ? (
              <Button
                size="lg"
                onClick={() => {
                  setPdSlotError(null);
                  if (!slotLabelDraft.trim()) {
                    setPdSlotError("Please enter a slot name (e.g. Afternoon Exchange).");
                    return;
                  }
                  setPdSlotStep(2);
                }}
              >
                Save &amp; Next (1/2)
                <ArrowRight className="size-4" />
              </Button>
            ) : (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setPdSlotError(null);
                    setPdSlotStep(1);
                  }}
                >
                  <ArrowLeft className="size-4" />
                  Back
                </Button>
                <Button size="lg" onClick={handleSavePdSlot} className="flex-1">
                  Save PD Slot
                </Button>
              </div>
            )}
            <Button
              variant="ghost"
              onClick={() => setPdSlotDrawerOpen(false)}
            >
              Cancel
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      {/* Add / Edit Medicine Drawer */}
      <Drawer
        open={medDrawerOpen}
        onOpenChange={(o) => !o && setMedDrawerOpen(false)}
      >
        <DrawerContent>
          <DrawerHeader className="space-y-3">
            <div>
              <DrawerTitle>
                {editingMed ? "Edit Medicine" : "Add Medicine"}
              </DrawerTitle>
              <DrawerDescription>
                Step 1 enters medicine details; Step 2 sets category, time, and
                instructions.
              </DrawerDescription>
            </div>
            <StepProgressHeader
              steps={MED_STEPS}
              currentStep={medStep}
              onSelectStep={(s) => {
                setMedError(null);
                setMedStep(s as 1 | 2);
              }}
            />
          </DrawerHeader>

          <div className="space-y-3 py-2">
            {medStep === 1 && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="med-name">Medicine Name</Label>
                  <Input
                    id="med-name"
                    placeholder="e.g. Amlodipine"
                    value={medNameDraft}
                    onChange={(e) => setMedNameDraft(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="med-dosage">Dosage</Label>
                  <Input
                    id="med-dosage"
                    placeholder="e.g. 10 mg"
                    value={medDosageDraft}
                    onChange={(e) => setMedDosageDraft(e.target.value)}
                  />
                </div>
              </div>
            )}

            {medStep === 2 && (
              <>
                <div className="space-y-1">
                  <Label>Category</Label>
                  <ToggleGroup
                    type="single"
                    value={medCategoryDraft}
                    onValueChange={(v) => {
                      if (v) setMedCategoryDraft(v as MedicationCategory);
                    }}
                    className="flex flex-wrap gap-2"
                  >
                    {MEDICATION_CATEGORIES.map((cat) => (
                      <ToggleGroupItem key={cat.value} value={cat.value}>
                        {cat.label}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </div>

                {!editingMed && (
                  <div className="space-y-1">
                    <Label htmlFor="med-first-time">First Dose Time</Label>
                    <Input
                      id="med-first-time"
                      type="time"
                      value={medInitialTimeDraft}
                      onChange={(e) => setMedInitialTimeDraft(e.target.value)}
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <Label htmlFor="med-instr">Instructions (optional)</Label>
                  <Input
                    id="med-instr"
                    placeholder="e.g. Take with meals / hold if BP < 105"
                    value={medInstructionsDraft}
                    onChange={(e) => setMedInstructionsDraft(e.target.value)}
                  />
                </div>
              </>
            )}

            {medError && (
              <Alert variant="destructive">
                <AlertTriangle />
                <AlertDescription>{medError}</AlertDescription>
              </Alert>
            )}
          </div>

          <DrawerFooter>
            {medStep === 1 ? (
              <Button
                size="lg"
                onClick={() => {
                  setMedError(null);
                  if (!medNameDraft.trim()) {
                    setMedError("Please enter a medicine name first.");
                    return;
                  }
                  setMedStep(2);
                }}
              >
                Save &amp; Next (1/2)
                <ArrowRight className="size-4" />
              </Button>
            ) : (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setMedError(null);
                    setMedStep(1);
                  }}
                >
                  <ArrowLeft className="size-4" />
                  Back
                </Button>
                <Button size="lg" onClick={handleSaveMed} className="flex-1">
                  {editingMed ? "Update Medicine" : "Add Medicine"}
                </Button>
              </div>
            )}
            <Button variant="ghost" onClick={() => setMedDrawerOpen(false)}>
              Cancel
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      {/* Confirm Load Sample Data Dialog */}
      <Dialog open={confirmSampleOpen} onOpenChange={setConfirmSampleOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Load Sample CKD5 + PD Routine?</DialogTitle>
            <DialogDescription>
              This replaces logs and schedules inside this patient room with a
              7-day sample CKD5 CAPD dataset.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmSampleOpen(false)}
            >
              Cancel
            </Button>
            <Button onClick={handleLoadSampleConfirm}>
              Load Sample Data
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Medical Disclaimer / Privacy Policy Dialog */}
      <Dialog
        open={Boolean(legalModal)}
        onOpenChange={(o) => !o && setLegalModal(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {legalModal === "disclaimer"
                ? "Medical Disclaimer"
                : "Privacy Policy & Data Protection"}
            </DialogTitle>
            <DialogDescription>
              {legalModal === "disclaimer"
                ? "Personal clinical tracking companion notice"
                : "How account auth, care rooms, and device storage work"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
            {legalModal === "disclaimer" ? (
              <>
                <p>
                  PD &amp; Kidney Care Log is solely a personal treatment-logging
                  and reporting tool for patients on peritoneal dialysis and
                  their caregivers.
                </p>
                <p>
                  It is not a medical device, does not analyze diagnostic
                  biomarkers, and does not prescribe treatments. Never adjust
                  dialysis solutions, dry weight, or blood pressure medications
                  without explicit approval from your nephrologist or PD clinic.
                </p>
                <p>
                  Contact emergency or PD on-call care immediately for cloudy
                  effluent, fever, severe abdominal pain, chest pain, or severe
                  hypertensive/hypotensive symptoms.
                </p>
              </>
            ) : (
              <>
                <p>
                  Your sign-in email (Gmail) is used strictly for authentication
                  and is <strong>never exposed</strong> to other care room
                  members, invite codes, or doctor share links. Only your chosen
                  display name is shown inside a shared room.
                </p>
                <p>
                  Logs are cached locally on-device (IndexedDB) for offline
                  reliability and synced securely via Supabase Row-Level
                  Security when cloud sync is enabled. You can delete your
                  account and solo-owned data anytime under Room &amp; Account
                  Management.
                </p>
              </>
            )}
          </div>
          <DialogFooter>
            <Button onClick={() => setLegalModal(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
