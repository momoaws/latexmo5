import { locateComment } from "./comments";
import type { SourcePart } from "./synctex";

/**
 * A place that both sides show: in the source, and how high it stands on the screen, from 0 (top)
 * to 1. The other side puts it at the same height, so the eyes need not search.
 */
export type LinkedPlace = SourcePart & {
  at: number;
  /** Where somebody writes only has to be in view; what somebody scrolls through is followed exactly. */
  kind: "caret" | "scroll";
};

/**
 * Joins the editor and the page. Whoever was touched last leads, the other side follows; what the
 * follower does by itself is never reported back. Places are handed on directly and not as state,
 * because the studio must not be drawn again on every step of the wheel.
 */
export class PlaceLink {
  on = true;
  leader: "editor" | "page" = "editor";
  /** The place both sides stand at; null when the page shows nothing of the project's own text. */
  place: LinkedPlace | null = null;
  /** Reads the place from the editor; null while no editor is on the screen. */
  ask: () => LinkedPlace | null = () => null;
  /** Shows a place in the editor. */
  toEditor: (place: LinkedPlace) => void = () => undefined;
  private pages = new Set<(place: LinkedPlace | null) => void>();

  /** For whatever shows the page. */
  onPlace(show: (place: LinkedPlace | null) => void): () => void {
    this.pages.add(show);
    return () => this.pages.delete(show);
  }
  fromEditor(place: LinkedPlace) {
    this.leader = "editor";
    this.place = place;
    if (this.on) this.pages.forEach((show) => show(place));
  }
  fromPage(place: LinkedPlace | null) {
    this.leader = "page";
    this.place = place;
    if (this.on && place) this.toEditor(place);
  }
  /** Where a page that has just appeared should stand. */
  current(): LinkedPlace | null {
    if (!this.on) return null;
    return this.leader === "editor" ? (this.ask() ?? this.place) : this.place;
  }
}

/**
 * How far below the upper edge the place being read lies: a third of the window, but nearer to an
 * end of the document where it cannot be scrolled any further, or its first and last lines would
 * never have their turn.
 */
export function readingHeight(top: number, max: number, height: number): number {
  if (max <= 0) return 0;
  if (max < height) return (height * top) / max;
  if (top < height / 3) return Math.max(0, top);
  return Math.max(height / 3, height - (max - top));
}

/** The number a line of `from` has in `to`, an earlier or later state of the same file. */
export function carryLine(from: string, to: string, line: number): number {
  if (from === to) return line;
  const a = from.split("\n");
  const b = to.split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  if (line <= start) return line;
  let end = 0;
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end++;
  if (line > a.length - end) return line + b.length - a.length;
  const quote = a[line - 1]?.trim() ?? "";
  const first = Math.min(start + 1, b.length);
  const last = Math.max(first, b.length - end);
  return Math.max(first, Math.min(last, locateComment(to, line, quote)));
}
