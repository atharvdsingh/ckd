"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Droplets,
  Info,
  KeyRound,
  Smartphone,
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
import { getApkDownloadUrl } from "@/lib/supabase";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function DownloadPage() {
  const router = useRouter();
  const [inviteCode, setInviteCode] = useState("");
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installedMsg, setInstalledMsg] = useState<string | null>(null);
  const [apkChecking, setApkChecking] = useState(false);
  const [apkNotice, setApkNotice] = useState<string | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  async function handleInstallPwa() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res.outcome === "accepted") {
      setInstalledMsg("Installed to your home screen!");
      setInstallPrompt(null);
    }
  }

  function handleJoinWithCode() {
    if (!inviteCode.trim()) return;
    router.push(`/?invite=${encodeURIComponent(inviteCode.trim().toUpperCase())}`);
  }

  const apkUrl = getApkDownloadUrl();

  async function handleDownloadApk() {
    setApkNotice(null);
    if (apkUrl.startsWith("/")) {
      setApkChecking(true);
      try {
        const res = await fetch(apkUrl, { method: "HEAD" });
        const contentType = res.headers.get("content-type") ?? "";
        if (!res.ok || contentType.includes("text/html")) {
          setApkNotice(
            "The standalone Android APK file is not built/uploaded yet. Use the installed PD Care Log app on your phone home screen right now (or tap Open Web App Right Now above)."
          );
          return;
        }
      } catch {
        setApkNotice(
          "Could not verify the APK download right now. Please use the installed phone app or web app above."
        );
        return;
      } finally {
        setApkChecking(false);
      }
    }

    const link = document.createElement("a");
    link.href = apkUrl;
    link.download = "pd-kidney-care.apk";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  return (
    <div className="min-h-dvh bg-background px-4 py-6 pt-safe pb-safe">
      <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-teal-200/80 bg-gradient-to-br from-teal-700 via-teal-600 to-cyan-700 px-4 py-4 text-white shadow-md dark:border-teal-800/80 dark:from-teal-900 dark:via-teal-800 dark:to-cyan-950">
          <div className="flex items-center gap-3">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/25">
              <Droplets className="size-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">
                PD &amp; Kidney Care Log
              </h1>
              <p className="text-xs text-teal-100">
                Use immediately in browser, install as phone app, or download
                Android APK
              </p>
            </div>
          </div>
          <ThemeToggle className="border-white/20 bg-white/10 text-white hover:bg-white/20" />
        </div>

        {/* Instant Web / PWA Use */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Smartphone className="size-5 text-primary" />
              Use Immediately (No Play Store Wait)
            </CardTitle>
            <CardDescription>
              Runs offline-first on Android, iPhone, and Desktop browsers.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Link
              href="/"
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-base font-semibold text-primary-foreground shadow-sm hover:bg-primary/90"
            >
              Open Web App Right Now
              <ArrowRight className="size-4" />
            </Link>

            {installPrompt && (
              <Button
                variant="outline"
                size="lg"
                onClick={handleInstallPwa}
                className="w-full border-primary/40 text-primary"
              >
                <Download className="size-4" />
                Install App to Phone Home Screen
              </Button>
            )}

            {installedMsg && (
              <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-primary">
                <CheckCircle2 className="size-4" />
                {installedMsg}
              </div>
            )}

            <div className="rounded-xl bg-secondary/60 p-3 text-xs leading-relaxed text-muted-foreground">
              <strong>Install tip:</strong> On Android Chrome, tap menu{" "}
              <strong>⋮ → Install app / Add to Home screen</strong>. On
              iPhone Safari, tap <strong>Share → Add to Home Screen</strong>.
            </div>
          </CardContent>
        </Card>

        {/* Direct Android APK Download */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Download className="size-5 text-primary" />
              Direct Android APK Download
            </CardTitle>
            <CardDescription>
              For Android users installing directly before Google Play release
              (supports native Android alarms &amp; WhatsApp PDF share).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button
              type="button"
              variant="outline"
              size="lg"
              loading={apkChecking}
              loadingText="Checking APK..."
              onClick={() => void handleDownloadApk()}
              className="w-full"
            >
              <Download className="size-4" />
              Download Android APK
            </Button>
            {apkNotice && (
              <Alert variant="info">
                <Info />
                <AlertTitle>APK Not Uploaded Yet</AlertTitle>
                <AlertDescription>{apkNotice}</AlertDescription>
              </Alert>
            )}
            <p className="text-[11px] leading-snug text-muted-foreground">
              Optional: Once an Android APK is built in Android Studio and
              hosted at <code>public/downloads/pd-kidney-care.apk</code> (or{" "}
              <code>NEXT_PUBLIC_APK_DOWNLOAD_URL</code>), this button downloads
              it directly.
            </p>
          </CardContent>
        </Card>

        {/* Join Care Room Shortcut */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="size-4 text-primary" />
              Have a Family Care Room Code?
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <Label htmlFor="dl-invite-code" className="text-xs">
              Enter Invite Code
            </Label>
            <div className="flex gap-2">
              <Input
                id="dl-invite-code"
                placeholder="PD-7K9M2A"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                className="font-mono uppercase"
              />
              <Button onClick={handleJoinWithCode}>Join</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
