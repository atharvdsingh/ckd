"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, Droplets, ShieldCheck, Stethoscope } from "lucide-react";
import { DoctorReportTab } from "@/components/tabs/DoctorReportTab";
import { ThemeToggle } from "@/components/theme/ThemeProvider";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchSharedDoctorReport } from "@/lib/sync";
import type { AllDatabaseRecords, PatientProfile } from "@/lib/types";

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
          err instanceof Error
            ? err.message
            : "This report link is invalid, expired, or has been revoked."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="min-h-dvh bg-background px-4 py-5 pt-safe pb-safe">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        <header className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Stethoscope className="size-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-foreground">
                Read-Only Physician Review
              </h1>
              <p className="text-xs text-muted-foreground">
                PD &amp; Kidney Care Log • Secure Token View
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary">Read-Only</Badge>
            <ThemeToggle className="min-h-[38px] min-w-[38px]" />
          </div>
        </header>

        {loading && (
          <Card>
            <CardContent className="flex flex-col items-center gap-2 p-8 text-sm text-muted-foreground">
              <Droplets className="size-6 animate-pulse text-primary" />
              Loading patient clinical summary...
            </CardContent>
          </Card>
        )}

        {!loading && error && (
          <Card className="border-red-200 bg-red-50/70 dark:border-red-900 dark:bg-red-950/40">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-red-900 dark:text-red-200">
                <AlertTriangle className="size-5 text-red-600 dark:text-red-400" />
                Report Unavailable
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-red-800 dark:text-red-200">
              {error}
            </CardContent>
          </Card>
        )}

        {!loading && payload && (
          <>
            <Card className="border-border bg-secondary/50">
              <CardContent className="flex flex-wrap items-center justify-between gap-2 p-3.5 text-xs text-foreground">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4 shrink-0 text-primary" />
                  <span>
                    Shared for: <strong>{payload.shareLabel}</strong> • Patient:{" "}
                    <strong>{payload.profile.fullName}</strong> (
                    {payload.profile.pdMode})
                  </span>
                </div>
                <span className="text-muted-foreground">
                  {payload.expiresAt
                    ? `Expires ${new Date(payload.expiresAt).toLocaleDateString()}`
                    : "Active link"}
                </span>
              </CardContent>
            </Card>

            <DoctorReportTab
              profile={payload.profile}
              records={payload.records}
            />
          </>
        )}
      </div>
    </div>
  );
}

export default function DoctorViewPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-background text-sm text-muted-foreground">
          Loading shared doctor report...
        </div>
      }
    >
      <DoctorShareViewInner />
    </Suspense>
  );
}
