import { t } from "@/lib/i18n";
import { getOriginalDoc, originalDocChangeEffect, unifiedMergeView } from "@codemirror/merge";
import {
  ChangeSet,
  Prec,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
  type Range,
} from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  keymap,
  type DecorationSet,
} from "@codemirror/view";
import { yCollab, ySyncAnnotation, ySyncFacet, yUndoManagerKeymap } from "y-codemirror.next";
import { UndoManager } from "yjs";
import { AcceptedFrom, DECISION, LOCAL, hunks, type LiveDoc } from "@/services/live-doc";

export type RemoteCursor = {
  id: string;
  name: string;
  color: string;
  line: number;
  col: number;
  toLine: number;
  toCol: number;
  /** Exact places from the live document; they win over line and column. */
  at?: { anchor: number; head: number };
};
export type SuggestionMark = { id: string; from: number; to: number; replacement: string; name: string };
/** What other people did in the open file: cursors, commented lines and suggested changes. */
export type RemoteMarks = {
  cursors: RemoteCursor[];
  commentLines: number[];
  suggestions: SuggestionMark[];
};

export const setRemoteMarks = StateEffect.define<RemoteMarks>();

class Caret extends WidgetType {
  constructor(
    readonly name: string,
    readonly color: string,
  ) {
    super();
  }
  override eq(other: Caret): boolean {
    return other.name === this.name && other.color === this.color;
  }
  toDOM(): HTMLElement {
    const caret = document.createElement("span");
    caret.className = "cm-peer-caret";
    caret.style.borderColor = this.color;
    caret.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.className = "cm-peer-name";
    label.style.backgroundColor = this.color;
    label.textContent = this.name;
    caret.appendChild(label);
    return caret;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

/** The text somebody suggests, shown behind the place where it would go. */
class Suggested extends WidgetType {
  constructor(
    readonly text: string,
    readonly name: string,
  ) {
    super();
  }
  override eq(other: Suggested): boolean {
    return other.text === this.text && other.name === this.name;
  }
  toDOM(): HTMLElement {
    const mark = document.createElement("span");
    mark.className = "cm-suggest-add";
    mark.title = t("Vorschlag von {0}", this.name);
    mark.textContent = this.text;
    return mark;
  }
  override ignoreEvent(): boolean {
    return false;
  }
}

function position(state: EditorState, line: number, col: number): number {
  const target = state.doc.line(Math.max(1, Math.min(line, state.doc.lines)));
  return target.from + Math.max(0, Math.min(col, target.length));
}

function build(state: EditorState, marks: RemoteMarks): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  for (const line of new Set(marks.commentLines))
    if (line >= 1 && line <= state.doc.lines)
      ranges.push(Decoration.line({ class: "cm-comment-line" }).range(state.doc.line(line).from));
  const clamp = (at: number) => Math.max(0, Math.min(at, state.doc.length));
  for (const item of marks.suggestions) {
    const from = clamp(item.from);
    const to = clamp(item.to);
    if (from < to)
      ranges.push(
        Decoration.mark({
          class: "cm-suggest-remove",
          attributes: { title: t("Vorschlag von {0}", item.name) },
        }).range(from, to),
      );
    if (item.replacement)
      ranges.push(
        Decoration.widget({ widget: new Suggested(item.replacement, item.name), side: 1 }).range(to),
      );
  }
  for (const cursor of marks.cursors) {
    const anchor = cursor.at ? clamp(cursor.at.anchor) : position(state, cursor.line, cursor.col);
    const head = cursor.at ? clamp(cursor.at.head) : position(state, cursor.toLine, cursor.toCol);
    if (anchor !== head)
      ranges.push(
        Decoration.mark({ attributes: { style: `background-color: ${cursor.color}40` } }).range(
          Math.min(anchor, head),
          Math.max(anchor, head),
        ),
      );
    ranges.push(Decoration.widget({ widget: new Caret(cursor.name, cursor.color), side: 1 }).range(head));
  }
  return Decoration.set(ranges, true);
}

/** Draws the cursors of other people and marks commented lines; both follow the text while typing. */
export const remoteMarks = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, transaction) {
    let next = value.map(transaction.changes);
    for (const effect of transaction.effects)
      if (effect.is(setRemoteMarks)) next = build(transaction.state, effect.value);
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const undoManagers = new WeakMap<LiveDoc, Map<string, UndoManager>>();

/** Undo takes back this person's own changes only; it survives switching between files. */
export function undoManager(live: LiveDoc, file: string): UndoManager {
  let files = undoManagers.get(live);
  if (!files) undoManagers.set(live, (files = new Map()));
  let manager = files.get(file);
  if (!manager) {
    // The notes about tracked changes belong to it, so a decision about one can be taken back.
    const created: UndoManager = new UndoManager([live.text(file), live.notes(file)] as never[], {
      trackedOrigins: new Set<unknown>([LOCAL, AcceptedFrom, DECISION]),
      // A decision is a step of its own, apart from what was typed just before and after it.
      captureTransaction: ({ origin }) => {
        if (origin === DECISION) created.stopCapturing();
        return true;
      },
    });
    created.on("stack-item-added", ({ origin }: { origin: unknown }) => {
      if (origin === DECISION) created.stopCapturing();
    });
    files.set(file, (manager = created));
  }
  return manager;
}

/** Shows what the private copy changes compared to the shared text, and follows that text. */
function compareWith(original: LiveDoc, file: string): Extension {
  return [
    unifiedMergeView({
      original: original.files()[file] ?? "",
      mergeControls: false,
      allowInlineDiffs: true,
      gutter: false,
    }),
    ViewPlugin.define((view) => {
      let gone = false;
      const follow = () => {
        if (gone) return;
        const before = getOriginalDoc(view.state);
        const changes = hunks(before.toString(), original.files()[file] ?? "");
        if (!changes.length) return;
        const set = ChangeSet.of(
          changes.map(({ from, to, replacement }) => ({ from, to, insert: replacement })),
          before.length,
        );
        view.dispatch({ effects: originalDocChangeEffect(view.state, set) });
      };
      const stop = original.onFiles(follow);
      queueMicrotask(follow);
      return {
        destroy() {
          gone = true;
          stop();
        },
      };
    }),
  ];
}

/** Connects the editor to one file of the live document, character by character. */
export function liveText(live: LiveDoc, file: string, original?: LiveDoc): Extension {
  return [
    Prec.high(keymap.of(yUndoManagerKeymap)),
    yCollab(live.text(file), null, { undoManager: undoManager(live, file) }),
    original ? compareWith(original, file) : [],
  ];
}

/** The editor is created a moment after its text was read; takes in what arrived in between. */
export function catchUp(view: EditorView, live: LiveDoc, file: string): void {
  const changes = hunks(view.state.doc.toString(), live.text(file).toString());
  if (changes.length)
    view.dispatch({
      changes: changes.map(({ from, to, replacement }) => ({ from, to, insert: replacement })),
      annotations: ySyncAnnotation.of(view.state.facet(ySyncFacet)),
    });
}
