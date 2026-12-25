import { indentService, indentUnit } from "@codemirror/language";
import { EditorState, Prec, type Extension } from "@codemirror/state";
import { keymap, type EditorView } from "@codemirror/view";

const LIST_END = /^\s*\\end\{(itemize|enumerate|description)\}/;
const ITEM = /^(\s*)\\item(?![a-zA-Z])/;

/** A list that is completed or closed by itself gets its first \item, without which LaTeX stops. */
const firstItem = EditorState.transactionFilter.of((transaction) => {
  if (!transaction.docChanged || !transaction.isUserEvent("input")) return transaction;
  let closed = false;
  transaction.changes.iterChanges((_from, _to, _start, _end, inserted) => {
    if (/\\end\{(?:itemize|enumerate|description)\}/.test(inserted.toString())) closed = true;
  });
  if (!closed) return transaction;
  const doc = transaction.newDoc;
  const { head, empty } = transaction.newSelection.main;
  const line = doc.lineAt(head);
  if (!empty || line.text.trim() || line.number < 2 || line.number === doc.lines) return transaction;
  const name = LIST_END.exec(doc.line(line.number + 1).text)?.[1];
  if (!name || !doc.line(line.number - 1).text.includes(`\\begin{${name}}`)) return transaction;
  const insert = "\\item ";
  return [
    transaction,
    {
      changes: { from: line.to, insert },
      selection: { anchor: line.to + insert.length },
      sequential: true,
    },
  ];
});

/** Enter behind an item starts the next one; in an empty item it ends the list. */
export function continueList(view: EditorView): boolean {
  const { state } = view;
  const { main } = state.selection;
  if (state.readOnly || !main.empty || state.selection.ranges.length > 1) return false;
  const { doc } = state;
  const line = doc.lineAt(main.head);
  const item = ITEM.exec(line.text);
  if (!item || line.text.slice(main.head - line.from).trim()) return false;
  const indent = item[1] ?? "";
  if (line.text.slice(item[0].length).trim()) {
    const insert = `\n${indent}\\item `;
    view.dispatch({
      changes: { from: main.head, to: line.to, insert },
      selection: { anchor: main.head + insert.length },
      scrollIntoView: true,
      userEvent: "input",
    });
    return true;
  }
  const next = line.number < doc.lines ? doc.line(line.number + 1) : null;
  const alone = line.number > 1 && /\\begin\{/.test(doc.line(line.number - 1).text);
  if (!next || alone || !LIST_END.test(next.text)) return false;
  // The empty item goes, and writing continues behind the list.
  const outer = /^\s*/.exec(next.text)?.[0] ?? "";
  view.dispatch({
    changes: [
      { from: line.from, to: line.to + 1 },
      { from: next.to, insert: `\n${outer}` },
    ],
    selection: { anchor: next.to + 1 + outer.length - (line.to + 1 - line.from) },
    scrollIntoView: true,
    userEvent: "input",
  });
  return true;
}

/**
 * A new line starts where the last written one does, one step further behind an opening
 * \begin{…}. The language package also indents everything between \begin{document} and
 * \end{document}, which nobody wants for plain text.
 */
const indentation = indentService.of((context, pos) => {
  const { doc } = context.state;
  const line = doc.lineAt(pos);
  let text = doc.sliceString(line.from, pos);
  for (let n = line.number - 1; !text.trim() && n > 0; n--) text = doc.line(n).text;
  if (!text.trim()) return 0;
  const column = context.countColumn(text, text.search(/\S/));
  const code = text.replace(/(^|[^\\])%.*$/, "$1");
  const opened = [...code.matchAll(/\\begin\{([^{}]*)\}/g)].filter((match) => match[1] !== "document");
  const deeper = opened.length > [...code.matchAll(/\\end\{[^{}]*\}/g)].length;
  const closes = LIST_END.test(doc.sliceString(pos, line.to));
  return column + (deeper && !closes ? context.state.facet(indentUnit).length : 0);
});

export const listTyping: Extension = [
  firstItem,
  Prec.high(keymap.of([{ key: "Enter", run: continueList }])),
  Prec.high(indentation),
];
