import { useSyncExternalStore } from "react";

/** How the editor looks and behaves; belongs to the person, not to the project. */
export type EditorSettings = {
  fontSize: number;
  lineHeight: "compact" | "normal" | "wide";
  keys: "default" | "vim" | "emacs";
  wrap: boolean;
  complete: boolean;
  brackets: boolean;
  check: boolean;
  mathPreview: boolean;
};
export const FONT_SIZES = [11, 12, 13, 14, 16, 18, 20, 24];
export const LINE_HEIGHTS: Record<EditorSettings["lineHeight"], number> = {
  compact: 1.5,
  normal: 1.85,
  wide: 2.2,
};
const DEFAULTS: EditorSettings = {
  fontSize: 13,
  lineHeight: "normal",
  keys: "default",
  wrap: true,
  complete: true,
  brackets: true,
  check: true,
  mathPreview: true,
};
const KEY = "latex-studio-editor";

/** Takes over what is valid, so a damaged or older entry never breaks the editor. */
export function readSettings(raw: string | null): EditorSettings {
  let saved: Partial<Record<keyof EditorSettings, unknown>> = {};
  try {
    const value: unknown = JSON.parse(raw ?? "{}");
    if (typeof value === "object" && value !== null) saved = value;
  } catch {
    /* Damaged entry: the defaults apply. */
  }
  const flag = (name: "wrap" | "complete" | "brackets" | "check" | "mathPreview") =>
    typeof saved[name] === "boolean" ? saved[name] : DEFAULTS[name];
  return {
    fontSize: FONT_SIZES.find((size) => size === saved.fontSize) ?? DEFAULTS.fontSize,
    lineHeight:
      saved.lineHeight === "compact" || saved.lineHeight === "wide" ? saved.lineHeight : "normal",
    keys: saved.keys === "vim" || saved.keys === "emacs" ? saved.keys : "default",
    wrap: flag("wrap"),
    complete: flag("complete"),
    brackets: flag("brackets"),
    check: flag("check"),
    mathPreview: flag("mathPreview"),
  };
}

let current: EditorSettings | null = null;
const listeners = new Set<() => void>();

function settings(): EditorSettings {
  if (!current) {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch {
      /* Without storage the defaults apply. */
    }
    current = readSettings(raw);
  }
  return current;
}

export function changeSettings(change: Partial<EditorSettings>): void {
  current = { ...settings(), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* Without storage the choice lasts until the page closes. */
  }
  listeners.forEach((listener) => listener());
}

export function useEditorSettings(): EditorSettings {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    settings,
    () => DEFAULTS,
  );
}
