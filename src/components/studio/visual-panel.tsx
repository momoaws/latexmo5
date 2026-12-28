import { StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap, showTooltip, type Tooltip, type TooltipView } from "@codemirror/view";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  ArrowRight,
  Code2,
  Trash2,
  WrapText,
  X,
} from "lucide-react";
import { t } from "@/lib/i18n";
import {
  addBeside,
  canAlign,
  canJoin,
  figureAt,
  movePart,
  removeFigure,
  setAlign,
  setCaption,
  setColumns,
  setPath,
  setShare,
  type Align,
  type Change,
  type Figure,
} from "@/services/latex-figure";
import type { VisualDocument } from "@/services/visual-parse";
import type { Packages } from "./visual-table";

/** What the panel below something on the page belongs to: the place its source starts at. */
export type Picked = { kind: "image"; at: number; focus?: boolean };
export type PanelSources = {
  read: (state: EditorState) => VisualDocument;
  /** The pictures of the project. */
  pictures: () => string[];
  packages: Packages;
};

export const pick = StateEffect.define<Picked | null>({
  map: (value, changes) => value && { ...value, at: changes.mapPos(value.at, 1) },
});

type Shown = { picked: Picked; tooltip: Tooltip };

/** The element that shows what is picked. */
function elementOf(view: EditorView, at: number): HTMLElement | null {
  for (const dom of view.contentDOM.querySelectorAll<HTMLElement>("[data-image]")) {
    const widget = dom.closest<HTMLElement>("[data-widget]");
    if (widget && view.posAtDOM(widget) + Number(dom.dataset["image"]) === at) return dom;
  }
  return null;
}

/** Makes several changes at once, with the packages they need, and stays with the picture. */
function change(view: EditorView, sources: PanelSources, changes: Change[], at: number, nth = 0): void {
  if (!changes.length || view.state.readOnly) return;
  const more = sources.packages(view, changes.map((item) => item.insert).join("\n"));
  const set = view.state.changes([...changes, ...(more ? [more] : [])]);
  const text = set.apply(view.state.doc).toString();
  let place = text.indexOf("\\includegraphics", set.mapPos(at, -1));
  for (let count = 0; count < nth && place >= 0; count++) place = text.indexOf("\\includegraphics", place + 1);
  view.dispatch({
    changes: set,
    effects: pick.of(place < 0 ? null : { kind: "image", at: place }),
    userEvent: "input",
  });
}

function close(view: EditorView): void {
  view.dispatch({ effects: pick.of(null) });
  view.focus();
}

/** Written as on a page: signs LaTeX would misread become characters. Null while a brace is open. */
export function readCaption(value: string): string | null {
  const text = value.replace(/\s*\n\s*/g, " ").trim().replace(/(^|[^\\])([%&#])/g, "$1\\$2");
  let depth = 0;
  for (const [sign] of text.matchAll(/\\.|[{}]/g)) {
    if (sign === "{") depth++;
    else if (sign === "}" && --depth < 0) return null;
  }
  return depth || /(^|[^\\])\\$/.test(text) ? null : text;
}

const ALIGNS: Array<[Align, string, React.ReactNode]> = [
  ["left", "Links", <AlignLeft key="l" size={14} />],
  ["center", "Mitte", <AlignCenter key="c" size={14} />],
  ["right", "Rechts", <AlignRight key="r" size={14} />],
  ["wrap-left", "Links, vom Text umflossen", <WrapText key="wl" size={14} className="flip" />],
  ["wrap-right", "Rechts, vom Text umflossen", <WrapText key="wr" size={14} />],
];

function Width(p: { share: number | null; onPreview: (share: number) => void; onShare: (share: number) => void }) {
  const given = Math.round((p.share ?? 1) * 100);
  const [value, setValue] = useState(given);
  useEffect(() => setValue(given), [given]);
  const commit = () => {
    if (value !== given) p.onShare(value / 100);
  };
  return (
    <div className="row">
      <label>
        <span>{t("Breite")}</span>
        <input
          type="range"
          min={10}
          max={100}
          step={1}
          value={Math.min(100, value)}
          aria-label={t("Breite des Bildes in Prozent der Textbreite")}
          onChange={(event) => {
            setValue(Number(event.target.value));
            p.onPreview(Number(event.target.value) / 100);
          }}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
        />
        <output>{p.share === null && value === given ? t("Originalgröße") : `${value} %`}</output>
      </label>
      {[25, 50, 75, 100].map((size) => (
        <button key={size} type="button" className="preset" aria-pressed={value === size} onClick={() => p.onShare(size / 100)}>
          {size}
        </button>
      ))}
    </div>
  );
}

function Caption(p: { caption: string; focus: boolean; onCaption: (caption: string) => void }) {
  const [value, setValue] = useState(p.caption);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => setValue(p.caption), [p.caption]);
  useEffect(() => {
    if (p.focus) input.current?.focus();
  }, [p.focus]);
  const text = readCaption(value);
  const commit = () => {
    if (text !== null && text !== p.caption) p.onCaption(text);
  };
  return (
    <div className="row">
      <label>
        <span>{t("Beschriftung")}</span>
        <input
          ref={input}
          type="text"
          value={value}
          aria-invalid={text === null}
          title={text === null ? t("Eine geschweifte Klammer ist noch offen.") : undefined}
          onChange={(event) => setValue(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) commit();
          }}
        />
      </label>
    </div>
  );
}

function ImagePanel(p: { view: EditorView; sources: PanelSources; figure: Figure; focus: boolean }) {
  const { view, figure, sources } = p;
  const { image, part, holder } = figure;
  const text = view.state.doc.toString();
  const act = (changes: Change[], at = image.from, nth = 0) => change(view, sources, changes, at, nth);
  const pictures = sources.pictures();
  const group = part?.group;
  /** Rewriting a whole row starts counting at its first picture. */
  const inRow = (changes: Change[], index: number) => (group ? act(changes, group.from, index) : act(changes, image.from, index));
  const button = (label: string, icon: React.ReactNode, run: () => void, disabled = false, pressed?: boolean) => (
    <button key={label} type="button" aria-label={label} title={label} disabled={disabled} aria-pressed={pressed} onClick={run}>
      {icon}
    </button>
  );
  const choose = (label: string, onPath: (path: string) => void) => (
    <select aria-label={label} value="" onChange={(event) => onPath(event.target.value)}>
      <option value="" disabled>
        {label}
      </option>
      {pictures.map((name) => (
        <option key={name}>{name}</option>
      ))}
    </select>
  );
  const rows = group ? Math.max(1, group.breaks[0] ?? group.parts.length) : 1;
  return (
    <div role="dialog" aria-label={t("Bild bearbeiten")}>
      <Width
        share={figure.share}
        onPreview={(share) => elementOf(view, image.from)?.style.setProperty("--share", String(share))}
        onShare={(share) => act(setShare(text, figure, share))}
      />
      {(!part || part.group.parts[part.index]?.width || figure.caption) && (
        <Caption
          key={image.from}
          caption={figure.caption ? text.slice(figure.caption.from, figure.caption.to) : ""}
          focus={p.focus}
          onCaption={(caption) => act(setCaption(text, figure, caption), holder && !part && !figure.caption ? holder.from : image.from)}
        />
      )}
      <div className="row">
        {part && group ? (
          <>
            {button(t("Nach vorn"), <ArrowLeft size={14} />, () => inRow(movePart(text, group, part.index, -1), part.index - 1), part.index === 0)}
            {button(
              t("Nach hinten"),
              <ArrowRight size={14} />,
              () => inRow(movePart(text, group, part.index, 1), part.index + 1),
              part.index === group.parts.length - 1,
            )}
            {canJoin(figure) && (
              <select
                aria-label={t("Bilder pro Zeile")}
                value={Math.min(4, rows)}
                onChange={(event) => inRow(setColumns(text, group, Number(event.target.value)), part.index)}
              >
                {[1, 2, 3, 4].map((count) => (
                  <option key={count} value={count}>
                    {count === 1 ? t("1 Bild pro Zeile") : t("{0} Bilder pro Zeile", count)}
                  </option>
                ))}
              </select>
            )}
          </>
        ) : (
          ALIGNS.map(([align, label, icon]) =>
            button(
              t(label),
              icon,
              () => act(setAlign(text, figure, align), holder?.from ?? image.from),
              !canAlign(figure, align),
              figure.align === align,
            ),
          )
        )}
        {pictures.length > 0 && choose(t("Bild ersetzen"), (path) => act(setPath(figure, path)))}
        {pictures.length > 0 &&
          canJoin(figure) &&
          choose(t("Bild daneben"), (path) => inRow(addBeside(text, figure, path), (part?.index ?? 0) + 1))}
        <span className="space" />
        {button(t("Bild löschen"), <Trash2 size={14} />, () => {
          view.dispatch({ changes: removeFigure(text, figure), effects: pick.of(null), userEvent: "delete" });
          view.focus();
        })}
        {button(t("LaTeX-Code zeigen"), <Code2 size={14} />, () => {
          view.dispatch({ selection: { anchor: image.from + 1 }, effects: pick.of(null), scrollIntoView: true });
          view.focus();
        })}
        {button(t("Schließen"), <X size={14} />, () => close(view))}
      </div>
    </div>
  );
}

function openPanel(view: EditorView, sources: PanelSources, current: (state: EditorState) => Picked | null): TooltipView {
  const dom = document.createElement("div");
  dom.className = "cm-ve-panel";
  const root = createRoot(dom);
  let marked: HTMLElement | null = null;
  const mark = (next: HTMLElement | null) => {
    if (marked !== next) marked?.classList.remove("cm-ve-picked");
    next?.classList.add("cm-ve-picked");
    marked = next;
  };
  const render = () => {
    const picked = current(view.state);
    const figure = picked && figureAt(view.state.doc.toString(), sources.read(view.state), picked.at);
    if (figure) root.render(<ImagePanel view={view} sources={sources} figure={figure} focus={picked.focus ?? false} />);
  };
  /** The page itself is drawn after an update of the panel, and may have drawn the picture anew. */
  const markLater = () =>
    view.requestMeasure({
      key: dom,
      read: () => {
        const picked = current(view.state);
        return picked && elementOf(view, picked.at);
      },
      write: mark,
    });
  markLater();
  render();
  type Place = { left: number; right: number; top: number; bottom: number };
  let last: Place | null = null;
  // While the slider is held the panel stays where it is, although the picture shrinks above it.
  let held = false;
  const release = () => {
    if (!held) return;
    held = false;
    view.requestMeasure();
  };
  dom.addEventListener("pointerdown", () => (held = true));
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
  // Nothing typed here may reach the editor around it.
  for (const type of ["keydown", "keypress", "paste", "copy", "cut", "beforeinput", "input"])
    dom.addEventListener(type, (event) => {
      if (event instanceof KeyboardEvent && event.type === "keydown" && event.key === "Escape") close(view);
      event.stopPropagation();
    });
  return {
    dom,
    update: (update) => {
      if (update.docChanged || current(update.state) !== current(update.startState)) render();
      markLater();
    },
    destroy: () => {
      mark(null);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.setTimeout(() => root.unmount());
    },
    getCoords: (at) => {
      if (held && last) return last;
      const place = elementOf(view, at)?.getBoundingClientRect() ?? view.coordsAtPos(at);
      if (!place) return { left: 0, right: 0, top: 0, bottom: 0 };
      // Below a tall picture there may be no room left; then the panel covers its lower edge.
      const visible = view.scrollDOM.getBoundingClientRect();
      const lowest = visible.bottom - dom.offsetHeight - 8;
      const bottom = Math.max(place.top, Math.min(place.bottom, lowest));
      last = { left: Math.max(place.left, visible.left + 8), right: place.right, top: Math.min(place.top, bottom), bottom };
      return last;
    },
  };
}

/** The panel for the picture that was clicked: its size, place, caption and neighbours. */
export function visualPanel(sources: PanelSources): Extension {
  const show = (picked: Picked): Shown => ({
    picked,
    tooltip: { pos: picked.at, above: false, create: (view) => openPanel(view, sources, (state) => state.field(field, false)?.picked ?? null) },
  });
  const exists = (state: EditorState, at: number) =>
    sources
      .read(state)
      .nodes.some(
        (node) =>
          (node.kind === "image" && node.from === at) ||
          (node.kind === "pictures" && node.group.parts.some((part) => part.image.from === at)),
      );
  const field: StateField<Shown | null> = StateField.define<Shown | null>({
    create: () => null,
    update(value, transaction) {
      const { state } = transaction;
      let next = value;
      if (value && transaction.docChanged) {
        const { at } = value.picked;
        // Text put in before the picture moves it; a new command in its place starts where it did.
        const place = [1, -1].map((side) => transaction.changes.mapPos(at, side)).find((item) => exists(state, item));
        next =
          place === undefined
            ? null
            : place === at
              ? value
              : { picked: { kind: "image", at: place }, tooltip: { ...value.tooltip, pos: place } };
      }
      // Whoever goes on writing elsewhere is done with the picture.
      if (transaction.selection && transaction.isUserEvent("select")) next = null;
      for (const effect of transaction.effects)
        if (effect.is(pick)) {
          const picked = effect.value;
          if (!picked || state.readOnly || !exists(state, picked.at)) next = null;
          // The same panel moves along, so what is being typed in it stays.
          else if (value) next = { picked, tooltip: { ...value.tooltip, pos: picked.at } };
          else next = show(picked);
        }
      return next;
    },
    provide: (own) => showTooltip.from(own, (value) => value?.tooltip ?? null),
  });
  return [
    field,
    keymap.of([
      {
        key: "Escape",
        run: (view) => {
          if (!view.state.field(field, false)) return false;
          close(view);
          return true;
        },
      },
    ]),
  ];
}
