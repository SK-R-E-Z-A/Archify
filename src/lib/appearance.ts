import { useCallback, useEffect, useState } from "react";

export type ThemePreference = "dark" | "light" | "system";
export type FontSizePreset = "s" | "m" | "l";
export type DensityPreset = "compact" | "comfortable" | "focus";
export type MotionPreference = "system" | "reduced";

export type Appearance = {
  theme: ThemePreference;
  fontSize: FontSizePreset;
  density: DensityPreset;
  motion: MotionPreference;
};

// Dark Red is the default appearance.
export const DEFAULT_APPEARANCE: Appearance = {
  theme: "dark",
  fontSize: "m",
  density: "comfortable",
  motion: "system",
};

const STORAGE_KEY = "archify.appearance.v1";

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

export function sanitizeAppearance(value: unknown): Appearance {
  const v = (value ?? {}) as Partial<Record<keyof Appearance, unknown>>;
  return {
    theme: pick(v.theme, ["dark", "light", "system"] as const, DEFAULT_APPEARANCE.theme),
    fontSize: pick(v.fontSize, ["s", "m", "l"] as const, DEFAULT_APPEARANCE.fontSize),
    density: pick(v.density, ["compact", "comfortable", "focus"] as const, DEFAULT_APPEARANCE.density),
    motion: pick(v.motion, ["system", "reduced"] as const, DEFAULT_APPEARANCE.motion),
  };
}

export function loadAppearance(): Appearance {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? sanitizeAppearance(JSON.parse(raw)) : DEFAULT_APPEARANCE;
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function resolveTheme(theme: ThemePreference): "dark" | "light" {
  if (theme !== "system") return theme;
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";
}

// Keep the native Windows title bar in step with the app theme (no-op outside Tauri).
async function syncNativeTheme(theme: "dark" | "light") {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().setTheme(theme);
  } catch {
    // The window keeps its configured theme if the call is refused.
  }
}

export function applyAppearance(appearance: Appearance) {
  const root = document.documentElement;
  const theme = resolveTheme(appearance.theme);
  const themeChanged = root.dataset.theme !== undefined && root.dataset.theme !== theme;
  if (themeChanged) {
    // Cross-fade every surface for one theme switch, then drop the extra transitions.
    root.classList.add("theme-switching");
    window.setTimeout(() => root.classList.remove("theme-switching"), 420);
  }
  root.dataset.theme = theme;
  root.dataset.fontSize = appearance.fontSize;
  root.dataset.density = appearance.density;
  if (appearance.motion === "reduced") root.dataset.motion = "reduced";
  else delete root.dataset.motion;
  void syncNativeTheme(theme);
}

export function useAppearance(): [Appearance, (patch: Partial<Appearance>) => void] {
  const [appearance, setAppearance] = useState<Appearance>(loadAppearance);

  useEffect(() => {
    applyAppearance(appearance);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance));
    } catch {
      // Storage can be unavailable; the choice still applies for this session.
    }
  }, [appearance]);

  useEffect(() => {
    if (appearance.theme !== "system" || typeof matchMedia !== "function") return;
    const query = matchMedia("(prefers-color-scheme: light)");
    const onChange = () => applyAppearance(appearance);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [appearance]);

  const update = useCallback((patch: Partial<Appearance>) => {
    setAppearance((previous) => ({ ...previous, ...patch }));
  }, []);

  return [appearance, update];
}
