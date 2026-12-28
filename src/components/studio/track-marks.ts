import { StateEffect, StateField, type Extension, type Range } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  showTooltip,
  type DecorationSet,
  type Tooltip,
} from "@codemirror/view";
import { ySyncAnnotation } from "y-codemirror.next";
import { locale, t } from "@/lib/i18n";
import type { LiveDoc } from "@/services/live-doc";
import { peerColor } from "@/services/presence";
import { trackedChanges, type TrackedChange } from "@/services/track-changes";

export type TrackOptions = {
  live: LiveDoc;
  file: string;
  /** The name of a member; changes are noted with the person's id only. */
  name: (userId: string) => string;
  /** Null for people who may only look. */
  decide: () => ((change: TrackedChange, accept: boolean) => void) | null;
};

const setChanges = StateEffect.define<TrackedChange[]>();
const openChange = StateEffect.define<TrackedChange | null>();
/** After a pause this short the marks follow; a whole passage is then marked at once. */
const PAUSE = 40;
const LONGEST = 400;

/** What somebody deleted, struck through where it stood. */
class Deleted extends WidgetType {
  constructor(
    readonly text: string,
    readonly color: string,
    readonly id: string,
  ) {
    super();
  }
  override eq(other: Deleted): boolean {
    return other.text === this.text && other.color === this.color && other.id === this.id;
  }
  toDOM(): HTMLElement {
    const mark = document.createElement("del");
    mark.className = "cm-track-del";
    mark.style.setProperty("--author", this.color);
    mark.dataset["track"] = this.id;
    mark.textContent = this.text.length > LONGEST ? `${this.text.slice(0, LONGEST)}…` : this.text;
    return mark;
  }
  override ignoreEvent(): boolean {
    return false;
  }
}

function build(changes: TrackedChange[]): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  for (const change of changes) {
    const color = peerColor(change.userId);
    // Yjs keeps what was typed over a selection in front of it; people read it the other way round.
    const replaced =
      change.parts.length === 2 &&
      change.parts[0]?.kind === "ins" &&
      change.parts[1]?.kind === "del";
    for (const part of change.parts)
      if (part.kind === "ins")
        ranges.push(
          Decoration.mark({
            class: "cm-track-ins",
            attributes: { style: `--author: ${color}`, "data-track": change.id },
          }).range(part.from, part.to),
        );
      else
        ranges.push(
          Decoration.widget({
            widget: new Deleted(part.text, color, change.id),
            side: replaced ? -1 : 1,
          }).range(replaced ? change.from : part.from),
        );
  }
  return Decoration.set(ranges, true);
}

const field = StateField.define<{ changes: TrackedChange[]; marks: DecorationSet }>({
  create: () => ({ changes: [], marks: Decoration.none }),
  update(value, transaction) {
    let next = transaction.docChanged
      ? { changes: value.changes, marks: value.marks.map(transaction.changes) }
      : value;
    for (const effect of transaction.effects)
      if (effect.is(setChanges)) next = { changes: effect.value, marks: build(effect.value) };
    return next;
  },
  provide: (self) => EditorView.decorations.from(self, (value) => value.marks),
});

function card(change: TrackedChange, options: TrackOptions): Tooltip {
  return {
    pos: change.from,
    above: true,
    create: () => {
      const dom = document.createElement("div");
      dom.className = "track-card";
      dom.setAttribute("role", "group");
      dom.setAttribute("aria-label", t("Verfolgte Änderung"));
      const who = document.createElement("p");
      const dot = document.createElement("span");
      dot.className = "track-dot";
      dot.style.backgroundColor = peerColor(change.userId);
      const name = document.createElement("strong");
      name.textContent = options.name(change.userId);
      const time = document.createElement("span");
      time.textContent = new Date(change.time).toLocaleString(locale(), {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
      who.append(dot, name, time);
      dom.append(who);
      const decide = options.decide();
      if (decide) {
        const row = document.createElement("div");
        for (const accept of [true, false]) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = accept ? "primary-button" : "secondary-button";
          button.textContent = accept ? t("Annehmen") : t("Ablehnen");
          button.addEventListener("mousedown", (event) => event.preventDefault());
          button.addEventListener("click", () => decide(change, accept));
          row.append(button);
        }
        dom.append(row);
      }
      return { dom };
    },
  };
}

/** Shows the tracked changes of the open file in the colours of their authors. */
export function trackMarks(options: TrackOptions): Extension {
  const { live, file } = options;
  type Open = { change: TrackedChange; tooltip: Tooltip } | null;
  const show = (change: TrackedChange | null): Open =>
    change && { change, tooltip: card(change, options) };
  const opened = StateField.define<Open>({
    create: () => null,
    update(value, transaction) {
      let next = value;
      if (next && transaction.docChanged) {
        const { tooltip } = next;
        // Others may write on while this person decides; writing oneself puts the card away.
        next = transaction.annotation(ySyncAnnotation)
          ? { ...next, tooltip: { ...tooltip, pos: transaction.changes.mapPos(tooltip.pos) } }
          : null;
      } else if (next && transaction.selection) next = null;
      for (const effect of transaction.effects) {
        if (effect.is(openChange)) next = show(effect.value);
        else if (effect.is(setChanges) && next) {
          const { change } = next;
          const now = effect.value.find(({ id }) => id === change.id);
          if (!now || now.original !== change.original || now.replacement !== change.replacement)
            next = null;
          else if (now.from !== next.tooltip.pos) next = show(now);
        }
      }
      return next;
    },
    provide: (self) => showTooltip.from(self, (value) => value?.tooltip ?? null),
  });
  return [
    field,
    opened,
    EditorView.domEventHandlers({
      click(event, view) {
        const mark =
          event.target instanceof Element && event.target.closest<HTMLElement>("[data-track]");
        const change =
          mark && view.state.field(field).changes.find(({ id }) => id === mark.dataset["track"]);
        if (change && view.state.selection.main.empty)
          view.dispatch({ effects: openChange.of(change) });
        return false;
      },
    }),
    ViewPlugin.define((view) => {
      let timer: number | null = null;
      const text = live.text(file);
      const notes = live.notes(file);
      const read = () => {
        timer = null;
        // Positions only fit the editor's text when it has taken in every change.
        if (view.state.doc.length !== text.length) return follow();
        const changes = trackedChanges(live, file);
        if (changes.length || view.state.field(field).changes.length)
          view.dispatch({ effects: setChanges.of(changes) });
      };
      const follow = () => {
        timer ??= window.setTimeout(read, PAUSE);
      };
      const written = () => {
        if (notes.size) follow();
      };
      text.observe(written);
      notes.observe(follow);
      follow();
      return {
        destroy() {
          if (timer !== null) window.clearTimeout(timer);
          text.unobserve(written);
          notes.unobserve(follow);
        },
      };
    }),
  ];
}

/** The change after (or before) the cursor, shown with its card; false when there is none. */
export function stepChange(view: EditorView, by: 1 | -1): boolean {
  const { changes } = view.state.field(field, false) ?? { changes: [] };
  if (!changes.length) return false;
  const { head } = view.state.selection.main;
  const next =
    by > 0
      ? (changes.find((change) => change.from > head) ?? changes[0])
      : ([...changes].reverse().find((change) => change.from < head) ??
        changes[changes.length - 1]);
  if (!next) return false;
  view.dispatch({
    selection: { anchor: next.from },
    effects: [EditorView.scrollIntoView(next.from, { y: "center" }), openChange.of(next)],
  });
  return true;
}
