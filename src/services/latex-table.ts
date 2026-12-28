import { cellSeparator, readGroup, readOptional, rowSeparator, splitTopLevel } from "./compiler";

/** One cell; `from` and `to` are its text's place in the source the table was read from. */
export type Cell = {
  text: string;
  /** Columns and format of a \multicolumn. */
  span: number;
  spec?: string;
  /** A \multirow around the text; a negative number of rows reaches upwards. */
  multi?: { rows: number; position: string; width: string; shift: string };
  /** What stands behind \cellcolor, such as "{red!20}" or "[HTML]{FFEECC}". */
  color?: string;
  from: number;
  to: number;
};
export type Row = {
  /**
   * What stands above the row in lines of its own: \hline and \midrule, comments, and in a longtable
   * its caption and marks such as \endhead.
   */
  rules: string[];
  /** \rowcolor with its arguments. */
  color?: string;
  cells: Cell[];
  /** The row's end, "\\\\" or with a distance "\\\\[2pt]"; empty for a last row without one. */
  end: string;
};
export type Table = {
  /** "\begin{tabular}" with its position and width, everything before the column format. */
  head: string;
  env: string;
  /** Column formats such as "l" or "p{3cm}". */
  columns: string[];
  /** What stands between them, one more than there are columns: "", "|", "@{}". */
  between: string[];
  rows: Row[];
  /** Lines under the last row. */
  tail: string[];
};

export const TABLE_ENVS = /^(tabular|tabular\*|tabularx|tabulary|longtable|xltabular)$/;
/** Commands between rows, with the number of groups each takes. */
const RULES: Record<string, number> = {
  toprule: 0,
  midrule: 0,
  bottomrule: 0,
  hline: 0,
  cline: 1,
  cmidrule: 1,
  addlinespace: 0,
  specialrule: 3,
  arrayrulecolor: 1,
  noalign: 1,
  endhead: 0,
  endfirsthead: 0,
  endfoot: 0,
  endlastfoot: 0,
};
const PARTIAL = /^\\(?:cline|cmidrule)/;
/** Rules that draw a line; the others only stand between the rows. */
const LINE = /^\\(?:toprule|midrule|bottomrule|hline|cline|cmidrule|specialrule)/;
const isMark = (rule: string) => !LINE.test(rule);

/** The rule or comment at the start of a text, with the length up to its end. */
function readRule(text: string): { rule: string; length: number } | null {
  const lead = /^\s*/.exec(text)?.[0].length ?? 0;
  if (text[lead] === "%") {
    const end = text.indexOf("\n", lead);
    return end < 0 ? null : { rule: text.slice(lead, end).trimEnd(), length: end + 1 };
  }
  const found = /^\\([a-z]+)(?![a-zA-Z])(?:\([^)]*\))?(?:\[[^\]]*\])?/.exec(text.slice(lead));
  const groups = found && Object.hasOwn(RULES, found[1] ?? "") ? RULES[found[1] ?? ""] : undefined;
  if (!found || groups === undefined) return null;
  let end = lead + found[0].length;
  for (let count = 0; count < groups; count++) {
    const group = readGroup(text, end);
    if (!group) return null;
    end = group.end;
  }
  return { rule: text.slice(lead, end), length: end };
}

/** Which columns a line spans, counted from 0; null when the rule draws none. */
export function lineOf(rule: string): { from: number; to: number } | null {
  if (!LINE.test(rule)) return null;
  const part = PARTIAL.test(rule) && /\{\s*(\d+)\s*-\s*(\d+)\s*\}$/.exec(rule);
  return part ? { from: Number(part[1]) - 1, to: Number(part[2]) - 1 } : { from: 0, to: Infinity };
}

/** \cellcolor or \rowcolor at the start of a text: its arguments and where the rest begins. */
function readColor(text: string, command: string): { color: string; end: number } | null {
  if (!text.startsWith(command) || /[a-zA-Z]/.test(text[command.length] ?? "")) return null;
  const model = readOptional(text, command.length);
  const value = readGroup(text, model ? model.end : command.length);
  return value && { color: text.slice(command.length, value.end).trim(), end: value.end };
}

function readCell(source: string, from: number): Cell {
  const cell: Cell = { text: source, span: 1, from, to: from + source.length };
  const enter = (start: number, end: number) => {
    const inner = cell.text.slice(start, end);
    const lead = inner.length - inner.trimStart().length;
    cell.text = inner.trim();
    cell.from += start + lead;
    cell.to = cell.from + cell.text.length;
  };
  const column = /^\\multicolumn(?![a-zA-Z])/.exec(cell.text);
  const count = column && readGroup(cell.text, column[0].length);
  const spec = count && readGroup(cell.text, count.end);
  const content = spec && readGroup(cell.text, spec.end);
  if (count && spec && content && content.end === cell.text.length) {
    cell.span = Math.max(1, Number(count.content) || 1);
    cell.spec = spec.content;
    enter(content.start, content.end - 1);
  }
  const color = readColor(cell.text, "\\cellcolor");
  if (color) {
    cell.color = color.color;
    enter(color.end, cell.text.length);
  }
  if (!/^\\multirow(?![a-zA-Z])/.test(cell.text)) return cell;
  const position = readOptional(cell.text, 9);
  const rows = readGroup(cell.text, position ? position.end : 9);
  const struts = rows && readOptional(cell.text, rows.end);
  const width = rows && readGroup(cell.text, struts ? struts.end : rows.end);
  const shift = width && readOptional(cell.text, width.end);
  const body = width && readGroup(cell.text, shift ? shift.end : width.end);
  const number = Number(rows?.content);
  // With an old [bigstruts] argument it stays as it is.
  if (!width || !body || struts || body.end !== cell.text.length || !Number.isInteger(number) || Math.abs(number) < 2)
    return cell;
  cell.multi = {
    rows: number,
    position: position ? `[${position.content}]` : "",
    width: width.content,
    shift: shift ? `[${shift.content}]` : "",
  };
  enter(body.start, body.end - 1);
  return cell;
}

function readColumns(format: string): { columns: string[]; between: string[] } | null {
  const columns: string[] = [];
  const between = [""];
  let prefix = "";
  let text = format;
  for (let star = /\*\s*\{(\d+)\}\s*(?=\{)/.exec(text); star; star = /\*\s*\{(\d+)\}\s*(?=\{)/.exec(text)) {
    const group = readGroup(text, star.index + star[0].length);
    const times = Number(star[1]);
    if (!group || times > 50) return null;
    text = text.slice(0, star.index) + group.content.repeat(times) + text.slice(group.end);
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? "";
    if (/\s/.test(ch)) continue;
    const group = /[pmbwW@!><]/.test(ch) ? readGroup(text, i + 1) : null;
    let token = group ? text.slice(i, group.end) : ch;
    if (group) i = group.end - 1;
    if (/[wW]/.test(ch) && group) {
      const width = readGroup(text, i + 1);
      if (!width) return null;
      token += text.slice(i + 1, width.end);
      i = width.end - 1;
    }
    if (ch === "|" || ch === "@" || ch === "!") between[columns.length] += token;
    else if (ch === ">") prefix += token;
    else if (ch === "<") {
      if (!columns.length) return null;
      columns[columns.length - 1] += token;
    } else if (/[a-zA-Z]/.test(ch)) {
      columns.push(prefix + token);
      between.push("");
      prefix = "";
    } else return null;
  }
  return columns.length ? { columns, between } : null;
}

/** Reads a table that can be edited cell by cell; null when it holds more than that. */
export function parseTable(source: string): Table | null {
  const begin = /^\\begin\{([a-z]+\*?)\}/.exec(source);
  const env = begin?.[1] ?? "";
  const close = `\\end{${env}}`;
  if (!begin || !TABLE_ENVS.test(env) || !source.endsWith(close)) return null;
  let i = begin[0].length;
  const skip = () => {
    while (/\s/.test(source[i] ?? "")) i++;
  };
  const width = () => {
    const group = readGroup(source, i);
    if (group) i = group.end;
    skip();
  };
  skip();
  if (!/^(tabular|longtable)$/.test(env)) width();
  const position = readOptional(source, i);
  if (position) i = position.end;
  skip();
  const format = readGroup(source, i);
  if (!format) return null;
  const read = readColumns(format.content);
  if (!read) return null;
  const head = source.slice(0, i).trimEnd();
  const body = source.slice(format.end, source.length - close.length);
  // What a comment holds would be taken for cells, and these commands change how a table is read.
  if (/(^|[^\\])%[^\n]*[&\\{}]|\\(?:rowcolors?\*?\s*\[|tabularnewline|verb)(?![a-zA-Z])/.test(body)) return null;
  const rows: Row[] = [];
  let tail: string[] = [];
  let rules: string[] = [];
  const parts = splitTopLevel(body, rowSeparator);
  for (const [index, part] of parts.entries()) {
    let text = part.text;
    let offset = format.end + part.offset;
    for (let found = readRule(text); found; found = readRule(text)) {
      rules.push(found.rule);
      text = text.slice(found.length);
      offset += found.length;
    }
    const last = index === parts.length - 1;
    if (last && !text.trim()) {
      tail = rules;
      break;
    }
    const after = part.offset + part.text.length;
    const end = last ? "" : body.slice(after, after + rowSeparator(body, after));
    // The caption of a longtable is a row of its own that is no row of cells.
    if (/^\s*\\caption\*?\s*[[{]/.test(text) && !last) {
      rules.push(`${text.trim().replace(/\s*\n\s*/g, " ")} ${end}`);
      continue;
    }
    const lead = text.length - text.trimStart().length;
    const color = readColor(text.slice(lead), "\\rowcolor");
    if (color) {
      let stop = lead + color.end;
      for (let more = readOptional(text, stop); more; more = readOptional(text, stop)) stop = more.end;
      color.color = text.slice(lead + 9, stop).trim();
      text = text.slice(stop);
      offset += stop;
    }
    const cells = splitTopLevel(text, cellSeparator).map((cell) =>
      readCell(cell.text.trim(), offset + cell.offset + cell.text.length - cell.text.trimStart().length),
    );
    // A comment inside a cell would swallow what is written behind it.
    if (cells.some((cell) => /(^|[^\\])%/.test(cell.text))) return null;
    if (cells.reduce((sum, cell) => sum + cell.span, 0) > read.columns.length) return null;
    rows.push({ rules, cells, end, ...(color ? { color: color.color } : {}) });
    rules = [];
  }
  return rows.length ? { head, env, ...read, rows, tail } : null;
}

const empty = (): Cell => ({ text: "", span: 1, from: 0, to: 0 });

export function writeTable(table: Table, indent = ""): string {
  const inner = `${indent}  `;
  const format = table.between
    .map((between, index) => between + (table.columns[index] ?? ""))
    .join("");
  const rows = table.rows.map((row, index) => {
    const cells = row.cells.map((cell) => {
      const { multi } = cell;
      const inner = `${cell.color ? `\\cellcolor${cell.color}` : ""}${
        multi ? `\\multirow${multi.position}{${multi.rows}}{${multi.width}}${multi.shift}{${cell.text}}` : cell.text
      }`;
      return cell.spec !== undefined ? `\\multicolumn{${cell.span}}{${cell.spec}}{${inner}}` : inner;
    });
    const end = row.end || (index < table.rows.length - 1 || table.tail.length ? "\\\\" : "");
    return [...row.rules, `${row.color ? `\\rowcolor${row.color} ` : ""}${cells.join(" & ")}${end ? ` ${end}` : ""}`]
      .map((line) => `${inner}${line}`)
      .join("\n");
  });
  return [
    `${table.head}{${format}}`,
    ...rows,
    ...table.tail.map((rule) => `${inner}${rule}`),
    `${indent}\\end{${table.env}}`,
  ].join("\n");
}

/** The cell that covers a column, with the column it starts in; null right of a short row. */
export function cellAt(row: Row, column: number): { cell: Cell; index: number; start: number } | null {
  let start = 0;
  for (const [index, cell] of row.cells.entries()) {
    if (column < start + cell.span) return { cell, index, start };
    start += cell.span;
  }
  return null;
}

/** A place on screen: one cell, or several rows and columns that are merged into one. */
export type Area = { top: number; bottom: number; left: number; right: number; cell: Cell; row: number };
export type Box = { top: number; bottom: number; left: number; right: number };

/** For every row and column the area that covers it. The table has to be complete. */
export function areasOf(table: Table): Area[][] {
  const grid: Area[][] = table.rows.map((row, r) =>
    row.cells.flatMap((cell, index) => {
      const left = row.cells.slice(0, index).reduce((sum, item) => sum + item.span, 0);
      const area = { top: r, bottom: r, left, right: left + cell.span - 1, cell, row: r };
      return Array.from({ length: cell.span }, () => area);
    }),
  );
  /** Whether a row leaves these columns free for the merged cell. */
  const free = (r: number, area: Area) => {
    for (let column = area.left; column <= area.right; column++) {
      const other = grid[r]?.[column];
      if (!other || other.cell.text || other.cell.multi || other.top !== other.bottom) return false;
      if (other.left < area.left || other.right > area.right) return false;
    }
    return true;
  };
  for (const area of new Set(grid.flat())) {
    const rows = area.cell.multi?.rows ?? 1;
    if (rows === 1) continue;
    const step = Math.sign(rows);
    let end = area.row;
    while (Math.abs(end - area.row) < Math.abs(rows) - 1 && free(end + step, area)) end += step;
    area.top = Math.min(area.row, end);
    area.bottom = Math.max(area.row, end);
    for (let r = area.top; r <= area.bottom; r++)
      for (let column = area.left; column <= area.right; column++) (grid[r] ?? [])[column] = area;
  }
  return grid;
}

/** The smallest box around another one that cuts no merged cell. */
export function wholeBox(areas: Area[][], box: Box): Box {
  const whole = { ...box };
  for (let grown = true; grown; ) {
    grown = false;
    for (let r = whole.top; r <= whole.bottom; r++)
      for (let column = whole.left; column <= whole.right; column++) {
        const area = areas[r]?.[column];
        if (!area) continue;
        if (area.top >= whole.top && area.bottom <= whole.bottom && area.left >= whole.left && area.right <= whole.right)
          continue;
        whole.top = Math.min(whole.top, area.top);
        whole.bottom = Math.max(whole.bottom, area.bottom);
        whole.left = Math.min(whole.left, area.left);
        whole.right = Math.max(whole.right, area.right);
        grown = true;
      }
  }
  return whole;
}

/** The areas inside a box, each once. */
export const areasIn = (table: Table, box: Box): Area[] => [
  ...new Set(areasOf(table).slice(box.top, box.bottom + 1).flatMap((row) => row.slice(box.left, box.right + 1))),
];

/** A copy whose rows all reach the last column, so that every place on screen has a cell. */
export function complete(table: Table): Table {
  return {
    ...table,
    columns: [...table.columns],
    between: [...table.between],
    tail: [...table.tail],
    rows: table.rows.map((row) => {
      const cells = row.cells.map((cell) => ({ ...cell, ...(cell.multi ? { multi: { ...cell.multi } } : {}) }));
      for (let have = cells.reduce((sum, cell) => sum + cell.span, 0); have < table.columns.length; have++)
        cells.push(empty());
      return { ...row, rules: [...row.rules], cells };
    }),
  };
}

export function setCells(table: Table, row: number, column: number, grid: string[][]): Table {
  let next = complete(table);
  const width = Math.max(...grid.map((line) => line.length));
  while (next.rows.length < row + grid.length) next = insertRow(next, next.rows.length);
  while (next.columns.length < column + width) next = insertColumn(next, next.columns.length);
  const areas = areasOf(next);
  grid.forEach((line, r) =>
    line.forEach((text, c) => {
      const area = areas[row + r]?.[column + c];
      // Of a merged cell only the first place holds text.
      const first = area?.top === row + r && area.left === column + c;
      if (area && (first || (r === 0 && c === 0))) area.cell.text = text;
    }),
  );
  return next;
}

export function insertRow(table: Table, at: number): Table {
  const next = complete(table);
  const cells: Cell[] = [];
  // Inside merged rows the new one belongs to them as well.
  const above = areasOf(next)[at - 1] ?? [];
  for (let column = 0; column < next.columns.length; column++) {
    const area = above[column];
    if (!area || area.top >= at || area.bottom < at) {
      cells.push(empty());
      continue;
    }
    const { cell, left, right } = area;
    if (cell.multi && column === left) cell.multi.rows += Math.sign(cell.multi.rows);
    const { spec, color } = cell;
    if (spec !== undefined) {
      cells.push({ ...empty(), span: right - left + 1, spec, ...(color ? { color } : {}) });
      column = right;
    } else cells.push({ ...empty(), ...(color ? { color } : {}) });
  }
  const before = next.rows[at];
  // The line under a heading stays under the heading; a frame's line comes back above the new row.
  const rules: string[] = before && at > 0 && before.rules.every((rule) => rule === "\\hline") ? [...before.rules] : [];
  if (at === 0 && before) {
    rules.push(...before.rules);
    before.rules = before.rules.filter((rule) => rule === "\\hline");
  }
  const previous = next.rows[at - 1];
  if (previous && !previous.end) previous.end = "\\\\";
  next.rows.splice(at, 0, { rules, cells, end: "\\\\" });
  return next;
}

/** Puts a cell in place of those it covers in a row. */
function putCell(row: Row, area: { left: number; right: number }, ...cells: Cell[]): void {
  const first = cellAt(row, area.left);
  const last = cellAt(row, area.right);
  if (first && last) row.cells.splice(first.index, last.index - first.index + 1, ...cells);
}

export function deleteRows(table: Table, from: number, to: number): Table | null {
  const next = complete(table);
  if (to - from + 1 >= next.rows.length) return null;
  for (const area of new Set(areasOf(next).flat())) {
    const { cell, top, bottom, row } = area;
    if (!cell.multi || bottom < from || top > to) continue;
    const left = bottom - top + 1 - (Math.min(bottom, to) - Math.max(top, from) + 1);
    if (!left) continue;
    const upwards = cell.multi.rows < 0;
    const { multi, ...plain } = cell;
    const kept: Cell = left > 1 ? { ...plain, multi: { ...multi, rows: upwards ? -left : left } } : plain;
    // The text moves to a row that stays.
    const target = row < from || row > to ? row : upwards ? (bottom > to ? bottom : from - 1) : top < from ? top : to + 1;
    const line = next.rows[target];
    if (line) putCell(line, area, kept);
  }
  const removed = next.rows.splice(from, to - from + 1);
  // The table's upper line belongs to the table, not to its first row.
  const [first] = next.rows;
  const [gone] = removed;
  if (from === 0 && first && gone?.rules.length && !first.rules.includes(gone.rules[0] ?? ""))
    first.rules = [...gone.rules];
  else if (from === 0 && first && gone?.rules.includes("\\toprule")) first.rules = ["\\toprule"];
  else {
    // Comments and the marks of a longtable's head stay between the rows.
    const marks = removed.flatMap((row) => row.rules.filter(isMark));
    const after = next.rows[from];
    if (after) after.rules = [...marks, ...after.rules];
    else next.tail = [...marks, ...next.tail];
  }
  return next;
}

const withoutPartial = (table: Table): Table => {
  const keep = (rules: string[]) => rules.filter((rule) => !PARTIAL.test(rule));
  table.rows.forEach((row) => (row.rules = keep(row.rules)));
  table.tail = keep(table.tail);
  return table;
};

export function insertColumn(table: Table, at: number): Table {
  const next = withoutPartial(complete(table));
  const like = next.columns[Math.min(at, next.columns.length - 1)] ?? "l";
  const framed = next.between.every((between) => between === "|");
  next.columns.splice(at, 0, /^[lcrX]$/.test(like) ? like : "l");
  next.between.splice(Math.max(1, at), 0, framed ? "|" : "");
  for (const row of next.rows) {
    const found = cellAt(row, at);
    if (found && found.start < at) found.cell.span++;
    else row.cells.splice(found ? found.index : row.cells.length, 0, empty());
  }
  return next;
}

export function deleteColumns(table: Table, from: number, to: number): Table | null {
  const next = withoutPartial(complete(table));
  if (to - from + 1 >= next.columns.length) return null;
  next.columns.splice(from, to - from + 1);
  next.between.splice(from + 1, to - from + 1);
  for (const row of next.rows) {
    for (let column = to; column >= from; column--) {
      const found = cellAt(row, column);
      if (!found) continue;
      if (found.cell.span > 1) found.cell.span--;
      else row.cells.splice(found.index, 1);
    }
  }
  return next;
}

export type Align = "l" | "c" | "r";
/** The commands before a column's own letter, such as >{\bfseries}. */
const BEFORE = />\{(?:[^{}]|\{[^{}]*\})*\}/g;
const ALIGN = /\\(?:centering|raggedright|raggedleft)(?![a-zA-Z])\s*(?:\\arraybackslash(?![a-zA-Z])\s*)?/g;
/** Columns whose lines break: p{3cm}, m{…}, b{…}, X and tabulary's L, C, R and J. */
const WIDE = /^(?:[pmb]\{|[XLCRJ])/;

const letterOf = (format: string) => format.replace(BEFORE, "").replace(/[|<@!]\{(?:[^{}]|\{[^{}]*\})*\}|\|/g, "");
/** How a column or a merged cell is aligned; one with a width says so in front of it. */
export const alignOf = (format: string): Align => {
  if (/\\centering/.test(format)) return "c";
  if (/\\raggedleft/.test(format)) return "r";
  return (/^[lcrLCR]/.exec(letterOf(format))?.[0].toLowerCase() as Align | undefined) ?? "l";
};

/** The same column with another alignment; its width and its commands stay. */
function withAlign(format: string, align: Align): string {
  const before = (format.match(BEFORE) ?? []).map((part) => part.replace(ALIGN, "")).filter((part) => part !== ">{}");
  const rest = format.replace(BEFORE, "");
  const letter = letterOf(format);
  if (!WIDE.test(letter)) return before.join("") + rest.replace(/[lcrsS]|[wW]\{[^{}]*\}\{[^{}]*\}/, align);
  if (/^[LCRJ]/.test(letter)) return before.join("") + rest.replace(/[LCRJ]/, align.toUpperCase());
  const command = { l: "", c: ">{\\centering\\arraybackslash}", r: ">{\\raggedleft\\arraybackslash}" }[align];
  // Lines at the sides of a merged cell stay outside of the command.
  const side = /^\|*/.exec(rest)?.[0] ?? "";
  return side + before.join("") + command + rest.slice(side.length);
}

export function alignCells(table: Table, box: Box, align: Align): Table {
  const next = complete(table);
  const areas = areasIn(next, box);
  const [only] = areas;
  // A merged cell alone is aligned by itself, otherwise the whole columns are.
  const merged = areas.length === 1 && only && only.right > only.left;
  if (!merged)
    for (let column = box.left; column <= box.right; column++)
      next.columns[column] = withAlign(next.columns[column] ?? "l", align);
  for (const [r, row] of next.rows.entries()) {
    if (merged && (r < only.top || r > only.bottom)) continue;
    for (let column = box.left; column <= box.right; column++) {
      const found = cellAt(row, column);
      if (found?.start === column && found.cell.spec !== undefined)
        found.cell.spec = withAlign(found.cell.spec, align);
    }
  }
  return next;
}

/** Gives columns a width as a share of the text, whose lines then break; null lets the text decide. */
export function setWidth(table: Table, from: number, to: number, share: number | null): Table {
  const next = complete(table);
  for (let column = from; column <= to; column++) {
    const align = alignOf(next.columns[column] ?? "l");
    next.columns[column] = share ? withAlign(`p{${share}\\textwidth}`, align) : align;
  }
  return next;
}
/** The share of the text a column takes, when it has one. */
export const widthOf = (format: string): number | null =>
  Number(/^[pmb]\{\s*([\d.]+)\s*\\(?:text|line|column)width\s*\}/.exec(letterOf(format))?.[1]) || null;

export type Style = "textbf" | "textit";
const styled = (text: string, style: Style): string | null => {
  const group = text.startsWith(`\\${style}{`) ? readGroup(text, style.length + 1) : null;
  return group && group.end === text.length ? group.content : null;
};
/** Makes cells bold or italic, or plain again when all of them already are. */
export function styleCells(table: Table, box: Box, style: Style): Table {
  const next = complete(table);
  const cells = areasIn(next, box).flatMap(({ cell }) => (cell.text ? [cell] : []));
  const all = cells.every((cell) => styled(cell.text, style) !== null);
  for (const cell of cells) {
    const inner = styled(cell.text, style);
    cell.text = all ? (inner ?? cell.text) : inner === null ? `\\${style}{${cell.text}}` : cell.text;
  }
  return next;
}

/** The background of a cell as it is written behind \cellcolor. */
export const colorOf = (table: Table, area: Area): string | undefined =>
  area.cell.color ?? table.rows[area.row]?.color?.replace(/(\})\s*\[.*$/, "$1");

/**
 * A coloured row paints over what the row above it wrote across both. So in merged rows with a colour
 * the last one holds the text and reaches upwards, as the manual of multirow advises.
 */
function raise(table: Table): Table {
  for (const area of new Set(areasOf(table).flat())) {
    const { cell, top, bottom, left, right } = area;
    if (!cell.multi || cell.multi.rows < 0 || top === bottom) continue;
    const lines = table.rows.slice(top + 1, bottom + 1);
    if (!lines.some((row) => row.color || cellAt(row, left)?.cell.color)) continue;
    const last = table.rows[bottom];
    const first = table.rows[top];
    if (!last || !first) continue;
    const color = cellAt(last, left)?.cell.color;
    const { multi, color: own, ...plain } = cell;
    putCell(last, area, { ...plain, multi: { ...multi, rows: -(bottom - top + 1) }, ...(color ? { color } : {}) });
    putCell(first, area, blank(plain, right - left + 1, own));
  }
  return table;
}

/** An empty cell that takes the place and the format of another one. */
const blank = (like: { spec?: string }, span: number, color?: string): Cell => ({
  ...empty(),
  span,
  ...(like.spec !== undefined ? { spec: like.spec } : {}),
  ...(color ? { color } : {}),
});

/** Gives cells a background; null takes it away. */
export function colorCells(table: Table, box: Box, color: string | null): Table {
  const next = complete(table);
  for (const row of next.rows.slice(box.top, box.bottom + 1)) {
    if (row.color) {
      // From now on the cells of this row differ, so each has a colour of its own.
      const own = row.color.replace(/(\})\s*\[.*$/, "$1");
      for (const cell of row.cells) cell.color ??= own;
      delete row.color;
    }
    for (let column = box.left; column <= box.right; column++) {
      const cell = cellAt(row, column)?.cell;
      if (!cell) continue;
      if (color) cell.color = `{${color}}`;
      else delete cell.color;
    }
  }
  return raise(next);
}

export type Borders = "none" | "all" | "booktabs";
export function setBorders(table: Table, borders: Borders): Table {
  const next = complete(table);
  const line = borders === "all" ? ["\\hline"] : [];
  next.between = next.between.map(() => (borders === "all" ? "|" : ""));
  next.rows.forEach((row, index) => {
    const marks = row.rules.filter(isMark);
    const drawn = borders === "booktabs" ? (index === 0 ? ["\\toprule"] : index === 1 ? ["\\midrule"] : []) : [...line];
    // The repeated head and foot of a longtable have lines of their own around their marks.
    if (marks.some((rule) => /^\\end/.test(rule)))
      row.rules = row.rules.flatMap((rule) =>
        isMark(rule) ? [rule] : borders === "none" ? [] : borders === "all" ? ["\\hline"] : [rule.replace(/^\\hline$/, "\\midrule")],
      );
    else {
      // The caption stands above the first line, a comment too.
      row.rules = [...marks, ...drawn];
    }
    let column = 0;
    for (const cell of row.cells) {
      if (cell.spec !== undefined) {
        const align = alignOf(cell.spec);
        cell.spec = borders === "all" ? `${column ? "" : "|"}${align}|` : align;
      }
      column += cell.span;
    }
  });
  if (borders === "all") for (const area of new Set(areasOf(next).flat())) openRules(next, area);
  next.tail = [...next.tail.filter(isMark), ...(borders === "booktabs" ? ["\\bottomrule"] : line)];
  const last = next.rows.at(-1);
  if (last && next.tail.length && !last.end) last.end = "\\\\";
  return next;
}

/** Lines between merged rows stop where the merged cell begins and go on behind it. */
function openRules(table: Table, box: Box): void {
  const end = table.columns.length;
  for (const row of table.rows.slice(box.top + 1, box.bottom + 1))
    row.rules = row.rules.flatMap((rule) => {
      const line = lineOf(rule);
      if (!line || line.from > box.right || line.to < box.left) return [rule];
      const name = /^\\(?:hline|cline)/.test(rule) ? "\\cline" : "\\cmidrule";
      const pieces = [
        [line.from, box.left - 1],
        [box.right + 1, Math.min(line.to, end - 1)],
      ];
      return pieces.flatMap(([from = 0, to = 0]) => (from <= to ? [`${name}{${from + 1}-${to + 1}}`] : []));
    });
}

/** Lines that were interrupted for a merged cell and now have nothing left to go around. */
function closeRules(table: Table, box: Box): void {
  for (const row of table.rows.slice(box.top + 1, box.bottom + 1)) {
    const lines = row.rules.flatMap((rule) => (/^\\cline/.test(rule) ? [lineOf(rule)] : []));
    if (!lines.length) continue;
    const covered = table.columns.every(
      (_, column) =>
        (column >= box.left && column <= box.right) || lines.some((line) => line && column >= line.from && column <= line.to),
    );
    if (covered) row.rules = [...row.rules.filter((rule) => !/^\\cline/.test(rule)), "\\hline"];
  }
}

/** Makes one cell of a box; the texts of all its cells come together in it. */
export function mergeCells(table: Table, box: Box): Table {
  const next = complete(table);
  const cells = areasIn(next, box).map((area) => area.cell);
  if (cells.length < 2) return next;
  const framed = next.between.every((between) => between === "|");
  const span = box.right - box.left + 1;
  const rows = box.bottom - box.top + 1;
  const spec = framed ? `${box.left ? "" : "|"}c|` : "c";
  const color = cells.find((cell) => cell.color)?.color;
  for (let r = box.top; r <= box.bottom; r++) {
    const row = next.rows[r];
    if (!row) continue;
    const cell = blank(span > 1 ? { spec } : {}, span, color);
    if (r === box.top) {
      cell.text = cells
        .map((item) => item.text)
        .filter(Boolean)
        .join(" ");
      if (rows > 1) cell.multi = { rows, position: "", width: "*", shift: "" };
    }
    putCell(row, box, cell);
  }
  openRules(next, box);
  return raise(next);
}

export function splitCell(table: Table, row: number, column: number): Table {
  const next = complete(table);
  const area = areasOf(next)[row]?.[column];
  if (!area) return next;
  const { cell, top, bottom, left, right } = area;
  for (let r = top; r <= bottom; r++) {
    const line = next.rows[r];
    const color = line && cellAt(line, left)?.cell.color;
    if (!line) continue;
    const cells = Array.from({ length: right - left + 1 }, () => blank({}, 1, color));
    if (r === top && cells[0]) cells[0].text = cell.text;
    putCell(line, area, ...cells);
  }
  closeRules(next, area);
  return next;
}
