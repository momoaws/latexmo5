import { MAIN_JOB } from "./latex-log";

/** Where TeX put a piece of text: PDF points (1/72 inch), measured from the top left of the page. */
export type SyncPoint = { page: number; x: number; y: number };
export type SyncArea = { page: number; x: number; y: number; width: number; height: number };
/** `text` marks the end of a run of characters or a formula, not a gap between words. */
type Spot = { tag: number; line: number; x: number; text: boolean };
type Box = Spot & { page: number; top: number; bottom: number; right: number; spots: Spot[] };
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

/** Reads the SyncTeX record of one run; only lines of the project's own files are kept. */
export function parseSyncTex(text: string, names: string[], main: string): SyncMap {
  const files = new Map<number, string>();
  const boxes: Box[] = [];
  const open: Array<Box | null> = [];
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
    } else if (kind === "}") page = 0;
    else if (kind === "]" || kind === ")") open.pop();
    else if (page && kind && "[(hvxkg$r".includes(kind)) {
      const m = /^.(\d+),(\d+)(?:,-?\d+)?:(-?\d+),(=|-?\d+)(?::(-?\d+)(?:,(-?\d+),(-?\d+))?)?/.exec(
        row,
      );
      if (!m) {
        if (kind === "[" || kind === "(") open.push(null);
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
      if (kind === "[") open.push(null);
      else if (kind === "(") {
        const box: Box = {
          ...spot,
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
    if (box.bottom - box.top <= 0) continue;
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
