import type { Extension } from "@codemirror/state";
import { vscodeDark, vscodeLight } from "@uiw/codemirror-theme-vscode";
import type { EditorFont, EditorTheme } from "./editor-settings";

/** Colours for the light and the dark design; a theme with only one look keeps it in both. */
type Pair = [light: Extension, dark: Extension];
export const STUDIO_THEME: Pair = [vscodeLight, vscodeDark];

/** Loaded only when chosen. */
export async function loadTheme(name: EditorTheme): Promise<Pair> {
  switch (name) {
    case "github": {
      const { githubLight, githubDark } = await import("@uiw/codemirror-theme-github");
      return [githubLight, githubDark];
    }
    case "solarized": {
      const { solarizedLight, solarizedDark } = await import("@uiw/codemirror-theme-solarized");
      return [solarizedLight, solarizedDark];
    }
    case "eclipse": {
      const { eclipse } = await import("@uiw/codemirror-theme-eclipse");
      return [eclipse, eclipse];
    }
    case "dracula": {
      const { dracula } = await import("@uiw/codemirror-theme-dracula");
      return [dracula, dracula];
    }
    case "monokai": {
      const { monokai } = await import("@uiw/codemirror-theme-monokai");
      return [monokai, monokai];
    }
    case "nord": {
      const { nord } = await import("@uiw/codemirror-theme-nord");
      return [nord, nord];
    }
    case "tokyo": {
      const { tokyoNight } = await import("@uiw/codemirror-theme-tokyo-night");
      return [tokyoNight, tokyoNight];
    }
    default:
      return STUDIO_THEME;
  }
}

/** The app brings two of the fonts along; their files come from its own server. */
export async function loadFont(name: EditorFont): Promise<void> {
  if (name === "source") {
    await Promise.all([
      import("@fontsource/source-code-pro/latin-400.css"),
      import("@fontsource/source-code-pro/latin-700.css"),
      import("@fontsource/source-code-pro/latin-ext-400.css"),
    ]);
  } else if (name === "dyslexic") {
    await Promise.all([
      import("@fontsource/opendyslexic/latin-400.css"),
      import("@fontsource/opendyslexic/latin-700.css"),
    ]);
  }
}
