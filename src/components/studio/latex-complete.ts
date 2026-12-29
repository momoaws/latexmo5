import type { Completion, CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import { startCompletion } from "@codemirror/autocomplete";
import type { EditorView } from "@codemirror/view";
import { commandIndex, latexCompletionSource } from "codemirror-lang-latex";
import { t } from "@/lib/i18n";
import { isImageFile } from "@/services/assets";
import { readPalette } from "@/services/latex-colors";
import { preparePreamble } from "@/services/inline-actions";
import { partnerName } from "@/services/environments";
import { commandTemplate, environmentSettings, environmentTemplate } from "@/services/snippets";
import { putSnippet, type Place } from "./editor-actions";

export type CiteOption = { key: string; detail: string };
/** What the suggestions are made from; read anew each time, so it is never out of date. */
export type Sources = { cites: CiteOption[]; labels: string[]; place: Place };
type ColorCompletion = Completion & { color?: string };

/** Commands of xcolor and colortbl the language package does not know, with the first gap to fill. */
const COLOR_COMMANDS: Array<[string, string]> = [
  ["\\textcolor", "{}{}"],
  ["\\color", "{}"],
  ["\\colorbox", "{}{}"],
  ["\\fcolorbox", "{}{}{}"],
  ["\\definecolor", "{}{HTML}{}"],
  ["\\colorlet", "{}{}"],
  ["\\pagecolor", "{}"],
  ["\\rowcolor", "{}"],
  ["\\cellcolor", "{}"],
  ["\\columncolor", "{}"],
];
const COLOR_NAMES = new Set(COLOR_COMMANDS.map(([name]) => name));

/** Puts the command in and, in the same step, the package it needs. */
const applyColor =
  (name: string, groups: string, place: Place) =>
  (view: EditorView, _completion: Completion, from: number, to: number) => {
    const pre = preparePreamble({ ...place.files, [place.file]: view.state.doc.toString() }, name, [], place.file);
    const here = pre.insert !== "" && pre.file === place.file && (pre.at <= from || pre.at >= to);
    if (pre.insert && pre.file !== place.file) place.onPatch(pre.file, pre.at, pre.insert);
    view.dispatch({
      changes: [
        { from, to, insert: name + groups },
        ...(here ? [{ from: pre.at, insert: pre.insert }] : []),
      ],
      selection: {
        anchor: from + (here && pre.at <= from ? pre.insert.length : 0) + name.length + 1,
      },
      userEvent: "input.complete",
    });
  };

/** Commands whose argument the project can name: the suggestions open right away. */
const NAMING = /^\\(?:includegraphics|input|include|(?:[a-zA-Z]*ref|[a-z]*cite[a-z]*)\*?)$/;

/** The command with a stop in each of its arguments; Tab leads through them and out again. */
const applyCommand =
  (name: string, template: string, place: Place) =>
  (view: EditorView, _completion: Completion, from: number, to: number) => {
    putSnippet(view, place, { from, to }, commandTemplate(template));
    if (NAMING.test(name)) startCompletion(view);
  };

/** A whole environment with its stops; on the name of a finished one, only another name. */
const applyEnvironment =
  (name: string, place: Place) =>
  (view: EditorView, _completion: Completion, from: number, to: number) => {
    const { state } = view;
    const line = state.doc.lineAt(from);
    const tag = /\\(begin|end)\{[^{}]*$/.exec(state.sliceDoc(line.from, from));
    const rest = /^[^{}\\]*\}/.exec(state.sliceDoc(to, line.to))?.[0];
    const paired = rest !== undefined && partnerName(state.doc.toString(), from, to) !== null;
    if (tag && (tag[1] === "end" || paired)) {
      const end = to + (rest?.length ?? 1) - 1;
      view.dispatch({
        changes: { from, to: end, insert: rest === undefined ? `${name}}` : name },
        selection: { anchor: from + name.length + 1 },
        userEvent: "input.complete",
      });
      return;
    }
    const start = tag ? line.from + tag.index : from;
    const end = to + (tag ? (rest?.length ?? 0) : 0);
    putSnippet(view, place, { from: start, to: end }, environmentTemplate(name), environmentSettings(name));
    // The first stop of a figure is its file.
    if (/^(?:wrap|sub)?figure\*?$/.test(name) && Object.keys(place.files).some(isImageFile))
      startCompletion(view);
  };

/** The suggestions of the language package, with tab stops where there is something to fill in. */
function withStops(option: Completion, place: Place): Completion {
  const environment = /^\\begin\{([a-zA-Z*]+)\}$/.exec(option.label)?.[1];
  if (environment) return { ...option, apply: applyEnvironment(environment, place) };
  if (option.type === "class") return { ...option, apply: applyEnvironment(option.label, place) };
  const template =
    commandIndex.get(option.label)?.template ??
    /^\\[a-z]+(?=\{\.\.\.\}$)/.exec(option.label)?.[0].replace(/^(\\(?!begin).*)$/, "$1{}");
  if (!template?.includes("{}")) return option;
  return { ...option, apply: applyCommand(option.label, template, place) };
}

function colorOptions(sources: Sources, text: string): ColorCompletion[] {
  const { files, file } = sources.place;
  const palette = readPalette(
    Object.entries({ ...files, [file]: text })
      .filter(([name]) => /\.(tex|sty|cls)$/i.test(name))
      .map(([, content]) => content)
      .join("\n"),
  );
  return [...palette.names].map(([name, hex]) => ({
    label: name,
    type: "color",
    color: `#${hex}`,
    boost: palette.own.includes(name) ? 1 : 0,
  }));
}

/** Files of the project for \includegraphics, \input and the like. */
function fileOptions(files: Record<string, string>, command: string, own: string): Completion[] {
  const fits = (name: string) =>
    command === "includegraphics"
      ? isImageFile(name)
      : /^(bibliography|addbibresource)$/.test(command)
        ? name.endsWith(".bib")
        : name.endsWith(".tex") && name !== own;
  // These commands add the ending themselves; \addbibresource and pictures want the full name.
  const short = /^(include|bibliography)$/.test(command);
  return Object.keys(files)
    .filter(fits)
    .map((name) => ({ label: short ? name.replace(/\.(tex|bib)$/, "") : name, type: "text" }));
}

/** The argument the cursor is in: `from` is where the current item of a comma list starts. */
function argument(context: CompletionContext, pattern: RegExp) {
  const found = context.matchBefore(pattern);
  if (!found) return null;
  const start = found.from + Math.max(found.text.lastIndexOf("{"), found.text.lastIndexOf(",")) + 1;
  const lead = /^\s*/.exec(context.state.sliceDoc(start, context.pos))?.[0].length ?? 0;
  return { from: start + lead, text: found.text };
}

const CITE =
  /\\(?:cite[a-zA-Z]*|parencite|textcite|autocite|footcite|nocite)\*?(?:\[[^\]]*\])*\{[^}]*$/;
const REF = /\\(?:ref|eqref|autoref|cref|Cref|pageref|nameref|vref)\{[^}]*$/;
const COLOR =
  /\\(?:textcolor|color|colorbox|pagecolor|rowcolor|cellcolor|columncolor|arrayrulecolor|fcolorbox(?:\{[^{}]*\})?|colorlet\{[^{}]*\}|rowcolors\*?\{\d*\}(?:\{[^{}]*\})?)\{[^{}]*$/;
const FILE =
  /\\(includegraphics|input|include|subfile|bibliography|addbibresource)(?:\[[^\]]*\])?\{[^}]*$/;

export function completionSource(sources: () => Sources) {
  const library = latexCompletionSource(true);
  return (context: CompletionContext): CompletionResult | null => {
    const now = sources();
    const cite = argument(context, CITE);
    if (cite)
      return {
        from: cite.from,
        options: now.cites.map((item) => ({
          label: item.key,
          detail: item.detail,
          type: "constant",
        })),
        validFor: /^[^,}\s]*$/,
      };
    const ref = argument(context, REF);
    if (ref)
      return {
        from: ref.from,
        options: now.labels.map((label) => ({ label, type: "variable" })),
        validFor: /^[^,}\s]*$/,
      };
    const color = context.matchBefore(COLOR);
    if (color) {
      // In a mixture such as red!50!blue only the last name is completed.
      const from =
        color.from + Math.max(color.text.lastIndexOf("{"), color.text.lastIndexOf("!")) + 1;
      return {
        from,
        options: colorOptions(now, context.state.doc.toString()),
        validFor: /^[a-zA-Z]*$/,
      };
    }
    const file = argument(context, FILE);
    if (file) {
      const command = /^\\([a-z]+)/.exec(file.text)?.[1] ?? "";
      const options = fileOptions(now.place.files, command, now.place.file);
      return options.length ? { from: file.from, options, validFor: /^[^,}]*$/ } : null;
    }
    const result = library(context) as CompletionResult | null;
    if (!result) return null;
    const options = result.options.map((option) => withStops(option, now.place));
    if (!context.matchBefore(/\\[a-zA-Z]*$/)) return { ...result, options };
    return {
      ...result,
      options: [
        ...options.filter((option) => !COLOR_NAMES.has(option.label)),
        ...COLOR_COMMANDS.map(([name, groups]) => ({
          label: name,
          type: "function",
          detail: t("Farbe"),
          apply: applyColor(name, groups, now.place),
        })),
      ],
    };
  };
}

/** A small sample of the colour in front of its name. */
export const colorSample = {
  render: (completion: Completion): Node | null => {
    const { color } = completion as ColorCompletion;
    if (!color) return null;
    const sample = document.createElement("span");
    sample.className = "cm-color-sample";
    sample.style.backgroundColor = color;
    return sample;
  },
  position: 10,
};
