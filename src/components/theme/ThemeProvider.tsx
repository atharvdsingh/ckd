"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { isNativePlatform, triggerHaptic } from "@/lib/native";
import { cn } from "@/lib/utils";

export type ThemeMode = "light" | "dark" | "system";

const THEME_STORAGE_KEY = "pd-care-theme";

interface ThemeContextValue {
  theme: ThemeMode;
  resolvedTheme: "light" | "dark";
  setTheme: (next: ThemeMode) => void;
  toggleDayNight: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "system",
  resolvedTheme: "light",
  setTheme: () => {},
  toggleDayNight: () => {},
});

const listeners = new Set<() => void>();

function notifyThemeListeners() {
  listeners.forEach((fn) => fn());
}

function readStoredTheme(): ThemeMode {
  if (typeof window === "undefined") return "system";
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (val === "light" || val === "dark" || val === "system") return val;
  } catch {
    // Ignore storage errors
  }
  return "system";
}

function getSystemPrefersDark(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function subscribeTheme(callback: () => void) {
  listeners.add(callback);
  const mq =
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;
  const onMediaChange = () => callback();
  mq?.addEventListener("change", onMediaChange);
  return () => {
    listeners.delete(callback);
    mq?.removeEventListener("change", onMediaChange);
  };
}

function applyThemeToDocument(resolved: "light" | "dark") {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (resolved === "dark") {
    root.classList.add("dark");
    root.style.colorScheme = "dark";
  } else {
    root.classList.remove("dark");
    root.style.colorScheme = "light";
  }

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", resolved === "dark" ? "#061217" : "#0f766e");
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(
    subscribeTheme,
    readStoredTheme,
    () => "system" as ThemeMode
  );

  const systemDark = useSyncExternalStore(
    subscribeTheme,
    getSystemPrefersDark,
    () => false
  );

  const resolvedTheme: "light" | "dark" =
    theme === "system" ? (systemDark ? "dark" : "light") : theme;

  useEffect(() => {
    applyThemeToDocument(resolvedTheme);
  }, [resolvedTheme]);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      !isNativePlatform()
    ) {
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
    notifyThemeListeners();
  }, []);

  const toggleDayNight = useCallback(() => {
    const next: ThemeMode = resolvedTheme === "dark" ? "light" : "dark";
    setTheme(next);
    void triggerHaptic("light");
  }, [resolvedTheme, setTheme]);

  return (
    <ThemeContext.Provider
      value={{ theme, resolvedTheme, setTheme, toggleDayNight }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, toggleDayNight } = useTheme();
  const isDark = resolvedTheme === "dark";

  return (
    <Button
      type="button"
      size="icon"
      variant="outline"
      aria-label={isDark ? "Switch to Day Mode" : "Switch to Night Mode"}
      title={isDark ? "Switch to Day Mode" : "Switch to Night Mode"}
      onClick={toggleDayNight}
      className={cn("shrink-0 rounded-xl", className)}
    >
      {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </Button>
  );
}

export function ThemeModeSelector() {
  const { theme, setTheme } = useTheme();

  const options: {
    id: ThemeMode;
    label: string;
    icon: typeof Sun;
  }[] = [
    { id: "light", label: "Day", icon: Sun },
    { id: "dark", label: "Night", icon: Moon },
    { id: "system", label: "Auto", icon: Monitor },
  ];

  return (
    <ToggleGroup
      type="single"
      value={theme}
      onValueChange={(v) => {
        if (!v) return;
        setTheme(v as ThemeMode);
        void triggerHaptic("light");
      }}
      className="grid grid-cols-3 gap-2"
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        return (
          <ToggleGroupItem key={opt.id} value={opt.id} className="w-full font-bold">
            <Icon className="size-4" />
            {opt.label}
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}
