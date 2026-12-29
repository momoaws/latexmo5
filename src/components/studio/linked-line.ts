import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";
import { readingHeight, type LinkedPlace } from "@/services/place-link";
import type { SourcePart } from "@/services/synctex";

/** Marks the line that belongs to what is being read on the page; null takes the mark away. */
const setLinkedLine = StateEffect.define<number | null>();
const mark = Decoration.line({ class: "cm-linked-line" });

export const linkedLine = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, transaction) {
    let next = value.map(transaction.changes);
    for (const effect of transaction.effects)
      if (effect.is(setLinkedLine))
        next = effect.value === null ? Decoration.none : Decoration.set(mark.range(effect.value));
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const markedAt = (view: EditorView) => view.state.field(linkedLine, false)?.iter().from ?? null;

export function clearLinkedLine(view: EditorView) {
  const marks = view.state.field(linkedLine, false);
  if (marks?.size) view.dispatch({ effects: setLinkedLine.of(null) });
}

/** Height of a character of the text, in the browser's coordinates; also for text far out of view. */
function heightAt(view: EditorView, at: number): number {
  const block = view.lineBlockAt(at);
  const share = block.length ? (at - block.from) / block.length : 0;
  return view.documentTop + block.top + share * block.height;
}

const partOf = (view: EditorView, at: number): Omit<SourcePart, "file"> => {
  const line = view.state.doc.lineAt(at);
  return { line: line.number, part: line.length ? (at - line.from) / line.length : 0 };
};

/** Where the person writes; null while that is not on the screen. */
export function caretPlace(view: EditorView, file: string): LinkedPlace | null {
  const box = view.scrollDOM.getBoundingClientRect();
  const { head } = view.state.selection.main;
  if (!box.height) return null;
  const at = (heightAt(view, head) - box.top) / box.height;
  return { file, ...partOf(view, head), at: Math.max(0.12, Math.min(0.8, at)), kind: "caret" };
}

/** What stands at the height people read at. */
export function scrollPlace(view: EditorView, file: string): LinkedPlace | null {
  const box = view.scrollDOM;
  if (!box.clientHeight) return null;
  const height = readingHeight(box.scrollTop, box.scrollHeight - box.clientHeight, box.clientHeight);
  const y = box.getBoundingClientRect().top + height - view.documentTop;
  const block = view.lineBlockAtHeight(y);
  const share = Math.max(0, Math.min(1, (y - block.top) / Math.max(1, block.height)));
  return {
    file,
    ...partOf(view, Math.round(block.from + share * block.length)),
    at: height / box.clientHeight,
    kind: "scroll",
  };
}

/** Scrolls the editor to a place without touching the cursor or the focus. */
export function showInEditor(view: EditorView, place: LinkedPlace) {
  const { doc } = view.state;
  const line = doc.line(Math.max(1, Math.min(place.line, doc.lines)));
  if (markedAt(view) !== line.from || !view.state.field(linkedLine, false)?.size)
    view.dispatch({ effects: setLinkedLine.of(line.from) });
  const align = () => {
    if (!view.dom.isConnected) return;
    const box = view.scrollDOM;
    const goal = box.getBoundingClientRect().top + place.at * box.clientHeight;
    const way = heightAt(view, line.from + Math.round(place.part * line.length)) - goal;
    if (Math.abs(way) >= 1) box.scrollTop += way;
  };
  align();
  // Lines that were never drawn have a guessed height; now they are on the screen.
  view.requestMeasure({ key: showInEditor, read: () => undefined, write: () => requestAnimationFrame(align) });
}
