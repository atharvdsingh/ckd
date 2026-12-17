"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Download,
  Droplets,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme/ThemeProvider";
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
import {
  isSupabaseConfigured,
  sendEmailOtp,
  signInWithGoogle,
  verifyEmailOtp,
} from "@/lib/supabase";

export function AuthGate({
  onEnableLocalDemo,
}: {
  onEnableLocalDemo: () => void;
}) {
  const cloudConfigured = isSupabaseConfigured();
  const [email, setEmail] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function handleGoogleLogin() {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not start Google Sign-In."
      );
      setBusy(false);
    }
  }

  async function handleSendOtp(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setInfo(null);
    if (!email.trim() || !email.includes("@")) {
      setError("Enter a valid email address.");
      return;
    }
    setBusy(true);
    try {
      await sendEmailOtp(email);
      setOtpSent(true);
      setInfo(
        "Check your inbox (and Spam folder) for your 6-digit login code or sign-in link."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to send login code."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    if (!otpCode.trim()) {
      setError("Enter the 6-digit code from your email.");
      return;
    }
    setBusy(true);
    try {
      await verifyEmailOtp(email, otpCode);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Invalid or expired code."
      );
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh bg-background px-4 py-6 pt-safe pb-safe">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4">
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Droplets className="size-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground">
                PD &amp; Kidney Care Log
              </h1>
              <p className="text-xs text-muted-foreground">
                CKD Stage 5 • Peritoneal Dialysis • Family Sync
              </p>
            </div>
          </div>
          <ThemeToggle />
        </div>

        <Card className="border-border bg-secondary/50">
          <CardContent className="flex items-start gap-2.5 p-3.5 text-xs text-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>
              <strong>Zero Email Sharing:</strong> Your email is strictly used to
              authenticate your account. It is never displayed to family
              members, invitees, or doctors.
            </span>
          </CardContent>
        </Card>

        {cloudConfigured ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Lock className="size-5 text-primary" />
                Sign In to Your Care Account
              </CardTitle>
              <CardDescription>
                Use Google (Gmail) or Email Code with the same email — both sign
                into the same account and rooms.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Button
                type="button"
                size="lg"
                disabled={busy}
                onClick={() => void handleGoogleLogin()}
                className="w-full"
              >
                Continue with Google (Gmail)
              </Button>

              <div className="relative flex items-center py-1">
                <div className="grow border-t border-border" />
                <span className="mx-3 text-xs font-semibold text-muted-foreground">
                  OR EMAIL CODE
                </span>
                <div className="grow border-t border-border" />
              </div>

              {!otpSent ? (
                <form onSubmit={handleSendOtp} className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="auth-email" className="text-xs">
                      Email Address
                    </Label>
                    <Input
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      placeholder="name@gmail.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="outline"
                    size="lg"
                    disabled={busy}
                    className="w-full"
                  >
                    <Mail className="size-4" />
                    {busy ? "Sending..." : "Send Email Login Code"}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-2.5">
                  <div className="space-y-1">
                    <Label htmlFor="auth-otp" className="text-xs">
                      6-Digit Verification Code for {email}
                    </Label>
                    <Input
                      id="auth-otp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="123456"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                    />
                  </div>
                  <Button
                    type="submit"
                    size="lg"
                    disabled={busy}
                    className="w-full"
                  >
                    {busy ? "Verifying..." : "Verify Code & Sign In"}
                  </Button>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleSendOtp()}
                    >
                      Resend Code
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        setOtpSent(false);
                        setOtpCode("");
                        setInfo(null);
                      }}
                    >
                      Change Email
                    </Button>
                  </div>
                </form>
              )}

              {info && (
                <div className="rounded-xl border border-border bg-secondary px-3 py-2 text-xs font-medium text-foreground">
                  {info}
                </div>
              )}
              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
                  {error}
                </div>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="size-5 text-primary" />
                Cloud Sync Ready — Preview Locally Now
              </CardTitle>
              <CardDescription>
                Supabase credentials are not set in <code>.env.local</code> yet.
                You can preview the full app offline on this device right now,
                or add your Supabase URL &amp; Anon Key to enable Google Sign-In
                and multi-caregiver rooms.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button size="lg" onClick={onEnableLocalDemo} className="w-full">
                Continue in Local Offline Mode
              </Button>
            </CardContent>
          </Card>
        )}

        <Link
          href="/download"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-xs font-semibold text-foreground hover:bg-secondary"
        >
          <Download className="size-4 text-primary" />
          Download Android App / Share App Link
        </Link>
      </div>
    </div>
  );
}
