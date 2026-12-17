"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import type { User } from "@supabase/supabase-js";
import {
  AlertTriangle,
  CalendarCheck2,
  ChevronDown,
  Cloud,
  CloudOff,
  Droplets,
  FileBarChart2,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { AuthGate } from "@/components/auth/AuthGate";
import { RoomHub } from "@/components/rooms/RoomHub";
import { AppErrorBoundary } from "@/components/shared/AppErrorBoundary";
import { ThemeToggle } from "@/components/theme/ThemeProvider";
import { DoctorReportTab } from "@/components/tabs/DoctorReportTab";
import { RoutineTab } from "@/components/tabs/RoutineTab";
import { TodayTab } from "@/components/tabs/TodayTab";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { db, getAppMeta, setAppMeta } from "@/lib/db";
import { formatAppError } from "@/lib/errors";
import {
  registerAndroidBackButtonListener,
  triggerHaptic,
} from "@/lib/native";
import { syncRoutineNotifications } from "@/lib/notifications";
import {
  getSupabaseClient,
  isSupabaseConfigured,
  registerDeepLinkHandler,
} from "@/lib/supabase";
import {
  fetchAndCacheUserRooms,
  subscribeToPatientRoom,
  syncPatientRoom,
  type SyncSummary,
} from "@/lib/sync";
import type { ActiveActorContext, AllDatabaseRecords } from "@/lib/types";
import { cn } from "@/lib/utils";

type AppTab = "today" | "routine" | "report";

export function AppShell() {
  const cloudConfigured = isSupabaseConfigured();

  const [activeTab, setActiveTab] = useState<AppTab>("today");
  const [authReady, setAuthReady] = useState(!cloudConfigured);
  const [user, setUser] = useState<User | null>(null);
  const [localDemoMode, setLocalDemoMode] = useState(!cloudConfigured);
  const [showRoomHub, setShowRoomHub] = useState(false);
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(
    null
  );
  const [syncSummary, setSyncSummary] = useState<SyncSummary>({
    status: cloudConfigured ? "synced" : "local",
    pendingCount: 0,
  });
  const [syncingNow, setSyncingNow] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    const cleanBack = registerAndroidBackButtonListener();
    const cleanDeep = registerDeepLinkHandler((code) => {
      setPendingInviteCode(code);
      setShowRoomHub(true);
    });

    const params = new URLSearchParams(window.location.search);
    const inviteQuery = params.get("invite");
    if (inviteQuery) {
      queueMicrotask(() => {
        setPendingInviteCode(inviteQuery.toUpperCase());
        setShowRoomHub(true);
      });
    }

    return () => {
      cleanBack();
      cleanDeep();
    };
  }, []);

  useEffect(() => {
    if (!cloudConfigured) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let mounted = true;
    void supabase.auth
      .getSession()
      .then(async ({ data, error }) => {
        if (!mounted) return;
        if (error) {
          setAuthError(formatAppError(error, "Could not restore your session."));
        }
        const nextUser = data.session?.user ?? null;
        setUser(nextUser);
        if (nextUser) {
          try {
            await fetchAndCacheUserRooms(nextUser.id);
          } catch {
            // Cached rooms in IndexedDB remain available offline
          }
        }
        setAuthReady(true);
      })
      .catch((err) => {
        if (!mounted) return;
        setAuthError(formatAppError(err, "Unable to reach authentication service."));
        setAuthReady(true);
      });

    const { data: sub } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        const nextUser = session?.user ?? null;
        setUser(nextUser);
        if (nextUser) {
          setAuthError(null);
          void fetchAndCacheUserRooms(nextUser.id).catch(() => {});
        }
        setAuthReady(true);
      }
    );

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [cloudConfigured]);

  const dbState = useLiveQuery(async () => {
    const [
      patientProfile,
      roomMemberships,
      scheduleSlots,
      pdLogs,
      vitalLogs,
      fluidLogs,
      medications,
      medicationDoseTimes,
      medicationLogs,
      activePatientIdMeta,
      caregiverAlarmsMeta,
    ] = await Promise.all([
      db.patientProfile.toArray(),
      db.roomMemberships.toArray(),
      db.scheduleSlots.toArray(),
      db.pdLogs.toArray(),
      db.vitalLogs.toArray(),
      db.fluidLogs.toArray(),
      db.medications.toArray(),
      db.medicationDoseTimes.toArray(),
      db.medicationLogs.toArray(),
      getAppMeta("activePatientId"),
      getAppMeta("caregiverAlarmsOptIn"),
    ]);

    const visibleProfiles = patientProfile.filter((p) => !p.deletedAt);
    const activeId =
      activePatientIdMeta &&
      visibleProfiles.some((p) => p.id === activePatientIdMeta)
        ? activePatientIdMeta
        : (visibleProfiles[0]?.id ?? null);

    const activeProfile = activeId
      ? (visibleProfiles.find((p) => p.id === activeId) ?? null)
      : null;

    const filterPatient = <
      T extends { patientId?: string; deletedAt?: string | null },
    >(
      rows: T[]
    ) =>
      rows.filter(
        (r) => !r.deletedAt && (!activeId || !r.patientId || r.patientId === activeId)
      );

    const records: AllDatabaseRecords = {
      patientProfile: visibleProfiles,
      scheduleSlots: filterPatient(scheduleSlots),
      pdLogs: filterPatient(pdLogs),
      vitalLogs: filterPatient(vitalLogs),
      fluidLogs: filterPatient(fluidLogs),
      medications: filterPatient(medications),
      medicationDoseTimes: filterPatient(medicationDoseTimes),
      medicationLogs: filterPatient(medicationLogs),
    };

    const membership = activeId
      ? (roomMemberships.find((m) => m.patientId === activeId) ?? null)
      : null;

    return {
      activeProfile,
      membership,
      roomMemberships,
      records,
      caregiverAlarmsOptIn: caregiverAlarmsMeta === "true",
    };
  }, []);

  const isCloudMode = cloudConfigured && Boolean(user);

  const actor: ActiveActorContext | null = useMemo(() => {
    if (!dbState?.activeProfile) return null;
    const role = dbState.membership?.role ?? "OWNER";
    return {
      patientId: dbState.activeProfile.id,
      role,
      userId: user?.id,
      displayName:
        dbState.membership?.displayName ??
        (role === "OWNER" ? "Primary Owner" : "Caregiver"),
      isCloudMode,
    };
  }, [dbState, user?.id, isCloudMode]);

  const runSync = useCallback(async () => {
    if (!actor || !actor.isCloudMode) return;
    setSyncingNow(true);
    setSyncError(null);
    try {
      const res = await syncPatientRoom(actor.patientId, actor.role);
      setSyncSummary(res);
      if (res.status === "offline") {
        setSyncError(
          "Could not reach cloud sync right now. Your entries remain safely queued locally."
        );
      }
    } catch (err) {
      setSyncError(formatAppError(err, "Cloud sync failed."));
    } finally {
      setSyncingNow(false);
    }
  }, [actor]);

  // Sync notifications whenever active room / role / alarm setting changes
  useEffect(() => {
    if (!actor) return;
    void syncRoutineNotifications({
      patientId: actor.patientId,
      role: actor.role,
      caregiverAlarmsOptIn: dbState?.caregiverAlarmsOptIn,
    });
  }, [actor, dbState?.caregiverAlarmsOptIn]);

  // Initial pull + periodic push/pull + online listener + Supabase Realtime
  useEffect(() => {
    if (!actor || !actor.isCloudMode) return;
    let active = true;

    const performBackgroundSync = () => {
      void syncPatientRoom(actor.patientId, actor.role).then((res) => {
        if (active) setSyncSummary(res);
      });
    };

    performBackgroundSync();
    const unsubRealtime = subscribeToPatientRoom(
      actor.patientId,
      performBackgroundSync
    );

    const onOnline = () => performBackgroundSync();
    window.addEventListener("online", onOnline);
    const intervalId = setInterval(performBackgroundSync, 15000);

    return () => {
      active = false;
      unsubRealtime();
      window.removeEventListener("online", onOnline);
      clearInterval(intervalId);
    };
  }, [actor]);

  if (!authReady || dbState === undefined) {
    return (
      <div className="min-h-dvh bg-background pt-safe pb-safe">
        <div className="border-b border-border bg-card px-4 py-3">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-600 to-cyan-700 text-white shadow-sm">
                <Droplets className="size-5 animate-pulse" />
              </div>
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
            <Skeleton className="h-8 w-20 rounded-full" />
          </div>
        </div>
        <div className="mx-auto max-w-2xl space-y-4 px-4 pt-4">
          <div className="grid grid-cols-2 gap-2.5">
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-12 w-full rounded-2xl" />
          <Card>
            <CardContent className="space-y-3 p-4">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </CardContent>
          </Card>
          <p className="text-center text-xs font-medium text-muted-foreground">
            Loading your care workspace...
          </p>
        </div>
      </div>
    );
  }

  // Gate 1: Must sign in first when cloud is configured (or choose local preview when unconfigured)
  if (cloudConfigured && !user) {
    return (
      <AuthGate
        initialError={authError}
        onEnableLocalDemo={() => setLocalDemoMode(true)}
      />
    );
  }
  if (!cloudConfigured && !localDemoMode) {
    return (
      <AuthGate
        initialError={authError}
        onEnableLocalDemo={() => setLocalDemoMode(true)}
      />
    );
  }

  // Gate 2: Create or Join a Patient Room (Many-to-Many)
  if (showRoomHub || !dbState.activeProfile || !actor) {
    return (
      <RoomHub
        memberships={dbState.roomMemberships}
        userId={user?.id}
        isCloudMode={isCloudMode}
        initialInviteCode={pendingInviteCode}
        onRoomActivated={async (patientId) => {
          await setAppMeta("activePatientId", patientId);
          setPendingInviteCode(null);
          setShowRoomHub(false);
          setActiveTab("today");
        }}
        onCancel={
          dbState.activeProfile ? () => setShowRoomHub(false) : undefined
        }
      />
    );
  }

  const profile = dbState.activeProfile;
  const records = dbState.records;

  function handleTabChange(nextTab: AppTab) {
    if (nextTab === activeTab) return;
    setActiveTab(nextTab);
    void triggerHaptic("light");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  const syncLabel = !isCloudMode
    ? "Local"
    : syncingNow
      ? "Syncing"
      : syncSummary.status === "offline"
        ? "Offline"
        : syncSummary.pendingCount > 0
          ? `${syncSummary.pendingCount} Pending`
          : "Synced";

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {/* Top Clinical Header with Room Switcher + Role + Sync Status */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-md shadow-xs pt-safe">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-2 px-4 py-2.5">
          <button
            type="button"
            onClick={() => setShowRoomHub(true)}
            className="flex min-h-[44px] min-w-0 items-center gap-2.5 rounded-xl pr-2 text-left transition-colors hover:bg-secondary/70"
          >
            <Avatar className="size-10 shadow-xs">
              <AvatarFallback>
                {profile.fullName
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((w) => w[0]?.toUpperCase() ?? "")
                  .join("") || "PD"}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-base font-bold leading-tight text-foreground">
                <span className="truncate">{profile.fullName}</span>
                <ChevronDown className="size-4 shrink-0 text-primary" />
              </div>
              <div className="text-[11px] font-medium text-muted-foreground">
                Dry Wt {profile.targetDryWeightKg.toFixed(1)} kg •{" "}
                {profile.pdMode}
              </div>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            <Badge
              variant={
                actor.role === "OWNER"
                  ? "default"
                  : actor.role === "CAREGIVER"
                    ? "success"
                    : "info"
              }
              className="text-[10px]"
            >
              {actor.role}
            </Badge>
            <button
              type="button"
              onClick={() => void runSync()}
              disabled={!isCloudMode || syncingNow}
              className={cn(
                "inline-flex min-h-[36px] items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition-colors",
                syncSummary.status === "offline"
                  ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
                  : "border-border bg-secondary text-secondary-foreground hover:bg-accent"
              )}
            >
              {syncSummary.status === "offline" ? (
                <CloudOff className="size-3" />
              ) : syncingNow ? (
                <RefreshCw className="size-3 animate-spin" />
              ) : (
                <Cloud className="size-3 text-primary" />
              )}
              {syncLabel}
            </button>
            <ThemeToggle className="min-h-[36px] min-w-[36px] p-1.5" />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-4 px-4 pt-4 pb-28">
        {syncError && (
          <Alert variant="warning">
            <AlertTriangle />
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <AlertTitle>Cloud Sync Notice</AlertTitle>
                <AlertDescription>{syncError}</AlertDescription>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  loading={syncingNow}
                  onClick={() => void runSync()}
                  className="min-h-[36px]"
                >
                  Retry
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Dismiss sync warning"
                  onClick={() => setSyncError(null)}
                  className="min-h-[36px] min-w-[36px]"
                >
                  <X className="size-4" />
                </Button>
              </div>
            </div>
          </Alert>
        )}
        <AppErrorBoundary title="Tab failed to render">
          {activeTab === "today" && (
            <TodayTab profile={profile} records={records} actor={actor} />
          )}
          {activeTab === "routine" && (
            <RoutineTab
              profile={profile}
              records={records}
              actor={actor}
              caregiverAlarmsOptIn={dbState.caregiverAlarmsOptIn}
              onToggleCaregiverAlarms={async (enabled) => {
                await setAppMeta(
                  "caregiverAlarmsOptIn",
                  enabled ? "true" : "false"
                );
              }}
              onRoomRemoved={async () => {
                if (user) {
                  await fetchAndCacheUserRooms(user.id).catch(() => {});
                }
                await setAppMeta("activePatientId", null);
                setShowRoomHub(true);
              }}
              onAccountDeleted={async () => {
                setUser(null);
                setShowRoomHub(false);
              }}
            />
          )}
          {activeTab === "report" && (
            <DoctorReportTab profile={profile} records={records} />
          )}
        </AppErrorBoundary>
      </main>

      {/* Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Primary Navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur-md pb-safe"
      >
        <div className="mx-auto grid w-full max-w-2xl grid-cols-3 gap-1 px-2 py-1.5">
          {(
            [
              {
                id: "today",
                label: "Today",
                icon: CalendarCheck2,
              },
              {
                id: "routine",
                label: "My Routine",
                icon: SlidersHorizontal,
              },
              {
                id: "report",
                label: "Doctor Report",
                icon: FileBarChart2,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabChange(tab.id)}
                className={cn(
                  "flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-xs font-bold transition-colors",
                  active
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                )}
              >
                <Icon className={cn("size-5", active && "stroke-[2.4]")} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
