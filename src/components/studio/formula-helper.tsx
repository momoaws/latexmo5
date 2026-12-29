import { Facet, Prec, StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
import {
  EditorView,
  ViewPlugin,
  keymap,
  showTooltip,
  type Tooltip,
  type TooltipView,
} from "@codemirror/view";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Search, X } from "lucide-react";
import { useSettled } from "@/hooks/use-settled";
import { t } from "@/lib/i18n";
import { findFormulas, gapIn, problemIn, readMathError, usedSymbols } from "@/services/formula-help";
import { findSymbols } from "@/services/latex-symbols";
import { insertSymbol, put, putSnippet, type Place } from "./editor-actions";
import { drawFormula, drawOrExplain, formulaAt, ownMacros } from "./math-preview";

/** The equation helper of the source view: a panel below the formula the cursor is in. */
type Options = {
  /** Opens by itself in every formula; otherwise only when asked for. */
  auto: boolean;
  /** Everything that may define commands of the document. */
  preamble: () => string;
  /** The other source files, whose symbols are offered as well. */
  sources: () => string[];
  place: () => Place;
};
type Range = { from: number; to: number };
type State = {
  formula: Range | null;
  /** The person's own choice for this formula; null leaves it to the setting. */
  wanted: boolean | null;
  focused: boolean;
  tooltip: Tooltip | null;
};

const options = Facet.define<Options, Options | null>({ combine: (values) => values[0] ?? null });
const want = StateEffect.define<boolean>();
const focus = StateEffect.define<boolean>();

/** The formula around the selection, or null. */
function around(state: EditorState): Range | null {
  const { main } = state.selection;
  const text = state.doc.toString();
  const found = formulaAt(text, main.head);
  if (!found || main.anchor < found.from || main.anchor > found.to) return null;
  return { from: found.from, to: found.to };
}

/** The part of a formula one writes in, without its dollar signs or \begin and \end. */
function bodyOf(state: EditorState, { from, to }: Range): Range {
  const source = state.sliceDoc(from, to);
  const open = /^(?:\\begin\{[^}]*\}(?:\{\d+\})?|\$\$|\$|\\\(|\\\[)/.exec(source)?.[0].length ?? 0;
  const close = /(?:\\end\{[^}]*\}|\$\$|\$|\\\)|\\\])$/.exec(source.slice(open))?.[0].length ?? 0;
  return { from: from + open, to: to - close };
}

const field = StateField.define<State>({
  create: () => ({ formula: null, wanted: null, focused: false, tooltip: null }),
  update(value, transaction) {
    let { wanted, focused, formula } = value;
    const { state } = transaction;
    for (const effect of transaction.effects) {
      if (effect.is(want)) wanted = effect.value;
      else if (effect.is(focus)) focused = effect.value;
    }
    const asked = wanted;
    if (transaction.docChanged || transaction.selection) {
      const before = formula && transaction.changes.mapPos(formula.from, -1);
      formula = around(state);
      // The choice holds as long as the cursor stays in the same formula.
      if (!formula || formula.from !== before) wanted = null;
    } else if (!formula && focused) formula = around(state);
    if (formula && transaction.effects.some((effect) => effect.is(want))) wanted = asked;
    const settings = state.facet(options);
    const open = formula && focused && settings && !state.readOnly && (wanted ?? settings.auto);
    const tooltip = !open || !formula
      ? null
      : value.tooltip?.pos === formula.from
        ? value.tooltip
        : { pos: formula.from, above: false, create: panel };
    return tooltip === value.tooltip && wanted === value.wanted && focused === value.focused && formula === value.formula
      ? value
      : { formula, wanted, focused, tooltip };
  },
  provide: (self) => showTooltip.from(self, (value) => value.tooltip),
});

export const helperOpen = (state: EditorState): boolean => Boolean(state.field(field, false)?.tooltip);

/** Shows or hides the helper for the formula at the cursor; false when there is none. */
export function toggleHelper(view: EditorView): boolean {
  if (helperOpen(view.state)) view.dispatch({ effects: want.of(false) });
  else {
    if (!around(view.state)) return false;
    view.dispatch({ effects: [focus.of(true), want.of(true)] });
  }
  view.focus();
  return true;
}

function hide(view: EditorView): boolean {
  if (!helperOpen(view.state)) return false;
  view.dispatch({ effects: want.of(false) });
  view.focus();
  return true;
}

function toGap(view: EditorView): boolean {
  const { formula, tooltip } = view.state.field(field);
  if (!formula || !tooltip) return false;
  const gap = gapIn(view.state.sliceDoc(formula.from, formula.to), view.state.selection.main.head - formula.from + 1);
  if (gap === null || formula.from + gap === view.state.selection.main.head) return false;
  view.dispatch({ selection: { anchor: formula.from + gap }, scrollIntoView: true, userEvent: "select" });
  view.focus();
  return true;
}

/** The panel is there only while somebody writes: in the text, or in the panel itself. */
const watchFocus = ViewPlugin.define((view) => {
  let timer = 0;
  const look = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const active = document.activeElement;
      const inside =
        view.contentDOM.contains(active) || Boolean(active?.closest(".formula-helper") && view.dom.contains(active));
      if (inside !== view.state.field(field, false)?.focused) view.dispatch({ effects: focus.of(inside) });
    });
  };
  view.dom.addEventListener("focusin", look);
  view.dom.addEventListener("focusout", look);
  look();
  return {
    destroy() {
      window.clearTimeout(timer);
      view.dom.removeEventListener("focusin", look);
      view.dom.removeEventListener("focusout", look);
    },
  };
});

export const formulaHelper = (own: Options): Extension => [
  options.of(own),
  field,
  watchFocus,
  // Before Tab indents, but behind the stops of a template; Escape closes the suggestions first.
  Prec.high(keymap.of([{ key: "Tab", run: toGap }])),
  keymap.of([{ key: "Escape", run: hide }]),
];

/** `sign` is drawn on the button; Tab leads from one ${stop} to the next. */
const PIECES: Array<{ sign: string; label: string; before: string; after: string }> = [
  { sign: "x^2", label: "Hochstellen", before: "^{", after: "}" },
  { sign: "x_i", label: "Tiefstellen", before: "_{", after: "}" },
  { sign: "\\tfrac{a}{b}", label: "Bruch", before: "\\frac{", after: "}{${2}}" },
  { sign: "\\sqrt{x}", label: "Wurzel", before: "\\sqrt{", after: "}" },
  { sign: "\\textstyle\\sum", label: "Summe", before: "\\sum_{", after: "}^{${2}} ${3}" },
  { sign: "\\textstyle\\int", label: "Integral", before: "\\int_{", after: "}^{${2}} ${3}" },
  { sign: "(\\,)", label: "Klammern, die mitwachsen", before: "\\left( ", after: " \\right)" },
  { sign: "\\bar{x}", label: "Strich darüber", before: "\\bar{", after: "}" },
  { sign: "\\hat{x}", label: "Dach darüber", before: "\\hat{", after: "}" },
  {
    sign: "\\left[\\begin{smallmatrix}a&b\\\\c&d\\end{smallmatrix}\\right]",
    label: "Matrix",
    before: "\\begin{pmatrix} ",
    after: " & ${2} \\\\ ${3} & ${4} \\end{pmatrix}",
  },
  {
    sign: "\\{\\begin{smallmatrix}a\\\\b\\end{smallmatrix}",
    label: "Fallunterscheidung",
    before: "\\begin{cases} ",
    after: " & ${2} \\\\ ${3} & ${4} \\end{cases}",
  },
];

function Drawn(p: { code: string; preamble: string }) {
  const dom = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (dom.current && !drawFormula(dom.current, { code: p.code, display: false }, p.preamble))
      dom.current.textContent = p.code;
  }, [p.code, p.preamble]);
  return <span ref={dom} />;
}

/** The formula as it prints; while it is half written, the last version that could be drawn. */
function Preview(p: { code: string; display: boolean; preamble: string; onError: (error: string | null) => void }) {
  const dom = useRef<HTMLDivElement>(null);
  const [stale, setStale] = useState(false);
  const { code, display, preamble, onError } = p;
  useLayoutEffect(() => {
    if (!dom.current) return;
    const next = document.createElement("div");
    const error = drawOrExplain(next, { code: code.replace(/(?<=[\^_}\]]|\\[a-zA-Z]+)\{[ \t]*\}/g, "{\\square}"), display }, preamble);
    if (!error) dom.current.replaceChildren(...next.childNodes);
    setStale(error !== null);
    onError(error);
  }, [code, display, preamble, onError]);
  return <div ref={dom} className="picture" data-stale={stale || undefined} aria-hidden />;
}

function Helper(p: { view: EditorView; state: EditorState; own: Options; formula: Range }) {
  const { view, state, own, formula } = p;
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const source = state.sliceDoc(formula.from, formula.to);
  const drawn = formulaAt(state.doc.toString(), state.selection.main.head);
  // The buttons show the document as it was when the cursor entered the formula, and so are not
  // drawn anew with every key.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const preamble = useMemo(() => own.preamble(), [view, formula.from]);
  const used = useMemo(() => {
    const names = [...ownMacros(preamble).commands].filter(([, command]) => command.args === 0).map(([name]) => name);
    const probe = document.createElement("span");
    return usedSymbols([view.state.doc.toString(), ...own.sources()], names).filter((code) =>
      drawFormula(probe, { code, display: false }, preamble),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, formula.from]);
  const problem = useMemo(() => {
    const body = bodyOf(state, formula);
    const found = problemIn(state.sliceDoc(body.from, body.to));
    if (!found) return error === null ? null : readMathError(error);
    return found.at === undefined ? found : { ...found, at: found.at + body.from };
  }, [state, formula, error]);
  // Half a command is no mistake yet, so remarks wait for a pause in typing.
  const remark = useSettled(problem ? JSON.stringify(problem) : "", problem ? 700 : 0);
  const shown = problem && remark === JSON.stringify(problem) ? problem : null;

  /** What the buttons replace: the selection, but never the \begin, \end or dollars around the formula. */
  const inside = () => {
    const now = view.state.field(field).formula;
    if (!now) return null;
    const body = bodyOf(view.state, now);
    const { from, to } = view.state.selection.main;
    const clamp = (at: number) => Math.min(Math.max(at, body.from), body.to);
    const range = { from: clamp(from), to: clamp(to) };
    if (range.from !== from || range.to !== to) view.dispatch({ selection: { anchor: range.from, head: range.to } });
    return range;
  };
  const write = (latex: string) => {
    const range = inside();
    if (!range) return;
    // A command in front would swallow the first letter, and this one the next.
    const lead = /\\[a-zA-Z]+$/.test(view.state.sliceDoc(Math.max(0, range.from - 40), range.from)) && /^[a-zA-Z]/.test(latex) ? " " : "";
    const trail = /\\[a-zA-Z]+$/.test(latex) && /^[a-zA-Z]/.test(view.state.sliceDoc(range.to, range.to + 1)) ? " " : "";
    const insert = lead + latex + trail;
    put(view, own.place(), { ...range, insert }, { from: insert.length, to: insert.length });
  };
  const build = (piece: (typeof PIECES)[number]) => {
    const range = inside();
    if (!range) return;
    // In a template a brace that is no stop is written with a backslash.
    const marked = view.state.sliceDoc(range.from, range.to).replace(/[{}]/g, "\\$&");
    const stops = piece.after.replace(/\$\{(\d)\}/g, (stop, number: string) => (marked ? `\${${Number(number) - 1}}` : stop));
    const template = `${piece.before}${marked || "${1}"}${stops}`;
    putSnippet(view, own.place(), range, marked && !/\$\{\d\}/.test(stops) ? `${template}\${1}` : template);
  };
  const button = (key: string, label: string, code: string, run: () => void, text?: string) => (
    <button key={key} type="button" title={label} aria-label={label} onClick={run}>
      {text && <span>{text}</span>}
      <Drawn code={code} preamble={preamble} />
    </button>
  );
  const formulas = findFormulas(query, t);
  const symbols = query.trim() ? findSymbols(query).slice(0, 10) : [];
  const found = () => setQuery("");
  return (
    <>
      <div className="head">
        {drawn && <Preview code={drawn.code} display={drawn.display} preamble={own.preamble()} onError={setError} />}
        <button
          type="button"
          aria-label={t("Hilfe für diese Formel ausblenden")}
          title={`${t("Hilfe für diese Formel ausblenden")} (Esc)`}
          onClick={() => hide(view)}
        >
          <X size={13} />
        </button>
      </div>
      <p role="status" hidden={!shown}>
        {shown && t(shown.text, ...(shown.values ?? []))}
        {shown?.at !== undefined && (
          <button type="button" onClick={() => toGap(view)}>
            {t("Zur Lücke (Tab)")}
          </button>
        )}
      </p>
      <div className="row" role="group" aria-label={t("Bausteine")}>
        <span>{t("Bausteine")}</span>
        <div>{PIECES.map((piece) => button(piece.label, t(piece.label), piece.sign, () => build(piece)))}</div>
      </div>
      {used.length > 0 && (
        <div className="row used" role="group" aria-label={t("Schon verwendet")}>
          <span title={t("Zeichen aus den Formeln dieses Dokuments")}>{t("Schon verwendet")}</span>
          <div>{used.map((code) => button(code, code, code, () => write(code)))}</div>
        </div>
      )}
      <label className="row">
        <span>
          <Search size={11} /> {t("Suchen")}
        </span>
        <input
          type="search"
          value={query}
          aria-label={t("Formel oder Symbol suchen")}
          placeholder={t("Mittelwert, Bayes, unendlich …")}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            const [first] = formulas;
            const [symbol] = symbols;
            if (event.key !== "Enter" || event.nativeEvent.isComposing || (!first && !symbol)) return;
            event.preventDefault();
            found();
            if (first) write(first.latex);
            else if (symbol && inside()) insertSymbol(view, own.place(), symbol.command, symbol.pack);
          }}
        />
      </label>
      {query.trim() !== "" && (
        <div className="found">
          {formulas.map((item) =>
            button(item.label, t(item.label), item.latex, () => {
              found();
              write(item.latex);
            }, t(item.label)),
          )}
          {symbols.length > 0 && (
            <div>
              {symbols.map((symbol) => (
                <button
                  key={symbol.command}
                  type="button"
                  title={symbol.command}
                  aria-label={symbol.command}
                  onClick={() => {
                    found();
                    if (inside()) insertSymbol(view, own.place(), symbol.command, symbol.pack);
                  }}
                >
                  {symbol.glyph}
                </button>
              ))}
            </div>
          )}
          {!formulas.length && !symbols.length && <p>{t("Nichts gefunden.")}</p>}
        </div>
      )}
    </>
  );
}

function panel(view: EditorView): TooltipView {
  const dom = document.createElement("div");
  dom.className = "formula-helper";
  dom.setAttribute("role", "group");
  dom.setAttribute("aria-label", t("Formelhilfe"));
  const root = createRoot(dom);
  const render = (state: EditorState) => {
    const { formula } = state.field(field);
    const own = state.facet(options);
    if (formula && own) root.render(<Helper key={formula.from} view={view} state={state} own={own} formula={formula} />);
  };
  render(view.state);
  // The buttons must not take the cursor out of the text.
  dom.addEventListener("mousedown", (event) => {
    if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
  });
  // Nothing typed here may reach the editor around it.
  for (const type of ["keydown", "keypress", "paste", "copy", "cut", "beforeinput", "input"])
    dom.addEventListener(type, (event) => {
      if (event instanceof KeyboardEvent && event.type === "keydown" && event.key === "Escape") {
        event.preventDefault();
        hide(view);
      }
      event.stopPropagation();
    });
  // The picture and the results change the height without a change in the text.
  const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => view.requestMeasure());
  sizes?.observe(dom);
  return {
    dom,
    // Suggestions for a command may lie over it instead of making way.
    overlap: true,
    update: (update) => {
      if (update.docChanged || update.selectionSet || update.startState.facet(options) !== update.state.facet(options))
        render(update.state);
    },
    destroy: () => {
      sizes?.disconnect();
      window.setTimeout(() => root.unmount());
    },
    getCoords: () => {
      const { formula } = view.state.field(field);
      const { head } = view.state.selection.main;
      const cursor = view.coordsAtPos(head);
      const start = formula && view.coordsAtPos(formula.from, 1);
      const end = formula && view.coordsAtPos(formula.to, -1);
      const visible = view.scrollDOM.getBoundingClientRect();
      // Of a formula taller than the editor only the line with the cursor counts.
      const top = start && start.top >= visible.top ? start.top : cursor?.top;
      const bottom = end && end.bottom <= visible.bottom ? end.bottom : cursor?.bottom;
      if (top === undefined || bottom === undefined) return { left: 0, right: 0, top: -1, bottom: -1 };
      const left = Math.max((formula && start && end && start.top === end.top ? start.left : null) ?? view.contentDOM.getBoundingClientRect().left + 12, visible.left + 8);
      return { left, right: left, top, bottom: bottom + 4 };
    },
  };
}
