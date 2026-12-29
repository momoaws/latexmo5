import { useEffect, useRef, type RefObject } from "react";
import { readingHeight, type LinkedPlace } from "@/services/place-link";
import type { SourcePart, SyncArea } from "@/services/synctex";

/** A place on the typeset page, in PDF points; `line` is the height that belongs to the caret. */
export type PagePlace = Pick<LinkedPlace, "at" | "kind"> & { area: SyncArea; line: number };
/** What is being read: `y` in PDF points from the top of the page. */
export type PageRead = { page: number; y: number; at: number };
/** A place on the screen, in the browser's coordinates. */
type Spot = { top: number; bottom: number; left: number; right: number; line: number };

/**
 * Tells what somebody reads while they scroll `box` themselves, by wheel, finger, scrollbar or key.
 * `mine` says that a button scrolls for them, `theirs` that the other side does.
 */
export function useReader(
  box: RefObject<HTMLElement | null>,
  /** False while nothing is there to be scrolled. */
  ready: boolean,
  onRead: (y: number, at: number) => void,
) {
  const own = useRef(false);
  const read = useRef(onRead);
  read.current = onRead;
  useEffect(() => {
    const el = box.current;
    if (!el || !ready) return;
    let frame = 0;
    const tell = () => {
      frame = 0;
      if (!own.current || !el.clientHeight) return;
      const height = readingHeight(el.scrollTop, el.scrollHeight - el.clientHeight, el.clientHeight);
      read.current(el.getBoundingClientRect().top + height, height / el.clientHeight);
    };
    const scrolled = () => {
      if (own.current) frame ||= requestAnimationFrame(tell);
    };
    const touched = () => {
      own.current = true;
    };
    const inputs = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
    el.addEventListener("scroll", scrolled, { passive: true });
    for (const name of inputs) el.addEventListener(name, touched, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", scrolled);
      for (const name of inputs) el.removeEventListener(name, touched);
    };
  }, [box, ready]);
  return useRef({
    mine: () => {
      own.current = true;
    },
    theirs: () => {
      own.current = false;
    },
  }).current;
}

/** Brings a spot to the height it has on the other side, and puts the mark beside it. */
export function showSpot(
  box: HTMLElement,
  mark: HTMLElement | null,
  spot: Spot,
  { at, kind }: Pick<LinkedPlace, "at" | "kind">,
) {
  const frame = box.getBoundingClientRect();
  const line = spot.line - frame.top;
  if (mark) {
    mark.hidden = false;
    mark.style.left = `${spot.left - frame.left + box.scrollLeft - 9}px`;
    mark.style.top = `${spot.top - frame.top + box.scrollTop}px`;
    mark.style.width = `${spot.right - spot.left + 14}px`;
    mark.style.height = `${spot.bottom - spot.top}px`;
  }
  const height = box.clientHeight;
  // Somebody who writes would be disturbed by a page that moves with every line.
  if (kind === "caret" && line > height * 0.12 && line < height * 0.8) return;
  const way = line - at * height;
  if (Math.abs(way) < 1) return;
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const behavior = kind === "caret" && !calm && Math.abs(way) < 3 * height ? "smooth" : "instant";
  box.scrollTo({ top: box.scrollTop + way, behavior });
}

/** Shows a place on the sheets of `PdfPages`; false while its sheet is not there. */
export function showOnSheets(
  box: HTMLElement,
  mark: HTMLElement | null,
  place: PagePlace,
  scale: number,
): boolean {
  const sheet = box.querySelectorAll<HTMLElement>(".pdf-page")[place.area.page - 1];
  if (!sheet) return false;
  const { top, left } = sheet.getBoundingClientRect();
  const { x, y, width, height } = place.area;
  showSpot(
    box,
    mark,
    {
      top: top + y * scale,
      bottom: top + (y + height) * scale,
      left: left + x * scale,
      right: left + (x + width) * scale,
      line: top + place.line * scale,
    },
    place,
  );
  return true;
}

/** The sheet at this height of the screen, or the next one below it. */
export function readSheets(box: HTMLElement, y: number, at: number, scale: number): PageRead | null {
  const sheets = [...box.querySelectorAll<HTMLElement>(".pdf-page")];
  // Asked on every step of the wheel, so the sheets are halved instead of measured one by one.
  let low = 0;
  let high = sheets.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sheets[middle]!.getBoundingClientRect().bottom < y) low = middle + 1;
    else high = middle;
  }
  const sheet = sheets[low];
  if (!sheet) return null;
  return { page: low + 1, y: Math.max(0, (y - sheet.getBoundingClientRect().top) / scale), at };
}

type Files = Record<string, string>;
export type DraftBlock = { element: HTMLElement; file: string; line: number };

export const draftBlocks = (paper: HTMLElement): DraftBlock[] =>
  [...paper.querySelectorAll<HTMLElement>("[data-line][data-file]")].map((element) => ({
    element,
    file: element.dataset["file"] ?? "",
    line: Number(element.dataset["line"]),
  }));

let measured: { text: string; starts: number[] } = { text: "", starts: [0] };
/** Where each line of a text begins. */
function startsOf(text: string): number[] {
  if (measured.text === text) return measured.starts;
  const starts = [0];
  for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) starts.push(at + 1);
  measured = { text, starts };
  return starts;
}

/** The characters a block was made from: up to the next block, without the empty lines between. */
function sourceOf(text: string, line: number, next: number | undefined): [number, number] {
  const starts = startsOf(text);
  const from = starts[line - 1] ?? text.length;
  const to = (next !== undefined && starts[next - 1]) || text.length;
  return [from, from + Math.max(1, text.slice(from, to).trimEnd().length)];
}

/** The part of the page a block takes up, without the blocks that follow inside it. */
function heightOf(block: DraftBlock, next: DraftBlock | undefined): Omit<Spot, "line"> {
  const { top, bottom, left, right } = block.element.getBoundingClientRect();
  const below = next?.element.getBoundingClientRect().top;
  return { top, bottom: below !== undefined && below > top ? Math.min(bottom, below) : bottom, left, right };
}

/** Source → draft: the block written at this place and the height inside it. */
export function spotInDraft(blocks: DraftBlock[], files: Files, place: SourcePart): Spot | null {
  let block: DraftBlock | undefined;
  let first: DraftBlock | undefined;
  for (const item of blocks) {
    if (item.file !== place.file) continue;
    if (!first || item.line < first.line) first = item;
    // Of several made from one line the innermost comes last.
    if (item.line <= place.line && (!block || item.line >= block.line)) block = item;
  }
  if (!first) return null;
  const found = block ?? first;
  let next: DraftBlock | undefined;
  for (const item of blocks)
    if (item.file === place.file && item.line > found.line && (!next || item.line < next.line)) next = item;
  const { top, bottom, left, right } = heightOf(found, next);
  const text = files[place.file] ?? "";
  const starts = startsOf(text);
  const begin = starts[place.line - 1] ?? text.length;
  const at = begin + place.part * Math.max(0, (starts[place.line] ?? text.length + 1) - 1 - begin);
  const [from, to] = sourceOf(text, found.line, next?.line);
  const share = Math.max(0, Math.min(1, (at - from) / (to - from)));
  return { top, bottom, left, right, line: top + share * (bottom - top) };
}

/** Draft → source: the place that stands at this height of the screen. */
export function placeInDraft(blocks: DraftBlock[], files: Files, y: number): SourcePart | null {
  if (!blocks.length) return null;
  let low = 0;
  let high = blocks.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (blocks[middle]!.element.getBoundingClientRect().top <= y) low = middle;
    else high = middle - 1;
  }
  const block = blocks[low]!;
  const next = blocks.find((item, index) => index > low && item.file === block.file && item.line > block.line);
  const { top, bottom } = heightOf(block, next);
  const text = files[block.file] ?? "";
  const [from, to] = sourceOf(text, block.line, next?.line);
  const share = Math.max(0, Math.min(1, (y - top) / Math.max(1, bottom - top)));
  const at = from + share * (to - from);
  const starts = startsOf(text);
  let line = block.line;
  while (line < starts.length && starts[line]! <= at) line++;
  const begin = starts[line - 1] ?? 0;
  const length = (starts[line] ?? text.length + 1) - 1 - begin;
  return { file: block.file, line, part: length > 0 ? Math.min(1, (at - begin) / length) : 0 };
}
