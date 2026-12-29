import { indentUnit } from "@codemirror/language";
import { EditorState, Prec, type Extension, type TransactionSpec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { environmentsOf, otherEnd, partnerName } from "@/services/environments";
import { takesArguments } from "@/services/snippets";

const NAME = /^[^{}\n\\%]*$/;

/**
 * Whoever changes the name in \begin{…} changes it in the matching \end{…} as well, and the other
 * way round, in the same step of undo. Only for the person's own typing: what others type in a
 * shared document brings both halves along.
 */
const linkedNames = EditorState.transactionFilter.of((transaction) => {
  if (
    !transaction.docChanged ||
    !(transaction.isUserEvent("input") || transaction.isUserEvent("delete"))
  )
    return transaction;
  const { doc } = transaction.startState;
  const edits: Array<{ from: number; to: number; insert: string }> = [];
  transaction.changes.iterChanges((from, to, _start, _end, inserted) =>
    edits.push({ from, to, insert: inserted.toString() }),
  );
  if (edits.length > 20) return transaction;
  const extra: TransactionSpec[] = [];
  for (const { from, to, insert } of edits) {
    const line = doc.lineAt(from);
    // Reading the line first keeps ordinary typing free of the search through the whole text.
    if (to > line.to || !NAME.test(insert)) continue;
    const before = doc.sliceString(line.from, from);
    const name = /\\(?:begin|end)[ \t]*\{([^{}\\]*)$/.exec(before)?.[1];
    if (name === undefined || !/^[^{}\\]*\}/.test(doc.sliceString(to, line.to))) continue;
    const partner = partnerName(doc.toString(), from, to);
    if (!partner) continue;
    // With a cursor in both names they already change together.
    if (edits.some((edit) => edit.from <= partner.nameTo && edit.to >= partner.nameFrom)) continue;
    const start = partner.nameFrom + name.length;
    extra.push({ changes: { from: start, to: start + (to - from), insert } });
  }
  return extra.length ? [transaction, ...extra] : transaction;
});

/** Puts \end{name} below a \begin{name} that has none yet; `head` is where the braces close. */
function complete(view: EditorView, name: string, from: number, to: number, brace: string): void {
  const { state } = view;
  const indent = /^\s*/.exec(state.doc.lineAt(from).text)?.[0] ?? "";
  // An argument such as the columns of a table comes first, the content after Enter.
  const inside = brace && takesArguments(name);
  const inner = /^(?:document|[vV]erbatim\*?)$/.test(name) ? indent : indent + state.facet(indentUnit);
  const body = inside ? "" : `\n${inner}`;
  view.dispatch({
    changes: { from, to, insert: `${brace}${body}\n${indent}\\end{${name}}` },
    selection: { anchor: from + brace.length + body.length },
    scrollIntoView: true,
    userEvent: "input",
  });
}

/** The \begin{name} that ends at `at` once the text is `source`; true when its \end is there. */
const isClosed = (source: string, at: number): boolean => {
  const { pairs, single } = environmentsOf(source);
  const pair = pairs.find(({ begin }) => begin.to === at);
  // An \end that another open \begin of the same name is waiting for does not count.
  if (pair) return !single.some((item) => item.name === pair.name);
  // Not a \begin at all, such as in a comment: nothing to add.
  return !single.some((item) => item.tag.to === at);
};

/** The brace that finishes \begin{name} brings \end{name} along. */
export function closeName(view: EditorView, from: number, to: number, text: string): boolean {
  const { state } = view;
  if (text !== "}" || from !== to || state.readOnly || state.selection.ranges.length > 1) return false;
  const line = state.doc.lineAt(from);
  const name = /\\begin\{([^{}\\]+)$/.exec(state.sliceDoc(line.from, from))?.[1];
  if (!name) return false;
  // The brace the editor closed by itself is the one being typed.
  const end = state.sliceDoc(from, from + 1) === "}" ? from + 1 : from;
  const source = `${state.sliceDoc(0, from)}}${state.sliceDoc(end)}`;
  if (isClosed(source, from + 1) || state.sliceDoc(end, line.to).trim()) return false;
  complete(view, name, from, end, "}");
  return true;
}

/** Enter behind a \begin{name} without \end adds it. */
export function enterEnvironment(view: EditorView): boolean {
  const { state } = view;
  const { main } = state.selection;
  if (state.readOnly || !main.empty || state.selection.ranges.length > 1) return false;
  const line = state.doc.lineAt(main.head);
  const before = state.sliceDoc(line.from, main.head);
  const begin = /\\begin\{([^{}\\]+)\}(?:\[[^\]]*\]|\{(?:[^{}]|\{[^{}]*\})*\})*[ \t]*$/.exec(before);
  if (!begin?.[1] || state.sliceDoc(main.head, line.to).trim()) return false;
  const at = line.from + begin.index + `\\begin{${begin[1]}}`.length;
  if (isClosed(state.doc.toString(), at)) return false;
  complete(view, begin[1], main.head, main.head, "");
  return true;
}

/** Jumps between \begin and \end. */
export function jumpToOtherEnd(view: EditorView): boolean {
  const at = otherEnd(view.state.doc.toString(), view.state.selection.main.head);
  if (at === null) return false;
  view.dispatch({
    selection: { anchor: at },
    effects: EditorView.scrollIntoView(at, { y: "nearest", yMargin: 60 }),
    userEvent: "select",
  });
  return true;
}

export const environmentTyping: Extension = [
  linkedNames,
  Prec.high(EditorView.inputHandler.of(closeName)),
  Prec.high(keymap.of([{ key: "Enter", run: enterEnvironment }])),
];
