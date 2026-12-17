/**
 * Normalize unknown Supabase, network, or IndexedDB errors into clear user-facing copy.
 */
export function formatAppError(
  error: unknown,
  fallback = "Something went wrong. Please try again."
): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : typeof error === "object" &&
            error !== null &&
            "message" in error &&
            typeof (error as { message?: unknown }).message === "string"
          ? (error as { message: string }).message
          : "";

  const msg = raw.trim();
  if (!msg) return fallback;

  const lower = msg.toLowerCase();

  if (
    lower.includes("unsupported provider") ||
    lower.includes("provider is not enabled")
  ) {
    return "Google Sign-In is not enabled in Supabase yet. Use Email Login Code below right now, or enable Google in Supabase Providers.";
  }

  if (
    lower.includes("rate limit") ||
    lower.includes("over_email_send_rate_limit") ||
    lower.includes("security purposes") ||
    lower.includes("429")
  ) {
    return "Too many verification emails sent too quickly. Wait a couple of minutes before requesting another code.";
  }

  if (
    lower.includes("token has expired") ||
    lower.includes("otp_expired") ||
    lower.includes("invalid token") ||
    lower.includes("invalid login")
  ) {
    return "That verification code is invalid or expired. Tap Resend Code for a fresh 6-digit code.";
  }

  if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("load failed") ||
    lower.includes("network request failed")
  ) {
    return "Unable to reach the server right now. Check your internet connection — offline logging continues safely on this device.";
  }

  if (
    lower.includes("quotaexceeded") ||
    lower.includes("indexeddb") ||
    lower.includes("securityerror")
  ) {
    return "Local browser storage is unavailable or full (for example Private/Incognito mode). Export a JSON backup in My Routine or use a standard browser window.";
  }

  if (
    lower.includes("jwt expired") ||
    lower.includes("not authenticated") ||
    lower.includes("authentication required")
  ) {
    return "Your session expired. Please sign in again to continue syncing.";
  }

  if (lower.includes("row-level security") || lower.includes("permission denied")) {
    return "You do not have permission for this action in the current care room (Owner access may be required).";
  }

  return msg;
}
