import { memo, useEffect, useRef, type RefObject } from "react";
import type { CompiledDocument } from "@/services/compiler";

type Rect = { top: number; bottom: number };

/** What lineno leaves out in the PDF as well; formulas inside a line are looked at apart. */
const UNCOUNTED =
  ".paper-equation, .paper-float, .paper-footnotes, .paper-table, .paper-slide, .paper-missing-image, .paper-todo";
/** The parts of the page that hold text, in their order. */
const HEAD = "h1, .paper-authors, .paper-date, .paper-abstract";

/**
 * The printed lines among these boxes, as the middle of each, from top to bottom. Raised and small
 * pieces such as a footnote mark belong to the line they touch, so the tall boxes go first.
 */
export function linesOf(rects: Rect[]): number[] {
  const lines: Rect[] = [];
  for (const rect of [...rects].sort((a, b) => b.bottom - b.top - (a.bottom - a.top))) {
    const middle = (rect.top + rect.bottom) / 2;
    if (rect.bottom > rect.top && !lines.some((line) => middle > line.top && middle < line.bottom))
      lines.push({ top: rect.top, bottom: rect.bottom });
  }
  return lines.map((line) => (line.top + line.bottom) / 2).sort((a, b) => a - b);
}

/** The lines of one block, measured from its upper edge. */
function measure(block: Element, scale: number): number[] {
  if (block.matches(UNCOUNTED)) return [];
  const start = block.getBoundingClientRect().top;
  const range = document.createRange();
  const text: Rect[] = [];
  const formulas: Rect[] = [];
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (node) => {
    if (!(node instanceof Element))
      return node.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    if (node.matches(UNCOUNTED)) return NodeFilter.FILTER_REJECT;
    if (!node.matches(".katex")) return NodeFilter.FILTER_SKIP;
    formulas.push(...node.getClientRects());
    return NodeFilter.FILTER_REJECT;
  });
  while (walker.nextNode()) {
    range.selectNodeContents(walker.currentNode);
    text.push(...range.getClientRects());
  }
  const lines = linesOf(text);
  // A formula only counts where no text stands beside it.
  for (const line of linesOf(formulas))
    if (!lines.some((other) => Math.abs(other - line) < 9 * scale)) lines.push(line);
  return lines.sort((a, b) => a - b).map((line) => (line - start) / scale);
}

/**
 * Numbers every printed line of the draft in its left margin. They lie in a layer of their own,
 * because blocks out of view are cut off at their edge, and only those near the visible part are
 * drawn: a thesis has thousands.
 */
export const DraftLines = memo(function DraftLines({
  paper,
  scroller,
  document: compiled,
}: {
  paper: RefObject<HTMLElement | null>;
  scroller: RefObject<HTMLElement | null>;
  document: CompiledDocument;
}) {
  const layer = useRef<HTMLDivElement>(null);
  /** Blocks that stay the same keep their element (PaperHtml.tsx), so only new ones are measured. */
  const known = useRef(new WeakMap<Element, number[]>());
  useEffect(() => {
    const page = paper.current;
    const box = scroller.current;
    const target = layer.current;
    if (!page || !box || !target) return;
    let lines: number[] = [];
    let waiting = 0;
    let moving = 0;
    const draw = () => {
      const { top, width } = page.getBoundingClientRect();
      if (!width) return;
      const scale = width / page.offsetWidth;
      const view = box.getBoundingClientRect();
      const from = (view.top - top - view.height) / scale;
      const to = (view.bottom - top + view.height) / scale;
      let low = 0;
      let high = lines.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (lines[middle]! < from) low = middle + 1;
        else high = middle;
      }
      let count = 0;
      for (let index = low; index < lines.length && lines[index]! <= to; index++, count++) {
        const item = (target.children[count] ??
          target.appendChild(document.createElement("span"))) as HTMLElement;
        const number = String(index + 1);
        const place = `${lines[index]!.toFixed(1)}px`;
        if (item.textContent !== number) item.textContent = number;
        if (item.style.top !== place) item.style.top = place;
      }
      while (target.childElementCount > count) target.lastElementChild!.remove();
    };
    const count = () => {
      const { top, width } = page.getBoundingClientRect();
      if (!width) return; // The preview is hidden; the observer reports when it appears.
      const scale = width / page.offsetWidth;
      const place = (block: Element, found: number[]) => {
        const start = (block.getBoundingClientRect().top - top) / scale;
        return found.map((line) => start + line);
      };
      const head = [...page.children].filter((part) => part.matches(HEAD));
      const body = [...(page.querySelector(".paper-body")?.children ?? [])];
      // Blocks left out of view would each be laid out on their own when measured; together it is one step.
      const fresh = body.filter((block) => !known.current.has(block));
      const unseen = fresh.filter(
        (block): block is HTMLElement =>
          block instanceof HTMLElement && block.style.contentVisibility === "auto",
      );
      unseen.forEach((block) => (block.style.contentVisibility = "visible"));
      fresh.forEach((block) => known.current.set(block, measure(block, scale)));
      unseen.forEach((block) => (block.style.contentVisibility = "auto"));
      lines = [
        ...head.flatMap((part) => place(part, measure(part, scale))),
        ...body.flatMap((block) => {
          const found = known.current.get(block);
          return found?.length ? place(block, found) : [];
        }),
      ].sort((a, b) => a - b);
      draw();
    };
    const recount = () => {
      cancelAnimationFrame(waiting);
      waiting = requestAnimationFrame(count);
    };
    const scrolled = () => {
      cancelAnimationFrame(moving);
      moving = requestAnimationFrame(draw);
    };
    // A font that arrives late breaks the lines anew.
    const fonts = () => {
      known.current = new WeakMap();
      recount();
    };
    // Pictures that arrive late move the text; another size of the pane shows other lines.
    const observer = new ResizeObserver(recount);
    observer.observe(page);
    const body = page.querySelector(".paper-body");
    if (body) observer.observe(body);
    const pane = new ResizeObserver(scrolled);
    pane.observe(box);
    box.addEventListener("scroll", scrolled, { passive: true });
    document.fonts?.addEventListener("loadingdone", fonts);
    recount();
    return () => {
      cancelAnimationFrame(waiting);
      cancelAnimationFrame(moving);
      observer.disconnect();
      pane.disconnect();
      box.removeEventListener("scroll", scrolled);
      document.fonts?.removeEventListener("loadingdone", fonts);
    };
  }, [paper, scroller, compiled]);
  return <div ref={layer} className="paper-lines" aria-hidden="true" />;
});
