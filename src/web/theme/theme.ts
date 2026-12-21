import { z } from "zod";

export const THEME_STORAGE_KEY = "persai-dashboard-theme";

const preferenceSchema = z.enum(["device", "light", "dark"]);

export type ThemePreference = z.infer<typeof preferenceSchema>;
export type ResolvedTheme = "light" | "dark";

export interface ThemeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface ThemeRoot {
  setAttribute(name: string, value: string): void;
}

export function parsePreference(raw: unknown): ThemePreference {
  const result = preferenceSchema.safeParse(raw);
  return result.success ? result.data : "device";
}

export function resolveTheme(preference: ThemePreference, prefersDark: boolean): ResolvedTheme {
  if (preference === "device") {
    return prefersDark ? "dark" : "light";
  }
  return preference;
}

export function readPreference(getStorage: () => ThemeStorage | null): ThemePreference {
  try {
    return parsePreference(getStorage()?.getItem(THEME_STORAGE_KEY));
  } catch {
    return "device";
  }
}

export function writePreference(
  getStorage: () => ThemeStorage | null,
  preference: ThemePreference,
): boolean {
  try {
    const storage = getStorage();
    if (!storage) {
      return false;
    }
    storage.setItem(THEME_STORAGE_KEY, preference);
    return true;
  } catch {
    return false;
  }
}

export function applyTheme(
  root: ThemeRoot,
  preference: ThemePreference,
  prefersDark: boolean,
): void {
  root.setAttribute("data-theme", resolveTheme(preference, prefersDark));
  root.setAttribute("data-theme-preference", preference);
}
