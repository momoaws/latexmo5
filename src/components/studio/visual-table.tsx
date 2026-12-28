import { EditorView, WidgetType } from "@codemirror/view";
import { useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Code2,
  Columns3,
  Italic,
  PaintBucket,
  Rows3,
  TableCellsMerge,
  TableCellsSplit,
  Trash2,
} from "lucide-react";
import { t } from "@/lib/i18n";
import { renderSnippet } from "@/services/compiler";
import { BASE_COLORS, mixColor, modelColor, readPalette } from "@/services/latex-colors";
import { escapeLatex, tableCells } from "@/services/html-to-latex";
import {
  alignCells,
  alignOf,
  areasOf,
  colorCells,
  colorOf,
  complete,
  deleteColumns,
  deleteRows,
  insertColumn,
  insertRow,
  lineOf,
  mergeCells,
  parseTable,
  setBorders,
  setCells,
  setWidth,
  splitCell,
  styleCells,
  wholeBox,
  widthOf,
  writeTable,
  type Align,
  type Area,
  type Borders,
  type Box,
  type Style,
  type Table,
} from "@/services/latex-table";

/** What LaTeX needs before the text for something new in it: a change to this file, or none. */
export type Packages = (view: EditorView, latex: string) => { from: number; insert: string } | null;
type Place = { row: number; column: number };
type Marked = { from: Place; to: Place };

/** The table on screen. It never holds a copy of the text: each change goes into the document. */
class TableView {
  private table: Table;
  /** For every row and column what is drawn there. */
  private areas: Area[][];
  private marked: Marked | null = null;
  private input: HTMLTextAreaElement | null = null;
  private readonly root: Root;
  private readonly grid = document.createElement("table");
  private readonly caption = document.createElement("div");

  constructor(
    readonly dom: HTMLElement,
    private readonly view: EditorView,
    private source: string,
    table: Table,
    private preamble: string,
    private readonly packages: Packages,
  ) {
    this.table = complete(table);
    this.areas = areasOf(this.table);
    const bar = document.createElement("div");
    bar.className = "cm-ve-table-bar";
    this.grid.tabIndex = 0;
    this.grid.setAttribute("aria-label", t("Tabelle: Doppelklick oder Eingabetaste ändert eine Zelle"));
    const scroller = document.createElement("div");
    scroller.className = "cm-ve-table-scroll";
    scroller.append(this.grid);
    this.caption.className = "cm-ve-table-caption";
    dom.append(bar, this.caption, scroller);
    this.root = createRoot(bar);
    this.grid.addEventListener("mousedown", (event) => this.press(event));
    this.grid.addEventListener("mouseover", (event) => {
      if (event.buttons !== 1 || !this.marked || this.input) return;
      const to = this.placeOf(event.target);
      if (to) this.mark({ from: this.marked.from, to });
    });
    this.grid.addEventListener("dblclick", (event) => {
      const place = this.placeOf(event.target);
      if (place) this.edit(place);
    });
    this.grid.addEventListener("keydown", (event) => this.key(event));
    this.grid.addEventListener("copy", (event) => this.copy(event));
    this.grid.addEventListener("cut", (event) => {
      if (this.copy(event)) this.clear();
    });
    this.grid.addEventListener("paste", (event) => this.paste(event));
    dom.addEventListener("focusout", (event) => {
      if (event.relatedTarget && !dom.contains(event.relatedTarget as Node)) this.mark(null);
    });
    this.draw();
  }

  update(source: string, table: Table, preamble: string): void {
    if (source === this.source && preamble === this.preamble) return;
    const focused = this.dom.contains(document.activeElement);
    this.source = source;
    this.table = complete(table);
    this.areas = areasOf(this.table);
    this.preamble = preamble;
    this.input = null;
    this.draw();
    if (focused) this.grid.focus({ preventScroll: true });
  }

  destroy(): void {
    // Never while React is drawing: this runs inside an update of the editor.
    window.setTimeout(() => this.root.unmount());
  }

  /** Puts the marked cells back after the editor has drawn the table anew. */
  restore(marked: Marked | null): void {
    this.mark(marked);
    this.grid.focus({ preventScroll: true });
  }

  private placeOf(target: EventTarget | null): Place | null {
    const cell = target instanceof Element ? target.closest<HTMLElement>("td") : null;
    return cell ? { row: Number(cell.dataset["row"]), column: Number(cell.dataset["column"]) } : null;
  }

  private box(): Box | null {
    if (!this.marked) return null;
    const { from, to } = this.marked;
    return wholeBox(this.areas, {
      top: Math.min(from.row, to.row),
      bottom: Math.max(from.row, to.row),
      left: Math.min(from.column, to.column),
      right: Math.max(from.column, to.column),
    });
  }

  private areaAt(place: Place | null | undefined): Area | null {
    return (place && this.areas[place.row]?.[place.column]) || null;
  }

  private mark(marked: Marked | null): void {
    this.marked = marked;
    const box = this.box();
    for (const cell of this.grid.querySelectorAll<HTMLElement>("td")) {
      const place = this.placeOf(cell);
      cell.classList.toggle(
        "marked",
        Boolean(
          box && place && place.row >= box.top && place.row <= box.bottom && place.column >= box.left && place.column <= box.right,
        ),
      );
    }
    this.bar();
  }

  /** The colour behind \\cellcolor as the page shows it. */
  private paint(raw: string | undefined, names: ReadonlyMap<string, string>): string {
    const [, model, value = ""] = /^(?:\[([^\]]*)\]\s*)?\{([^}]*)\}/.exec(raw ?? "") ?? [];
    const hex = model ? modelColor(model, value) : mixColor(value, names);
    return hex ? `#${hex}` : "";
  }

  private draw(): void {
    const { table, areas } = this;
    const body = document.createElement("tbody");
    const framed = (index: number) => (table.between[index] ?? "").includes("|");
    const drawn = (rules: string[] | undefined, area: Area) =>
      rules?.some((rule) => {
        const line = lineOf(rule);
        return line !== null && line.from <= area.left && line.to >= area.right;
      });
    const captions: string[] = [];
    let palette: ReadonlyMap<string, string> | null = null;
    table.rows.forEach((row, r) => {
      const line = document.createElement("tr");
      captions.push(...row.rules.filter((rule) => rule.startsWith("\\caption")));
      for (const area of new Set(areas[r])) {
        if (area.top !== r) continue;
        const { cell, left, right, bottom } = area;
        const td = document.createElement("td");
        td.dataset["row"] = String(r);
        td.dataset["column"] = String(left);
        if (right > left) td.colSpan = right - left + 1;
        if (bottom > r) td.rowSpan = bottom - r + 1;
        const format = table.columns[left] ?? "l";
        td.style.textAlign = { l: "left", c: "center", r: "right" }[alignOf(cell.spec ?? format)];
        const width = right === left ? widthOf(format) : null;
        if (width) {
          td.classList.add("wide");
          td.style.setProperty("--share", String(Math.min(1, width)));
        }
        const color = colorOf(table, area) ?? /\\columncolor((?:\[[^\]]*\])?\{[^}]*\})/.exec(format)?.[1];
        if (color) {
          palette ??= readPalette(this.preamble).names;
          const css = this.paint(color, palette);
          if (css) {
            td.classList.add("filled");
            td.style.setProperty("--fill", css);
            // Light cells keep dark words in the dark design as well.
            const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => parseInt(css.slice(at, at + 2), 16));
            td.style.color = red * 0.3 + green * 0.59 + blue * 0.11 > 140 ? "#111" : "#fff";
          }
        }
        if (drawn(row.rules, area)) td.classList.add("line-above");
        if (drawn(bottom === table.rows.length - 1 ? table.tail : table.rows[bottom + 1]?.rules, area))
          td.classList.add("line-below");
        const frame = cell.spec ?? "";
        if (cell.spec === undefined ? framed(left) && left === 0 : frame.startsWith("|")) td.classList.add("line-left");
        if (cell.spec === undefined ? framed(right + 1) : frame.endsWith("|")) td.classList.add("line-right");
        const text = document.createElement("div");
        // The compiler escapes everything it does not produce itself.
        text.innerHTML = cell.text ? renderSnippet(cell.text, this.preamble) : "";
        td.append(text);
        line.append(td);
      }
      body.append(line);
    });
    const caption = /^\\caption\*?(?:\[[^\]]*\])?\{([\s\S]*)\}/.exec(
      (captions[0] ?? "").replace(/\\label\{[^}]*\}/, "").replace(/\s*\\\\.*$/, ""),
    )?.[1];
    this.caption.innerHTML = caption ? renderSnippet(caption, this.preamble) : "";
    this.caption.hidden = !caption;
    this.grid.replaceChildren(body);
    const inside = (place: Place) => ({
      row: Math.min(place.row, table.rows.length - 1),
      column: Math.min(place.column, table.columns.length - 1),
    });
    this.mark(this.marked && { from: inside(this.marked.from), to: inside(this.marked.to) });
  }

  private at(): number {
    return this.view.posAtDOM(this.dom);
  }

  private change(from: number, to: number, insert: string, structure = false): void {
    const { marked, view } = this;
    let start = this.at();
    const more = structure ? this.packages(view, insert) : null;
    view.dispatch({
      changes: [{ from: start + from, to: start + to, insert }, ...(more ? [more] : [])],
      userEvent: "input",
    });
    if (more && more.from <= start) start += more.insert.length;
    if (this.dom.isConnected) return;
    // The editor chose to draw the table from scratch: go on in the new one.
    for (const [dom, table] of views)
      if (dom.isConnected && view.dom.contains(dom) && view.posAtDOM(dom) === start) table.restore(marked);
  }

  /** Writes a changed table into the document; null deletes it. */
  private write(next: Table | null): void {
    if (this.view.state.readOnly) return;
    const line = this.view.state.doc.lineAt(this.at());
    this.change(0, this.source.length, next ? writeTable(next, /^\s*/.exec(line.text)?.[0] ?? "") : "", true);
    if (!next) this.view.focus();
  }

  private press(event: MouseEvent): void {
    if (event.target === this.input) return;
    const place = this.placeOf(event.target);
    if (!place) return;
    event.preventDefault();
    this.finish(true);
    this.mark({ from: event.shiftKey && this.marked ? this.marked.from : place, to: place });
    this.grid.focus({ preventScroll: true });
  }

  private edit(place: Place, typed?: string): void {
    if (this.view.state.readOnly) return;
    const area = this.areaAt(place);
    const cell = this.grid.querySelector<HTMLElement>(`td[data-row="${area?.top}"][data-column="${area?.left}"]`);
    if (!cell) return;
    this.finish(true);
    this.mark({ from: place, to: place });
    const input = document.createElement("textarea");
    input.rows = 1;
    input.spellcheck = false;
    input.value = typed ?? area?.cell.text ?? "";
    input.setAttribute("aria-label", t("Inhalt der Zelle"));
    this.input = input;
    cell.append(input);
    cell.classList.add("editing");
    input.focus({ preventScroll: true });
    if (typed === undefined) input.select();
    input.addEventListener("blur", () => this.finish(true));
  }

  /** Ends typing in a cell. */
  private finish(keep: boolean): void {
    const { input, marked } = this;
    if (!input || !marked) return;
    this.input = null;
    input.parentElement?.classList.remove("editing");
    input.remove();
    if (keep) this.setCell(marked.from, input.value);
  }

  private setCell(place: Place, value: string): void {
    const text = value.replace(/\s*\n\s*/g, " ").trim();
    const cell = this.areaAt(place)?.cell;
    if (!cell || text === cell.text) return;
    // One cell changes only its own characters, so two people can work on one table.
    if (cell.text) this.change(cell.from, cell.to, text);
    else this.write(setCells(this.table, place.row, place.column, [[text]]));
  }

  private step(rows: number, columns: number, extend = false): void {
    const from = this.marked?.to ?? { row: 0, column: 0 };
    const now = this.areaAt(from);
    const within = (value: number, count: number) => Math.max(0, Math.min(count - 1, value));
    const to = {
      row: within(rows > 0 ? (now?.bottom ?? from.row) + 1 : rows < 0 ? (now?.top ?? from.row) - 1 : from.row, this.table.rows.length),
      column: within(
        columns > 0 ? (now?.right ?? from.column) + 1 : columns < 0 ? (now?.left ?? from.column) - 1 : from.column,
        this.table.columns.length,
      ),
    };
    this.mark({ from: extend && this.marked ? this.marked.from : to, to });
  }

  /** The next cell in reading order; behind the last one a new row begins. */
  private next(back: boolean): void {
    const width = this.table.columns.length;
    const now = this.areaAt(this.marked?.to);
    const at = this.marked?.to ?? { row: 0, column: 0 };
    let index = at.row * width + (now ? (back ? now.left : now.right) : at.column);
    for (;;) {
      index += back ? -1 : 1;
      if (index < 0) return;
      const place = { row: Math.floor(index / width), column: index % width };
      if (place.row >= this.table.rows.length) {
        this.write(insertRow(this.table, this.table.rows.length));
        return this.mark({ from: place, to: place });
      }
      const area = this.areaAt(place);
      if (area?.top === place.row && area.left === place.column) return this.mark({ from: place, to: place });
    }
  }

  private key(event: KeyboardEvent): void {
    // Nothing typed here may reach the editor around the table.
    event.stopPropagation();
    const editing = this.input !== null;
    const { key } = event;
    if (event.isComposing) return;
    if (key === "Tab" || (key === "Enter" && editing && !event.shiftKey)) {
      event.preventDefault();
      this.finish(true);
      if (key === "Tab") this.next(event.shiftKey);
      else this.step(1, 0);
      this.grid.focus({ preventScroll: true });
    } else if (key === "Escape") {
      event.preventDefault();
      if (editing) {
        this.finish(false);
        this.grid.focus({ preventScroll: true });
      } else {
        this.mark(null);
        this.view.dispatch({ selection: { anchor: this.at() + this.source.length } });
        this.view.focus();
      }
    } else if (editing) return;
    else if (key.startsWith("Arrow")) {
      event.preventDefault();
      this.step(
        key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0,
        key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0,
        event.shiftKey,
      );
    } else if ((key === "Enter" || key === "F2") && this.marked) {
      event.preventDefault();
      this.edit(this.marked.from);
    } else if (key === "Delete" || key === "Backspace") {
      event.preventDefault();
      this.clear();
    } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && this.marked) {
      event.preventDefault();
      this.edit(this.marked.from, key);
    }
  }

  private clear(): void {
    const box = this.box();
    if (!box) return;
    const width = box.right - box.left + 1;
    this.write(
      setCells(
        this.table,
        box.top,
        box.left,
        Array.from({ length: box.bottom - box.top + 1 }, () => Array.from({ length: width }, () => "")),
      ),
    );
  }

  private copy(event: ClipboardEvent): boolean {
    event.stopPropagation();
    const box = this.box();
    if (this.input || !box) return false;
    event.preventDefault();
    const rows = this.areas.slice(box.top, box.bottom + 1).map((row, r) =>
      row
        .slice(box.left, box.right + 1)
        .map((area, c) => (area.top === box.top + r && area.left === box.left + c ? area.cell.text : ""))
        .join("\t"),
    );
    event.clipboardData?.setData("text/plain", rows.join("\n"));
    return true;
  }

  private paste(event: ClipboardEvent): void {
    event.stopPropagation();
    const box = this.box();
    if (this.input || !box || this.view.state.readOnly) return;
    event.preventDefault();
    const html = event.clipboardData?.getData("text/html") ?? "";
    const plain = event.clipboardData?.getData("text/plain") ?? "";
    const copied = html && new DOMParser().parseFromString(html, "text/html").querySelector("table");
    const grid = copied
      ? tableCells(copied)
      : plain
          .replace(/\r?\n$/, "")
          .split(/\r?\n/)
          // What was copied here is LaTeX already; numbers and words from elsewhere are text.
          .map((line) => line.split("\t").map((cell) => (/\\[a-zA-Z%&]|\$.*\$/.test(cell) ? cell : escapeLatex(cell))));
    if (grid.length && grid.length <= 500 && Math.max(...grid.map((line) => line.length)) <= 60)
      this.write(setCells(this.table, box.top, box.left, grid));
  }

  private bar(): void {
    const box = this.box();
    const area = box && this.areas[box.top]?.[box.left];
    const single = box && area?.bottom === box.bottom && area.right === box.right;
    const merged = Boolean(single && (box.bottom > box.top || box.right > box.left));
    const act = (action: (at: NonNullable<typeof box>) => Table | null) => () => {
      this.finish(true);
      const now = this.box();
      if (now) this.write(action(now));
    };
    this.root.render(
      <TableBar
        shown={box !== null && !this.view.state.readOnly}
        merged={merged}
        several={box !== null && !single}
        width={box ? widthOf(this.table.columns[box.left] ?? "") : null}
        colored={Boolean(area && colorOf(this.table, area))}
        onStyle={(style) => act((at) => styleCells(this.table, at, style))()}
        onColor={(color) => act((at) => colorCells(this.table, at, color))()}
        onWidth={(share) => act((at) => setWidth(this.table, at.left, at.right, share))()}
        onBorders={(borders) => act(() => setBorders(this.table, borders))()}
        onAlign={(align) => act((at) => alignCells(this.table, at, align))()}
        onRow={(below) => act((at) => insertRow(this.table, below ? at.bottom + 1 : at.top))()}
        onColumn={(right) => act((at) => insertColumn(this.table, right ? at.right + 1 : at.left))()}
        onMerge={act((at) =>
          merged ? splitCell(this.table, at.top, at.left) : mergeCells(this.table, at),
        )}
        onDeleteRows={act((at) => deleteRows(this.table, at.top, at.bottom))}
        onDeleteColumns={act((at) => deleteColumns(this.table, at.left, at.right))}
        onSource={() => {
          this.mark(null);
          this.view.dispatch({ selection: { anchor: this.at() + this.source.indexOf("}") } });
          this.view.focus();
        }}
      />,
    );
  }
}

/** Pale backgrounds that leave the text readable, also in print. */
const FILLS = ["gray!15", "gray!35", "red!15", "orange!20", "yellow!30", "green!15", "cyan!15", "blue!12", "violet!15"];
const BASE = new Map(Object.entries(BASE_COLORS));

function TableBar(p: {
  shown: boolean;
  merged: boolean;
  several: boolean;
  width: number | null;
  colored: boolean;
  onStyle: (style: Style) => void;
  onColor: (color: string | null) => void;
  onWidth: (share: number | null) => void;
  onBorders: (borders: Borders) => void;
  onAlign: (align: Align) => void;
  onRow: (below: boolean) => void;
  onColumn: (right: boolean) => void;
  onMerge: () => void;
  onDeleteRows: () => void;
  onDeleteColumns: () => void;
  onSource: () => void;
}) {
  const [fills, setFills] = useState(false);
  if (!p.shown) {
    if (fills) setFills(false);
    return null;
  }
  const button = (label: string, icon: React.ReactNode, run: () => void, disabled = false) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={run}
    >
      {icon}
    </button>
  );
  return (
    <div role="toolbar" aria-label={t("Tabelle bearbeiten")}>
      <select
        aria-label={t("Linien der Tabelle")}
        value=""
        onChange={(event) => p.onBorders(event.target.value as Borders)}
      >
        <option value="" disabled>
          {t("Linien")}
        </option>
        <option value="booktabs">{t("Wissenschaftlich")}</option>
        <option value="all">{t("Alle Linien")}</option>
        <option value="none">{t("Keine Linien")}</option>
      </select>
      {button(t("Fett"), <Bold size={13} />, () => p.onStyle("textbf"))}
      {button(t("Kursiv"), <Italic size={13} />, () => p.onStyle("textit"))}
      <span className="cm-ve-table-fill">
        <button
          type="button"
          aria-label={t("Zellen einfärben")}
          title={t("Zellen einfärben")}
          aria-expanded={fills}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setFills(!fills)}
        >
          <PaintBucket size={13} />
        </button>
        {fills && (
          <span role="group" aria-label={t("Hintergrund")}>
            {FILLS.map((fill) => (
              <button
                key={fill}
                type="button"
                aria-label={fill}
                title={fill}
                style={{ backgroundColor: `#${mixColor(fill, BASE)}` }}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setFills(false);
                  p.onColor(fill);
                }}
              />
            ))}
            <button
              type="button"
              className="none"
              aria-label={t("Keine Farbe")}
              title={t("Keine Farbe")}
              disabled={!p.colored && !p.several}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setFills(false);
                p.onColor(null);
              }}
            />
          </span>
        )}
      </span>
      {button(t("Linksbündig"), <AlignLeft size={13} />, () => p.onAlign("l"))}
      {button(t("Zentriert"), <AlignCenter size={13} />, () => p.onAlign("c"))}
      {button(t("Rechtsbündig"), <AlignRight size={13} />, () => p.onAlign("r"))}
      {button(
        p.merged ? t("Zellen trennen") : t("Zellen verbinden"),
        p.merged ? <TableCellsSplit size={13} /> : <TableCellsMerge size={13} />,
        p.onMerge,
        !p.merged && !p.several,
      )}
      <select
        aria-label={t("Spaltenbreite")}
        title={t("Spaltenbreite")}
        value={p.width ?? ""}
        onChange={(event) => p.onWidth(Number(event.target.value) || null)}
      >
        <option value="">{t("Breite: automatisch")}</option>
        {[...new Set([0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.8, ...(p.width ? [p.width] : [])])]
          .sort((a, b) => a - b)
          .map((share) => (
            <option key={share} value={share}>
              {t("{0} % der Textbreite", Math.round(share * 100))}
            </option>
          ))}
      </select>
      <select
        aria-label={t("Zeile oder Spalte einfügen")}
        value=""
        onChange={(event) => {
          const [kind, side] = event.target.value.split("-");
          if (kind === "row") p.onRow(side === "after");
          else p.onColumn(side === "after");
        }}
      >
        <option value="" disabled>
          {t("Einfügen")}
        </option>
        <option value="row-before">{t("Zeile darüber")}</option>
        <option value="row-after">{t("Zeile darunter")}</option>
        <option value="column-before">{t("Spalte links")}</option>
        <option value="column-after">{t("Spalte rechts")}</option>
      </select>
      {button(
        t("Zeilen löschen"),
        <>
          <Rows3 size={13} />
          <Trash2 size={10} />
        </>,
        p.onDeleteRows,
      )}
      {button(
        t("Spalten löschen"),
        <>
          <Columns3 size={13} />
          <Trash2 size={10} />
        </>,
        p.onDeleteColumns,
      )}
      {button(t("LaTeX-Code der Tabelle zeigen"), <Code2 size={13} />, p.onSource)}
    </div>
  );
}

const views = new Map<HTMLElement, TableView>();

export class TableWidget extends WidgetType {
  constructor(
    readonly source: string,
    readonly table: Table,
    readonly preamble: string,
    /** Indents the table like the lines around it. */
    readonly style: string,
    readonly packages: Packages,
  ) {
    super();
  }
  override eq(other: TableWidget): boolean {
    return other.source === this.source && other.preamble === this.preamble && other.style === this.style;
  }
  override toDOM(view: EditorView): HTMLElement {
    const dom = document.createElement("div");
    dom.className = "cm-ve-table";
    dom.style.cssText = this.style;
    views.set(dom, new TableView(dom, view, this.source, this.table, this.preamble, this.packages));
    return dom;
  }
  override updateDOM(dom: HTMLElement): boolean {
    const shown = views.get(dom);
    if (shown) dom.style.cssText = this.style;
    shown?.update(this.source, this.table, this.preamble);
    return shown !== undefined;
  }
  override get estimatedHeight(): number {
    return this.table.rows.length * 29 + 16;
  }
  override ignoreEvent(): boolean {
    return true;
  }
  override destroy(dom: HTMLElement): void {
    views.get(dom)?.destroy();
    views.delete(dom);
  }
}

/** The widget for a table's source, or null when it cannot be edited cell by cell. */
export function tableWidget(source: string, preamble: string, style: string, packages: Packages): TableWidget | null {
  const table = parseTable(source);
  return table && new TableWidget(source, table, preamble, style, packages);
}
