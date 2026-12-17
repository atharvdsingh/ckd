"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Copy,
  KeyRound,
  Link2,
  LogOut,
  RotateCcw,
  Share2,
  ShieldAlert,
  Stethoscope,
  Trash2,
  UserMinus,
  Users,
} from "lucide-react";
import { Share } from "@capacitor/share";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { clearAllData, clearPatientData } from "@/lib/db";
import { formatAppError } from "@/lib/errors";
import { isNativePlatform, triggerHaptic } from "@/lib/native";
import { getPublicAppUrl, signOutSupabase } from "@/lib/supabase";
import {
  createRemoteDoctorLink,
  createRemoteInvite,
  deleteRemoteAccount,
  listRemoteDoctorLinks,
  listRemoteInvites,
  listRemoteMembers,
  removeRemoteMember,
  revokeRemoteDoctorLink,
  revokeRemoteInvite,
} from "@/lib/sync";
import type {
  ActiveActorContext,
  DoctorShareLinkInfo,
  PatientProfile,
  RoomInviteInfo,
  RoomMemberInfo,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export function RoomSharingCard({
  profile,
  actor,
  caregiverAlarmsOptIn,
  onToggleCaregiverAlarms,
  onRoomRemoved,
  onAccountDeleted,
}: {
  profile: PatientProfile;
  actor: ActiveActorContext;
  caregiverAlarmsOptIn: boolean;
  onToggleCaregiverAlarms: (enabled: boolean) => Promise<void>;
  onRoomRemoved: () => Promise<void>;
  onAccountDeleted: () => Promise<void>;
}) {
  const [members, setMembers] = useState<RoomMemberInfo[]>([]);
  const [invites, setInvites] = useState<RoomInviteInfo[]>([]);
  const [doctorLinks, setDoctorLinks] = useState<DoctorShareLinkInfo[]>([]);

  const [inviteRole, setInviteRole] = useState<"CAREGIVER" | "VIEWER">(
    "CAREGIVER"
  );
  const [inviteHours, setInviteHours] = useState<24 | 168>(24);

  const [docLabel, setDocLabel] = useState("Dr. Nephrologist");
  const [docDays, setDocDays] = useState<7 | 30 | 0>(30);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadingCloud, setLoadingCloud] = useState(actor.isCloudMode);
  const [cloudLoadError, setCloudLoadError] = useState<string | null>(null);
  const [cloudRetrySeq, setCloudRetrySeq] = useState(0);
  const [busy, setBusy] = useState(false);

  const [confirmDeleteRoom, setConfirmDeleteRoom] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);

  const isOwner = actor.role === "OWNER";

  useEffect(() => {
    if (!actor.isCloudMode) return;
    let active = true;

    void listRemoteMembers(profile.id)
      .then((mList) => {
        if (!active) return;
        setMembers(mList);
        setCloudLoadError(null);
        if (!isOwner) return;
        return Promise.all([
          listRemoteInvites(profile.id),
          listRemoteDoctorLinks(profile.id),
        ]).then(([invList, docList]) => {
          if (!active) return;
          setInvites(invList);
          setDoctorLinks(docList);
        });
      })
      .catch((err) => {
        if (!active) return;
        setCloudLoadError(
          formatAppError(
            err,
            "Could not load family room members and sharing links."
          )
        );
      })
      .finally(() => {
        if (active) setLoadingCloud(false);
      });

    return () => {
      active = false;
    };
  }, [profile.id, actor.isCloudMode, isOwner, cloudRetrySeq]);

  function flash(msg: string) {
    setErrorMsg(null);
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 3500);
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      await triggerHaptic("success");
      flash(`${label} copied.`);
    } catch {
      setErrorMsg("Clipboard copy failed — please select and copy manually.");
    }
  }

  async function handleGenerateInvite() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const created = await createRemoteInvite(
        profile.id,
        inviteRole,
        inviteHours,
        5
      );
      setInvites((prev) => [created, ...prev]);
      await triggerHaptic("success");
      flash(`Invite code ${created.code} created.`);
    } catch (err) {
      setErrorMsg(formatAppError(err, "Could not create invite code."));
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeInvite(id: string) {
    setBusy(true);
    setErrorMsg(null);
    try {
      await revokeRemoteInvite(id);
      setInvites((prev) => prev.filter((i) => i.id !== id));
      flash("Invite code revoked.");
    } catch (err) {
      setErrorMsg(formatAppError(err, "Could not revoke invite code."));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateDoctorLink() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const created = await createRemoteDoctorLink(
        profile.id,
        docLabel,
        docDays === 0 ? null : docDays
      );
      setDoctorLinks((prev) => [created, ...prev]);
      await triggerHaptic("success");
      flash("No-login doctor link created.");
    } catch (err) {
      setErrorMsg(formatAppError(err, "Could not create doctor link."));
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeDoctorLink(id: string) {
    setBusy(true);
    setErrorMsg(null);
    try {
      await revokeRemoteDoctorLink(id);
      setDoctorLinks((prev) => prev.filter((l) => l.id !== id));
      flash("Doctor link revoked.");
    } catch (err) {
      setErrorMsg(formatAppError(err, "Could not revoke doctor link."));
    } finally {
      setBusy(false);
    }
  }

  async function handleShareUrl(title: string, text: string, url: string) {
    setErrorMsg(null);
    try {
      if (isNativePlatform()) {
        await Share.share({ title, text, url, dialogTitle: title });
        return;
      }
      await copyText(`${text}\n${url}`, title);
    } catch (err) {
      setErrorMsg(formatAppError(err, "Could not open share dialog."));
    }
  }

  async function handleRemoveMember(member: RoomMemberInfo) {
    setBusy(true);
    setErrorMsg(null);
    try {
      await removeRemoteMember(member.id);
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      flash(`Removed ${member.displayName}.`);
    } catch (err) {
      setErrorMsg(formatAppError(err, "Could not remove room member."));
    } finally {
      setBusy(false);
    }
  }

  async function handleLeaveOrDeleteRoom() {
    setBusy(true);
    setErrorMsg(null);
    try {
      if (actor.isCloudMode) {
        if (isOwner) {
          const { getSupabaseClient } = await import("@/lib/supabase");
          const sb = getSupabaseClient();
          if (sb) {
            const { error } = await sb
              .from("patients")
              .delete()
              .eq("id", profile.id);
            if (error) throw error;
          }
        } else {
          const selfMember = members.find((m) => m.userId === actor.userId);
          if (selfMember) {
            await removeRemoteMember(selfMember.id);
          }
        }
      }
      await clearPatientData(profile.id);
      setConfirmDeleteRoom(false);
      await onRoomRemoved();
    } catch (err) {
      setErrorMsg(
        formatAppError(err, "Could not update room membership right now.")
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAccount() {
    setBusy(true);
    setErrorMsg(null);
    try {
      if (actor.isCloudMode) {
        await deleteRemoteAccount();
      }
      await clearAllData();
      setConfirmDeleteAccount(false);
      await onAccountDeleted();
    } catch (err) {
      setErrorMsg(formatAppError(err, "Failed to delete account."));
      setBusy(false);
    }
  }

  const baseUrl = getPublicAppUrl();

  return (
    <div className="space-y-4">
      {/* Caregiver Local Alarm Opt-In Notice */}
      {actor.role === "CAREGIVER" && (
        <Card className="border-border bg-secondary/40">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="size-4 text-primary" />
              Caregiver Permissions &amp; Reminders
            </CardTitle>
            <CardDescription>
              Only the Room Owner can change medications, dry weight targets, PD
              slots, or master alarm times.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2">
              <span className="text-xs font-semibold text-foreground">
                Also ring routine alarms on this phone
              </span>
              <Switch
                checked={caregiverAlarmsOptIn}
                onCheckedChange={(c) => void onToggleCaregiverAlarms(c)}
              />
            </label>
          </CardContent>
        </Card>
      )}

      {/* Owner Access & Sharing Controls */}
      {isOwner && actor.isCloudMode && (
        <>
          {/* Family / Caregiver / Viewer Invite Codes */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="size-5 text-primary" />
                Invite Family or Read-Only Viewer
              </CardTitle>
              <CardDescription>
                Share a room code without ever exposing your Gmail address.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <ToggleGroup
                type="single"
                value={inviteRole}
                onValueChange={(v) => {
                  if (v) setInviteRole(v as "CAREGIVER" | "VIEWER");
                }}
                className="grid grid-cols-2 gap-2"
              >
                {(
                  [
                    { value: "CAREGIVER", label: "Caregiver (Can Log)" },
                    { value: "VIEWER", label: "Viewer (Read-Only)" },
                  ] as const
                ).map((r) => (
                  <ToggleGroupItem
                    key={r.value}
                    value={r.value}
                    className="w-full font-bold"
                  >
                    {r.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>

              <ToggleGroup
                type="single"
                value={String(inviteHours)}
                onValueChange={(v) => {
                  if (v) setInviteHours(Number(v) as 24 | 168);
                }}
                className="grid grid-cols-2 gap-2"
              >
                {(
                  [
                    { hours: 24, label: "Expires 24h" },
                    { hours: 168, label: "Expires 7d" },
                  ] as const
                ).map((exp) => (
                  <ToggleGroupItem
                    key={exp.hours}
                    value={String(exp.hours)}
                    className="w-full"
                  >
                    {exp.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>

              <Button
                disabled={busy}
                loading={busy}
                onClick={handleGenerateInvite}
                className="w-full"
              >
                Generate Invite Code
              </Button>

              {invites.length > 0 && (
                <div className="space-y-2 pt-1">
                  {invites.map((inv) => {
                    const joinUrl = `${baseUrl}/?invite=${encodeURIComponent(inv.code)}`;
                    const shareMsg = `Join ${profile.fullName}'s PD Care Room as ${inv.role}. Code: ${inv.code}`;
                    return (
                      <div
                        key={inv.id}
                        className="space-y-2 rounded-xl border border-border bg-secondary/40 p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-mono text-base font-extrabold tracking-wider text-foreground">
                              {inv.code}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              Role: {inv.role} • Uses: {inv.usesCount}/
                              {inv.maxUses ?? "∞"}
                            </div>
                          </div>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Revoke invite"
                            onClick={() => handleRevokeInvite(inv.id)}
                            className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => copyText(inv.code, "Invite code")}
                          >
                            <Copy className="size-3.5" />
                            Copy Code
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              handleShareUrl("Join PD Care Room", shareMsg, joinUrl)
                            }
                          >
                            <Share2 className="size-3.5" />
                            Share Link
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* No-Login Doctor Shareable Links */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Stethoscope className="size-5 text-primary" />
                No-Login Doctor Profile Links
              </CardTitle>
              <CardDescription>
                Generate a private read-only web link so your doctor can inspect
                charts &amp; export PDF without signing in.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="doc-link-label" className="text-xs">
                  Doctor / Clinic Label
                </Label>
                <Input
                  id="doc-link-label"
                  value={docLabel}
                  onChange={(e) => setDocLabel(e.target.value)}
                  placeholder="e.g. Dr. Mehta Nephrology"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { days: 7, label: "7 Days" },
                    { days: 30, label: "30 Days" },
                    { days: 0, label: "No Expiry" },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.days}
                    type="button"
                    onClick={() => setDocDays(d.days)}
                    className={cn(
                      "min-h-[44px] rounded-xl border text-xs font-semibold",
                      docDays === d.days
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground"
                    )}
                  >
                    {d.label}
                  </button>
                ))}
              </div>

              <Button
                disabled={busy}
                onClick={handleCreateDoctorLink}
                className="w-full"
              >
                <Link2 className="size-4" />
                Generate No-Login Doctor Link
              </Button>

              {doctorLinks.length > 0 && (
                <div className="space-y-2 pt-1">
                  {doctorLinks.map((lnk) => {
                    const url = `${baseUrl}/doctor-view?token=${encodeURIComponent(lnk.token)}`;
                    return (
                      <div
                        key={lnk.id}
                        className="space-y-2 rounded-xl border border-border bg-secondary/40 p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-foreground">
                              {lnk.label}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {lnk.expiresAt
                                ? `Expires ${new Date(lnk.expiresAt).toLocaleDateString()}`
                                : "Active until revoked"}
                              {lnk.lastAccessedAt
                                ? ` • Last viewed ${new Date(lnk.lastAccessedAt).toLocaleDateString()}`
                                : " • Not opened yet"}
                            </div>
                          </div>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Revoke doctor link"
                            onClick={() => handleRevokeDoctorLink(lnk.id)}
                            className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => copyText(url, "Doctor link")}
                          >
                            <Copy className="size-3.5" />
                            Copy Link
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              handleShareUrl(
                                `${profile.fullName} — Doctor Report`,
                                `Read-only CKD5 & PD Report for ${profile.fullName}:`,
                                url
                              )
                            }
                          >
                            <Share2 className="size-3.5" />
                            Share Link
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* Active Room Members (Display Names Only — Zero Emails) */}
      {actor.isCloudMode && (loadingCloud || cloudLoadError || members.length > 0) && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="size-5 text-primary" />
              Care Room Members {!loadingCloud ? `(${members.length})` : ""}
            </CardTitle>
            <CardDescription>
              Only room display names and permission roles are shown.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {loadingCloud && (
              <div className="space-y-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            )}
            {!loadingCloud && cloudLoadError && (
              <Alert variant="destructive">
                <AlertTriangle />
                <AlertTitle>Sharing Details Unavailable</AlertTitle>
                <AlertDescription className="space-y-2">
                  <p>{cloudLoadError}</p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setLoadingCloud(true);
                      setCloudLoadError(null);
                      setCloudRetrySeq((n) => n + 1);
                    }}
                  >
                    <RotateCcw className="size-3.5" />
                    Retry Loading
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            {!loadingCloud &&
              members.map((m) => (
              <div
                key={m.id}
                className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-border bg-secondary/35 px-3 py-2"
              >
                <div className="flex items-center gap-2.5">
                  <Avatar className="size-8">
                    <AvatarFallback className="text-[11px]">
                      {m.displayName
                        .split(/\s+/)
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((w) => w[0]?.toUpperCase() ?? "")
                        .join("") || "CM"}
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-sm font-semibold text-foreground">
                    {m.displayName}
                  </span>
                  <Badge
                    variant={
                      m.role === "OWNER"
                        ? "default"
                        : m.role === "CAREGIVER"
                          ? "success"
                          : "outline"
                    }
                    className="text-[10px]"
                  >
                    {m.role}
                  </Badge>
                </div>
                {isOwner && m.userId !== actor.userId && (
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={busy}
                    aria-label={`Remove ${m.displayName}`}
                    onClick={() => handleRemoveMember(m)}
                    className="text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                  >
                    <UserMinus className="size-4" />
                  </Button>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {errorMsg && (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>Action Failed</AlertTitle>
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      )}

      {statusMsg && (
        <Alert variant="success">
          <AlertDescription className="text-center font-semibold">
            {statusMsg}
          </AlertDescription>
        </Alert>
      )}

      {/* Account & Room Controls */}
      <Card className="border-red-200/80 dark:border-red-900/70">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-red-700 dark:text-red-300">
            <ShieldAlert className="size-4 text-red-600 dark:text-red-400" />
            Room &amp; Account Management
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {actor.isCloudMode && (
            <Button
              variant="outline"
              onClick={() => void signOutSupabase()}
              className="w-full"
            >
              <LogOut className="size-4" />
              Sign Out
            </Button>
          )}

          <Button
            variant="outline"
            onClick={() => setConfirmDeleteRoom(true)}
            className="w-full border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
          >
            <Trash2 className="size-4" />
            {isOwner ? "Delete This Patient Room" : "Leave This Patient Room"}
          </Button>

          {actor.isCloudMode && (
            <Button
              variant="destructive"
              onClick={() => setConfirmDeleteAccount(true)}
              className="w-full"
            >
              Delete My Account &amp; Data
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Confirm Room Delete/Leave */}
      <Dialog open={confirmDeleteRoom} onOpenChange={setConfirmDeleteRoom}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {isOwner ? "Delete Patient Room?" : "Leave Patient Room?"}
            </DialogTitle>
            <DialogDescription>
              {isOwner
                ? "This permanently deletes this patient room and all its logs for you and all caregivers."
                : "You will be removed from this care room and can only rejoin with a new invite code."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDeleteRoom(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={handleLeaveOrDeleteRoom}
            >
              {isOwner ? "Delete Room" : "Leave Room"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Account Delete */}
      <Dialog
        open={confirmDeleteAccount}
        onOpenChange={setConfirmDeleteAccount}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Permanently Delete Your Account?</DialogTitle>
            <DialogDescription>
              This removes your login account, leaves shared rooms, and
              permanently deletes any patient rooms where you are the sole
              owner. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDeleteAccount(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={handleDeleteAccount}
            >
              Yes, Delete My Account
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
