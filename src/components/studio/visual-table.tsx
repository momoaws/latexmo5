import { EditorView, WidgetType } from "@codemirror/view";
import { createRoot, type Root } from "react-dom/client";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Code2,
  Columns3,
  Rows3,
  TableCellsMerge,
  TableCellsSplit,
  Trash2,
} from "lucide-react";
import { t } from "@/lib/i18n";
import { renderSnippet } from "@/services/compiler";
import { escapeLatex, tableCells } from "@/services/html-to-latex";
import {
  alignColumns,
  alignOf,
  cellAt,
  deleteColumns,
  deleteRows,
  insertColumn,
  insertRow,
  mergeCells,
  parseTable,
  setBorders,
  setCells,
  splitCell,
  writeTable,
  type Align,
  type Borders,
  type Table,
} from "@/services/latex-table";

type Place = { row: number; column: number };
type Marked = { from: Place; to: Place };

/** The table on screen. It never holds a copy of the text: each change goes into the document. */
class TableView {
  private table: Table;
  private marked: Marked | null = null;
  private input: HTMLTextAreaElement | null = null;
  private readonly root: Root;
  private readonly grid = document.createElement("table");

  constructor(
    readonly dom: HTMLElement,
    private readonly view: EditorView,
    private source: string,
    table: Table,
    private preamble: string,
  ) {
    this.table = table;
    const bar = document.createElement("div");
    bar.className = "cm-ve-table-bar";
    this.grid.tabIndex = 0;
    this.grid.setAttribute("aria-label", t("Tabelle: Doppelklick oder Eingabetaste ändert eine Zelle"));
    const scroller = document.createElement("div");
    scroller.className = "cm-ve-table-scroll";
    scroller.append(this.grid);
    dom.append(bar, scroller);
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
    this.table = table;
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

  private box(): { top: number; bottom: number; left: number; right: number } | null {
    if (!this.marked) return null;
    const { from, to } = this.marked;
    let left = Math.min(from.column, to.column);
    let right = Math.max(from.column, to.column);
    const top = Math.min(from.row, to.row);
    const bottom = Math.max(from.row, to.row);
    for (const row of this.table.rows.slice(top, bottom + 1)) {
      left = Math.min(left, cellAt(row, left)?.start ?? left);
      const last = cellAt(row, right);
      if (last) right = Math.max(right, last.start + last.cell.span - 1);
    }
    return { top, bottom, left, right };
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

  private draw(): void {
    const { table } = this;
    const body = document.createElement("tbody");
    const framed = (index: number) => (table.between[index] ?? "").includes("|");
    table.rows.forEach((row, r) => {
      const line = document.createElement("tr");
      const above = row.rules.some((rule) => !/^\\addlinespace/.test(rule));
      const below = r === table.rows.length - 1 && table.tail.length > 0;
      let column = 0;
      for (let c = 0; column < table.columns.length; c++) {
        const cell = row.cells[c];
        const span = cell?.span ?? 1;
        const td = document.createElement("td");
        td.dataset["row"] = String(r);
        td.dataset["column"] = String(column);
        if (span > 1) td.colSpan = span;
        td.style.textAlign = { l: "left", c: "center", r: "right" }[
          alignOf(cell?.spec ?? table.columns[column] ?? "l")
        ];
        td.className = [
          above && "line-above",
          below && "line-below",
          framed(column) && column === 0 && "line-left",
          framed(column + span) && "line-right",
        ]
          .filter(Boolean)
          .join(" ");
        const text = document.createElement("div");
        // The compiler escapes everything it does not produce itself.
        text.innerHTML = cell?.text ? renderSnippet(cell.text, this.preamble) : "";
        td.append(text);
        line.append(td);
        column += span;
      }
      body.append(line);
    });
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

  private change(from: number, to: number, insert: string): void {
    const { marked, view } = this;
    const start = this.at();
    view.dispatch({ changes: { from: start + from, to: start + to, insert }, userEvent: "input" });
    if (this.dom.isConnected) return;
    // The editor chose to draw the table from scratch: go on in the new one.
    for (const [dom, table] of views)
      if (dom.isConnected && view.dom.contains(dom) && view.posAtDOM(dom) === start) table.restore(marked);
  }

  /** Writes a changed table into the document; null deletes it. */
  private write(next: Table | null): void {
    if (this.view.state.readOnly) return;
    const line = this.view.state.doc.lineAt(this.at());
    this.change(0, this.source.length, next ? writeTable(next, /^\s*/.exec(line.text)?.[0] ?? "") : "");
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
    const row = this.table.rows[place.row];
    const found = row && cellAt(row, place.column);
    const cell = this.grid.querySelector<HTMLElement>(
      `td[data-row="${place.row}"][data-column="${found?.start ?? place.column}"]`,
    );
    if (!cell) return;
    this.finish(true);
    this.mark({ from: place, to: place });
    const input = document.createElement("textarea");
    input.rows = 1;
    input.spellcheck = false;
    input.value = typed ?? found?.cell.text ?? "";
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
    const row = this.table.rows[place.row];
    const found = row && cellAt(row, place.column);
    if (text === (found?.cell.text ?? "")) return;
    // One cell changes only its own characters, so two people can work on one table.
    if (found?.cell.text) this.change(found.cell.from, found.cell.to, text);
    else this.write(setCells(this.table, place.row, place.column, [[text]]));
  }

  private step(rows: number, columns: number, extend = false): void {
    const from = this.marked?.to ?? { row: 0, column: 0 };
    const row = this.table.rows[from.row];
    const now = row && cellAt(row, from.column);
    const to = {
      row: Math.max(0, Math.min(this.table.rows.length - 1, from.row + rows)),
      column: Math.max(
        0,
        Math.min(
          this.table.columns.length - 1,
          columns > 0 && now ? now.start + now.cell.span : columns < 0 && now ? now.start - 1 : from.column,
        ),
      ),
    };
    this.mark({ from: extend && this.marked ? this.marked.from : to, to });
  }

  private next(back: boolean): void {
    const at = this.marked?.to ?? { row: 0, column: 0 };
    const row = this.table.rows[at.row];
    const now = row && cellAt(row, at.column);
    const right = now ? now.start + now.cell.span : at.column + 1;
    let to: Place;
    if (back)
      to =
        at.column > 0
          ? { row: at.row, column: (now?.start ?? at.column) - 1 }
          : { row: Math.max(0, at.row - 1), column: at.row ? this.table.columns.length - 1 : 0 };
    else if (right < this.table.columns.length) to = { row: at.row, column: right };
    else {
      if (at.row === this.table.rows.length - 1) this.write(insertRow(this.table, this.table.rows.length));
      to = { row: at.row + 1, column: 0 };
    }
    this.mark({ from: to, to });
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
    const rows = this.table.rows.slice(box.top, box.bottom + 1).map((row) => {
      const cells: string[] = [];
      for (let column = box.left; column <= box.right; column++) {
        const found = cellAt(row, column);
        cells.push(found && found.start === column ? found.cell.text : "");
      }
      return cells.join("\t");
    });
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
    const row = box && this.table.rows[box.top];
    const merged = box && row ? cellAt(row, box.left)?.cell.spec !== undefined : false;
    const act = (action: (at: NonNullable<typeof box>) => Table | null) => () => {
      this.finish(true);
      const now = this.box();
      if (now) this.write(action(now));
    };
    this.root.render(
      <TableBar
        shown={box !== null && !this.view.state.readOnly}
        merged={merged}
        wide={box !== null && box.right > box.left && box.top === box.bottom}
        onBorders={(borders) => act(() => setBorders(this.table, borders))()}
        onAlign={(align) => act((at) => alignColumns(this.table, at.left, at.right, align))()}
        onRow={(below) => act((at) => insertRow(this.table, below ? at.bottom + 1 : at.top))()}
        onColumn={(right) => act((at) => insertColumn(this.table, right ? at.right + 1 : at.left))()}
        onMerge={act((at) =>
          merged && at.top === at.bottom
            ? splitCell(this.table, at.top, at.left)
            : mergeCells(this.table, at.top, at.left, at.right),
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

function TableBar(p: {
  shown: boolean;
  merged: boolean;
  wide: boolean;
  onBorders: (borders: Borders) => void;
  onAlign: (align: Align) => void;
  onRow: (below: boolean) => void;
  onColumn: (right: boolean) => void;
  onMerge: () => void;
  onDeleteRows: () => void;
  onDeleteColumns: () => void;
  onSource: () => void;
}) {
  if (!p.shown) return null;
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
      {button(t("Linksbündig"), <AlignLeft size={13} />, () => p.onAlign("l"))}
      {button(t("Zentriert"), <AlignCenter size={13} />, () => p.onAlign("c"))}
      {button(t("Rechtsbündig"), <AlignRight size={13} />, () => p.onAlign("r"))}
      {button(
        p.merged ? t("Zellen trennen") : t("Zellen verbinden"),
        p.merged ? <TableCellsSplit size={13} /> : <TableCellsMerge size={13} />,
        p.onMerge,
        !p.merged && !p.wide,
      )}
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
    views.set(dom, new TableView(dom, view, this.source, this.table, this.preamble));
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
export function tableWidget(source: string, preamble: string, style = ""): TableWidget | null {
  const table = parseTable(source);
  return table && new TableWidget(source, table, preamble, style);
}
