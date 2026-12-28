import { deleteCharBackward, deleteCharForward } from "@codemirror/commands";
import { codeFolding, foldEffect, foldedRanges, unfoldEffect } from "@codemirror/language";
import {
  EditorSelection,
  EditorState,
  Prec,
  StateEffect,
  StateField,
  type Extension,
  type Range,
} from "@codemirror/state";
import { Decoration, EditorView, WidgetType, keymap, type DecorationSet } from "@codemirror/view";
import { t } from "@/lib/i18n";
import { renderSnippet } from "@/services/compiler";
import { htmlToLatex } from "@/services/html-to-latex";
import {
  HEADING_COMMANDS,
  frontMatter,
  orphans,
  parseVisual,
  sectionsOf,
  theoremNames,
  type VisualDocument,
  type VisualNode,
} from "@/services/visual-parse";
import { mixColor, readPalette } from "@/services/latex-colors";
import { drawFormula, formulaAt } from "./math-preview";
import { imageShare, placeOf, shareOf, type Align, type Group } from "@/services/latex-figure";
import { pick, visualPanel } from "./visual-panel";
import { tableWidget, type Packages } from "./visual-table";

/** What the visual editor asks its surroundings for; read anew each time. */
export type VisualSources = {
  /** Everything that defines commands and colours. */
  preamble: () => string;
  /** The text with \title, \author and \date. */
  main: () => string;
  image: (path: string) => string | undefined;
  /** The names of the project's pictures. */
  pictures: () => string[];
  /** Author and year of a source. */
  cite: (key: string) => string;
  onOpenFile: (path: string) => void;
  /** Loads the packages some new LaTeX needs; what belongs into this file is returned. */
  packages: Packages;
  /** Puts converted LaTeX in, with the packages it needs. */
  onPaste: (view: EditorView, latex: string) => void;
};

const mouse = StateEffect.define<boolean>();
/** Something the page shows of other files has changed. */
export const refreshVisual = StateEffect.define<null>();

/** A small element that stands for a piece of source; a click opens that piece for editing. */
class Stand extends WidgetType {
  constructor(
    readonly key: string,
    private readonly draw: (dom: HTMLElement) => void,
    private readonly tag: "span" | "div" = "span",
    /** Where a click puts the cursor, counted from the start; null leaves it alone. */
    private readonly inside: number | null = 1,
    private readonly onClick?: (view: EditorView, dom: HTMLElement) => void,
    private readonly height = -1,
    /** Indents a block like the lines around it. */
    private readonly style = "",
  ) {
    super();
  }
  override eq(other: Stand): boolean {
    return other.key === this.key && other.tag === this.tag && other.style === this.style;
  }
  override toDOM(view: EditorView): HTMLElement {
    const dom: HTMLElement = document.createElement(this.tag);
    if (this.style) dom.style.cssText = this.style;
    this.draw(dom);
    dom.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      if (this.onClick) return this.onClick(view, dom);
      if (this.inside === null) return;
      view.dispatch({ selection: { anchor: view.posAtDOM(dom) + this.inside }, scrollIntoView: true });
      view.focus();
    });
    return dom;
  }
  override get estimatedHeight(): number {
    return this.height;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

type Drawn = { path: string; url: string | undefined; share: number | null };
function drawPicture(dom: HTMLElement, picture: Drawn): void {
  let image = dom.querySelector("img");
  if (!picture.url) {
    dom.replaceChildren(picture.path);
    dom.classList.add("missing");
    return;
  }
  dom.classList.remove("missing");
  if (!image) {
    image = window.document.createElement("img");
    image.draggable = false;
    dom.replaceChildren(image);
  }
  // Setting the same address again would make the picture flicker.
  if (image.getAttribute("src") !== picture.url) image.src = picture.url;
  image.alt = picture.path;
}
const sized = (dom: HTMLElement, share: number | null) => {
  dom.classList.toggle("sized", share !== null);
  if (share === null) dom.style.removeProperty("--share");
  else dom.style.setProperty("--share", String(Math.min(1, share)));
};

/** Opens the panel of the picture that was pressed. */
function pickOn(dom: HTMLElement, view: EditorView): void {
  dom.addEventListener("mousedown", (event) => {
    if (event.button !== 0 || !(event.target instanceof Element)) return;
    const target = event.target.closest<HTMLElement>("[data-place]");
    if (!target) return;
    event.preventDefault();
    const at = view.posAtDOM(dom) + Number(target.dataset["place"]);
    // Who may not change anything sees the source, as everywhere.
    if (view.state.readOnly) view.dispatch({ selection: { anchor: at + 1 } });
    else view.dispatch({ effects: pick.of({ kind: "image", at, focus: event.target.closest(".caption") !== null }) });
  });
}

class ImageWidget extends WidgetType {
  constructor(
    private readonly picture: Drawn,
    private readonly align: Align,
    private readonly block: boolean,
    /** Where the command starts, counted from the start of the widget. */
    private readonly offset: number,
    private readonly style: string,
  ) {
    super();
  }
  override eq(other: ImageWidget): boolean {
    const { picture } = other;
    return (
      picture.path === this.picture.path &&
      picture.url === this.picture.url &&
      picture.share === this.picture.share &&
      other.align === this.align &&
      other.block === this.block &&
      other.offset === this.offset &&
      other.style === this.style
    );
  }
  private fill(dom: HTMLElement, frame: HTMLElement): void {
    dom.className = `cm-ve-image ${this.align}`;
    dom.style.cssText = this.style;
    dom.dataset["widget"] = this.block ? "block" : "inline";
    frame.dataset["place"] = String(this.offset);
    frame.title = t("Klicken, um Größe und Anordnung zu ändern");
    drawPicture(frame, this.picture);
    sized(frame, this.picture.share);
    if (this.align.startsWith("wrap")) dom.dataset["note"] = t("Der Text läuft daran vorbei");
    else delete dom.dataset["note"];
  }
  override toDOM(view: EditorView): HTMLElement {
    const dom = window.document.createElement(this.block ? "div" : "span");
    const frame = window.document.createElement("span");
    frame.className = "frame";
    dom.append(frame);
    this.fill(dom, frame);
    pickOn(dom, view);
    return dom;
  }
  override updateDOM(dom: HTMLElement): boolean {
    const frame = dom.querySelector<HTMLElement>(".frame");
    if (!frame || !dom.classList.contains("cm-ve-image") || (dom.dataset["widget"] === "block") !== this.block) return false;
    this.fill(dom, frame);
    return true;
  }
  override get estimatedHeight(): number {
    return this.block ? 200 : -1;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

/** Pictures side by side with their captions, as subfigures stand on the page. */
class PicturesWidget extends WidgetType {
  private readonly key: string;
  constructor(
    private readonly group: Group,
    private readonly source: string,
    private readonly offset: number,
    private readonly urls: Array<string | undefined>,
    private readonly preamble: string,
    private readonly style: string,
    private readonly block: boolean,
  ) {
    super();
    this.key = [source, offset, style, preamble.length, block, ...urls].join("\n");
  }
  override eq(other: PicturesWidget): boolean {
    return other.key === this.key;
  }
  private fill(dom: HTMLElement): void {
    const { parts, breaks, from } = this.group;
    const known = new Map([...dom.querySelectorAll<HTMLElement>(".picture")].map((item) => [item.dataset["path"], item]));
    dom.style.cssText = this.style;
    const text = (span: { from: number; to: number }) => this.source.slice(span.from - from, span.to - from);
    dom.replaceChildren(
      ...parts.flatMap((part, index) => {
        const item = window.document.createElement("div");
        item.className = "cm-ve-part";
        item.dataset["place"] = String(part.image.from - from + this.offset);
        item.title = t("Klicken, um Größe und Anordnung zu ändern");
        const own = imageShare(part.image.options);
        sized(item, part.width ? shareOf(text(part.width)) : own);
        const picture = known.get(part.image.path) ?? window.document.createElement("div");
        known.delete(part.image.path);
        picture.className = "picture";
        picture.dataset["path"] = part.image.path;
        drawPicture(picture, { path: part.image.path, url: this.urls[index], share: null });
        picture.style.width = part.width && own ? `${Math.min(1, own) * 100}%` : "100%";
        item.append(picture);
        const caption = part.caption ? text(part.caption).trim() : "";
        if (part.width || part.caption) {
          const line = window.document.createElement("div");
          line.className = caption ? "caption" : "caption empty";
          line.innerHTML = `(${String.fromCharCode(97 + index)}) ${caption ? renderSnippet(caption, this.preamble) : ""}`;
          if (!caption) line.append(t("Beschriftung"));
          item.append(line);
        }
        if (!breaks.includes(index)) return [item];
        const row = window.document.createElement("div");
        row.className = "break";
        return [row, item];
      }),
    );
  }
  override toDOM(view: EditorView): HTMLElement {
    const dom = window.document.createElement("div");
    dom.className = "cm-ve-pictures";
    dom.dataset["widget"] = "block";
    this.fill(dom);
    pickOn(dom, view);
    return dom;
  }
  override updateDOM(dom: HTMLElement): boolean {
    if (!dom.classList.contains("cm-ve-pictures")) return false;
    this.fill(dom);
    return true;
  }
  override get estimatedHeight(): number {
    return 180 * (this.group.breaks.length + 1);
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

/** The arrow beside a heading that folds its section away. */
class Fold extends WidgetType {
  constructor(private readonly folded: boolean) {
    super();
  }
  override eq(other: Fold): boolean {
    return other.folded === this.folded;
  }
  override toDOM(view: EditorView): HTMLElement {
    const dom = document.createElement("button");
    dom.type = "button";
    dom.tabIndex = -1;
    dom.className = this.folded ? "cm-ve-fold folded" : "cm-ve-fold";
    dom.title = this.folded ? t("Abschnitt ausklappen") : t("Abschnitt einklappen");
    dom.setAttribute("aria-label", dom.title);
    dom.setAttribute("aria-expanded", String(!this.folded));
    dom.addEventListener("mousedown", (event) => event.preventDefault());
    dom.addEventListener("click", () => toggleSection(view, view.posAtDOM(dom)));
    return dom;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

function foldsOf(state: EditorState): Array<{ from: number; to: number }> {
  const found: Array<{ from: number; to: number }> = [];
  foldedRanges(state).between(0, state.doc.length, (from, to) => void found.push({ from, to }));
  return found;
}

const foldKey = (folds: Array<{ from: number; to: number }>) => folds.map(({ from, to }) => `${from}-${to}`).join(",");

/** Folds the section of the heading at this place, or opens it again. */
export function toggleSection(view: EditorView, at: number): void {
  const { state } = view;
  const text = state.doc.toString();
  const section = sectionsOf(parseVisual(text), text).find((item) => item.at === at);
  if (!section) return;
  const { from, to } = section;
  const folded = foldsOf(state).find((fold) => fold.from === from);
  const inside = state.selection.ranges.some((range) => range.to > from && range.from <= to);
  view.dispatch({
    effects: folded ? unfoldEffect.of(folded) : foldEffect.of({ from, to }),
    // A cursor inside would open the section again with its next step.
    ...(inside && !folded ? { selection: { anchor: from } } : {}),
  });
}

const HIDE = Decoration.replace({});
const LEVELS: Record<string, number> = {
  part: 1,
  chapter: 1,
  section: 2,
  subsection: 3,
  subsubsection: 4,
  paragraph: 5,
  subparagraph: 5,
};
const PLACES: Record<string, string> = {
  tableofcontents: "Inhaltsverzeichnis",
  listoffigures: "Abbildungsverzeichnis",
  listoftables: "Tabellenverzeichnis",
  bibliography: "Literaturverzeichnis",
  printbibliography: "Literaturverzeichnis",
  appendix: "Anhang",
};
const THEOREMS: Record<string, string> = {
  abstract: "Zusammenfassung",
  theorem: "Theorem",
  lemma: "Lemma",
  corollary: "Korollar",
  proposition: "Proposition",
  definition: "Definition",
  remark: "Bemerkung",
  example: "Beispiel",
  proof: "Beweis",
};
/** Environments whose name says nothing the layout does not already show. */
const SILENT_ENV =
  /^(itemize|enumerate|description|figure|table|center|flushleft|flushright|quote|quotation|minipage|wrapfigure|wraptable|subfigure|subtable|SCfigure|SCtable|sidewaysfigure|sidewaystable|threeparttable|titlepage|document|multicols|columns|column|spacing|landscape|adjustbox|resizebox|scalebox|rotatebox|centerline|small|footnotesize)\*?$/;
const BOXED =
  /^(figure|table|wrapfigure|wraptable|SCfigure|SCtable|sidewaysfigure|sidewaystable|abstract|quote|quotation|titlepage|center|flushright)\*?$/;
const LIST = /^(itemize|enumerate|description)$/;
/** How far the text of an environment is set in, in em. */
const INDENTS: Record<string, number> = {
  itemize: 1.7,
  enumerate: 1.7,
  description: 1.7,
  abstract: 1.4,
  quote: 1.4,
  quotation: 1.4,
};
/** An environment with a name of its own gets a line at its side, so nested ones can be told apart. */
const BAR = 1.1;
const RAW = /^(verbatim|Verbatim|lstlisting|minted|tikzpicture|comment|filecontents|algorithmic|axis)\*?$/;

type Built = { decorations: DecorationSet; atomic: DecorationSet; key: string; folds: string };
type Visual = { document: VisualDocument; built: Built; frozen: readonly number[] | null };

function chip(node: Extract<VisualNode, { kind: "chip" }>, sources: VisualSources): Stand {
  const file = /^(input|include|subfile)$/.test(node.command);
  const cite = /cite/.test(node.command);
  const text = cite
    ? node.text
        .split(", ")
        .map((key) => sources.cite(key) || key)
        .join("; ")
    : node.text;
  return new Stand(
    `chip:${node.command}:${text}`,
    (dom) => {
      dom.className = `cm-ve-chip ${file ? "file" : cite ? "cite" : node.command === "label" ? "label" : "ref"}`;
      dom.textContent = cite ? `[${text}]` : text;
      dom.title = file ? t("{0} öffnen", node.text) : `\\${node.command}{${node.text}}`;
    },
    "span",
    node.command.length + 2,
    file ? () => sources.onOpenFile(node.text) : undefined,
  );
}

function build(state: EditorState, document: VisualDocument, points: readonly number[], sources: VisualSources): Built {
  const { doc } = state;
  const shown: Range<Decoration>[] = [];
  const atomic: Range<Decoration>[] = [];
  const revealed: number[] = [];
  const strictly = (from: number, to: number) => points.some((at) => at > from && at < to);
  const reaches = (from: number, to: number) => points.some((at) => at >= from && at <= to);
  const replace = (from: number, to: number, widget?: WidgetType, block = false, solid = true) => {
    if (from >= to && !widget) return;
    const decoration = widget ? Decoration.replace({ widget, block }) : block ? Decoration.replace({ block }) : HIDE;
    shown.push(decoration.range(from, to));
    if (solid) atomic.push(HIDE.range(from, to));
  };
  /** The lines a piece of source has for itself, or null when other text stands beside it. */
  const alone = (from: number, to: number) => {
    const first = doc.lineAt(from);
    const last = to <= first.to ? first : doc.lineAt(to);
    return first.text.slice(0, from - first.from).trim() || last.text.slice(to - last.from).trim()
      ? null
      : { from: first.from, to: last.to };
  };
  const folds = foldsOf(state);
  const folded = (from: number, to: number) => folds.some((fold) => from >= fold.from && to <= fold.to);
  const lineClass = new Map<number, Set<string>>();
  /** How far each line is set in, and where the lines of its environments stand. */
  const insets = new Map<number, { indent: number; bars: number[] }>();
  const inset = (line: number): string => {
    const found = insets.get(line);
    if (!found?.indent) return "";
    const { indent, bars } = found;
    const lines = bars.map(() => "linear-gradient(var(--border), var(--border))").join(", ");
    const places = bars.map((at) => `${Number(at.toFixed(2))}em 0`).join(", ");
    return `padding-left: ${Number((indent + 1).toFixed(2))}em${bars.length ? `; background-image: ${lines}; background-position: ${places}; background-size: 2px 100%; background-repeat: no-repeat` : ""}`;
  };
  const raw = new Set<number>();
  const text = doc.toString();
  /** Where a figure puts its lines: at one side, or as wide as the picture the text runs around. */
  const sides = new Map<number, string>();
  const places: Array<{ from: number; to: number; align: Align; share: number | null }> = [];
  // From the outside in, so every environment starts where the one around it has set it.
  for (const env of [...document.environments].sort((a, b) => a.from - b.from)) {
    const name = env.name.replace("*", "");
    const first = doc.lineAt(env.from).number;
    const last = doc.lineAt(env.to).number;
    const plain = RAW.test(env.name);
    if (/^(figure|SCfigure|sidewaysfigure|wrapfigure|minipage|center|flushleft|flushright)$/.test(name)) {
      const place = placeOf(text, env);
      places.push({ from: env.from, to: env.to, ...place });
      const share = Math.min(1, place.share ?? 1);
      const style =
        place.align === "wrap-left"
          ? `margin-right: ${Math.round((1 - share) * 100)}%`
          : place.align === "wrap-right"
            ? `margin-left: ${Math.round((1 - share) * 100)}%`
            : `text-align: ${place.align}`;
      if (name !== "minipage") for (let line = first; line <= last; line++) sides.set(line, style);
    }
    const indent = INDENTS[name] ?? (plain || SILENT_ENV.test(env.name) ? 0 : BAR);
    for (let line = first; line <= last; line++) {
      if (indent) {
        const found = insets.get(line) ?? { indent: 0, bars: [] };
        if (!INDENTS[name]) found.bars.push(found.indent + 0.6);
        found.indent += indent;
        insets.set(line, found);
      }
      if (!plain && !BOXED.test(env.name)) continue;
      lineClass.set(line, (lineClass.get(line) ?? new Set()).add(plain ? "cm-ve-raw" : `cm-ve-box cm-ve-${name}`));
      if (plain) raw.add(line);
    }
  }
  const preamble = sources.preamble();
  let palette: ReturnType<typeof readPalette> | null = null;
  const covered: Array<{ from: number; to: number }> = [];
  let end = 0;
  const own = theoremNames(preamble);
  for (const section of sectionsOf(document, text)) {
    const closed = folds.some((fold) => fold.from === section.from);
    if (!folded(section.at, section.at))
      shown.push(Decoration.widget({ widget: new Fold(closed), side: -1 }).range(section.at));
  }

  document.nodes.forEach((node, index) => {
    // Inside something that is replaced as a whole nothing else is drawn.
    if (node.from < end || (folds.length && folded(node.from, node.to))) return;
    const source = doc.sliceString(node.from, node.to);
    if (node.kind === "format") {
      const heading = HEADING_COMMANDS.test(node.command);
      if (heading)
        for (let line = doc.lineAt(node.from).number; line <= doc.lineAt(node.to).number; line++)
          lineClass.set(line, (lineClass.get(line) ?? new Set()).add(`cm-ve-h${LEVELS[node.command] ?? 5}`));
      if (
        strictly(node.from, node.inner.from) ||
        (node.to - node.inner.to > 1 && strictly(node.inner.to, node.to)) ||
        (heading && points.includes(node.from))
      ) {
        revealed.push(index);
        return;
      }
      const marker =
        node.command === "caption"
          ? new Stand("caption", (dom) => {
              dom.className = "cm-ve-caption-mark";
              dom.textContent = t("Beschriftung:");
            })
          : node.command === "footnote"
            ? new Stand("footnote", (dom) => {
                dom.className = "cm-ve-footnote-mark";
                dom.textContent = t("Fußnote");
              })
            : undefined;
      replace(node.from, node.inner.from, marker);
      let style: string | undefined;
      if (node.command === "textcolor" || node.command === "colorbox") {
        palette ??= readPalette(preamble);
        const hex = mixColor(node.value ?? "", palette.names);
        if (hex) style = `${node.command === "textcolor" ? "color" : "background-color"}: #${hex}`;
      }
      if (!heading && node.inner.to > node.inner.from)
        shown.push(
          Decoration.mark({
            class: `cm-ve-${node.command}`,
            attributes: { ...(style ? { style } : {}), ...(node.command === "href" ? { title: node.value ?? "" } : {}) },
          }).range(node.inner.from, node.inner.to),
        );
      replace(node.inner.to, node.to);
      return;
    }
    if (node.kind === "comment") {
      shown.push(Decoration.mark({ class: "cm-ve-comment" }).range(node.from, node.to));
      return;
    }
    if (node.kind === "edge") {
      const lines = alone(node.from, node.to);
      const [from, to] = lines ? [lines.from, lines.to] : [node.from, node.to];
      if (lines ? reaches(from, to) : strictly(from, to)) {
        revealed.push(index);
        return;
      }
      if (node.open && !SILENT_ENV.test(node.env)) {
        const known = own.get(node.env) ?? own.get(node.env.replace("*", ""));
        const name = known ?? (THEOREMS[node.env] ? t(THEOREMS[node.env] ?? "") : node.env === "tcolorbox" ? t("Kasten") : node.env === "frame" ? t("Folie") : node.env);
        const title = node.title ? ` (${node.title})` : "";
        replace(
          node.from,
          node.to,
          new Stand(`edge:${name}${title}`, (dom) => {
            dom.className = "cm-ve-edge";
            dom.innerHTML = renderSnippet(name + title, preamble);
          }),
        );
      } else replace(from, to, undefined, lines !== null);
      return;
    }
    const whole = alone(node.from, node.to);
    if (node.kind === "hidden") {
      const [from, to] = whole ? [whole.from, whole.to] : [node.from, node.to];
      if (whole && node.to !== doc.length ? reaches(from, to) : strictly(node.from, node.to)) revealed.push(index);
      else {
        replace(from, to, undefined, whole !== null);
        end = node.to;
      }
      return;
    }
    if (strictly(node.from, node.to)) {
      revealed.push(index);
      if (node.kind === "preamble" || node.kind === "table" || node.kind === "pictures") {
        for (let line = doc.lineAt(node.from).number; line <= doc.lineAt(node.to).number; line++) raw.add(line);
        if (node.kind === "preamble")
          for (const line of raw) lineClass.set(line, (lineClass.get(line) ?? new Set()).add("cm-ve-raw"));
      }
      else shown.push(Decoration.mark({ class: "cm-ve-source" }).range(node.from, node.to));
      covered.push(node);
      return;
    }
    end = node.to;
    const [from, to] = whole ? [whole.from, whole.to] : [node.from, node.to];
    const offset = node.from - from;
    const around = whole ? inset(doc.lineAt(from).number) : "";
    if (node.kind === "char")
      replace(
        node.from,
        node.to,
        node.text
          ? new Stand(`char:${node.text}`, (dom) => {
              dom.className = node.text === "↵" ? "cm-ve-break" : "cm-ve-char";
              dom.textContent = node.text;
            }, "span", null)
          : undefined,
      );
    else if (node.kind === "item")
      replace(
        node.from,
        node.to,
        new Stand(`item:${node.depth}:${node.ordered}:${node.label}`, (dom) => {
          dom.className = node.ordered ? "cm-ve-item ordered" : "cm-ve-item";
          if (node.label) dom.innerHTML = `${renderSnippet(node.label, preamble)}&nbsp;`;
          else dom.textContent = ["•", "–", "∗", "·"][Math.min(3, node.depth - 1)] ?? "•";
        }, "span", null),
      );
    else if (node.kind === "math") {
      const formula = formulaAt(source, 1);
      if (!formula) {
        end = node.from;
        return;
      }
      const block = node.display && whole !== null;
      const start = /^(\\begin\{[^}]*\}|\$\$|\\\[|\\\(|\$)\s*/.exec(source)?.[0].length ?? 1;
      replace(
        block ? from : node.from,
        block ? to : node.to,
        new Stand(
          `math:${block ? offset : 0}:${source}:${preamble.length}`,
          (dom) => {
            dom.className = node.display ? "cm-ve-math display" : "cm-ve-math";
            dom.dataset["widget"] = "math";
            dom.dataset["place"] = String(block ? offset : 0);
            dom.title = t("Klicken, um die Formel zu ändern");
            if (drawFormula(dom, formula, preamble)) return;
            dom.classList.add("broken");
            dom.textContent = source;
          },
          block ? "div" : "span",
          start + (block ? offset : 0),
          (view, dom) => {
            const at = view.posAtDOM(dom) + (block ? offset : 0);
            if (view.state.readOnly) view.dispatch({ selection: { anchor: at + start } });
            else view.dispatch({ effects: pick.of({ kind: "math", at, other: true }) });
          },
          block ? 60 : -1,
          block ? around : "",
        ),
        block,
        // The arrow keys lead into a formula.
        false,
      );
    } else if (node.kind === "chip") replace(node.from, node.to, chip(node, sources));
    else if (node.kind === "image") {
      const place = places.filter((item) => item.from < node.from && item.to > node.to).at(-1);
      const picture = { path: node.path, url: sources.image(node.path), share: place?.share ?? imageShare(node.options) };
      replace(
        from,
        to,
        new ImageWidget(picture, place?.align ?? "left", whole !== null, offset, around),
        whole !== null,
      );
    } else if (node.kind === "pictures") {
      const { group } = node;
      const urls = group.parts.map((part) => sources.image(part.image.path));
      replace(
        from,
        to,
        new PicturesWidget(group, source, offset, urls, preamble, around, whole !== null),
        whole !== null,
      );
    } else if (node.kind === "table") {
      const widget = tableWidget(source, preamble, whole && offset === 0 ? around : "", sources.packages);
      // The table's own place has to be the widget's start, so blanks before it stay outside.
      if (widget && whole && offset) replace(from, node.from);
      if (widget) replace(node.from, node.to, widget, whole !== null && offset === 0);
      else {
        for (let line = doc.lineAt(node.from).number; line <= doc.lineAt(node.to).number; line++) {
          raw.add(line);
          lineClass.set(line, (lineClass.get(line) ?? new Set()).add("cm-ve-raw"));
        }
      }
    } else if (node.kind === "preamble")
      replace(
        0,
        to,
        new Stand(
          "preamble",
          (dom) => {
            dom.className = "cm-ve-preamble";
            dom.textContent = t("Dokumenteinstellungen (Präambel) anzeigen");
          },
          "div",
          Math.max(1, doc.lineAt(node.to).from - 1),
          undefined,
          34,
        ),
        to === doc.lineAt(to).to,
      );
    else if (node.kind === "title") {
      const matter = frontMatter(sources.main());
      const field = /\\title\s*(?:\[[^\]]*\]\s*)?\{/.exec(doc.sliceString(0, node.from));
      replace(
        from,
        to,
        new Stand(
          `title:${JSON.stringify(matter)}:${preamble.length}`,
          (dom) => {
            dom.className = "cm-ve-title";
            for (const [name, text] of Object.entries(matter)) {
              if (!text) continue;
              const line = window.document.createElement("div");
              line.className = name;
              line.innerHTML = renderSnippet(text.replace(/\\(?:and|And|AND)(?![a-zA-Z])/g, " · "), preamble);
              dom.append(line);
            }
            if (!dom.childElementCount) dom.textContent = t("Titel des Dokuments");
          },
          whole ? "div" : "span",
          field ? field.index + field[0].length - from : 1,
          undefined,
          whole ? 100 : -1,
        ),
        whole !== null,
      );
    } else if (node.kind === "place") {
      const name = PLACES[node.command];
      replace(
        from,
        to,
        new Stand(
          `place:${node.command}`,
          (dom) => {
            dom.className = name ? "cm-ve-place" : "cm-ve-place page";
            dom.textContent = name ? t(name) : t("Seitenumbruch");
          },
          whole ? "div" : "span",
          offset + 1,
          undefined,
          whole ? 34 : -1,
        ),
        whole !== null,
      );
    }
  });

  for (const number of new Set([...lineClass.keys(), ...insets.keys(), ...sides.keys()])) {
    if (number > doc.lines) continue;
    const line = doc.line(number);
    if (folds.length && folded(line.from, line.to)) continue;
    const style = [inset(number), sides.get(number)].filter(Boolean).join("; ");
    shown.push(
      Decoration.line({
        class: [...(lineClass.get(number) ?? [])].join(" "),
        ...(style ? { attributes: { style } } : {}),
      }).range(line.from),
    );
  }
  // Source code is indented for its author; on a written page the blanks would only look odd.
  for (let number = 1; number <= doc.lines; number++) {
    if (raw.has(number)) continue;
    const line = doc.line(number);
    const blank = /^[ \t]+(?=\S)/.exec(line.text)?.[0].length ?? 0;
    if (!blank || (folds.length && folded(line.from, line.to))) continue;
    if (!covered.some((node) => node.from < line.to && node.to > line.from)) replace(line.from, line.from + blank);
  }
  return {
    decorations: Decoration.set(shown, true),
    atomic: Decoration.set(atomic, true),
    key: revealed.join(","),
    folds: foldKey(folds),
  };
}

const pointsOf = (state: EditorState): number[] => state.selection.ranges.flatMap((range) => [range.anchor, range.head]);

type HiddenFormat = Extract<VisualNode, { kind: "format" }>;

/** Shows the document as a written page while the source stays what is edited. */
export function visualEditor(sources: VisualSources): Extension {
  const field = StateField.define<Visual>({
    create(state) {
      const document = parseVisual(state.doc.toString());
      // A new editor starts at the very top, inside the preamble; it should not open for that.
      return { document, built: build(state, document, pointsOf(state).filter(Boolean), sources), frozen: null };
    },
    update(value, transaction) {
      const { state } = transaction;
      let { frozen } = value;
      for (const effect of transaction.effects)
        // While the mouse is down nothing opens, or the text would move away under it.
        if (effect.is(mouse)) frozen = effect.value ? pointsOf(transaction.startState).filter(Boolean) : null;
      if (transaction.docChanged) {
        const document = parseVisual(state.doc.toString());
        return { document, built: build(state, document, pointsOf(state), sources), frozen: null };
      }
      if (transaction.effects.some((effect) => effect.is(refreshVisual))) {
        const built = build(state, value.document, frozen ?? pointsOf(state), sources);
        return { ...value, built };
      }
      // Finding a word or stepping into a folded section opens it without any effect of its own.
      if (foldKey(foldsOf(state)) !== value.built.folds)
        return { ...value, frozen, built: build(state, value.document, frozen ?? pointsOf(state), sources) };
      if (!transaction.selection && frozen === value.frozen) return value;
      if (frozen) return frozen === value.frozen ? value : { ...value, frozen };
      const built = build(state, value.document, pointsOf(state), sources);
      return { document: value.document, built: built.key === value.built.key ? value.built : built, frozen };
    },
    provide: (own) => [
      EditorView.decorations.from(own, (value) => value.built.decorations),
      EditorView.atomicRanges.of((view) => view.state.field(own).built.atomic),
    ],
  });
  const formats = (state: EditorState): HiddenFormat[] =>
    state.field(field).document.nodes.filter((node): node is HiddenFormat => node.kind === "format");

  const unwrap = (view: EditorView, node: HiddenFormat): boolean => {
    view.dispatch({
      changes: [
        { from: node.from, to: node.inner.from },
        { from: node.inner.to, to: node.to },
      ],
      userEvent: "delete",
    });
    return true;
  };
  const backspace = (view: EditorView): boolean => {
    const { state } = view;
    const { main } = state.selection;
    if (!main.empty || state.readOnly) return false;
    const at = main.head;
    const { nodes } = state.field(field).document;
    const head = nodes.find((node) => node.kind === "preamble");
    if (head && at >= head.to && at <= state.doc.lineAt(head.to).to + 1) return true;
    const first = formats(state).find((node) => node.inner.from === at);
    if (first) return unwrap(view, first);
    const last = formats(state)
      .filter((node) => node.to === at)
      .at(-1);
    if (last) {
      view.dispatch({ selection: { anchor: last.inner.to } });
      return deleteCharBackward(view);
    }
    // A formula, a table or a picture is marked first and deleted by the second press.
    const before = nodes.find(
      (node) =>
        /^(math|table|image|pictures)$/.test(node.kind) &&
        (node.to === at || (node.to === at - 1 && state.doc.lineAt(at).from === at && node.kind !== "math")),
    );
    if (!before) return false;
    view.dispatch({ selection: { anchor: before.from, head: before.to } });
    return true;
  };
  const remove = (view: EditorView): boolean => {
    const { state } = view;
    const { main } = state.selection;
    if (!main.empty || state.readOnly) return false;
    const found = formats(state).find((node) => node.from === main.head || node.inner.to === main.head);
    if (!found) return false;
    view.dispatch({ selection: { anchor: found.from === main.head ? found.inner.from : found.to } });
    return deleteCharForward(view);
  };

  const itemAt = (state: EditorState) => {
    const at = state.selection.main.head;
    const { environments, nodes } = state.field(field).document;
    const list = environments
      .filter((env) => LIST.test(env.name) && env.from < at && env.to > at)
      .at(-1);
    const inner = environments
      .filter((env) => LIST.test(env.name) && env.from < at && env.to > at)
      .reduce((best, env) => (!best || env.to - env.from < best.to - best.from ? env : best), list);
    if (!inner) return null;
    const items = nodes.filter((node) => node.kind === "item" && node.from > inner.from && node.to < inner.to);
    const item = items.filter((node) => node.to <= at).at(-1);
    return item?.kind === "item" ? { list: inner, item, next: items.find((node) => node.from > at) } : null;
  };

  const enter = (view: EditorView): boolean => {
    const { state } = view;
    const { main } = state.selection;
    if (state.readOnly || !main.empty) return false;
    const { doc } = state;
    const heading = formats(state).find(
      (node) => HEADING_COMMANDS.test(node.command) && main.head >= node.inner.from && main.head <= node.to,
    );
    if (heading) {
      // What stands behind the cursor becomes text under the heading.
      const rest = main.head < heading.inner.to ? doc.sliceString(main.head, heading.inner.to) : "";
      const line = doc.lineAt(heading.to);
      view.dispatch({
        changes: [
          ...(rest ? [{ from: main.head, to: heading.inner.to }] : []),
          { from: line.to, insert: `\n${rest.trimStart()}` },
        ],
        selection: { anchor: line.to + 1 - rest.length },
        scrollIntoView: true,
        userEvent: "input",
      });
      return true;
    }
    // At the end of bold text the new line begins outside of it.
    const format = formats(state).find((node) => node.inner.to === main.head);
    const at = format ? format.to : main.head;
    const found = itemAt(state);
    if (!found) {
      if (format) view.dispatch({ selection: { anchor: at } });
      return false;
    }
    const line = doc.lineAt(at);
    const start = doc.lineAt(found.item.from);
    const indent = /^\s*/.exec(start.text)?.[0] ?? "";
    if (!doc.sliceString(found.item.to, line.to).trim()) {
      // Enter in an empty item ends the list.
      const ending = doc.lineAt(found.list.to);
      const last = !found.next && ending.number === line.number + 1;
      view.dispatch({
        changes: last
          ? [
              { from: start.from, to: line.to + 1 },
              { from: ending.to, insert: "\n" },
            ]
          : { from: found.item.from, to: found.item.to },
        selection: { anchor: last ? ending.to + 1 - (line.to + 1 - start.from) : found.item.from },
        scrollIntoView: true,
        userEvent: "input",
      });
      return true;
    }
    const insert = `\n${indent}\\item `;
    view.dispatch({
      changes: { from: at, insert },
      selection: { anchor: at + insert.length },
      scrollIntoView: true,
      userEvent: "input",
    });
    return true;
  };

  /** Tab makes an item part of a list inside the item before it, Shift+Tab takes it out again. */
  const nest = (view: EditorView, deeper: boolean): boolean => {
    const { state } = view;
    const found = itemAt(state);
    if (state.readOnly || !found) return false;
    const { doc } = state;
    const first = doc.lineAt(found.item.from);
    const edge = doc.lineAt(found.list.to);
    const last = found.next ? doc.line(doc.lineAt(found.next.from).number - 1) : doc.line(edge.number - 1);
    if (last.number < first.number || first.text.slice(0, found.item.from - first.from).trim()) return true;
    const text = doc.sliceString(first.from, last.to);
    const indent = /^\s*/.exec(first.text)?.[0] ?? "";
    const cursor = state.selection.main.head - first.from;
    if (deeper) {
      const above = first.number > 1 ? doc.line(first.number - 1) : null;
      if (above && doc.lineAt(found.list.from).number === above.number) return true;
      const moved = text.replace(/^/gm, "  ");
      const shift = 2 * (text.slice(0, cursor).split("\n").length);
      const name = found.list.name;
      const joins = above?.text.trim() === `\\end{${name}}`;
      const from = joins && above ? above.from : first.from;
      const before = joins ? "" : `${indent}\\begin{${name}}\n`;
      view.dispatch({
        changes: { from, to: last.to, insert: `${before}${moved}\n${indent}\\end{${name}}` },
        selection: { anchor: from + before.length + cursor + shift },
        userEvent: "input",
      });
      return true;
    }
    const start = doc.lineAt(found.list.from);
    const outer = state
      .field(field)
      .document.environments.some(
        (env) => LIST.test(env.name) && env.from < found.list.from && env.to > found.list.to,
      );
    if (!outer || edge.text.trim() !== `\\end{${found.list.name}}` || start.text.trim() !== `\\begin{${found.list.name}}`)
      return true;
    const inside = /^\s*/.exec(start.text)?.[0] ?? "";
    const out = text.replace(new RegExp(`^[ \\t]{0,${Math.max(0, indent.length - inside.length)}}`, "gm"), "");
    const gone = Math.min(cursor, Math.max(0, indent.length - inside.length));
    const only = start.number === first.number - 1 && edge.number === last.number + 1;
    const top = start.number === first.number - 1;
    const end = edge.number === last.number + 1;
    const close = `${inside}\\end{${found.list.name}}`;
    const reopen = `${inside}\\begin{${found.list.name}}`;
    const from = top ? start.from : first.from;
    const insert = `${top ? "" : `${close}\n`}${out}${end ? "" : `\n${reopen}`}`;
    view.dispatch({
      changes: { from, to: end ? edge.to : last.to, insert: only ? out : insert },
      selection: { anchor: from + (top ? 0 : close.length + 1) + cursor - gone },
      userEvent: "input",
    });
    return true;
  };

  return [
    codeFolding(),
    field,
    visualPanel({
      read: (state) => state.field(field).document,
      pictures: sources.pictures,
      preamble: sources.preamble,
      packages: (view, latex) => sources.packages(view, latex),
    }),
    EditorState.transactionFilter.of((transaction) => {
      const { startState } = transaction;
      const { main } = startState.selection;
      if (
        !transaction.docChanged ||
        main.empty ||
        !(
          transaction.isUserEvent("delete") ||
          transaction.isUserEvent("input.type") ||
          transaction.isUserEvent("input.paste")
        )
      )
        return transaction;
      const parts: Array<{ from: number; to: number; insert: string }> = [];
      transaction.changes.iterChanges((from, to, _a, _b, insert) => parts.push({ from, to, insert: insert.toString() }));
      const [change] = parts;
      if (parts.length !== 1 || !change || change.from !== main.from || change.to !== main.to) return transaction;
      const { document } = startState.field(field);
      const kept = orphans(document, change.from, change.to);
      if (!kept.length) return transaction;
      const { doc } = startState;
      const text = (span: { from: number; to: number }) => doc.sliceString(span.from, span.to);
      const closes = (span: { from: number; to: number }) => /^(\}|\\end)/.test(text(span));
      const line = (list: string[]) =>
        list.map((item) => (/^\\(begin|end)\{/.test(item) ? `\n${item}\n` : item)).join("");
      const before = line(kept.filter(closes).map(text));
      const after = line(kept.filter((span) => !closes(span)).map(text));
      return [
        {
          changes: { from: change.from, to: change.to, insert: before + change.insert + after },
          selection: EditorSelection.cursor(change.from + before.length + change.insert.length),
          scrollIntoView: true,
          userEvent: "delete",
        },
      ];
    }),
    Prec.high(
      keymap.of([
        { key: "Backspace", run: backspace },
        { key: "Delete", run: remove },
        { key: "Enter", run: enter },
        { key: "Tab", run: (view) => nest(view, true), shift: (view) => nest(view, false) },
      ]),
    ),
    // Who writes "5 % & more" here means the characters, not LaTeX's comment and column signs.
    EditorView.inputHandler.of((view, from, to, text) => {
      const { state } = view;
      if (!/^[%&#]$/.test(text) || state.readOnly || state.sliceDoc(Math.max(0, from - 1), from) === "\\") return false;
      const { nodes, environments } = state.field(field).document;
      const code =
        nodes.some((node) =>
          node.kind === "format"
            ? (from > node.from && from < node.inner.from) || (from > node.inner.to && from < node.to)
            : from > node.from && (from < node.to || (node.kind === "comment" && from === node.to)),
        ) || environments.some((env) => (RAW.test(env.name) || /tab|array|matrix/i.test(env.name)) && from > env.from && from < env.to);
      if (code) return false;
      view.dispatch({
        changes: { from, to, insert: `\\${text}` },
        selection: { anchor: from + 2 },
        scrollIntoView: true,
        userEvent: "input.type",
      });
      return true;
    }),
    EditorView.domEventHandlers({
      mousedown(event, view) {
        if (event.button !== 0) return false;
        view.dispatch({ effects: mouse.of(true) });
        window.addEventListener("mouseup", () => view.dom.isConnected && view.dispatch({ effects: mouse.of(false) }), {
          once: true,
        });
        return false;
      },
      paste(event, view) {
        const data = event.clipboardData;
        if (view.state.readOnly || !data) return false;
        const latex = htmlToLatex(data.getData("text/html"));
        if (!latex) return false;
        event.preventDefault();
        sources.onPaste(view, latex);
        return true;
      },
    }),
    EditorView.editorAttributes.of({ class: "cm-visual" }),
  ];
}

/** Where writing starts: behind the preamble, if the cursor has not been anywhere yet. */
export function startOfText(state: EditorState): number | null {
  const found = /^[^%\n]*\\begin\{document\}[ \t]*\n?\s*/m.exec(state.doc.toString());
  return found && state.selection.main.head === 0 ? found.index + found[0].length : null;
}
