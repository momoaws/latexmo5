import JSZip from "jszip";
import { dataUrlBase64 } from "./assets";
import { formulaSource, imageFile, readDocument, type ConvertibleDocument } from "./document-model";

const escapeText = (text: string) =>
  text
    .replace(/\s+/g, (space) => (space.includes("\u00a0") ? "\u00a0" : " "))
    .replace(/[\\`*_[\]<>$|]/g, "\\$&");
/** A line that happens to begin like a list, heading or quote stays ordinary text. */
const guardStart = (line: string) =>
  line.replace(
    /^(\s*)([#+>-]|\d+[.)])(?=\s)/,
    (_, space: string, mark: string) => `${space}${mark.slice(0, -1)}\\${mark.slice(-1)}`,
  );
/** Emphasis marks must touch the word, so spaces move outside. */
const wrap = (mark: string, text: string) => {
  const inner = text.trim();
  if (!inner) return text;
  const start = text.indexOf(inner);
  return `${text.slice(0, start)}${mark}${inner}${mark}${text.slice(start + inner.length)}`;
};

function inline(node: Node): string {
  if (node.nodeType === 3) return escapeText(node.textContent ?? "");
  if (node.nodeType !== 1) return "";
  const element = node as Element;
  const formula = formulaSource(element);
  if (formula !== null)
    return element.classList.contains("katex-display")
      ? `$$${formula.trim()}$$`
      : `$${formula.trim()}$`;
  const inner = () => [...element.childNodes].map(inline).join("");
  if (element.classList.contains("paper-footnote-mark")) return `[^${element.textContent?.trim()}]`;
  if (element.classList.contains("paper-print-only"))
    return `![](<${element.getAttribute("data-name") ?? ""}>)`;
  switch (element.localName) {
    case "strong":
      return wrap("**", inner());
    case "em":
      return wrap("*", inner());
    case "code": {
      const text = element.textContent ?? "";
      return text.includes("`") ? `\`\` ${text} \`\`` : `\`${text}\``;
    }
    case "s":
      return wrap("~~", inner());
    case "u":
    case "sup":
    case "sub":
      return `<${element.localName}>${inner()}</${element.localName}>`;
    case "br":
      return "\\\n";
    case "img":
      return `![](<${imageFile(element)}>)`;
    case "a": {
      const href = element.getAttribute("href");
      return href ? `[${inner()}](<${href}>)` : inner();
    }
    default:
      return inner();
  }
}

const indent = (text: string, by: string) => text.replace(/\n(?=[^\n])/g, `\n${by}`);
const BLOCKS = "p,h2,h3,h4,h5,ul,ol,dl,table,figure,blockquote,pre,div,section,nav";

function table(element: Element): string {
  const rows = [...element.querySelectorAll("tr")].map((row) =>
    [...row.querySelectorAll("td")].flatMap((cell) => [
      inline(cell).replace(/\\?\n/g, "<br>").trim(),
      ...Array<string>(Math.max(0, Number(cell.getAttribute("colspan") ?? 1) - 1)).fill(""),
    ]),
  );
  const width = Math.max(1, ...rows.map((row) => row.length));
  const aligns = [...(element.querySelectorAll("tr")[1]?.querySelectorAll("td") ?? [])].map(
    (cell) =>
      /center/.test(cell.getAttribute("style") ?? "")
        ? ":-:"
        : /right/.test(cell.getAttribute("style") ?? "")
          ? "--:"
          : "---",
  );
  const line = (cells: string[]) =>
    `| ${Array.from({ length: width }, (_, i) => cells[i] ?? "").join(" | ")} |`;
  const rule = line(Array.from({ length: width }, (_, i) => aligns[i] ?? "---"));
  const [head = [], ...rest] = rows;
  return [line(head), rule, ...rest.map(line)].join("\n");
}

function blocks(parent: Element): string {
  const out: string[] = [];
  let run = "";
  const flush = () => {
    if (run.trim()) out.push(guardStart(run.trim()));
    run = "";
  };
  for (const node of parent.childNodes) {
    if (node.nodeType !== 1 || !(node as Element).matches(BLOCKS)) {
      run += inline(node);
      continue;
    }
    flush();
    const text = block(node as Element);
    if (text) out.push(text);
  }
  flush();
  return out.join("\n\n");
}

function block(element: Element): string {
  const kind = element.localName;
  if (/^h[2-5]$/.test(kind))
    return `${"#".repeat(Number(kind[1]))} ${inline(element).replace(/\s+/g, " ").trim()}`;
  if (kind === "p") return guardStart(inline(element).trim());
  if (kind === "nav") return ""; // Markdown readers build their own table of contents
  if (kind === "table") return table(element);
  if (kind === "pre") {
    const code = element.textContent ?? "";
    const fence = code.includes("```") ? "````" : "```";
    return `${fence}\n${code}\n${fence}`;
  }
  if (kind === "blockquote") return blocks(element).replace(/^/gm, "> ");
  if (kind === "ul" || kind === "ol")
    return [...element.children]
      .map((item, index) => {
        const mark = kind === "ol" ? `${index + 1}. ` : "- ";
        return `${mark}${indent(blocks(item), " ".repeat(mark.length))}`;
      })
      .join("\n");
  if (kind === "dl")
    return [...element.querySelectorAll(":scope > dt")]
      .map(
        (term) =>
          `- **${inline(term).trim()}** ${indent(term.nextElementSibling ? blocks(term.nextElementSibling) : "", "  ")}`,
      )
      .join("\n");
  if (kind === "figure") {
    const caption = element.querySelector(":scope > figcaption");
    const above = caption !== null && element.firstElementChild === caption;
    const label = caption ? inline(caption).trim() : "";
    caption?.remove();
    const inner = blocks(element);
    return (above ? [label, inner] : [inner, label]).filter(Boolean).join("\n\n");
  }
  if (element.classList.contains("paper-equation")) {
    const katex = element.querySelector(".katex-display, .katex, .katex-error");
    return `$$\n${(katex ? (formulaSource(katex) ?? "") : "").trim()}\n$$`;
  }
  if (element.classList.contains("paper-bibliography"))
    return [
      `## ${element.querySelector("h2")?.textContent ?? "Literaturverzeichnis"}`,
      ...[...element.querySelectorAll("li")].map((item) => {
        const text = item.querySelector("div");
        const number = item.querySelector("span")?.textContent?.replace(/^\[|\]$/g, "");
        return `${number ? `\\[${number}\\] ` : ""}${text ? inline(text).trim() : ""}`;
      }),
    ].join("\n\n");
  return blocks(element);
}

export function toMarkdown(document: ConvertibleDocument): string {
  const plain = (element: HTMLElement) =>
    inline(element)
      .replace(/\s*\\?\n\s*/g, " ")
      .trim();
  const parts = [
    plain(document.title) && `# ${plain(document.title)}`,
    plain(document.author),
    plain(document.date),
    plain(document.abstract) &&
      `## ${document.english ? "Abstract" : "Zusammenfassung"}\n\n${inline(document.abstract).trim()}`,
    blocks(document.body),
    [...document.footnotes].map(([n, note]) => `[^${n}]: ${inline(note).trim()}`).join("\n"),
  ];
  return `${parts.filter(Boolean).join("\n\n")}\n`;
}

/** Markdown with formulas as $…$. With figures it becomes a ZIP that holds text and images. */
export async function exportMarkdown(
  files: Record<string, string>,
): Promise<{ blob: Blob; extension: "md" | "zip"; notes: string[] }> {
  const document = readDocument(files);
  const images = [
    ...[...document.body.querySelectorAll("img")].map(imageFile),
    ...[...document.body.querySelectorAll(".paper-print-only")].map(
      (item) => item.getAttribute("data-name") ?? "",
    ),
  ].filter((name) => files[name] !== undefined);
  const text = toMarkdown(document);
  if (!images.length)
    return {
      blob: new Blob([text], { type: "text/markdown" }),
      extension: "md",
      notes: document.errors,
    };
  const zip = new JSZip();
  zip.file("dokument.md", text);
  for (const name of new Set(images))
    zip.file(name, dataUrlBase64(files[name] ?? ""), { base64: true });
  return {
    blob: await zip.generateAsync({ type: "blob", compression: "DEFLATE" }),
    extension: "zip",
    notes: document.errors,
  };
}
