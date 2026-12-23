import { t } from "@/lib/i18n";
import { StateEffect, StateField, type EditorState, type Range } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";

/** A problem from the real LaTeX run, shown under its line. */
export type ErrorMark = {
  line: number;
  message: string;
  severity: "error" | "warning";
  /** Missing where the AI should not try. */
  onFix?: () => void;
};

export const setErrorMarks = StateEffect.define<ErrorMark[]>();

class ErrorNote extends WidgetType {
  constructor(readonly mark: ErrorMark) {
    super();
  }
  override eq(other: ErrorNote): boolean {
    return other.mark.message === this.mark.message && other.mark.severity === this.mark.severity;
  }
  toDOM(): HTMLElement {
    const note = document.createElement("div");
    note.className = `cm-error-note ${this.mark.severity}`;
    note.setAttribute("role", "note");
    const text = document.createElement("span");
    text.textContent = this.mark.message;
    note.append(text);
    if (!this.mark.onFix) return note;
    const fix = document.createElement("button");
    fix.type = "button";
    fix.textContent = t("Von KI beheben lassen");
    fix.addEventListener("click", this.mark.onFix);
    note.append(fix);
    return note;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

function build(state: EditorState, marks: ErrorMark[]): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  for (const mark of marks) {
    if (mark.line < 1 || mark.line > state.doc.lines) continue;
    const line = state.doc.line(mark.line);
    ranges.push(
      Decoration.line({ class: `cm-problem-line ${mark.severity}` }).range(line.from),
      Decoration.widget({ widget: new ErrorNote(mark), block: true, side: 1 }).range(line.to),
    );
  }
  return Decoration.set(ranges, true);
}

/** Marks lines with compiler errors; the marks follow the text while typing. */
export const errorMarks = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, transaction) {
    let next = value.map(transaction.changes);
    for (const effect of transaction.effects)
      if (effect.is(setErrorMarks)) next = build(transaction.state, effect.value);
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});
