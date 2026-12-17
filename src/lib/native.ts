import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function triggerHaptic(
  kind: "light" | "medium" | "success" | "warning" = "light"
): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    if (kind === "light") {
      await Haptics.impact({ style: ImpactStyle.Light });
    } else if (kind === "medium") {
      await Haptics.impact({ style: ImpactStyle.Medium });
    } else if (kind === "success") {
      await Haptics.notification({ type: NotificationType.Success });
    } else {
      await Haptics.notification({ type: NotificationType.Warning });
    }
  } catch {
    // Ignore haptic errors on unsupported hardware
  }
}

interface BackOverlayEntry {
  id: string;
  onClose: () => void;
}

const overlayStack: BackOverlayEntry[] = [];

export function pushBackOverlay(id: string, onClose: () => void): void {
  const existingIndex = overlayStack.findIndex((e) => e.id === id);
  if (existingIndex !== -1) {
    overlayStack.splice(existingIndex, 1);
  }
  overlayStack.push({ id, onClose });
}

export function popBackOverlay(id: string): void {
  const idx = overlayStack.findIndex((e) => e.id === id);
  if (idx !== -1) {
    overlayStack.splice(idx, 1);
  }
}

export function registerAndroidBackButtonListener(): () => void {
  if (!isNativePlatform()) {
    return () => {};
  }

  let removed = false;
  let listenerHandle: { remove: () => Promise<void> } | null = null;

  App.addListener("backButton", ({ canGoBack }) => {
    const topOverlay = overlayStack[overlayStack.length - 1];
    if (topOverlay) {
      topOverlay.onClose();
      return;
    }

    if (canGoBack && window.history.length > 1) {
      window.history.back();
      return;
    }

    void App.exitApp();
  })
    .then((handle) => {
      if (removed) {
        void handle.remove();
      } else {
        listenerHandle = handle;
      }
    })
    .catch(() => {
      // Ignore on environments without App plugin
    });

  return () => {
    removed = true;
    if (listenerHandle) {
      void listenerHandle.remove();
    }
  };
}
