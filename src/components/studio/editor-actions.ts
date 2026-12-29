import { parseVisual } from "@/services/visual-parse";
import { yUndoManagerKeymap } from "y-codemirror.next";
import { redo, undo } from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";
import { hasNextSnippetField, snippet } from "@codemirror/autocomplete";
import { indentUnit } from "@codemirror/language";
import { EditorState, StateEffect, type Extension, type Transaction } from "@codemirror/state";
import { scanLatexModes } from "codemirror-lang-latex";
import { preparePreamble } from "@/services/inline-actions";

/** The open file and its project, for actions that also need a package in the preamble. */
export type Place = {
  file: string;
  files: Record<string, string>;
  /** Adds lines to another file, such as packages to the preamble of the main file. */
  onPatch: (file: string, at: number, insert: string) => void;
};

/** One change to the text and, in the same undo step, the lines the preamble lacks for it. */
export function put(
  view: EditorView,
  place: Place,
  change: { from: number; to: number; insert: string },
  /** What is selected afterwards, counted from the start of the inserted text. */
  select: { from: number; to: number },
  settings: string[] = [],
): void {
  const pre = preparePreamble(
    { ...place.files, [place.file]: view.state.doc.toString() },
    change.insert,
    settings,
    place.file,
  );
  const here =
    pre.insert !== "" && pre.file === place.file && (pre.at <= change.from || pre.at >= change.to);
  if (pre.insert && pre.file !== place.file) place.onPatch(pre.file, pre.at, pre.insert);
  const start = change.from + (here && pre.at <= change.from ? pre.insert.length : 0);
  view.dispatch({
    changes: [change, ...(here ? [{ from: pre.at, insert: pre.insert }] : [])],
    selection: { anchor: start + select.from, head: start + select.to },
    scrollIntoView: true,
    userEvent: "input",
  });
  view.focus();
}

/** The transaction that puts a template in, without carrying it out. */
function fromTemplate(
  state: EditorState,
  template: string,
  range: { from: number; to: number },
): Transaction {
  let made: Transaction | undefined;
  snippet(template)({ state, dispatch: (next) => (made = next) }, null, range.from, range.to);
  if (!made) throw new Error("The template made no change.");
  return made;
}

/**
 * What the editor needs for tab stops. CodeMirror adds it by itself with the first template, but
 * @uiw/react-codemirror sets all extensions anew with every render, which would drop it again.
 */
export const tabStops: Extension = fromTemplate(EditorState.create(), "${1}${2}", {
  from: 0,
  to: 0,
}).effects.flatMap((effect) =>
  effect.is(StateEffect.appendConfig) ? [effect.value as Extension] : [],
);

/**
 * Like `put`, for a template with tab stops (services/snippets.ts): Tab leads from one to the next.
 * Inside another template that is still being filled in, only the first stop is used, so that Tab
 * goes on with the outer one.
 */
export function putSnippet(
  view: EditorView,
  place: Place,
  range: { from: number; to: number },
  template: string,
  settings: string[] = [],
): void {
  const { state } = view;
  const { changes, selection, effects, newDoc } = fromTemplate(state, template, range);
  const end = range.from + newDoc.length - (state.doc.length - (range.to - range.from));
  const pre = preparePreamble(
    { ...place.files, [place.file]: state.doc.toString() },
    [...settings, newDoc.sliceString(range.from, end)].join("\n"),
    [],
    place.file,
  );
  const here =
    pre.insert !== "" && pre.file === place.file && (pre.at <= range.from || pre.at >= range.to);
  if (pre.insert && pre.file !== place.file) place.onPatch(pre.file, pre.at, pre.insert);
  view.dispatch(
    {
      changes,
      selection: selection ?? { anchor: end },
      effects: hasNextSnippetField(state) ? [] : effects,
      scrollIntoView: true,
      userEvent: "input.complete",
    },
    ...(here ? [{ changes: { from: pre.at, insert: pre.insert } }] : []),
  );
  view.focus();
}

/** Wraps the selection; without one, the placeholder is put in and selected. */
export function wrap(
  view: EditorView,
  place: Place,
  before: string,
  after = "",
  placeholder = "",
  settings: string[] = [],
): void {
  const { from, to } = view.state.selection.main;
  const text = view.state.sliceDoc(from, to) || placeholder;
  put(
    view,
    place,
    { from, to, insert: `${before}${text}${after}` },
    { from: before.length, to: before.length + text.length },
    settings,
  );
}

/** Makes the selected words bold or italic, or plain again when they already are. */
export function toggleFormat(
  view: EditorView,
  place: Place,
  command: "textbf" | "textit",
  placeholder: string,
): void {
  const { state } = view;
  const { from, to } = state.selection.main;
  const alike = command === "textit" ? /^(textit|emph)$/ : /^textbf$/;
  const around = parseVisual(state.doc.toString())
    .nodes.filter(
      (node) =>
        node.kind === "format" && alike.test(node.command) && node.inner.from <= from && node.inner.to >= to,
    )
    .at(-1);
  if (around?.kind !== "format") return wrap(view, place, `\\${command}{`, "}", placeholder);
  const open = state.sliceDoc(around.from, around.inner.from);
  const text = state.sliceDoc(around.inner.from, around.inner.to);
  const start = from - around.inner.from;
  const pieces = from === to ? ["", text, ""] : [text.slice(0, start), text.slice(start, to - around.inner.from), text.slice(to - around.inner.from)];
  // Only the marked words lose the format, unless that would tear another command apart.
  const whole = pieces.some((piece) => /[{}]/.test(piece));
  const dress = (piece: string) => (piece.trim() ? `${open}${piece}}` : piece);
  const [before = "", middle = "", after = ""] = whole ? ["", text, ""] : pieces;
  const at = from === to || whole ? around.from + start : around.from + dress(before).length;
  view.dispatch({
    changes: { from: around.from, to: around.to, insert: dress(before) + middle + dress(after) },
    selection: { anchor: at, head: at + (to - from) },
    scrollIntoView: true,
    userEvent: "input",
  });
  view.focus();
}

/** Puts a template with tab stops on lines of its own. */
export function insertTemplate(
  view: EditorView,
  place: Place,
  template: string,
  settings: string[] = [],
): void {
  const line = view.state.doc.lineAt(view.state.selection.main.from);
  const filled = line.text.trim() !== "";
  // A template replaces what is marked; a block only goes below it.
  view.dispatch({ selection: { anchor: line.to } });
  putSnippet(
    view,
    place,
    // An empty line gives its indentation to the block.
    { from: filled ? line.to : line.from + line.text.length, to: line.to },
    `${filled ? "\n" : ""}${template}\n`,
    settings,
  );
}

const HEADING =
  /^(\s*)\\(part|chapter|section|subsection|subsubsection|paragraph|subparagraph)(\*?)(?:\[[^\]]*\])?\{(.*)\}(\s*(?:\\label\{[^}]*\})?\s*)$/;

/** The kind of heading the cursor's line is, or "" for running text. */
export function headingAt(view: EditorView): string {
  return HEADING.exec(view.state.doc.lineAt(view.state.selection.main.head).text)?.[2] ?? "";
}

/** Turns the line into a heading of this kind, another heading into this one, "" back into text. */
export function setHeading(
  view: EditorView,
  place: Place,
  kind: string,
  placeholder: string,
): void {
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  const found = HEADING.exec(line.text);
  if (!found && !kind) return;
  const [, indent = "", , star = "", title = "", rest = ""] = found ?? [];
  const text = found ? title : line.text.trim() || placeholder;
  const before = kind ? `${indent}\\${kind}${star}{` : indent;
  put(
    view,
    place,
    { from: line.from, to: line.to, insert: `${before}${text}${kind ? "}" : ""}${rest}` },
    { from: before.length, to: before.length + text.length },
  );
}

/** Makes the marked lines items of a list. */
export function insertList(
  view: EditorView,
  place: Place,
  kind: string,
  placeholder: string,
): void {
  const { from, to } = view.state.selection.main;
  if (from === to) {
    insertTemplate(
      view,
      place,
      `\\begin{${kind}}\n\t\\item \${1:${placeholder}}\n\t\\item \${2}\n\\end{${kind}}`,
    );
    return;
  }
  const first = view.state.doc.lineAt(from);
  const last = view.state.doc.lineAt(to);
  const items = view.state
    .sliceDoc(first.from, last.to)
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => `${view.state.facet(indentUnit)}\\item ${line.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, "")}`);
  const insert = `\\begin{${kind}}\n${items.join("\n")}\n\\end{${kind}}`;
  put(
    view,
    place,
    { from: first.from, to: last.to, insert },
    { from: insert.length, to: insert.length },
  );
}

/** A table with tab stops: caption, label, then cell by cell. */
export function tableTemplate(rows: number, columns: number, caption: string, column: string): string {
  let stop = 2;
  const row = (text: (index: number) => string) =>
    `\t\t${Array.from({ length: columns }, (_, index) => `\${${++stop}:${text(index)}}`).join(" & ")} \\\\`;
  return [
    "\\begin{table}[htbp]",
    "\t\\centering",
    `\t\\caption{\${1:${caption}}}`,
    "\t\\label{tab:${2:name}}",
    `\t\\begin{tabular}{${"l".repeat(columns)}}`,
    "\t\t\\toprule",
    row((index) => `${column} ${index + 1}`),
    "\t\t\\midrule",
    ...Array.from({ length: Math.max(1, rows - 1) }, () => row(() => "")),
    "\t\t\\bottomrule",
    "\t\\end{tabular}",
    "\\end{table}",
  ].join("\n");
}

/** Puts in a symbol; outside a formula it brings its own dollar signs. */
export function insertSymbol(view: EditorView, place: Place, command: string, pack?: string): void {
  const { from, to } = view.state.selection.main;
  const inside = scanLatexModes(view.state.sliceDoc(0, from)).openMath;
  const next = /[a-zA-Z]/.test(view.state.sliceDoc(to, to + 1)) ? " " : "";
  const insert = inside ? `${command}${next}` : `$${command}$`;
  put(
    view,
    place,
    { from, to, insert },
    { from: insert.length, to: insert.length },
    pack && !loads(place, view, pack) ? [`\\usepackage{${pack}}`] : [],
  );
}

function loads(place: Place, view: EditorView, name: string): boolean {
  return new RegExp(`\\\\usepackage\\s*(?:\\[[^\\]]*\\])?\\s*\\{[^}]*\\b${name}\\b`).test(
    Object.entries({ ...place.files, [place.file]: view.state.doc.toString() })
      .filter(([file]) => /\.(tex|sty|cls)$/i.test(file))
      .map(([, text]) => text)
      .join("\n"),
  );
}

export function changeCase(view: EditorView, upper: boolean): boolean {
  const { state } = view;
  if (state.readOnly || state.selection.main.empty) return false;
  view.dispatch(
    state.changeByRange((range) => {
      const text = state.sliceDoc(range.from, range.to);
      // The names of commands keep their letters, so \textbf does not become \TEXTBF.
      const insert = text.replace(/\\[a-zA-Z]+|[^\\]+|\\/g, (part) =>
        part.startsWith("\\") ? part : upper ? part.toUpperCase() : part.toLowerCase(),
      );
      return {
        changes: { from: range.from, to: range.to, insert },
        range: range.extend(range.from, range.from + insert.length),
      };
    }),
    { userEvent: "input" },
  );
  return true;
}

/** The shared document has an undo of its own, which leaves other people's changes alone. */
export function history(view: EditorView, step: "undo" | "redo", live: boolean): void {
  const key = step === "undo" ? "Mod-z" : "Mod-y";
  if (live) yUndoManagerKeymap.find((item) => item.key === key)?.run?.(view);
  else (step === "undo" ? undo : redo)(view);
  view.focus();
}

/** \href with the marked text as its label; the address is selected, ready to be pasted over. */
export function insertLink(view: EditorView, place: Place, placeholder: string): void {
  const { from, to } = view.state.selection.main;
  const text = view.state.sliceDoc(from, to) || placeholder;
  const address = /^https?:\/\/\S+$/.test(text) ? text : "https://";
  const insert = `\\href{${address}}{${text}}`;
  put(view, place, { from, to, insert }, { from: 6, to: 6 + address.length });
}
