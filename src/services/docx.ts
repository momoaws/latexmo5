import { t } from "@/lib/i18n";
import JSZip from "jszip";
import { dataUrlBase64, isImageDataUrl } from "./assets";
import { formulaSource, imageFile, readDocument, type ConvertibleDocument } from "./document-model";
import { escapeXml, formulaLines } from "./omml";

const EMU_PER_CM = 360_000;
const TEXT_WIDTH_CM = 16;
const TEXT_HEIGHT_CM = 22;
const TWIPS = 9071; // text width in twentieths of a point

export type Picture = { bytes: string; type: "png" | "jpeg"; width: number; height: number };
type Pictures = Map<string, Picture>;

/** Pixel size of a PNG or JPEG, read from its own header; null when it is neither. */
export function pictureSize(base64: string): Omit<Picture, "bytes"> | null {
  const data = atob(base64);
  const at = (i: number) => data.charCodeAt(i);
  const short = (i: number) => (at(i) << 8) | at(i + 1);
  if (data.startsWith("\u0089PNG"))
    return {
      type: "png",
      width: short(16) * 65536 + short(18),
      height: short(20) * 65536 + short(22),
    };
  if (at(0) !== 0xff || at(1) !== 0xd8) return null;
  for (let i = 2; i < data.length - 9;) {
    if (at(i) !== 0xff) return null;
    const marker = at(i + 1);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return { type: "jpeg", height: short(i + 5), width: short(i + 7) };
    i += marker === 0xff ? 1 : 2 + short(i + 2);
  }
  return null;
}

/** Word does not draw SVG and WebP everywhere, so the browser paints them as PNG first. */
async function paintAsPng(dataUrl: string): Promise<Picture | null> {
  if (typeof document === "undefined") return null;
  try {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    const scale = dataUrl.startsWith("data:image/svg") ? 3 : 1;
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(4000, (image.naturalWidth || 600) * scale);
    canvas.height = Math.round(
      (canvas.width * (image.naturalHeight || 400)) / (image.naturalWidth || 600),
    );
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const bytes = dataUrlBase64(canvas.toDataURL("image/png"));
    return { bytes, type: "png", width: canvas.width / scale, height: canvas.height / scale };
  } catch {
    return null;
  }
}

async function loadPictures(
  files: Record<string, string>,
  doc: ConvertibleDocument,
): Promise<Pictures> {
  const pictures: Pictures = new Map();
  for (const image of doc.body.querySelectorAll("img")) {
    const name = imageFile(image);
    const data = files[name];
    if (pictures.has(name) || !isImageDataUrl(data)) continue;
    const bytes = dataUrlBase64(data);
    const size = /\.(png|jpe?g)$/i.test(name) ? pictureSize(bytes) : null;
    const picture = size ? { bytes, ...size } : await paintAsPng(data);
    if (picture) pictures.set(name, picture);
  }
  return pictures;
}

type Format = {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  code?: boolean;
  caps?: boolean;
  raise?: "superscript" | "subscript";
  link?: boolean;
  strike?: boolean;
  /** Text colour and shading as RRGGBB. */
  color?: string;
  fill?: string;
};

/** A colour the preview wrote into a style attribute, as Word wants it. */
const cssColor = (element: Element, property: "color" | "background-color"): string | undefined =>
  new RegExp(`(?:^|;)\\s*${property}:#([0-9A-F]{6})`).exec(element.getAttribute("style") ?? "")?.[1];

class Writer {
  links: string[] = [];
  media: Array<{ name: string; picture: Picture }> = [];
  lists: Array<"ul" | "ol"> = [];
  missing: string[] = [];
  private shapes = 0;
  constructor(
    readonly pictures: Pictures,
    readonly english: boolean,
  ) {}

  run(text: string, format: Format): string {
    if (!text) return "";
    const props = [
      format.link && '<w:rStyle w:val="Hyperlink"/>',
      format.code && '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/>',
      format.bold && "<w:b/>",
      format.italic && "<w:i/>",
      format.caps && "<w:smallCaps/>",
      format.strike && "<w:strike/>",
      format.color && `<w:color w:val="${format.color}"/>`,
      format.underline && '<w:u w:val="single"/>',
      format.fill && `<w:shd w:val="clear" w:color="auto" w:fill="${format.fill}"/>`,
      format.raise && `<w:vertAlign w:val="${format.raise}"/>`,
    ].filter(Boolean);
    return `<w:r>${props.length ? `<w:rPr>${props.join("")}</w:rPr>` : ""}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
  }

  inline(node: Node, format: Format = {}): string {
    if (node.nodeType === 3)
      return this.run((node.textContent ?? "").replace(/[ \t\n]+/g, " "), format);
    if (node.nodeType !== 1) return "";
    const element = node as Element;
    const inner = (more: Format = {}) =>
      [...element.childNodes].map((child) => this.inline(child, { ...format, ...more })).join("");
    if (formulaSource(element) !== null) {
      const lines = formulaLines(element);
      return lines.length
        ? lines.map((line) => line.math).join("")
        : this.run(element.textContent ?? "", { ...format, code: true });
    }
    if (element.classList.contains("paper-footnote-mark"))
      return `<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="${Number(element.textContent)}"/></w:r>`;
    if (element.classList.contains("paper-print-only")) {
      const name = element.getAttribute("data-name") ?? "";
      this.missing.push(name);
      return this.run(
        this.english ? `[Insert figure ${name}]` : `[Abbildung ${name} hier einfügen]`,
        { ...format, italic: true },
      );
    }
    switch (element.localName) {
      case "strong":
        return inner({ bold: true });
      case "em":
        return inner({ italic: !format.italic });
      case "u":
        return inner({ underline: true });
      case "s":
        return inner({ strike: true });
      case "mark":
        return inner({ fill: "FFFF00" });
      case "code":
        return inner({ code: true });
      case "sup":
        return inner({ raise: "superscript" });
      case "sub":
        return inner({ raise: "subscript" });
      case "br":
        return "<w:r><w:br/></w:r>";
      case "img":
        return this.image(element);
      case "a": {
        const href = element.getAttribute("href");
        if (!href) return inner();
        this.links.push(href);
        return `<w:hyperlink r:id="link${this.links.length}">${inner({ link: true })}</w:hyperlink>`;
      }
      default: {
        const color = cssColor(element, "color");
        const fill = cssColor(element, "background-color");
        return inner({
          ...(element.classList.contains("paper-smallcaps") ? { caps: true } : {}),
          ...(color ? { color } : {}),
          ...(fill ? { fill } : {}),
        });
      }
    }
  }

  image(element: Element): string {
    const name = imageFile(element);
    const picture = this.pictures.get(name);
    if (!picture) {
      this.missing.push(name);
      return this.run(
        this.english ? `[Insert figure ${name}]` : `[Abbildung ${name} hier einfügen]`,
        { italic: true },
      );
    }
    let index = this.media.findIndex((item) => item.name === name);
    if (index < 0) index = this.media.push({ name, picture }) - 1;
    const wanted = /width:\s*([\d.]+)(%|cm|mm|in|pt|px|em)/.exec(
      element.getAttribute("style") ?? "",
    );
    const unit: Record<string, number> = {
      "%": TEXT_WIDTH_CM / 100,
      cm: 1,
      mm: 0.1,
      in: 2.54,
      pt: 0.0353,
      px: 0.02646,
      em: 0.42,
    };
    const ratio = (picture.height || 1) / (picture.width || 1);
    let width = wanted
      ? Number(wanted[1]) * (unit[wanted[2] ?? "cm"] ?? 1)
      : picture.width * 0.02646;
    width = Math.max(0.2, Math.min(width, TEXT_WIDTH_CM, TEXT_HEIGHT_CM / ratio));
    const cx = Math.round(width * EMU_PER_CM);
    const cy = Math.max(1, Math.round(width * ratio * EMU_PER_CM));
    const id = ++this.shapes;
    const label = escapeXml(name);
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="${label}" descr="${label}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${label}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="image${index + 1}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }

  paragraph(content: string, style = "", extra = ""): string {
    // A line break in the source before the first word is no space in the text.
    const text = content.replace(
      /^(<w:r>(?:<w:rPr>(?:(?!<\/w:rPr>).)*<\/w:rPr>)?<w:t xml:space="preserve">) +/,
      "$1",
    );
    const props = `${style ? `<w:pStyle w:val="${style}"/>` : ""}${extra}`;
    return `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ""}${text}</w:p>`;
  }

  /** `style` and `extra` apply to ordinary paragraphs, for instance those inside a list item. */
  blocks(parent: Element, style = "", extra = ""): string {
    let out = "";
    let run = "";
    const flush = () => {
      if (
        run
          .replace(/<w:t xml:space="preserve">\s*<\/w:t>/g, "")
          .match(/<w:t |<m:|<w:drawing|<w:footnote/)
      )
        out += this.paragraph(run, style, extra);
      run = "";
    };
    for (const node of parent.childNodes) {
      const block = node.nodeType === 1 ? (node as Element) : null;
      if (!block?.matches("p,h2,h3,h4,h5,ul,ol,dl,table,figure,blockquote,pre,div,section,nav")) {
        run += this.inline(node);
        continue;
      }
      flush();
      out += this.block(block, style, extra);
    }
    flush();
    return out;
  }

  list(element: Element, level: number): string {
    this.lists.push(element.localName === "ol" ? "ol" : "ul");
    const number = this.lists.length;
    return [...element.children]
      .map((item) => {
        // Only the first paragraph of an item carries the bullet; the rest is indented below it.
        const nested = [...item.children].filter((child) => child.matches("ul,ol"));
        nested.forEach((child) => child.remove());
        const bullet = `<w:numPr><w:ilvl w:val="${Math.min(level, 3)}"/><w:numId w:val="${number}"/></w:numPr>`;
        const first =
          this.blocks(item, "ListParagraph", bullet) || this.paragraph("", "ListParagraph", bullet);
        let seen = false;
        const text = first.split(bullet).reduce((all, part) => {
          if (!all) return part;
          if (!seen) {
            seen = true;
            return `${all}${bullet}${part}`;
          }
          return `${all}<w:ind w:left="${720 * (Math.min(level, 3) + 1)}"/>${part}`;
        }, "");
        return text + nested.map((child) => this.list(child, level + 1)).join("");
      })
      .join("");
  }

  table(element: Element): string {
    const rows = [...element.querySelectorAll("tr")];
    const span = (cell: Element) => Math.max(1, Number(cell.getAttribute("colspan") ?? 1));
    const width = Math.max(
      1,
      ...rows.map((row) => [...row.children].reduce((sum, cell) => sum + span(cell), 0)),
    );
    const column = Math.floor(TWIPS / width);
    const rule = (row: Element, side: string) =>
      row.classList.contains(`rule-${side}-heavy`)
        ? 12
        : row.classList.contains(`rule-${side}-light`)
          ? 4
          : 0;
    const body = rows
      .map((row) => {
        const top = rule(row, "above");
        const bottom = rule(row, "below");
        const borders = `${top ? `<w:top w:val="single" w:sz="${top}" w:space="0" w:color="000000"/>` : ""}${bottom ? `<w:bottom w:val="single" w:sz="${bottom}" w:space="0" w:color="000000"/>` : ""}`;
        const cells = [...row.children]
          .map((cell) => {
            const align =
              /text-align:\s*(\w+)/.exec(cell.getAttribute("style") ?? "")?.[1] ?? "left";
            const n = span(cell);
            const fill = cssColor(cell, "background-color");
            return `<w:tc><w:tcPr><w:tcW w:w="${column * n}" w:type="dxa"/>${n > 1 ? `<w:gridSpan w:val="${n}"/>` : ""}${borders ? `<w:tcBorders>${borders}</w:tcBorders>` : ""}${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ""}</w:tcPr>${this.paragraph([...cell.childNodes].map((child) => this.inline(child)).join(""), "TableText", `<w:jc w:val="${align}"/>`)}</w:tc>`;
          })
          .join("");
        return `<w:tr>${cells}</w:tr>`;
      })
      .join("");
    return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:jc w:val="center"/></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${column}"/>`.repeat(width)}</w:tblGrid>${body}</w:tbl>${this.paragraph("", "TableText")}`;
  }

  block(element: Element, style = "", extra = ""): string {
    const kind = element.localName;
    const children = () => [...element.childNodes].map((child) => this.inline(child)).join("");
    if (/^h[2-5]$/.test(kind)) return this.paragraph(children(), `Heading${Number(kind[1]) - 1}`);
    if (kind === "p") return this.paragraph(children(), style, extra);
    if (kind === "ul" || kind === "ol") return this.list(element, 0);
    if (kind === "dl")
      return [...element.querySelectorAll(":scope > dt")]
        .map((term) => {
          const text = term.nextElementSibling;
          const lead = `${[...term.childNodes].map((child) => this.inline(child, { bold: true })).join("")}${this.run(" ", {})}`;
          const rest = text ? this.blocks(text) : "";
          const start = /^<w:p>(<w:pPr>.*?<\/w:pPr>)?/.exec(rest);
          return start
            ? `${start[0]}${lead}${rest.slice(start[0].length)}`
            : this.paragraph(lead) + rest;
        })
        .join("");
    if (kind === "table") return this.table(element);
    if (kind === "blockquote") return this.blocks(element, "Quote");
    if (kind === "pre")
      return this.paragraph(
        (element.textContent ?? "")
          .split("\n")
          .map((line) => this.run(line, {}))
          .join("<w:r><w:br/></w:r>"),
        "Code",
      );
    if (kind === "nav") return this.contents(element);
    if (kind === "figure") {
      const caption = element.querySelector(":scope > figcaption");
      const above = caption !== null && element.firstElementChild === caption;
      const label = caption
        ? this.paragraph(
            [...caption.childNodes].map((child) => this.inline(child)).join(""),
            "Caption",
            above ? "<w:keepNext/>" : "",
          )
        : "";
      caption?.remove();
      const inner = this.blocks(element, "Figure");
      return above ? label + inner : inner + label;
    }
    if (element.classList.contains("paper-center")) return this.blocks(element, "Figure");
    if (element.classList.contains("paper-equation")) {
      const katex = element.querySelector(".katex");
      const lines = katex ? formulaLines(katex) : [];
      if (!lines.length) return this.paragraph(this.run(element.textContent ?? "", { code: true }));
      const tab = "<w:r><w:tab/></w:r>";
      return lines
        .map((line) =>
          line.number
            ? this.paragraph(`${tab}${line.math}${tab}${this.run(line.number, {})}`, "Equation")
            : this.paragraph(`<m:oMathPara>${line.math}</m:oMathPara>`),
        )
        .join("");
    }
    if (element.classList.contains("paper-bibliography")) {
      const heading = this.paragraph(
        this.run(this.english ? "References" : "Literaturverzeichnis", {}),
        "Heading1",
      );
      return (
        heading +
        [...element.querySelectorAll("li")]
          .map((item) => {
            const number = item.querySelector("span")?.textContent ?? "";
            const text = item.querySelector("div");
            return this.paragraph(
              `${number ? `${this.run(number, {})}<w:r><w:tab/></w:r>` : ""}${text ? [...text.childNodes].map((child) => this.inline(child)).join("") : ""}`,
              "Bibliography",
            );
          })
          .join("")
      );
    }
    return this.blocks(element, style, extra);
  }

  /** A real Word table of contents; Word fills in the page numbers when it is updated. */
  contents(element: Element): string {
    const items = [...element.querySelectorAll("li")];
    const heading = element.querySelector("h2")?.textContent ?? "";
    // Word can only build the table of contents by itself; the other lists are plain text.
    if (element.classList.contains("paper-floats"))
      return [
        this.paragraph(this.run(heading, {}), "TOCHeading"),
        ...items.map((item) => {
          const number = item.querySelector("a > span")?.textContent ?? "";
          return this.paragraph(this.run(`${number}  ${(item.textContent ?? "").slice(number.length)}`, {}), "TOC1");
        }),
      ].join("");
    const field = (type: string) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;
    const open = `${field("begin")}<w:r><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h \\z \\u </w:instrText></w:r>${field("separate")}`;
    const rows = items.map((item, index) => {
      const level = /level-(\d)/.exec(item.className)?.[1] ?? "1";
      const number = item.querySelector("a > span")?.textContent ?? "";
      const title = (item.textContent ?? "").slice(number.length);
      return this.paragraph(
        `${index === 0 ? open : ""}${this.run(number ? `${number}  ${title}` : title, {})}${index === items.length - 1 ? field("end") : ""}`,
        `TOC${level}`,
      );
    });
    return (
      this.paragraph(this.run(this.english ? "Contents" : "Inhaltsverzeichnis", {}), "TOCHeading") +
      rows.join("")
    );
  }
}

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const CONTENT = "application/vnd.openxmlformats-officedocument.wordprocessingml";

function styles(english: boolean): string {
  const style = (id: string, name: string, paragraph: string, text = "", based = "Normal") =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>${based ? `<w:basedOn w:val="${based}"/>` : ""}${paragraph ? `<w:pPr>${paragraph}</w:pPr>` : ""}${text ? `<w:rPr>${text}</w:rPr>` : ""}</w:style>`;
  const heading = (level: number, size: number) =>
    style(
      `Heading${level}`,
      `heading ${level}`,
      `<w:keepNext/><w:spacing w:before="${level === 1 ? 360 : 240}" w:after="120" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/><w:outlineLvl w:val="${level - 1}"/>`,
      `<w:b/><w:sz w:val="${size}"/>`,
    );
  return `${XML}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:lang w:val="${english ? "en-US" : "de-DE"}"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr></w:style>${[
    style(
      "Title",
      "Title",
      '<w:spacing w:before="240" w:after="240" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>',
      '<w:b/><w:sz w:val="40"/>',
    ),
    style("Author", "Author", '<w:jc w:val="center"/>'),
    style(
      "AbstractHeading",
      "Abstract Heading",
      '<w:keepNext/><w:spacing w:before="240"/><w:jc w:val="center"/>',
      "<w:b/>",
    ),
    heading(1, 32),
    heading(2, 28),
    heading(3, 26),
    heading(4, 24),
    style("ListParagraph", "List Paragraph", ""),
    style("Quote", "Quote", '<w:ind w:left="567" w:right="567"/>'),
    style(
      "Code",
      "Code",
      '<w:shd w:val="clear" w:color="auto" w:fill="F3F3F3"/><w:spacing w:line="240" w:lineRule="auto"/><w:jc w:val="left"/>',
      '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/><w:sz w:val="19"/>',
    ),
    style("Figure", "Figure", '<w:keepNext/><w:jc w:val="center"/>'),
    style(
      "Caption",
      "caption",
      '<w:spacing w:after="240" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>',
      '<w:sz w:val="21"/>',
    ),
    style(
      "TableText",
      "Table Text",
      '<w:spacing w:before="40" w:after="40" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/>',
      '<w:sz w:val="22"/>',
    ),
    style(
      "Equation",
      "Equation",
      `<w:tabs><w:tab w:val="center" w:pos="${Math.round(TWIPS / 2)}"/><w:tab w:val="right" w:pos="${TWIPS}"/></w:tabs><w:jc w:val="left"/>`,
    ),
    style(
      "Bibliography",
      "Bibliography",
      '<w:tabs><w:tab w:val="left" w:pos="567"/></w:tabs><w:ind w:left="567" w:hanging="567"/><w:jc w:val="left"/>',
    ),
    style(
      "FootnoteText",
      "footnote text",
      '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>',
      '<w:sz w:val="20"/>',
    ),
    style(
      "TOCHeading",
      "TOC Heading",
      '<w:spacing w:before="360"/><w:jc w:val="left"/>',
      '<w:b/><w:sz w:val="32"/>',
    ),
    ...[1, 2, 3].map((level) =>
      style(
        `TOC${level}`,
        `toc ${level}`,
        `<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${TWIPS}"/></w:tabs><w:spacing w:after="60"/><w:ind w:left="${(level - 1) * 284}"/><w:jc w:val="left"/>`,
      ),
    ),
  ].join(
    "",
  )}<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style><w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style></w:styles>`;
}

function numbering(lists: Array<"ul" | "ol">): string {
  const levels = (ordered: boolean) =>
    [0, 1, 2, 3]
      .map((level) => {
        const format = ordered
          ? (["decimal", "lowerLetter", "lowerRoman", "decimal"][level] ?? "decimal")
          : "bullet";
        const text = ordered ? `%${level + 1}${level === 1 ? ")" : "."}` : level % 2 ? "–" : "•";
        return `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (level + 1)}" w:hanging="360"/></w:pPr></w:lvl>`;
      })
      .join("");
  return `${XML}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0">${levels(false)}</w:abstractNum><w:abstractNum w:abstractNumId="1">${levels(true)}</w:abstractNum>${lists
    .map(
      (kind, index) =>
        `<w:num w:numId="${index + 1}"><w:abstractNumId w:val="${kind === "ol" ? 1 : 0}"/>${kind === "ol" ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : ""}</w:num>`,
    )
    .join("")}</w:numbering>`;
}

/** The parts of a .docx file by their path. */
export function buildDocx(doc: ConvertibleDocument, pictures: Pictures) {
  const writer = new Writer(pictures, doc.english);
  const inner = (element: HTMLElement) =>
    [...element.childNodes].map((node) => writer.inline(node)).join("");
  const has = (element: HTMLElement) => Boolean(element.textContent?.trim());
  const body = [
    has(doc.title) ? writer.paragraph(inner(doc.title), "Title") : "",
    has(doc.author) ? writer.paragraph(inner(doc.author), "Author") : "",
    has(doc.date) ? writer.paragraph(inner(doc.date), "Author") : "",
    has(doc.abstract)
      ? writer.paragraph(
          writer.run(doc.english ? "Abstract" : "Zusammenfassung", {}),
          "AbstractHeading",
        ) + writer.paragraph(inner(doc.abstract), "Quote")
      : "",
    writer.blocks(doc.body),
  ].join("");
  // Links inside footnotes belong to the footnote part, so they are counted separately.
  const notes = new Writer(pictures, doc.english);
  const footnotes = [...doc.footnotes]
    .map(
      ([n, note]) =>
        `<w:footnote w:id="${n}">${notes.paragraph(`<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r>${notes.run(" ", {})}${[...note.childNodes].map((node) => notes.inline(node)).join("")}`, "FootnoteText")}</w:footnote>`,
    )
    .join("");
  const linkRels = (links: string[]) =>
    links
      .map(
        (href, i) =>
          `<Relationship Id="link${i + 1}" Type="${REL}/hyperlink" Target="${escapeXml(href)}" TargetMode="External"/>`,
      )
      .join("");
  const rels = (content: string) =>
    `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${content}</Relationships>`;
  const parts: Record<string, string> = {
    "[Content_Types].xml": `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="${CONTENT}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${CONTENT}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${CONTENT}.numbering+xml"/><Override PartName="/word/footnotes.xml" ContentType="${CONTENT}.footnotes+xml"/></Types>`,
    "_rels/.rels": rels(
      `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/>`,
    ),
    "word/document.xml": `${XML}<w:document ${NS}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1418" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    "word/styles.xml": styles(doc.english),
    "word/numbering.xml": numbering(writer.lists),
    "word/footnotes.xml": `${XML}<w:footnotes ${NS}><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>${footnotes}</w:footnotes>`,
    "word/_rels/document.xml.rels": rels(
      `<Relationship Id="styles" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="numbering" Type="${REL}/numbering" Target="numbering.xml"/><Relationship Id="footnotes" Type="${REL}/footnotes" Target="footnotes.xml"/>${writer.media
        .map(
          ({ picture }, i) =>
            `<Relationship Id="image${i + 1}" Type="${REL}/image" Target="media/image${i + 1}.${picture.type}"/>`,
        )
        .join("")}${linkRels(writer.links)}`,
    ),
    "word/_rels/footnotes.xml.rels": rels(linkRels(notes.links)),
  };
  return {
    parts,
    media: writer.media,
    missing: [...new Set([...writer.missing, ...notes.missing])],
  };
}

/** An editable Word file with real headings, footnotes, tables and formulas. */
export async function exportDocx(
  files: Record<string, string>,
): Promise<{ blob: Blob; notes: string[] }> {
  const doc = readDocument(files);
  const { parts, media, missing } = buildDocx(doc, await loadPictures(files, doc));
  const zip = new JSZip();
  for (const [name, content] of Object.entries(parts)) zip.file(name, content);
  media.forEach(({ picture }, i) =>
    zip.file(`word/media/image${i + 1}.${picture.type}`, picture.bytes, { base64: true }),
  );
  return {
    blob: await zip.generateAsync({
      type: "blob",
      compression: "DEFLATE",
      mimeType: `${CONTENT}.document`,
    }),
    notes: [
      ...doc.errors,
      ...(missing.length
        ? [
            t(
              "In Word von Hand einfügen (PDF und EPS lassen sich nicht einbetten): {0}.",
              missing.join(", "),
            ),
          ]
        : []),
    ],
  };
}
