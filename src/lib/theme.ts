import { useSyncExternalStore } from "react";

export type ThemeChoice = "system" | "light" | "dark";
export type Theme = "light" | "dark";

const KEY = "latex-studio-theme";
const LIGHT_SYSTEM = "(prefers-color-scheme: light)";
const listeners = new Set<() => void>();

const systemTheme = (): Theme =>
  typeof window.matchMedia === "function" && window.matchMedia(LIGHT_SYSTEM).matches
    ? "light"
    : "dark";

export function themeChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system"; // no storage in some private windows
  }
}

function apply(): void {
  const choice = themeChoice();
  document.documentElement.dataset["theme"] = choice === "system" ? systemTheme() : choice;
  for (const listener of listeners) listener();
}

export function setTheme(choice: ThemeChoice): void {
  try {
    localStorage.setItem(KEY, choice);
    apply();
  } catch {
    document.documentElement.dataset["theme"] = choice === "system" ? systemTheme() : choice;
    for (const listener of listeners) listener();
  }
}

/** Follows the device while "system" is chosen, and a choice made in another tab. */
export function watchTheme(): () => void {
  const media = window.matchMedia?.(LIGHT_SYSTEM);
  const onStorage = (event: StorageEvent) => event.key === KEY && apply();
  media?.addEventListener("change", apply);
  window.addEventListener("storage", onStorage);
  apply();
  return () => {
    media?.removeEventListener("change", apply);
    window.removeEventListener("storage", onStorage);
  };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The design on screen. The server cannot know it and draws the dark one. */
export const useTheme = (): Theme =>
  useSyncExternalStore(
    subscribe,
    () => (document.documentElement.dataset["theme"] === "light" ? "light" : "dark"),
    () => "dark",
  );
export const useThemeChoice = (): ThemeChoice =>
  useSyncExternalStore(subscribe, themeChoice, () => "system");
