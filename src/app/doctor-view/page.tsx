"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  RotateCcw,
  ShieldCheck,
  Stethoscope,
} from "lucide-react";
import { AppErrorBoundary } from "@/components/shared/AppErrorBoundary";
import { DoctorReportTab } from "@/components/tabs/DoctorReportTab";
import { ThemeToggle } from "@/components/theme/ThemeProvider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatAppError } from "@/lib/errors";
import { fetchSharedDoctorReport } from "@/lib/sync";
import type { AllDatabaseRecords, PatientProfile } from "@/lib/types";

function DoctorViewSkeleton() {
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="grid grid-cols-2 gap-3 p-4">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </CardContent>
      </Card>
      <Card>
        <CardContent className="space-y-3 p-4">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-[210px] w-full" />
        </CardContent>
      </Card>
      <Card>
        <CardContent className="space-y-2.5 p-4">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </CardContent>
      </Card>
    </div>
  );
}

function DoctorShareViewInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const [loading, setLoading] = useState(Boolean(token));
  const [error, setError] = useState<string | null>(
    token ? null : "No share token provided in URL."
  );
  const [payload, setPayload] = useState<{
    shareLabel: string;
    expiresAt: string | null;
    profile: PatientProfile;
    records: AllDatabaseRecords;
  } | null>(null);
  const [retrySeq, setRetrySeq] = useState(0);

  const loadReport = useCallback(() => {
    if (!token) return;
    setLoading(true);
    setError(null);
    setRetrySeq((n) => n + 1);
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let active = true;

    void fetchSharedDoctorReport(token)
      .then((res) => {
        if (!active) return;
        setPayload(res);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          formatAppError(
            err,
            "This report link is invalid, expired, or has been revoked."
          )
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token, retrySeq]);

  return (
    <div className="min-h-dvh bg-background px-4 py-5 pt-safe pb-safe">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        <header className="flex items-center justify-between gap-3 rounded-2xl border border-teal-200/80 bg-gradient-to-br from-teal-700 via-teal-600 to-cyan-700 px-4 py-3.5 text-white shadow-md dark:border-teal-800/80 dark:from-teal-900 dark:via-teal-800 dark:to-cyan-950">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/25">
              <Stethoscope className="size-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white">
                Read-Only Physician Review
              </h1>
              <p className="text-xs text-teal-100">
                PD &amp; Kidney Care Log • Secure Token View
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge className="border-white/25 bg-white/15 text-white">
              Read-Only
            </Badge>
            <ThemeToggle className="min-h-[38px] min-w-[38px] border-white/20 bg-white/10 text-white hover:bg-white/20" />
          </div>
        </header>

        {loading && <DoctorViewSkeleton />}

        {!loading && error && (
          <Card className="border-rose-200 dark:border-rose-900">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
                <AlertTriangle className="size-5" />
                Report Unavailable
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Alert variant="destructive">
                <AlertTriangle />
                <AlertTitle>Unable to Load Shared Summary</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
              {Boolean(token) && (
                <Button variant="outline" onClick={loadReport}>
                  <RotateCcw className="size-4" />
                  Try Again
                </Button>
              )}
            </CardContent>
          </Card>
        )}

        {!loading && payload && (
          <AppErrorBoundary title="Could not render clinical report">
            <Alert variant="info">
              <ShieldCheck />
              <AlertTitle>
                Patient: {payload.profile.fullName} ({payload.profile.pdMode})
              </AlertTitle>
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                <span>Shared for: {payload.shareLabel}</span>
                <span>
                  {payload.expiresAt
                    ? `Expires ${new Date(payload.expiresAt).toLocaleDateString()}`
                    : "Active link"}
                </span>
              </AlertDescription>
            </Alert>

            <DoctorReportTab
              profile={payload.profile}
              records={payload.records}
            />
          </AppErrorBoundary>
        )}
      </div>
    </div>
  );
}

export default function DoctorViewPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-background px-4 py-5 pt-safe pb-safe">
          <div className="mx-auto w-full max-w-2xl">
            <DoctorViewSkeleton />
          </div>
        </div>
      }
    >
      <DoctorShareViewInner />
    </Suspense>
  );
}
