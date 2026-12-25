import { memo, useLayoutEffect, useMemo, useRef, type ElementType } from "react";

/**
 * HTML of the compiler in an element of its own. React writes `innerHTML` again whenever the object
 * is a new one, even with the same text in it, so a long document would be built anew on every
 * render. This one is only touched when the text changes.
 */
export const Html = memo(function Html({
  as: Tag = "div",
  className,
  html,
}: {
  as?: ElementType;
  className?: string;
  html: string;
}) {
  const content = useMemo(() => ({ __html: html }), [html]);
  return <Tag className={className} dangerouslySetInnerHTML={content} />;
});

type Placed = { html: string; key: string; nodes: ChildNode[] };

const LINE = / data-line="(\d+)"/g;
/** A block without its line numbers, which move whenever a line is added above it. */
const keyOf = (html: string) => html.replace(LINE, " data-line");

function build(html: string): Placed {
  const template = document.createElement("template");
  template.innerHTML = html;
  return { html, key: keyOf(html), nodes: [...template.content.childNodes] };
}

/** Gives a block that only moved in the source its new line numbers. */
function renumber(block: Placed, html: string): Placed {
  if (block.html === html) return block;
  const lines = [...html.matchAll(LINE)].map((match) => match[1] ?? "");
  const elements = block.nodes.flatMap((node) =>
    node instanceof Element
      ? [...(node.hasAttribute("data-line") ? [node] : []), ...node.querySelectorAll("[data-line]")]
      : [],
  );
  if (elements.length !== lines.length) {
    // The browser repaired nested HTML in its own way, so the numbers cannot be told apart.
    const fresh = build(html);
    block.nodes[0]?.before(...fresh.nodes);
    block.nodes.forEach((node) => node.remove());
    return fresh;
  }
  elements.forEach((element, index) => element.setAttribute("data-line", lines[index] ?? ""));
  return { ...block, html };
}

/** Makes `parent` show `next`, keeping the elements of every block that stayed the same. */
export function placeBlocks(parent: Element, placed: Placed[], next: string[]): Placed[] {
  if (!placed.length) {
    const result = next.map(build);
    parent.replaceChildren(...result.flatMap((block) => block.nodes));
    return result;
  }
  const same = (block: Placed | undefined, html: string | undefined) =>
    block !== undefined && html !== undefined && (block.html === html || block.key === keyOf(html));
  let start = 0;
  while (start < next.length && same(placed[start], next[start])) start++;
  let oldEnd = placed.length;
  let newEnd = next.length;
  while (oldEnd > start && newEnd > start && same(placed[oldEnd - 1], next[newEnd - 1])) {
    oldEnd--;
    newEnd--;
  }
  // What is left lies between the first and the last change, such as a heading and the contents.
  const waiting = new Map<string, number[]>();
  for (let index = oldEnd - 1; index >= start; index--) {
    const { key } = placed[index]!;
    const places = waiting.get(key);
    if (places) places.push(index);
    else waiting.set(key, [index]);
  }
  let from = start;
  const middle = next.slice(start, newEnd).map((html) => {
    const places = waiting.get(keyOf(html));
    while (places?.length && places[places.length - 1]! < from) places.pop();
    const index = places?.pop();
    if (index === undefined) return build(html);
    from = index + 1;
    return placed[index]!;
  });
  const kept = new Set(middle);
  for (const block of placed.slice(start, oldEnd))
    if (!kept.has(block)) block.nodes.forEach((node) => node.remove());
  // Blocks kept are still in their order, so new ones only have to go in front of the next of them.
  let before: ChildNode | null =
    placed.slice(oldEnd).find((block) => block.nodes.length)?.nodes[0] ?? null;
  for (const block of [...middle].reverse()) {
    if (block.nodes.length && block.nodes[0]!.parentNode !== parent)
      for (const node of block.nodes) parent.insertBefore(node, before);
    before = block.nodes[0] ?? before;
  }
  return [...placed.slice(0, start), ...middle, ...placed.slice(oldEnd)].map((block, index) =>
    renumber(block, next[index]!),
  );
}

/** The body of the document. After an edit only the blocks that changed are built and laid out anew. */
export const PaperBody = memo(function PaperBody({
  className,
  blocks,
}: {
  className: string;
  blocks: string[];
}) {
  const element = useRef<HTMLDivElement>(null);
  const placed = useRef<Placed[]>([]);
  useLayoutEffect(() => {
    if (element.current) placed.current = placeBlocks(element.current, placed.current, blocks);
  }, [blocks]);
  return <div ref={element} className={className} />;
});
