import { MAIN_JOB } from "./latex-log";

/** Where TeX put a piece of text: PDF points (1/72 inch), measured from the top left of the page. */
export type SyncPoint = { page: number; x: number; y: number };
export type SyncArea = { page: number; x: number; y: number; width: number; height: number };
/** `text` marks the end of a run of characters or a formula, not a gap between words. */
type Spot = { tag: number; line: number; x: number; text: boolean };
type Box = Spot & {
  page: number;
  top: number;
  bottom: number;
  right: number;
  spots: Spot[];
  /** Index of the typeset line this box is a part of, such as a formula inside a sentence. */
  outer?: number;
  /** Running head or page number: TeX notes the line where the page happened to end. */
  margin?: boolean;
};
export type SyncMap = { files: Map<number, string>; boxes: Box[] };

/** TeX's scaled points per PDF point. */
const SP = 65781.76;
/** Runs that go through a DVI file (XeLaTeX) measure from one inch inside the page. */
const DVI_ORIGIN = 72;
/** A click this far (in points) from any text still counts as meant for it. */
const REACH = 24;

/** `/tmp/job/./chapters/a.tex` → the project's own file name, or undefined for packages. */
function projectFile(path: string, names: string[], main: string): string | undefined {
  const clean = path
    .replace(/\\/g, "/")
    .replace(/\/\.\//g, "/")
    .replace(/^\.\//, "");
  if (clean.split("/").pop() === `${MAIN_JOB}.tex`) return main;
  return names
    .filter((name) => clean === name || clean.endsWith(`/${name}`))
    .sort((a, b) => b.length - a.length)[0];
}

/** A vertical box while its page is read: `from` and `to` are the boxes inside it. */
type Column = { tag: number; line: number; height: number; from: number; to: number; inside: Column[] };

/** Marks everything outside the text area of a page, the innermost box that is nearly as high. */
function markMargins(sheet: Column | null, boxes: Box[], from: number) {
  if (!sheet) return;
  let body = sheet;
  for (;;) {
    const high = body.inside.filter(
      (column) =>
        column.height > body.height * 0.6 && column.tag === sheet.tag && column.line === sheet.line,
    );
    if (high.length !== 1 || !high[0]) break;
    body = high[0];
  }
  for (let index = from; index < boxes.length; index++)
    if (index < body.from || index >= body.to) boxes[index]!.margin = true;
}

/** Reads the SyncTeX record of one run; only lines of the project's own files are kept. */
export function parseSyncTex(text: string, names: string[], main: string): SyncMap {
  const files = new Map<number, string>();
  const boxes: Box[] = [];
  const open: Array<Box | null> = [];
  const columns: Column[] = [];
  let sheet: Column | null = null;
  let pageStart = 0;
  let page = 0;
  let unit = 1;
  let origin = 0;
  let lastY = 0;
  for (const row of text.split("\n")) {
    const kind = row[0];
    if (kind === "I" && row.startsWith("Input:")) {
      const [, tag, path] = /^Input:(\d+):(.*)$/.exec(row) ?? [];
      // The first input is always the main file, whatever the service called it.
      const file = tag === "1" ? main : projectFile(path ?? "", names, main);
      if (tag && file) files.set(Number(tag), file);
    } else if (row.startsWith("Magnification:")) unit *= Number(row.slice(14)) / 1000 || 1;
    else if (row.startsWith("Output:")) origin = row.trim() === "Output:pdf" ? 0 : DVI_ORIGIN;
    else if (row.startsWith("Unit:")) unit *= Number(row.slice(5)) || 1;
    else if (kind === "{") {
      page = Number(row.slice(1));
      open.length = 0;
      columns.length = 0;
      sheet = null;
      pageStart = boxes.length;
    } else if (kind === "}") {
      if (page) markMargins(sheet, boxes, pageStart);
      page = 0;
    } else if (kind === "]" || kind === ")") {
      open.pop();
      const column = kind === "]" ? columns.pop() : undefined;
      if (column) column.to = boxes.length;
    }
    else if (page && kind && "[(hvxkg$r".includes(kind)) {
      const m = /^.(\d+),(\d+)(?:,-?\d+)?:(-?\d+),(=|-?\d+)(?::(-?\d+)(?:,(-?\d+),(-?\d+))?)?/.exec(
        row,
      );
      if (!m) {
        if (kind === "[" || kind === "(") open.push(null);
        if (kind === "[")
          columns.push({ tag: 0, line: 0, height: 0, from: boxes.length, to: Infinity, inside: [] });
        continue;
      }
      const y = m[4] === "=" ? lastY : Number(m[4]);
      lastY = y;
      const spot = {
        tag: Number(m[1]),
        line: Number(m[2]),
        x: origin + (Number(m[3]) * unit) / SP,
        text: kind === "x" || kind === "$",
      };
      if (kind === "[") {
        open.push(null);
        const { tag, line } = spot;
        const height = Number(m[6] ?? 0) + Number(m[7] ?? 0);
        const column = { tag, line, height, from: boxes.length, to: Infinity, inside: [] };
        columns[columns.length - 1]?.inside.push(column);
        columns.push(column);
        sheet ??= column;
      } else if (kind === "(") {
        const around = open[open.length - 1];
        const box: Box = {
          ...spot,
          ...(around ? { outer: around.outer ?? boxes.lastIndexOf(around) } : {}),
          page,
          right: spot.x + (Number(m[5] ?? 0) * unit) / SP,
          top: origin + ((y - Number(m[6] ?? 0)) * unit) / SP,
          bottom: origin + ((y + Number(m[7] ?? 0)) * unit) / SP,
          spots: [],
        };
        boxes.push(box);
        open.push(box);
      } else open[open.length - 1]?.spots.push(spot);
    }
  }
  return { files, boxes };
}

/** PDF → source: the line that produced the text at (or right next to) this point. */
export function sourceAt(map: SyncMap, at: SyncPoint): { file: string; line: number } | null {
  let best: Box | null = null;
  let bestRank = Infinity;
  for (const box of map.boxes) {
    if (box.page !== at.page) continue;
    if (!map.files.has(box.tag) && !box.spots.some((spot) => map.files.has(spot.tag))) continue;
    const dx = Math.max(box.x - at.x, at.x - box.right, 0);
    const dy = Math.max(box.top - at.y, at.y - box.bottom, 0);
    if (dy > REACH) continue;
    // Being inside beats being near; among boxes around the point the smallest is the most exact.
    const inside = dx === 0 && dy === 0;
    const area = (box.right - box.x) * (box.bottom - box.top);
    const rank = inside ? area / 1e9 : 1 + dy * 1000 + dx;
    if (rank < bestRank) {
      best = box;
      bestRank = rank;
    }
  }
  if (!best) return null;
  const own = best.spots.filter((spot) => map.files.has(spot.tag));
  const text = own.filter((spot) => spot.text);
  // Text is recorded where it ends, so the clicked word is the first one ending further right.
  const hit = text.length
    ? (text.find((spot) => spot.x >= at.x) ?? text[text.length - 1])
    : own.reduce<Spot | undefined>(
        (near, spot) => (near && Math.abs(near.x - at.x) <= Math.abs(spot.x - at.x) ? near : spot),
        undefined,
      );
  const found = hit ?? best;
  const file = map.files.get(found.tag);
  // After a word break TeX notes the paragraph's last line; lines only grow from left to right,
  // so a smaller number further right is the true one.
  const later = text.filter((spot) => spot.tag === found.tag && spot.x >= found.x);
  const line = Math.min(found.line, ...later.map((spot) => spot.line));
  return file ? { file, line } : null;
}

/** Source → PDF: the first typeset line that contains text from this line (or the closest one). */
export function areaOf(map: SyncMap, file: string, line: number): SyncArea | null {
  let best: Box | null = null;
  let distance = Infinity;
  for (const box of map.boxes) {
    if (box.bottom - box.top <= 0 || box.margin) continue;
    for (const spot of box.spots.length ? box.spots : [box]) {
      if (map.files.get(spot.tag) !== file) continue;
      const away = Math.abs(spot.line - line);
      if (away < distance) {
        best = box;
        distance = away;
      }
    }
  }
  if (!best) return null;
  return {
    page: best.page,
    x: best.x,
    y: best.top,
    width: best.right - best.x,
    height: best.bottom - best.top,
  };
}

/** One typeset line, as far as it comes from one line of the source. */
type Row = SyncArea & {
  file: string;
  line: number;
  /** Lines of one paragraph share it; a footnote written in the same source line has another. */
  paragraph: string;
  index: number;
  count: number;
};
type Rows = { pages: Map<number, Row[]>; files: Map<string, { lines: number[]; rows: Map<number, Row[]> }> };
const known = new WeakMap<SyncMap, Rows>();

/** The record sorted for following a reader: asked for on every step of the wheel. */
function rowsOf(map: SyncMap): Rows {
  const before = known.get(map);
  if (before) return before;
  const parts = new Map<number, Spot[]>();
  map.boxes.forEach((box, index) => {
    if (box.outer === undefined || box.margin) return;
    const list = parts.get(box.outer) ?? [];
    for (const spot of box.spots) if (spot.text) list.push(spot);
    parts.set(box.outer, list);
    parts.delete(index);
  });
  const rows: Array<Omit<Row, "index" | "count">> = [];
  // From the end, because TeX notes the last line of a paragraph after each word break and lines
  // only grow within a paragraph: whatever stands further on limits it (see `sourceAt`).
  let paragraph = "";
  let limit = Infinity;
  for (let index = map.boxes.length - 1; index >= 0; index--) {
    const box = map.boxes[index]!;
    if (box.outer !== undefined || box.margin || box.bottom <= box.top) continue;
    const mine = (spot: Spot) => map.files.has(spot.tag);
    const own = box.spots.filter((spot) => spot.text && mine(spot));
    const text = own.length ? own : (parts.get(index) ?? []).filter(mine);
    const area = {
      page: box.page,
      x: box.x,
      y: box.top,
      width: box.right - box.x,
      height: box.bottom - box.top,
    };
    const tag = text[0]?.tag;
    const name = `${tag}:${box.tag}:${box.line}`;
    if (tag === undefined) {
      // A picture has no text, but people look at it too.
      const file = map.files.get(box.tag);
      if (file && area.height > REACH && box.spots.some(mine)) rows.push({ ...area, file, line: box.line, paragraph: name });
      continue;
    }
    if (name !== paragraph) limit = Infinity;
    paragraph = name;
    const lines = new Set<number>();
    for (const spot of [...text].reverse()) {
      if (spot.tag !== tag) continue;
      limit = Math.min(limit, spot.line);
      lines.add(limit);
    }
    for (const line of lines) rows.push({ ...area, file: map.files.get(tag)!, line, paragraph: name });
  }
  const result: Rows = { pages: new Map(), files: new Map() };
  for (const row of rows.reverse()) {
    const file = result.files.get(row.file) ?? { lines: [], rows: new Map<number, Row[]>() };
    result.files.set(row.file, file);
    const same = file.rows.get(row.line) ?? [];
    file.rows.set(row.line, same);
    const full = { ...row, index: 0, count: 1 };
    same.push(full);
    const page = result.pages.get(row.page) ?? [];
    result.pages.set(row.page, page);
    page.push(full);
  }
  for (const file of result.files.values()) {
    file.lines = [...file.rows.keys()].sort((a, b) => a - b);
    for (const [line, same] of file.rows) {
      const paragraphs = new Map<string, Row[]>();
      for (const row of same) paragraphs.set(row.paragraph, [...(paragraphs.get(row.paragraph) ?? []), row]);
      let longest: Row[] = [];
      for (const part of paragraphs.values()) {
        part.forEach((row, index) => Object.assign(row, { index, count: part.length }));
        if (part.length > longest.length) longest = part;
      }
      // Whoever writes a sentence wants to see it and not its footnote on the next page.
      file.rows.set(line, longest);
    }
  }
  known.set(map, result);
  return result;
}

/** A place in the source: `part` is how far into the line, from 0 to 1. */
export type SourcePart = { file: string; line: number; part: number };

/** Source → PDF for following: the typeset line, and with `at` the height that belongs to `part`. */
export function followSource(map: SyncMap, place: SourcePart): (SyncArea & { at: number }) | null {
  const file = rowsOf(map).files.get(place.file);
  if (!file?.lines.length) return null;
  // An empty line or a command that prints nothing belongs to the end of what stands before it.
  const line = file.lines.filter((item) => item <= place.line).pop();
  const rows = file.rows.get(line ?? file.lines[0]!)!;
  const part = line === undefined ? 0 : line < place.line ? 1 : Math.max(0, Math.min(1, place.part));
  const index = Math.min(rows.length - 1, Math.floor(part * rows.length));
  const { page, x, y, width, height } = rows[index]!;
  return { page, x, y, width, height, at: y + height * (part * rows.length - index) };
}

/** PDF → source for following: what stands at this height of a page; null where nothing of the project does. */
export function followPage(map: SyncMap, page: number, y: number): SourcePart | null {
  let best: Row | null = null;
  let distance = Infinity;
  for (const row of rowsOf(map).pages.get(page) ?? []) {
    const away = Math.max(row.y - y, y - row.y - row.height, 0);
    if (away < distance) {
      best = row;
      distance = away;
    }
  }
  if (!best) return null;
  const inside = Math.max(0, Math.min(1, (y - best.y) / best.height));
  return { file: best.file, line: best.line, part: (best.index + inside) / best.count };
}
