/** Turns formatted text from Word, Google Docs or a web page into LaTeX. */

const SPECIAL: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
  "\u00a0": "~",
  "\u200b": "",
  "\u00ad": "\\-",
  "…": "\\ldots{}",
};
export const escapeLatex = (text: string): string =>
  text.replace(/[\\~^\u00a0\u200b\u00ad…]|[&%$#_{}]/g, (ch) => SPECIAL[ch] ?? `\\${ch}`);

type Marks = { bold: boolean; italic: boolean; code: boolean };
const HEADINGS = ["section", "subsection", "subsubsection", "paragraph", "paragraph", "paragraph"];
const BLOCKS =
  /^(p|div|section|article|main|header|footer|aside|figure|figcaption|address|dl|dt|dd|form|body|html|center|tbody|thead|tr)$/;
const IGNORED = /^(script|style|head|meta|link|title|noscript|template|button|input|select|svg|iframe|o:p|xml)$/;

function marksOf(element: Element, marks: Marks): Marks {
  const tag = element.tagName.toLowerCase();
  const style = element.getAttribute("style") ?? "";
  const weight = /font-weight:\s*(\w+)/i.exec(style)?.[1];
  const slant = /font-style:\s*(\w+)/i.exec(style)?.[1];
  const heading = /^h[1-6]$/.test(tag);
  return {
    // Google Docs wraps everything in a <b> that says "not bold" in its style.
    bold: heading
      ? false
      : weight
        ? /^(bold|bolder|[6-9]00)$/.test(weight)
        : /^(b|strong|th)$/.test(tag) || marks.bold,
    italic: slant ? slant === "italic" : /^(i|em|cite|dfn|var)$/.test(tag) || marks.italic,
    code: /^(code|kbd|samp|tt)$/.test(tag) || marks.code,
  };
}

/** Text that needs no blanks of its own at the ends keeps them outside the command. */
function around(command: string, text: string): string {
  const [, before = "", inner = "", after = ""] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text) ?? [];
  return inner ? `${before}\\${command}{${inner}}${after}` : text;
}

function dress(text: string, marks: Marks): string {
  let result = text;
  if (marks.code) result = around("texttt", result);
  if (marks.italic) result = around("textit", result);
  if (marks.bold) result = around("textbf", result);
  return result;
}

const PLAIN: Marks = { bold: false, italic: false, code: false };
const same = (a: Marks, b: Marks) => a.bold === b.bold && a.italic === b.italic && a.code === b.code;

type Piece = { text: string; marks: Marks } | { block: string };

function collect(node: Node, marks: Marks, out: Piece[]): void {
  for (const child of node.childNodes) {
    if (child.nodeType === 3) {
      const text = (child.textContent ?? "").replace(/[ \t\r\n]+/g, " ");
      if (text) out.push({ text: escapeLatex(text), marks });
      continue;
    }
    if (child.nodeType !== 1) continue;
    const element = child as Element;
    const tag = element.tagName.toLowerCase();
    if (IGNORED.test(tag) || /display:\s*none|mso-hide:\s*all/i.test(element.getAttribute("style") ?? "")) continue;
    const next = marksOf(element, marks);
    // Formulas of web pages carry their LaTeX along.
    const tex = element.matches("math, .katex, .MathJax, mjx-container")
      ? element.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim()
      : undefined;
    if (tex) {
      if (element.getAttribute("display") === "block" || element.closest(".katex-display"))
        out.push({ block: `\\[\n  ${tex}\n\\]` });
      else out.push({ text: `$${tex}$`, marks: PLAIN });
    } else if (/^h[1-6]$/.test(tag)) {
      const title = convert(element, PLAIN).replace(/\s*\n\s*/g, " ").trim();
      if (title) out.push({ block: `\\${HEADINGS[Number(tag[1]) - 1]}{${title}}` });
    } else if (tag === "br") out.push({ text: "\n", marks: PLAIN });
    else if (tag === "hr") out.push({ block: "" });
    else if (tag === "ul" || tag === "ol") out.push({ block: list(element, marks) });
    else if (tag === "table") out.push({ block: table(element) });
    else if (tag === "pre")
      out.push({ block: `\\begin{verbatim}\n${(element.textContent ?? "").replace(/\n+$/, "")}\n\\end{verbatim}` });
    else if (tag === "blockquote")
      out.push({ block: `\\begin{quote}\n${convert(element, marks).trim()}\n\\end{quote}` });
    else if (tag === "sup" || tag === "sub") {
      const text = convert(element, next).trim();
      if (text) out.push({ text: `\\text${tag === "sup" ? "super" : "sub"}script{${text}}`, marks: PLAIN });
    } else if (tag === "a") {
      const address = element.getAttribute("href") ?? "";
      const text = convert(element, next).trim();
      if (/^(https?|mailto):/i.test(address) && text)
        out.push({
          text:
            element.textContent?.trim() === address
              ? `\\url{${address}}`
              : `\\href{${address.replace(/([%#])/g, "\\$1")}}{${text}}`,
          marks: PLAIN,
        });
      else collect(element, next, out);
    } else if (BLOCKS.test(tag)) out.push({ block: convert(element, next).trim() });
    else collect(element, next, out);
  }
}

function convert(node: Node, marks: Marks): string {
  const pieces: Piece[] = [];
  collect(node, marks, pieces);
  let result = "";
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    if (!piece) continue;
    if ("block" in piece) {
      if (piece.block) result = `${result.trimEnd()}${result.trim() ? "\n\n" : ""}${piece.block}\n\n`;
      continue;
    }
    let { text } = piece;
    // Neighbours of the same kind become one command instead of one per word.
    for (let next = pieces[i + 1]; next && "text" in next && same(next.marks, piece.marks); next = pieces[i + 1]) {
      text += next.text;
      i++;
    }
    text = text.replace(/\n[ \t]+/g, "\n");
    result += dress(/\n$/.test(result) ? text.trimStart() : text, piece.marks);
  }
  return result.replace(/[ \t]+\n/g, "\n");
}

function list(element: Element, marks: Marks, depth = 0): string {
  const name = element.tagName.toLowerCase() === "ol" ? "enumerate" : "itemize";
  const pad = "  ".repeat(depth);
  const lines: string[] = [];
  for (const child of element.children) {
    const tag = child.tagName.toLowerCase();
    if (tag === "ul" || tag === "ol") lines.push(list(child, marks, depth + 1));
    if (tag !== "li") continue;
    const own = child.cloneNode(true) as Element;
    own.querySelectorAll("ul, ol").forEach((inner) => inner.remove());
    lines.push(`${pad}  \\item ${convert(own, marks).trim().replace(/\n{2,}/g, "\n").replace(/\n/g, `\n${pad}    `)}`);
    child.querySelectorAll(":scope > ul, :scope > ol").forEach((inner) => lines.push(list(inner, marks, depth + 1)));
  }
  return `${pad}\\begin{${name}}\n${lines.join("\n")}\n${pad}\\end{${name}}`;
}

/** The cells of a table as LaTeX, one list per row. */
export function tableCells(element: Element): string[][] {
  return [...element.querySelectorAll("tr")].map((row) =>
    [...row.querySelectorAll("th, td")].flatMap((cell) => [
      convert(cell, marksOf(cell, PLAIN)).trim().replace(/\s*\n\s*/g, " "),
      ...Array.from({ length: Math.max(0, Math.min(50, Number(cell.getAttribute("colspan")) || 1) - 1) }, () => ""),
    ]),
  );
}

function table(element: Element): string {
  const rows = tableCells(element);
  const width = Math.max(0, ...rows.map((row) => row.length));
  if (!width) return "";
  const line = (row: string[]) =>
    `    ${Array.from({ length: width }, (_, index) => row[index] ?? "").join(" & ")} \\\\`;
  const [head = [], ...rest] = rows;
  return [
    "\\begin{table}[htbp]",
    "  \\centering",
    `  \\begin{tabular}{${"l".repeat(width)}}`,
    "    \\toprule",
    line(head),
    ...(rest.length ? ["    \\midrule", ...rest.map(line)] : []),
    "    \\bottomrule",
    "  \\end{tabular}",
    "\\end{table}",
  ].join("\n");
}

/** The LaTeX of copied HTML, or null when it carries no formatting worth converting. */
export function htmlToLatex(html: string): string | null {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  if (
    !body.querySelector(
      "b, strong, i, em, h1, h2, h3, h4, h5, h6, ul, ol, table, a[href], sup, sub, code, pre, blockquote, math, .katex, p + p, [style*='font-weight'], [style*='font-style']",
    )
  )
    return null;
  // Code editors copy coloured source as HTML; that is text, not a document.
  if (/font-family:[^;"]*(?:monospace|consolas|menlo|courier)/i.test(body.firstElementChild?.getAttribute("style") ?? ""))
    return null;
  return convert(body, PLAIN).trim().replace(/\n{3,}/g, "\n\n") || null;
}
