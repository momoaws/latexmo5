import { compileProject, escapeHtml, type CompiledDocument } from "./compiler";
import { diffLines } from "./versions";

type Files = Record<string, string>;
type Side = "same" | "add" | "del";

/** Two states of a project as one document: what is gone in red, what is new in green. */
export type Comparison = {
  /** Title, authors, abstract and body, piece by piece. */
  blocks: Array<{ html: string; changed: boolean }>;
  /** How many places differ. */
  changes: number;
  wordsAdded: number;
  wordsRemoved: number;
};

// Alignment -------------------------------------------------------------------------------------

/** Lines two lists up by their keys. */
function align(before: string[], after: string[]): Side[] {
  if (!before.length) return after.map(() => "add");
  if (!after.length) return before.map(() => "del");
  const ids = new Map<string, string>();
  const id = (key: string) => {
    let known = ids.get(key);
    if (!known) ids.set(key, (known = String(ids.size)));
    return known;
  };
  return diffLines(before.map(id).join("\n"), after.map(id).join("\n")).map((line) => line.type);
}

// Reading rendered HTML -------------------------------------------------------------------------

/** Shown as a whole: half a formula or half an image makes no sense. */
const ATOMIC =
  ".katex, .katex-display, .katex-error, img, svg, .paper-ref, .paper-cite, .paper-footnote-mark, .paper-equation, .paper-missing-image";
/**
 * Numbers LaTeX counts by itself. They move with every insertion further up, so a new number alone
 * is no change of the text.
 */
const COUNTED =
  ".paper-toc li > a > span:first-child, .paper-bibliography li > span:first-child, .paper-footnotes li > span:first-child, .paper-ref, .paper-footnote-mark";
const PARTS = new Set(
  "TABLE THEAD TBODY TFOOT TR OL UL DL NAV SECTION FIGURE BLOCKQUOTE".split(" "),
);
const BLOCKS = "p, div, ol, ul, dl, table, figure, section, blockquote, pre, h2, h3, h4, h5";

/** Its children are compared one by one, not its words. */
const isContainer = (element: Element): boolean =>
  !element.matches(ATOMIC) && (PARTS.has(element.tagName) || element.querySelector(BLOCKS) !== null);

const keys = new WeakMap<Node, string>();
/** What makes a piece the same piece, whatever its place in the source and its number. */
function keyOf(node: Node): string {
  const known = keys.get(node);
  if (known !== undefined) return known;
  let key: string;
  if (!(node instanceof Element)) key = (node.textContent ?? "").replace(/\s+/g, " ");
  else if (node.matches(".paper-ref")) key = `ref:${node.getAttribute("data-label") ?? ""}`;
  else if (node.matches(".paper-cite")) {
    const cited = [...node.querySelectorAll("a[data-target]")];
    const notes = [...node.childNodes]
      .filter((child) => !(child instanceof Element && child.matches("a[data-target]")))
      .map((child) => child.textContent ?? "");
    key = `cite:${cited.map((item) => item.getAttribute("data-target")).join()}:${notes.join("|")}`;
  } else if (node.matches(COUNTED)) key = "number";
  else if (node.matches("img")) key = `img:${node.getAttribute("src")}:${node.getAttribute("style")}`;
  else {
    const source = node.matches(".katex, .katex-display, .paper-equation")
      ? [...node.querySelectorAll("annotation")].map((item) => item.textContent).join("\n")
      : "";
    key = source
      ? `math:${source}`
      : `<${node.tagName}>${[...node.childNodes]
          .map((child, index) => (index === 0 ? withoutCount(node, keyOf(child)) : keyOf(child)))
          .join("\u0001")}</>`;
  }
  keys.set(node, key);
  return key;
}

/** "2.1  Titel" is the heading "Titel", "Abbildung 3:" the caption of any figure. */
function withoutCount(parent: Element, text: string): string {
  if (/^H[2-5]$/.test(parent.tagName)) return text.replace(/^\d+(\.\d+)*\s+/, "");
  if (parent.matches("figcaption > strong, .paper-theorem-head"))
    return text.replace(/\d+(\.\d+)*/, "#");
  return text;
}

type Token = { key: string; html: string; kind: "word" | "space" | "tag" | "whole" };

function tokens(element: Element): Token[] {
  const list: Token[] = [];
  const walk = (node: Node, parent: Element, first: boolean) => {
    if (!(node instanceof Element)) {
      const text = node.textContent ?? "";
      const counted = first ? text.length - withoutCount(parent, text).length : 0;
      const number =
        /^H[2-5]$/.test(parent.tagName) && counted > 0 ? /^\d+(\.\d+)*\s+/.exec(text)?.[0] : "";
      if (number) list.push({ key: "#", html: escapeHtml(number), kind: "whole" });
      for (const part of text.slice(number?.length ?? 0).split(/(\s+)/)) {
        if (!part) continue;
        const space = /^\s/.test(part);
        list.push({
          key: space ? " " : first ? withoutCount(parent, part) : part,
          html: escapeHtml(part),
          kind: space ? "space" : "word",
        });
      }
      return;
    }
    if (node.matches(ATOMIC) || node.matches(COUNTED)) {
      list.push({ key: keyOf(node), html: node.outerHTML, kind: "whole" });
      return;
    }
    const empty = node.cloneNode(false) as Element;
    const close = `</${node.tagName.toLowerCase()}>`;
    const open = empty.outerHTML;
    if (!open.endsWith(close)) {
      list.push({ key: open, html: open, kind: "whole" });
      return;
    }
    list.push({ key: `<${node.tagName}`, html: open.slice(0, -close.length), kind: "tag" });
    node.childNodes.forEach((child, index) => walk(child, node, index === 0));
    list.push({ key: close, html: close, kind: "tag" });
  };
  element.childNodes.forEach((child, index) => walk(child, element, index === 0));
  return list;
}

/** Words of a piece; cells and list items stand apart even without a blank between them. */
const wordsOf = (node: Node): string[] =>
  node instanceof Element
    ? [...node.childNodes].flatMap(wordsOf)
    : ((node.textContent ?? "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);

/** Share of words two pieces have in common, from 0 to 1. */
function likeness(before: Node, after: Node): number {
  if (before instanceof Element !== after instanceof Element) return 0;
  if (before instanceof Element && after instanceof Element && before.tagName !== after.tagName)
    return 0;
  const first = wordsOf(before);
  const second = wordsOf(after);
  if (!first.length || !second.length) return first.length === second.length ? 1 : 0;
  const left = new Map<string, number>();
  for (const word of first) left.set(word, (left.get(word) ?? 0) + 1);
  let shared = 0;
  for (const word of second) {
    const count = left.get(word) ?? 0;
    if (!count) continue;
    left.set(word, count - 1);
    shared++;
  }
  return shared / Math.max(first.length, second.length);
}

const ALIKE = 0.35;
/** Beyond this many pairs only neighbours are looked at. */
const MAX_PAIRS = 10_000;

/** Which old piece became which new one, in order; pieces without a partner get none. */
function pair(before: Node[], after: Node[], alike: number): Array<[Node | null, Node | null]> {
  const width = after.length + 1;
  const wide = before.length * after.length <= MAX_PAIRS;
  const score = (i: number, j: number): number => {
    if (!wide && i !== j) return 0;
    const value = likeness(before[i]!, after[j]!);
    return value >= alike ? value + 0.01 : 0;
  };
  if (!wide)
    return Array.from({ length: Math.max(before.length, after.length) }, (_, i) => i).flatMap(
      (i): Array<[Node | null, Node | null]> =>
        i < before.length && i < after.length && score(i, i) > 0
          ? [[before[i]!, after[i]!]]
          : [
              ...(before[i] ? [[before[i]!, null] as [Node, null]] : []),
              ...(after[i] ? [[null, after[i]!] as [null, Node]] : []),
            ],
    );
  const scores = before.map((_, i) => after.map((__, j) => score(i, j)));
  const best = new Float64Array((before.length + 1) * width);
  for (let i = before.length - 1; i >= 0; i--)
    for (let j = after.length - 1; j >= 0; j--) {
      const own = scores[i]![j]!;
      best[i * width + j] = Math.max(
        best[(i + 1) * width + j]!,
        best[i * width + j + 1]!,
        own ? own + best[(i + 1) * width + j + 1]! : 0,
      );
    }
  const result: Array<[Node | null, Node | null]> = [];
  let i = 0;
  let j = 0;
  while (i < before.length && j < after.length) {
    const own = scores[i]![j]!;
    if (own && best[i * width + j] === own + best[(i + 1) * width + j + 1]!)
      result.push([before[i++]!, after[j++]!]);
    else if (best[(i + 1) * width + j]! >= best[i * width + j + 1]!) result.push([before[i++]!, null]);
    else result.push([null, after[j++]!]);
  }
  while (i < before.length) result.push([before[i++]!, null]);
  while (j < after.length) result.push([null, after[j++]!]);
  return result;
}

// Writing the comparison ------------------------------------------------------------------------

type Tally = { changes: number; added: number; removed: number };
type Piece = { nodes: Node[]; changed: boolean };

/** A whole piece that is only in one of the two states. */
function mark(node: Node, side: "add" | "del", tally: Tally): Node {
  const count = wordsOf(node).length;
  if (side === "add") tally.added += count;
  else tally.removed += count;
  if (node instanceof Element) {
    const copy = node.cloneNode(true) as Element;
    copy.classList.add(side === "add" ? "compare-added" : "compare-removed");
    // Its number and its place belong to the other state.
    if (side === "del") {
      copy.removeAttribute("id");
      copy.querySelectorAll("[id]").forEach((item) => item.removeAttribute("id"));
    }
    tally.changes++;
    return copy;
  }
  if (!(node.textContent ?? "").trim()) return node.cloneNode();
  tally.changes++;
  const wrap = document.createElement(side === "add" ? "ins" : "del");
  wrap.textContent = node.textContent;
  return wrap;
}

/** Word by word. The tags come from the new state, so what comes out is always well formed. */
function compareWords(before: Element, after: Element, tally: Tally): Node {
  const old = tokens(before);
  const now = tokens(after);
  let i = 0;
  let j = 0;
  const steps = align(
    old.map((token) => token.key),
    now.map((token) => token.key),
  ).map((side) => {
    const token = side === "del" ? old[i++]! : now[j++]!;
    if (side === "same") i++;
    return { side, token };
  });
  let html = "";
  let removed: Token[] = [];
  let added: Token[] = [];
  let gap: Token[] = [];
  const flush = () => {
    const text = (list: Token[]) => list.map((token) => token.html).join("");
    const words = (list: Token[]) => list.filter((token) => /[\p{L}\p{N}]/u.test(token.html)).length;
    const gone = text(removed);
    const fresh = text(added);
    if (gone.trim()) html += `<del>${gone}</del>`;
    if (fresh.trim()) html += `<ins>${fresh}</ins>`;
    else html += fresh;
    if (gone.trim() || fresh.trim()) tally.changes++;
    tally.removed += words(removed);
    tally.added += words(added);
    removed = [];
    added = [];
    html += text(gap);
    gap = [];
  };
  for (const { side, token } of steps) {
    if (token.kind === "tag") {
      if (side === "del") continue;
      flush();
      html += token.html;
    } else if (side === "same") {
      // A single blank between two changes belongs to them, or every word gets a mark of its own.
      if (token.kind === "space" && !gap.length && (removed.length || added.length)) gap.push(token);
      else {
        flush();
        html += token.html;
      }
    } else {
      if (gap.length) {
        removed.push(...gap);
        added.push(...gap);
        gap = [];
      }
      (side === "del" ? removed : added).push(token);
    }
  }
  flush();
  const copy = after.cloneNode(false) as Element;
  copy.innerHTML = html;
  return copy;
}

function comparePair(before: Node, after: Node, tally: Tally): Node[] {
  if (!(before instanceof Element) || !(after instanceof Element))
    return [mark(before, "del", tally), mark(after, "add", tally)];
  if (before.matches(ATOMIC) || after.matches(ATOMIC))
    return [mark(before, "del", tally), mark(after, "add", tally)];
  if (isContainer(before) && isContainer(after)) {
    const copy = after.cloneNode(false) as Element;
    const row = after.tagName === "TR";
    for (const piece of compareNodes([...before.childNodes], [...after.childNodes], tally, row))
      copy.append(...piece.nodes);
    return [copy];
  }
  return [compareWords(before, after, tally)];
}

function compareNodes(before: Node[], after: Node[], tally: Tally, cells = false): Piece[] {
  const result: Piece[] = [];
  let i = 0;
  let j = 0;
  let gone: Node[] = [];
  let fresh: Node[] = [];
  const flush = () => {
    // Cells of a row keep their place, however different the numbers in them are.
    for (const [old, now] of pair(gone, fresh, cells ? 0 : ALIKE))
      result.push({
        changed: true,
        nodes:
          old && now
            ? comparePair(old, now, tally)
            : old
              ? [mark(old, "del", tally)]
              : now
                ? [mark(now, "add", tally)]
                : [],
      });
    gone = [];
    fresh = [];
  };
  for (const side of align(before.map(keyOf), after.map(keyOf))) {
    if (side === "del") gone.push(before[i++]!);
    else if (side === "add") fresh.push(after[j++]!);
    else {
      flush();
      i++;
      result.push({ changed: false, nodes: [after[j++]!.cloneNode(true)] });
    }
  }
  flush();
  return result;
}

const nodesOf = (html: string): Node[] => {
  const template = document.createElement("template");
  template.innerHTML = html;
  return [...template.content.childNodes];
};

/** The document as one list of pieces, with what stands above the body. */
function pieces(compiled: CompiledDocument): Node[] {
  const head = [
    compiled.title && `<h1>${compiled.title}</h1>`,
    compiled.author && `<div class="paper-author">${compiled.author}</div>`,
    compiled.date && `<div class="paper-date">${compiled.date}</div>`,
    compiled.abstract &&
      `<div class="paper-abstract"><h4>${compiled.english ? "Abstract" : "Zusammenfassung"}</h4><p>${compiled.abstract}</p></div>`,
  ].filter(Boolean);
  return [...head, ...compiled.blocks].flatMap(nodesOf);
}

/** Compares what readers see, so moved line breaks and comments in the source do not count. */
export function compareProjects(before: Files, after: Files): Comparison {
  const tally: Tally = { changes: 0, added: 0, removed: 0 };
  const old = pieces(compileProject(before));
  const now = pieces(compileProject(after));
  const box = document.createElement("div");
  const blocks = compareNodes(old, now, tally).map(({ nodes, changed }) => {
    box.replaceChildren(...nodes);
    return { html: box.innerHTML, changed };
  });
  return { blocks, changes: tally.changes, wordsAdded: tally.added, wordsRemoved: tally.removed };
}

// Export ----------------------------------------------------------------------------------------

const PAGE_STYLE = `
:root{color-scheme:light}
body{margin:0;background:#f3f3f1;color:#1c1c1a;font:16px/1.5 "Times New Roman",Georgia,serif}
main{max-width:46em;margin:2em auto;padding:3.5em 4em;background:#fff}
header{margin-bottom:2.5em;padding-bottom:1em;border-bottom:1px solid #ccc;font:13px/1.6 system-ui,sans-serif}
h1{text-align:center;font-size:1.7em}h2{font-size:1.35em;margin-top:1.6em}h3{font-size:1.15em}
p{text-align:justify}.paper-author,.paper-date{text-align:center;margin:.4em 0}
.paper-abstract{margin:2em 2.5em;font-size:.92em}.paper-abstract h4{text-align:center}
.paper-equation{margin:1.2em 0;text-align:center}.paper-float{margin:1.5em 0;text-align:center}
.paper-image{max-width:100%}.paper-table{margin:.6em auto;border-collapse:collapse}.paper-table td{padding:.15em .6em}
.paper-toc ol,.paper-bibliography ol,.paper-footnotes ol{list-style:none;padding:0}
.paper-bibliography li,.paper-footnotes li{display:flex;gap:.8em;margin:.4em 0}.paper-footnotes{border-top:1px solid #ccc;margin-top:2em;font-size:.88em}
.paper-code{white-space:pre-wrap;font-family:monospace;font-size:.85em}.paper-qed{float:right}
ins,.compare-added{background:#dcf5e3;color:#0b6b31;text-decoration:underline}
del,.compare-removed{background:#fde3e1;color:#a5231b;text-decoration:line-through}
@media print{body{background:#fff}main{max-width:none;margin:0;padding:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}@page{size:A4;margin:22mm}}
`;

/** The comparison as one file that opens in any browser, without fonts or images from elsewhere. */
export function comparisonPage(
  comparison: Comparison,
  text: { title: string; note: string; language: string },
): string {
  const body = document.createElement("div");
  body.innerHTML = comparison.blocks.map((block) => block.html).join("\n");
  // Browsers draw MathML themselves; the other half needs the fonts of the app.
  body.querySelectorAll(".katex-html").forEach((item) => item.remove());
  body.querySelectorAll("[data-file]").forEach((item) => {
    item.removeAttribute("data-file");
    item.removeAttribute("data-line");
  });
  return `<!doctype html>
<html lang="${text.language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(text.title)}</title><style>${PAGE_STYLE}</style></head>
<body><main><header>${escapeHtml(text.note)}</header>${body.innerHTML}</main></body></html>
`;
}
