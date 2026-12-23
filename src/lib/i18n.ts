import { useEffect, useSyncExternalStore } from "react";
import { en } from "./i18n-en";

export type Language = "de" | "en";

/**
 * Texts are written in German where they are used, `t("Zeile {0}", line)`, and the German text is
 * the key of the English one in i18n-en.ts. src/test/i18n.test.ts fails when one is missing.
 *
 * `t` answers in the language set on this page. The server always answers in German, so a page that
 * is drawn there first calls `usePageLanguage()`.
 */
const KEY = "latex-studio-language";
let current: Language = "de";
const listeners = new Set<() => void>();

export type TextValue = string | number | null | undefined;

export function t(text: string, ...values: TextValue[]): string {
  const found = current === "en" ? (en[text] ?? text) : text;
  return values.length
    ? found.replace(/\{(\d)\}/g, (all, index: string) =>
        Number(index) < values.length ? String(values[Number(index)] ?? "") : all,
      )
    : found;
}

export const language = (): Language => current;
/** For dates and times shown in the interface. */
export const locale = (): string => (current === "en" ? "en-GB" : "de-DE");

/** The language this browser was set to, or null while nobody has chosen one. */
export function savedLanguage(): Language | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === "de" || value === "en" ? value : null;
  } catch {
    return null;
  }
}

/** Switches the language without remembering it, for a page that exists once per language. */
export function showLanguage(next: Language): void {
  document.documentElement.lang = next;
  if (next === current) return;
  current = next;
  for (const listener of listeners) listener();
}

export function setLanguage(next: Language): void {
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* Without storage the choice holds until the page is left. */
  }
  showLanguage(next);
}

/** The visitor's choice; public pages stay German without one, the studio asks the browser. */
export function startLanguage(inStudio = false): void {
  const choice = savedLanguage();
  if (choice) showLanguage(choice);
  else if (inStudio) setLanguage(/^de\b/i.test(navigator.language) ? "de" : "en");
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The language on screen; draws the component again when it changes. */
export const useLanguage = (): Language => useSyncExternalStore(subscribe, language, () => "de");

/**
 * For a page the server has drawn, in German: switches to the visitor's language once React has
 * taken over that page. Switching earlier would no longer match what the server sent.
 */
export function usePageLanguage(): Language {
  useEffect(() => startLanguage(), []);
  return useLanguage();
}
