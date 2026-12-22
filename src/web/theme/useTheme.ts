import { useSyncExternalStore } from "react";
import {
  applyTheme,
  readPreference,
  resolveTheme,
  writePreference,
  type ResolvedTheme,
  type ThemePreference,
  type ThemeStorage,
} from "./theme.js";

interface ThemeState {
  preference: ThemePreference;
  prefersDark: boolean;
}

const DARK_QUERY = "(prefers-color-scheme: dark)";
const listeners = new Set<() => void>();
let state: ThemeState | undefined;
let media: MediaQueryList | undefined;

function browserStorage(): ThemeStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function currentState(): ThemeState {
  state ??= {
    preference: readPreference(browserStorage),
    prefersDark: window.matchMedia(DARK_QUERY).matches,
  };
  return state;
}

function update(next: ThemeState): void {
  state = next;
  applyTheme(document.documentElement, next.preference, next.prefersDark);
  listeners.forEach((listener) => {
    listener();
  });
}

function onDeviceChange(event: MediaQueryListEvent): void {
  update({ ...currentState(), prefersDark: event.matches });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    media = window.matchMedia(DARK_QUERY);
    media.addEventListener("change", onDeviceChange);
    if (media.matches !== currentState().prefersDark) {
      update({ ...currentState(), prefersDark: media.matches });
    }
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      media?.removeEventListener("change", onDeviceChange);
    }
  };
}

function setPreference(preference: ThemePreference): void {
  writePreference(browserStorage, preference);
  update({ ...currentState(), preference });
}

export interface ThemeApi {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (preference: ThemePreference) => void;
}

export function useTheme(): ThemeApi {
  const current = useSyncExternalStore(subscribe, currentState);
  return {
    preference: current.preference,
    resolved: resolveTheme(current.preference, current.prefersDark),
    setPreference,
  };
}
