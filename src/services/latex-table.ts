import { cellSeparator, readGroup, readOptional, rowSeparator, splitTopLevel } from "./compiler";

/** One cell; `from` and `to` are its text's place in the source the table was read from. */
export type Cell = { text: string; span: number; spec?: string; from: number; to: number };
export type Row = {
  /** Lines above the row, such as \hline or \midrule. */
  rules: string[];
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

export const TABLE_ENVS = /^(tabular|tabular\*|tabularx)$/;
const RULE =
  /^\s*(\\(?:toprule|midrule|bottomrule|hline|cline|cmidrule|addlinespace)(?![a-zA-Z])(?:\([^)]*\))?(?:\[[^\]]*\])?(?:\{[^}]*\})?)/;
const PARTIAL = /^\\(?:cline|cmidrule)/;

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
  if (env !== "tabular") width();
  const position = readOptional(source, i);
  if (position) i = position.end;
  skip();
  const format = readGroup(source, i);
  if (!format) return null;
  const read = readColumns(format.content);
  if (!read) return null;
  const head = source.slice(0, i).trimEnd();
  const body = source.slice(format.end, source.length - close.length);
  // A comment or a table inside a cell would not survive being written anew.
  if (/(^|[^\\])%|\\begin\{|\\(?:endhead|endfoot|noalign|rowcolors?|tabularnewline)(?![a-zA-Z])/.test(body))
    return null;
  const rows: Row[] = [];
  let tail: string[] = [];
  const parts = splitTopLevel(body, rowSeparator);
  for (const [index, part] of parts.entries()) {
    const rules: string[] = [];
    let text = part.text;
    let offset = format.end + part.offset;
    for (let rule = RULE.exec(text); rule; rule = RULE.exec(text)) {
      rules.push(rule[1] ?? "");
      text = text.slice(rule[0].length);
      offset += rule[0].length;
    }
    const last = index === parts.length - 1;
    if (last && !text.trim()) {
      tail = rules;
      break;
    }
    const after = part.offset + part.text.length;
    const cells = splitTopLevel(text, cellSeparator).map((cell): Cell => {
      const lead = cell.text.length - cell.text.trimStart().length;
      const from = offset + cell.offset + lead;
      const value = cell.text.trim();
      const multi = /^\\multicolumn\s*/.exec(value);
      const count = multi && readGroup(value, multi[0].length);
      const spec = count && readGroup(value, count.end);
      const content = spec && readGroup(value, spec.end);
      if (count && spec && content && content.end === value.length)
        return {
          text: content.content,
          span: Math.max(1, Number(count.content) || 1),
          spec: spec.content,
          from: from + content.start,
          to: from + content.end - 1,
        };
      return { text: value, span: 1, from, to: from + value.length };
    });
    if (cells.reduce((sum, cell) => sum + cell.span, 0) > read.columns.length) return null;
    rows.push({
      rules,
      cells,
      end: last ? "" : body.slice(after, after + rowSeparator(body, after)),
    });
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
    const cells = row.cells.map((cell) =>
      cell.spec !== undefined ? `\\multicolumn{${cell.span}}{${cell.spec}}{${cell.text}}` : cell.text,
    );
    const end = row.end || (index < table.rows.length - 1 || table.tail.length ? "\\\\" : "");
    return [...row.rules, `${cells.join(" & ")}${end ? ` ${end}` : ""}`]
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

/** A copy whose rows all reach the last column, so that every place on screen has a cell. */
function complete(table: Table): Table {
  return {
    ...table,
    columns: [...table.columns],
    between: [...table.between],
    tail: [...table.tail],
    rows: table.rows.map((row) => {
      const cells = row.cells.map((cell) => ({ ...cell }));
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
  grid.forEach((line, r) =>
    line.forEach((text, c) => {
      const target = next.rows[row + r];
      const found = target && cellAt(target, column + c);
      if (found) found.cell.text = text;
    }),
  );
  return next;
}

export function insertRow(table: Table, at: number): Table {
  const next = complete(table);
  const cells = next.columns.map(empty);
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

export function deleteRows(table: Table, from: number, to: number): Table | null {
  const next = complete(table);
  const removed = next.rows.splice(from, to - from + 1);
  if (!next.rows.length) return null;
  // The table's upper line belongs to the table, not to its first row.
  const [first] = next.rows;
  if (from === 0 && first && removed[0]?.rules.length && !first.rules.includes(removed[0].rules[0] ?? ""))
    first.rules = [...removed[0].rules];
  else if (from === 0 && first && removed[0]?.rules.includes("\\toprule")) first.rules = ["\\toprule"];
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
/** How a column or a merged cell is aligned; formats with a width count as left. */
export const alignOf = (format: string): Align => {
  const bare = format.replace(/[><@!]\{(?:[^{}]|\{[^{}]*\})*\}/g, "");
  return (/[lcr]/.exec(bare.replace(/\{[^{}]*\}/g, ""))?.[0] as Align | undefined) ?? "l";
};

export function alignColumns(table: Table, from: number, to: number, align: Align): Table {
  const next = complete(table);
  for (let column = from; column <= to; column++) next.columns[column] = align;
  for (const row of next.rows)
    for (let column = from; column <= to; column++) {
      const cell = cellAt(row, column)?.cell;
      if (cell?.spec !== undefined) cell.spec = cell.spec.replace(/[lcr]|[pmb]\{[^{}]*\}/, align);
    }
  return next;
}

export type Borders = "none" | "all" | "booktabs";
export function setBorders(table: Table, borders: Borders): Table {
  const next = complete(table);
  const line = borders === "all" ? ["\\hline"] : [];
  next.between = next.between.map(() => (borders === "all" ? "|" : ""));
  next.rows.forEach((row, index) => {
    row.rules =
      borders === "booktabs" ? (index === 0 ? ["\\toprule"] : index === 1 ? ["\\midrule"] : []) : [...line];
    let column = 0;
    for (const cell of row.cells) {
      if (cell.spec !== undefined) {
        const align = alignOf(cell.spec);
        cell.spec = borders === "all" ? `${column ? "" : "|"}${align}|` : align;
      }
      column += cell.span;
    }
  });
  next.tail = borders === "booktabs" ? ["\\bottomrule"] : [...line];
  const last = next.rows.at(-1);
  if (last && next.tail.length && !last.end) last.end = "\\\\";
  return next;
}

export function mergeCells(table: Table, row: number, from: number, to: number): Table {
  const next = complete(table);
  const line = next.rows[row];
  const first = line && cellAt(line, from);
  const last = line && cellAt(line, to);
  if (!line || !first || !last || first.index === last.index) return next;
  const cells = line.cells.slice(first.index, last.index + 1);
  const framed = next.between.every((between) => between === "|");
  line.cells.splice(first.index, cells.length, {
    ...empty(),
    text: cells.map((cell) => cell.text).filter(Boolean).join(" "),
    span: cells.reduce((sum, cell) => sum + cell.span, 0),
    spec: framed ? `${first.start ? "" : "|"}c|` : "c",
  });
  return next;
}

export function splitCell(table: Table, row: number, column: number): Table {
  const next = complete(table);
  const line = next.rows[row];
  const found = line && cellAt(line, column);
  if (!line || !found || found.cell.spec === undefined) return next;
  line.cells.splice(
    found.index,
    1,
    { ...empty(), text: found.cell.text },
    ...Array.from({ length: found.cell.span - 1 }, empty),
  );
  return next;
}
