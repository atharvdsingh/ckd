import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isNativePlatform } from "./native";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
  "";

export const CAPACITOR_AUTH_REDIRECT =
  "com.renalcare.pdtracker://auth-callback";

export function isSupabaseConfigured(): boolean {
  return (
    Boolean(supabaseUrl) &&
    Boolean(supabaseAnonKey) &&
    !supabaseUrl.includes("YOUR_PROJECT_ID") &&
    !supabaseAnonKey.includes("YOUR_SUPABASE_")
  );
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        flowType: "pkce",
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return cachedClient;
}

export function getPublicAppUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/$/, "");
  }
  if (typeof window !== "undefined") {
    return window.location.origin;
  }
  return "";
}

export function getApkDownloadUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APK_DOWNLOAD_URL?.trim() ||
    "/downloads/pd-kidney-care.apk"
  );
}

export async function signInWithGoogle(): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured yet.");
  }

  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: supabaseAnonKey },
    });
    if (res.ok) {
      const settings = (await res.json()) as {
        external?: { google?: boolean };
      };
      if (settings.external?.google === false) {
        throw new Error(
          "Google Sign-In is not enabled in Supabase yet. Use Email Login Code below right now, or enable Authentication → Providers → Google in Supabase."
        );
      }
    }
  } catch (err) {
    if (
      err instanceof Error &&
      err.message.includes("not enabled in Supabase")
    ) {
      throw err;
    }
  }

  if (isNativePlatform()) {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: CAPACITOR_AUTH_REDIRECT,
        skipBrowserRedirect: true,
      },
    });
    if (error) throw error;
    if (data?.url) {
      await Browser.open({ url: data.url });
    }
    return;
  }

  const redirectTo =
    typeof window !== "undefined" ? `${window.location.origin}/` : undefined;
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo },
  });
  if (error) throw error;
}

export async function sendEmailOtp(email: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured yet.");
  }
  const emailRedirectTo =
    typeof window !== "undefined" ? `${window.location.origin}/` : undefined;
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim(),
    options: {
      shouldCreateUser: true,
      emailRedirectTo,
    },
  });
  if (error) throw error;
}

export async function verifyEmailOtp(
  email: string,
  token: string
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured yet.");
  }
  const { error } = await supabase.auth.verifyOtp({
    email: email.trim(),
    token: token.trim(),
    type: "email",
  });
  if (error) throw error;
}

export async function signOutSupabase(): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  await supabase.auth.signOut();
}

export function registerDeepLinkHandler(
  onInviteCode: (code: string) => void
): () => void {
  if (!isNativePlatform()) {
    return () => {};
  }

  let removed = false;
  let handle: { remove: () => Promise<void> } | null = null;

  App.addListener("appUrlOpen", async ({ url }) => {
    try {
      const parsed = new URL(url);
      const codeParam = parsed.searchParams.get("code");
      const inviteParam = parsed.searchParams.get("invite");

      if (url.includes("auth-callback") && codeParam) {
        const supabase = getSupabaseClient();
        if (supabase) {
          await supabase.auth.exchangeCodeForSession(codeParam);
        }
        try {
          await Browser.close();
        } catch {
          // Ignore if already closed
        }
        return;
      }

      if (inviteParam) {
        onInviteCode(inviteParam);
      } else if (url.includes("invite") && codeParam) {
        onInviteCode(codeParam);
      }
    } catch {
      // Ignore malformed deep links
    }
  })
    .then((h) => {
      if (removed) {
        void h.remove();
      } else {
        handle = h;
      }
    })
    .catch(() => {
      // Ignore on unsupported environments
    });

  return () => {
    removed = true;
    if (handle) void handle.remove();
  };
}
