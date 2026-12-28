import { t } from "@/lib/i18n";
import { Facet, Prec, StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  keymap,
  showTooltip,
  type DecorationSet,
  type Tooltip,
  type ViewUpdate,
} from "@codemirror/view";
import { browserEngine, findMisspellings, type SpellEngine } from "@/services/spell";
import type { SpellLanguage } from "@/services/spell-text";

export type SpellConfig = {
  language: SpellLanguage;
  /** Check paragraphs that read as the other language in that language. */
  mixed: boolean;
  own: string[];
  engine?: SpellEngine;
};

/** Set by the pane; null switches the check off. */
export const setSpellConfig = StateEffect.define<SpellConfig | null>();
const setMarks = StateEffect.define<{ marks: DecorationSet; count: number }>();
const openAt = StateEffect.define<{ from: number; to: number; keys?: boolean } | null>();

type Handlers = {
  onCount: (count: number) => void;
  /** Learns a word for everybody in the project, or only for this person. */
  onLearn: (word: string, everybody: boolean) => void;
  onFail: () => void;
};
const handlers = Facet.define<Handlers, Handlers>({
  combine: (values) => values[0] ?? { onCount: () => undefined, onLearn: () => undefined, onFail: () => undefined },
});

type Mark = { word: string; language: SpellLanguage };
const markFor = (data: Mark) => Decoration.mark({ class: "cm-misspelled", spell: data });

type SpellState = {
  config: SpellConfig | null;
  marks: DecorationSet;
  /** The word whose corrections are shown; `keys` when it was reached with the keyboard. */
  open: { from: number; to: number; mark: Mark; keys?: boolean } | null;
};

function markAt(marks: DecorationSet, from: number, to = from): SpellState["open"] {
  let found: SpellState["open"] = null;
  marks.between(from, to, (start, end, value) => {
    found = { from: start, to: end, mark: value.spec["spell"] as Mark };
    return false;
  });
  return found;
}

const spellState = StateField.define<SpellState>({
  create: () => ({ config: null, marks: Decoration.none, open: null }),
  update(value, transaction) {
    let { config, marks, open } = value;
    if (transaction.docChanged) {
      // A word that is being changed loses its mark until the next check.
      const touched: Array<[number, number]> = [];
      transaction.changes.iterChangedRanges((from, to) => touched.push([from, to]));
      marks = marks
        .update({ filter: (from, to) => !touched.some(([start, end]) => start <= to && end >= from) })
        .map(transaction.changes);
      open = null;
    } else if (transaction.selection) open = null;
    for (const effect of transaction.effects) {
      if (effect.is(setSpellConfig)) {
        config = effect.value;
        if (!config) {
          marks = Decoration.none;
          open = null;
        }
      } else if (effect.is(setMarks)) {
        marks = effect.value.marks;
        if (open && !markAt(marks, open.from, open.to)) open = null;
      } else if (effect.is(openAt)) {
        const found = effect.value && markAt(marks, effect.value.from, effect.value.to);
        open = found ? { ...found, keys: effect.value?.keys === true } : null;
      }
    }
    return config === value.config && marks === value.marks && open === value.open ? value : { config, marks, open };
  },
  provide: (field) => [
    EditorView.decorations.from(field, (value) => value.marks),
    showTooltip.from(field, (value) => (value.open ? tooltip(value.open, value.config) : null)),
  ],
});

function tooltip(open: NonNullable<SpellState["open"]>, config: SpellConfig | null): Tooltip {
  const { from, to, mark } = open;
  return {
    pos: from,
    end: to,
    above: false,
    create: (view) => {
      const dom = document.createElement("div");
      dom.className = "cm-spell-menu";
      if (open.keys) dom.dataset["keys"] = "true";
      dom.setAttribute("role", "dialog");
      dom.setAttribute("aria-label", t("Vorschläge für {0}", mark.word));
      const list = document.createElement("div");
      list.className = "cm-spell-list";
      list.textContent = t("Vorschläge werden gesucht …");
      const button = (label: string, run: () => void, className = "") => {
        const element = document.createElement("button");
        element.type = "button";
        element.textContent = label;
        element.className = `cm-spell-choice ${className}`.trim();
        // Keeps the keyboard and the selection in the editor.
        element.addEventListener("mousedown", (event) => event.preventDefault());
        element.addEventListener("click", run);
        return element;
      };
      const learn = (label: string, everybody: boolean, className = "") =>
        button(
          label,
          () => {
            view.state.facet(handlers).onLearn(mark.word, everybody);
            view.dispatch({ effects: openAt.of(null) });
            view.focus();
          },
          className,
        );
      dom.append(
        list,
        learn(t("Ins Wörterbuch des Projekts"), true, "learn"),
        learn(t("Nur in mein Wörterbuch"), false, "learn own"),
      );
      dom.addEventListener("keydown", (event) => {
        const buttons = [...dom.querySelectorAll("button")];
        const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (event.key === "Escape") {
          view.dispatch({ effects: openAt.of(null) });
          view.focus();
        } else if (event.key === "ArrowDown") buttons[(at + 1) % buttons.length]?.focus();
        else if (event.key === "ArrowUp") buttons[(at - 1 + buttons.length) % buttons.length]?.focus();
        else return;
        event.preventDefault();
      });
      (config?.engine ?? browserEngine)
        .suggest(mark.language, mark.word)
        .catch(() => [])
        .then((words) => {
          if (!words.length) {
            list.textContent = t("Kein Vorschlag gefunden");
            return;
          }
          list.replaceChildren(
            ...words.map((word) =>
              button(word, () => {
                view.dispatch({
                  changes: { from, to, insert: word },
                  selection: { anchor: from + word.length },
                  userEvent: "input.replace",
                });
                view.focus();
              }),
            ),
          );
        });
      return { dom };
    },
  };
}

const PAUSE = 350;

const checker = ViewPlugin.fromClass(
  class {
    timer: ReturnType<typeof setTimeout> | undefined;
    round = 0;
    failed = false;
    /** The word at the cursor was left out because it may not be finished. */
    held: { from: number; to: number } | null = null;

    constructor(readonly view: EditorView) {}

    update(update: ViewUpdate) {
      const configured = update.transactions.some((item) => item.effects.some((effect) => effect.is(setSpellConfig)));
      if (update.docChanged && this.held)
        this.held = { from: update.changes.mapPos(this.held.from, -1), to: update.changes.mapPos(this.held.to, 1) };
      const head = update.state.selection.main.head;
      const left = this.held && (head < this.held.from || head > this.held.to);
      if (configured) this.failed = false;
      if (configured) this.plan(0);
      else if (update.docChanged) this.plan(PAUSE);
      else if (left) this.plan(0);
    }

    plan(pause: number) {
      clearTimeout(this.timer);
      this.round++; // an answer about an older text is dropped
      this.timer = setTimeout(() => void this.run(), pause);
    }

    async run() {
      const round = this.round;
      const { state } = this.view;
      const config = state.field(spellState).config;
      const { onCount, onFail } = state.facet(handlers);
      if (!config || state.readOnly) {
        onCount(0);
        return;
      }
      try {
        const found = await findMisspellings(state.doc.toString(), config.language, config);
        if (round !== this.round) return;
        const { head, empty } = this.view.state.selection.main;
        // Only while typing: a click into a wrong word keeps its mark.
        const typing = this.typed(this.view.state, head);
        this.held = (empty && typing && found.find((item) => item.to === head)) || null;
        const shown = this.held ? found.filter((item) => item !== this.held) : found;
        this.view.dispatch({
          effects: setMarks.of({
            marks: Decoration.set(
              shown.map((item) => markFor({ word: item.word, language: item.language }).range(item.from, item.to)),
            ),
            count: shown.length,
          }),
        });
        onCount(shown.length);
      } catch {
        if (round !== this.round || this.failed) return;
        this.failed = true;
        onFail();
      }
    }

    /** True while the cursor stands at the end of an unmarked word in the focused editor. */
    typed(state: EditorState, head: number): boolean {
      return this.view.hasFocus && !markAt(state.field(spellState).marks, head);
    }

    destroy() {
      clearTimeout(this.timer);
      this.round++;
    }
  },
);

function openMarkAt(view: EditorView, event: MouseEvent): boolean {
  const position = view.posAtCoords({ x: event.clientX, y: event.clientY });
  if (position === null) return false;
  const found = markAt(view.state.field(spellState).marks, position);
  if (!found) return false;
  view.dispatch({ effects: openAt.of({ from: found.from, to: found.to }) });
  return true;
}

/** Moves to the next wrong word and shows its corrections. False when there is none. */
export function nextMisspelling(view: EditorView): boolean {
  const { marks } = view.state.field(spellState);
  const head = view.state.selection.main.head;
  let first: { from: number; to: number } | null = null;
  let next: { from: number; to: number } | null = null;
  marks.between(0, view.state.doc.length, (from, to) => {
    first ??= { from, to };
    if (from > head) {
      next = { from, to };
      return false;
    }
    return undefined;
  });
  const target = (next ?? first) as { from: number; to: number } | null;
  if (!target) return false;
  view.dispatch({
    selection: { anchor: target.from },
    effects: [EditorView.scrollIntoView(target.from, { y: "center" }), openAt.of({ ...target, keys: true })],
  });
  view.focus();
  return true;
}

export function spellCheck(own: Handlers): Extension {
  return [
    handlers.of(own),
    spellState,
    checker,
    EditorView.domEventHandlers({
      click: (event, view) => {
        if (view.state.selection.main.empty) openMarkAt(view, event);
        return false;
      },
      contextmenu: (event, view) => {
        if (!openMarkAt(view, event)) return false;
        event.preventDefault();
        return true;
      },
    }),
    // Ahead of the editor's own arrow and Escape keys.
    Prec.high(keymap.of([
      { key: "F7", run: nextMisspelling },
      {
        key: "Escape",
        run: (view) => {
          if (!view.state.field(spellState).open) return false;
          view.dispatch({ effects: openAt.of(null) });
          return true;
        },
      },
      {
        key: "ArrowDown",
        run: (view) => {
          // From the keyboard the list is reached with the arrow key, but only after F7.
          const list = view.state.field(spellState).open && view.dom.querySelector<HTMLElement>(".cm-spell-menu[data-keys] button");
          if (!list) return false;
          list.focus();
          return true;
        },
      },
    ])),
  ];
}
