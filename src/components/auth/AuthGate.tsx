"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Droplets,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme/ThemeProvider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { formatAppError } from "@/lib/errors";
import {
  isSupabaseConfigured,
  sendEmailOtp,
  signInWithGoogle,
  verifyEmailOtp,
} from "@/lib/supabase";

type AuthLoadingAction = "google" | "otp_send" | "otp_verify" | null;

export function AuthGate({
  onEnableLocalDemo,
  initialError,
}: {
  onEnableLocalDemo: () => void;
  initialError?: string | null;
}) {
  const cloudConfigured = isSupabaseConfigured();
  const [email, setEmail] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [loadingAction, setLoadingAction] = useState<AuthLoadingAction>(null);
  const [error, setError] = useState<string | null>(
    () => initialError ?? null
  );
  const [info, setInfo] = useState<string | null>(null);

  const busy = loadingAction !== null;

  async function handleGoogleLogin() {
    setError(null);
    setInfo(null);
    setLoadingAction("google");
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(formatAppError(err, "Could not start Google Sign-In."));
      setLoadingAction(null);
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
    setLoadingAction("otp_send");
    try {
      await sendEmailOtp(email);
      setOtpSent(true);
      setInfo(
        "Check your inbox (and Spam folder) for your 6-digit login code or sign-in link."
      );
    } catch (err) {
      setError(formatAppError(err, "Failed to send login code."));
    } finally {
      setLoadingAction(null);
    }
  }

  async function handleVerifyOtp(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    if (!otpCode.trim()) {
      setError("Enter the 6-digit code from your email.");
      return;
    }
    setLoadingAction("otp_verify");
    try {
      await verifyEmailOtp(email, otpCode);
    } catch (err) {
      setError(formatAppError(err, "Invalid or expired code."));
      setLoadingAction(null);
    }
  }

  return (
    <div className="min-h-dvh bg-background px-4 py-6 pt-safe pb-safe">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4">
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-teal-200/80 bg-gradient-to-br from-teal-700 via-teal-600 to-cyan-700 px-4 py-4 text-white shadow-md dark:border-teal-800/80 dark:from-teal-900 dark:via-teal-800 dark:to-cyan-950">
          <div className="flex items-center gap-3">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/25 backdrop-blur-xs">
              <Droplets className="size-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">
                PD &amp; Kidney Care Log
              </h1>
              <p className="text-xs text-teal-100">
                CKD Stage 5 • Peritoneal Dialysis • Family Sync
              </p>
            </div>
          </div>
          <ThemeToggle className="border-white/20 bg-white/10 text-white hover:bg-white/20" />
        </div>

        <Alert variant="info">
          <ShieldCheck />
          <AlertTitle>Zero Email Sharing</AlertTitle>
          <AlertDescription>
            Your email is strictly used to authenticate your account. It is never
            displayed to family members, invitees, or doctors.
          </AlertDescription>
        </Alert>

        {cloudConfigured ? (
          <Card className="border-border shadow-sm">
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
                loading={loadingAction === "google"}
                loadingText="Connecting to Google..."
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
                      disabled={busy}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="outline"
                    size="lg"
                    disabled={busy}
                    loading={loadingAction === "otp_send"}
                    loadingText="Sending Code..."
                    className="w-full"
                  >
                    <Mail className="size-4" />
                    Send Email Login Code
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
                      disabled={busy}
                      onChange={(e) => setOtpCode(e.target.value)}
                    />
                  </div>
                  <Button
                    type="submit"
                    size="lg"
                    disabled={busy}
                    loading={loadingAction === "otp_verify"}
                    loadingText="Verifying Code..."
                    className="w-full"
                  >
                    Verify Code &amp; Sign In
                  </Button>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      loading={loadingAction === "otp_send"}
                      loadingText="Resending..."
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
                        setError(null);
                      }}
                    >
                      Change Email
                    </Button>
                  </div>
                </form>
              )}

              {info && (
                <Alert variant="success">
                  <CheckCircle2 />
                  <AlertTitle>Verification Code Sent</AlertTitle>
                  <AlertDescription>{info}</AlertDescription>
                </Alert>
              )}
              {error && (
                <Alert variant="destructive">
                  <AlertTriangle />
                  <AlertTitle>Sign-In Issue</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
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
