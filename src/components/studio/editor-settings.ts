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
  /** Grammar and style, in the source and in the visual editor. */
  grammar: boolean;
  mathPreview: boolean;
  /** The equation helper in the source: by itself in every formula, only on its button, or never. */
  formulaHelp: "auto" | "ask" | "off";
  /** Shows .tex files as a written page instead of their source. */
  visual: boolean;
  /** Editor and page follow each other. */
  linked: boolean;
  theme: EditorTheme;
  font: EditorFont;
  /** Columns of one step of indentation and of a tab. */
  tabSize: number;
  /** Indents with tabs instead of blanks. */
  tabs: boolean;
  /** Characters in a line; 0 uses the whole width of the editor. */
  lineWidth: number;
  /** Breaks lines in the file itself at `lineWidth` while typing. */
  hardWrap: boolean;
};
export const TAB_SIZES = [2, 3, 4, 8];
export const LINE_WIDTHS = [0, 72, 80, 100, 120];

/** "studio" follows the app's own light and dark design. */
export const EDITOR_THEMES = {
  studio: "Wie die App",
  github: "GitHub",
  eclipse: "Eclipse",
  solarized: "Solarized",
  dracula: "Dracula",
  monokai: "Monokai",
  nord: "Nord",
  tokyo: "Tokyo Night",
} as const;
export type EditorTheme = keyof typeof EDITOR_THEMES;
export const EDITOR_FONTS = {
  standard: { label: "Standard", family: "var(--font-code)" },
  source: { label: "Source Code Pro", family: '"Source Code Pro", var(--font-code)' },
  lucida: { label: "Lucida Console", family: '"Lucida Console", "Lucida Sans Typewriter", var(--font-code)' },
  dyslexic: { label: "OpenDyslexic", family: '"OpenDyslexic Mono", "OpenDyslexic", var(--font-code)' },
} as const;
export type EditorFont = keyof typeof EDITOR_FONTS;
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
  grammar: true,
  mathPreview: true,
  formulaHelp: "auto",
  visual: false,
  linked: true,
  theme: "studio",
  font: "standard",
  tabSize: 2,
  tabs: false,
  lineWidth: 0,
  hardWrap: false,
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
  const flag = (name: "wrap" | "complete" | "brackets" | "check" | "grammar" | "mathPreview" | "visual" | "linked" | "tabs" | "hardWrap") =>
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
    grammar: flag("grammar"),
    mathPreview: flag("mathPreview"),
    // Who had switched the preview of formulas off does not get a larger one unasked.
    formulaHelp:
      saved.formulaHelp === "auto" || saved.formulaHelp === "ask" || saved.formulaHelp === "off"
        ? saved.formulaHelp
        : saved.mathPreview === false
          ? "ask"
          : DEFAULTS.formulaHelp,
    visual: flag("visual"),
    linked: flag("linked"),
    theme: Object.hasOwn(EDITOR_THEMES, String(saved.theme)) ? (saved.theme as EditorTheme) : "studio",
    font: Object.hasOwn(EDITOR_FONTS, String(saved.font)) ? (saved.font as EditorFont) : "standard",
    tabSize: TAB_SIZES.find((size) => size === saved.tabSize) ?? DEFAULTS.tabSize,
    tabs: flag("tabs"),
    lineWidth: LINE_WIDTHS.find((width) => width === saved.lineWidth) ?? DEFAULTS.lineWidth,
    hardWrap: flag("hardWrap"),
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

/** A file dragged from the project's file list carries its name under this type. */
export const DRAGGED_FILE = "application/x-studio-file";
