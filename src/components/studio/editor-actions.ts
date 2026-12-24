import { parseVisual } from "@/services/visual-parse";
import { yUndoManagerKeymap } from "y-codemirror.next";
import { redo, undo } from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";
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

/** Puts a block on lines of its own and selects the part to fill in first. */
export function insertBlock(view: EditorView, place: Place, snippet: string, select: string): void {
  const line = view.state.doc.lineAt(view.state.selection.main.from);
  const filled = line.text.trim() !== "";
  const insert = `${filled ? "\n" : ""}${snippet}\n`;
  const start = select ? Math.max(0, insert.indexOf(select)) : insert.length;
  put(
    view,
    place,
    { from: filled ? line.to : line.from, to: line.to, insert },
    { from: start, to: start + select.length },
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
    insertBlock(
      view,
      place,
      `\\begin{${kind}}\n  \\item ${placeholder}\n  \\item \n\\end{${kind}}`,
      placeholder,
    );
    return;
  }
  const first = view.state.doc.lineAt(from);
  const last = view.state.doc.lineAt(to);
  const items = view.state
    .sliceDoc(first.from, last.to)
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => `  \\item ${line.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, "")}`);
  const insert = `\\begin{${kind}}\n${items.join("\n")}\n\\end{${kind}}`;
  put(
    view,
    place,
    { from: first.from, to: last.to, insert },
    { from: insert.length, to: insert.length },
  );
}

export function tableSnippet(
  rows: number,
  columns: number,
  caption: string,
  column: string,
): string {
  const cells = (text: (index: number) => string) =>
    `    ${Array.from({ length: columns }, (_, index) => text(index)).join(" & ")} \\\\`;
  return [
    "\\begin{table}[htbp]",
    "  \\centering",
    `  \\caption{${caption}}`,
    "  \\label{tab:name}",
    `  \\begin{tabular}{${"l".repeat(columns)}}`,
    "    \\toprule",
    cells((index) => `${column} ${index + 1}`),
    "    \\midrule",
    ...Array.from({ length: Math.max(1, rows - 1) }, () => cells(() => " ")),
    "    \\bottomrule",
    "  \\end{tabular}",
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
