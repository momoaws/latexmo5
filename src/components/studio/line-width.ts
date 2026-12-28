import { EditorState, type Extension, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { onlyCommands } from "@/services/tex-refs";

/** Commands whose argument must not be torn apart, with the open brace or sign behind them. */
const WHOLE = /\\(?:verb|lstinline)\*?([^a-zA-Z0-9\s*{[])(?:(?!\1).)*\1?|\\(?:url|href|path|nolinkurl|includegraphics|input|include|label|ref|cite[a-z]*)\*?(?:\[[^\]]*\])*\{[^}]*\}?/g;

/**
 * Where a line of LaTeX that is too long is broken: the last blank within the width, else the
 * first one behind it. Null when there is none that may become a line break.
 */
export function breakAt(line: string, width: number): number | null {
  const start = line.search(/\S/);
  if (start < 0) return null;
  const whole = [...line.matchAll(WHOLE)].map((match) => [match.index, match.index + match[0].length]);
  let after: number | null = null;
  for (const match of line.matchAll(/ +/g)) {
    const at = match.index;
    // "\ " is a blank that is meant, and a comment keeps its sign.
    if (at <= start || /(?:^|[^\\])(?:\\\\)*\\$/.test(line.slice(0, at))) continue;
    if (/^\s*%+$/.test(line.slice(0, at)) || at + match[0].length >= line.length) continue;
    if (whole.some(([from = 0, to = 0]) => from < at && at < to)) continue;
    if (at <= width) after = at;
    else return after ?? at;
  }
  return after;
}

/** Where the comment of a line starts, or -1. */
const commentStart = (line: string) => {
  const match = /(?:^|[^\\])(?:\\\\)*%/.exec(line);
  return match ? match.index + match[0].length - 1 : -1;
};

/** What the rest of a broken line starts with: its indentation and, in a comment, the sign. */
function lead(line: string, at: number): string {
  const indent = /^\s*/.exec(line)?.[0] ?? "";
  const comment = commentStart(line);
  if (comment < 0 || comment >= at) return indent;
  return `${indent}${/^%+ ?/.exec(line.slice(comment))?.[0] ?? "% "}`;
}

/** The lines a long one becomes. */
export function breakLine(line: string, width: number): string[] {
  const lines: string[] = [];
  let rest = line;
  while (rest.length > width) {
    const at = breakAt(rest, width);
    if (at === null) break;
    const before = lead(rest, at);
    const next = before + rest.slice(at).trimStart();
    // A rest that does not get shorter would never end.
    if (next.length >= rest.length) break;
    lines.push(rest.slice(0, at));
    rest = next;
  }
  return [...lines, rest];
}

/** Typing past the width starts a new line in the file itself, in the same step of undo. */
export const hardWrap = (width: number): Extension =>
  EditorState.transactionFilter.of((transaction) => {
    if (
      !transaction.docChanged ||
      !transaction.isUserEvent("input.type") ||
      // While an input method composes a character the text around it must hold still.
      transaction.isUserEvent("input.type.compose") ||
      transaction.newSelection.ranges.length > 1
    )
      return transaction;
    const doc = transaction.newDoc;
    const { head } = transaction.newSelection.main;
    const line = doc.lineAt(head);
    if (line.length <= width || /\s$/.test(doc.sliceString(line.from, head))) return transaction;
    let typed = false;
    transaction.changes.iterChanges((_from, _to, from, to) => {
      if (from >= line.from && to <= line.to) typed = true;
    });
    // A line that was too long before is somebody's habit of writing, not what is being typed.
    const before = transaction.startState.doc.lineAt(
      transaction.changes.invertedDesc.mapPos(line.from, -1),
    );
    if (before.length > width) return transaction;
    if (!typed || isLiteral(doc.toString(), line.from, line.text)) return transaction;
    const at = breakAt(line.text, width);
    // Only what stands before the cursor moves the writing on; a long line behind it stays.
    if (at === null || line.from + at >= head) return transaction;
    const gap = /^ +/.exec(line.text.slice(at))?.[0].length ?? 0;
    const spec: TransactionSpec = {
      changes: {
        from: line.from + at,
        to: line.from + at + gap,
        insert: `\n${lead(line.text, at)}`,
      },
      sequential: true,
    };
    return [transaction, spec];
  });

/** True for a line inside a listing or verbatim block, where every line break is printed. */
function isLiteral(source: string, from: number, text: string): boolean {
  if (commentStart(text) >= 0 && !text.slice(0, commentStart(text)).trim()) return false;
  // Printed text is blanked out there; a line of commands never is as a whole.
  return !onlyCommands(source).slice(from, from + text.length).trim();
}

/** Lines that stand for themselves and never flow into the next one. */
const ALONE =
  /^\s*(?:$|%|\\(?:begin|end|item|part|chapter|(?:sub)*section|(?:sub)?paragraph|label|caption|usepackage|documentclass|input|include|includegraphics|centering|maketitle|tableofcontents|newpage|clearpage|bibliography|printbibliography|addbibresource|newcommand|hline|toprule|midrule|bottomrule|\[|\])(?![a-zA-Z]))|\\\\(?:\[[^\]]*\])?\s*$|(?:^|[^\\])&|(?:^|[^\\])%/;

/** Sets the paragraph at the cursor, or the marked ones, anew in lines of this width. */
export function reflow(view: EditorView, width: number): boolean {
  const { state } = view;
  if (state.readOnly) return false;
  const { doc, selection } = state;
  const source = onlyCommands(doc.toString());
  const flows = (n: number) => {
    const line = doc.line(n);
    // \item starts a line of text, unlike the other commands listed above.
    const text = line.text.replace(/^(\s*)\\item(?![a-zA-Z])/, "$1x");
    return !ALONE.test(text) && source.slice(line.from, line.to).trim() !== "";
  };
  let first = doc.lineAt(selection.main.from).number;
  let last = doc.lineAt(selection.main.to).number;
  const starts = (n: number) => /^\s*\\item(?![a-zA-Z])/.test(doc.line(n).text);
  if (flows(first)) while (first > 1 && !starts(first) && flows(first - 1)) first--;
  if (flows(last)) while (last < doc.lines && flows(last + 1) && !starts(last + 1)) last++;
  const lines: string[] = [];
  for (let n = first; n <= last; n++) {
    const { text } = doc.line(n);
    if (!flows(n)) {
      lines.push(text);
      continue;
    }
    let joined = text.trimEnd();
    while (n < last && flows(n + 1) && !starts(n + 1)) joined += ` ${doc.line(++n).text.trim()}`;
    lines.push(...breakLine(joined, width));
  }
  const { from } = doc.line(first);
  const { to } = doc.line(last);
  const insert = lines.join("\n");
  if (insert !== doc.sliceString(from, to))
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: Math.min(from + insert.length, selection.main.head) },
      scrollIntoView: true,
      userEvent: "input",
    });
  return true;
}
