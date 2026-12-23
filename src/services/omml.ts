/** Turns the MathML that KaTeX writes into the formula format of Word, so formulas stay editable. */

export const escapeXml = (value: string): string =>
  value
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

const NARY = /^[∑∏∐∫∬∭∮⋃⋂⨁⨂⋁⋀]$/;
const ACCENTS: Record<string, string> = {
  "^": "\u0302",
  ˆ: "\u0302",
  "~": "\u0303",
  "˜": "\u0303",
  ˉ: "\u0305",
  "¯": "\u0305",
  "˙": "\u0307",
  "¨": "\u0308",
  ˇ: "\u030c",
  "˘": "\u0306",
  "´": "\u0301",
  ˊ: "\u0301",
  "`": "\u0300",
  ˋ: "\u0300",
  "⃗": "\u20d7",
  "→": "\u20d7",
};

function run(text: string, style = ""): string {
  if (!text) return "";
  return `<m:r>${style ? `<m:rPr>${style}</m:rPr>` : ""}<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr><m:t xml:space="preserve">${escapeXml(text)}</m:t></m:r>`;
}

function letterStyle(element: Element, text: string): string {
  const variant = element.getAttribute("mathvariant") ?? "";
  const script = /double-struck|fraktur|script|sans-serif|monospace/.exec(variant)?.[0];
  const bold = variant.includes("bold");
  const italic = variant ? variant.includes("italic") : [...text].length === 1;
  return `${script ? `<m:scr m:val="${script}"/>` : ""}<m:sty m:val="${bold ? (italic ? "bi" : "b") : italic ? "i" : "p"}"/>`;
}

const kids = (element: Element | undefined) => (element ? [...element.children] : []);
const arg = (tag: string, element: Element | undefined) =>
  `<m:${tag}>${element ? convert(element) : ""}</m:${tag}>`;

/** The bare symbol of an element that is nothing but one operator. */
function operator(element: Element | undefined): string {
  let current = element;
  while (current && current.localName !== "mo" && current.children.length === 1)
    current = current.children[0];
  return current?.localName === "mo" ? (current.textContent ?? "") : "";
}

/** A sum or integral with its limits; `operand` is what it applies to. */
function nary(element: Element, operand: string): string {
  const [base, second, third] = kids(element);
  const kind = element.localName;
  const low = kind === "msup" || kind === "mover" ? undefined : second;
  const high = kind === "msup" || kind === "mover" ? second : third;
  const beside = kind.startsWith("ms");
  return `<m:nary><m:naryPr><m:chr m:val="${escapeXml(operator(base))}"/><m:limLoc m:val="${beside ? "subSup" : "undOvr"}"/>${low ? "" : '<m:subHide m:val="1"/>'}${high ? "" : '<m:supHide m:val="1"/>'}</m:naryPr>${arg("sub", low)}${arg("sup", high)}<m:e>${operand || run("\u200b")}</m:e></m:nary>`;
}

function row(children: Element[]): string {
  const first = children[0];
  const last = children[children.length - 1];
  const fenced = (element: Element | undefined) =>
    element?.localName === "mo" && element.getAttribute("fence") === "true";
  if (children.length > 1 && fenced(first)) {
    const closed = fenced(last);
    const inside = children.slice(1, closed ? -1 : undefined);
    return `<m:d><m:dPr><m:begChr m:val="${escapeXml(first?.textContent ?? "")}"/><m:endChr m:val="${closed ? escapeXml(last?.textContent ?? "") : ""}"/></m:dPr><m:e>${row(inside)}</m:e></m:d>`;
  }
  let out = "";
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (!child) continue;
    if (
      /^(munderover|munder|mover|msubsup|msub|msup)$/.test(child.localName) &&
      NARY.test(operator(child.children[0]))
    ) {
      const next = children[i + 1];
      const takes = next !== undefined && next.localName !== "mo";
      out += nary(child, takes ? convert(next) : "");
      if (takes) i++;
    } else out += convert(child);
  }
  return out;
}

function matrix(element: Element): string {
  const rows = kids(element).map((line) =>
    kids(line).filter((cell) => !/mtr-glue|mml-eqn-num/.test(cell.getAttribute("class") ?? "")),
  );
  const width = Math.max(1, ...rows.map((cells) => cells.length));
  const align = (element.getAttribute("columnalign") ?? "center").split(" ");
  const columns = Array.from(
    { length: width },
    (_, i) =>
      `<m:mc><m:mcPr><m:count m:val="1"/><m:mcJc m:val="${align[i] ?? align[align.length - 1] ?? "center"}"/></m:mcPr></m:mc>`,
  ).join("");
  return `<m:m><m:mPr><m:mcs>${columns}</m:mcs></m:mPr>${rows
    .map(
      (cells) =>
        `<m:mr>${Array.from({ length: width }, (_, i) => arg("e", cells[i])).join("")}</m:mr>`,
    )
    .join("")}</m:m>`;
}

function convert(element: Element): string {
  const children = kids(element);
  const [a, b, c] = children;
  const text = element.textContent ?? "";
  switch (element.localName) {
    case "annotation":
    case "mspace":
    case "mphantom":
      return "";
    case "mi":
      return run(text, letterStyle(element, text));
    case "mn":
      return run(
        text,
        element.getAttribute("mathvariant")?.includes("bold")
          ? '<m:sty m:val="b"/>'
          : '<m:sty m:val="p"/>',
      );
    case "mo":
      return text === "\u2061" ? run("\u2009") : run(text, '<m:sty m:val="p"/>');
    case "mtext":
      return run(text, "<m:nor/>");
    case "mfrac": {
      const bare = /^0(px|em|pt)?$/.test(element.getAttribute("linethickness") ?? "");
      return `<m:f>${bare ? '<m:fPr><m:type m:val="noBar"/></m:fPr>' : ""}${arg("num", a)}${arg("den", b)}</m:f>`;
    }
    case "msqrt":
      return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${row(children)}</m:e></m:rad>`;
    case "mroot":
      return `<m:rad>${arg("deg", b)}${arg("e", a)}</m:rad>`;
    case "msup":
    case "msub":
    case "msubsup":
      if (NARY.test(operator(a))) return nary(element, "");
      if (element.localName === "msup") return `<m:sSup>${arg("e", a)}${arg("sup", b)}</m:sSup>`;
      if (element.localName === "msub") return `<m:sSub>${arg("e", a)}${arg("sub", b)}</m:sSub>`;
      return `<m:sSubSup>${arg("e", a)}${arg("sub", b)}${arg("sup", c)}</m:sSubSup>`;
    case "mover":
    case "munder": {
      const over = element.localName === "mover";
      const mark = operator(b);
      if (NARY.test(operator(a))) return nary(element, "");
      if (/^[‾―_]$/.test(mark))
        return `<m:bar><m:barPr><m:pos m:val="${over ? "top" : "bot"}"/></m:barPr>${arg("e", a)}</m:bar>`;
      if (/^[⏞⏟]$/.test(mark))
        return `<m:groupChr><m:groupChrPr><m:chr m:val="${mark}"/><m:pos m:val="${over ? "top" : "bot"}"/></m:groupChrPr>${arg("e", a)}</m:groupChr>`;
      const accent = over ? ACCENTS[mark] : undefined;
      if (accent)
        return `<m:acc><m:accPr><m:chr m:val="${accent}"/></m:accPr>${arg("e", a)}</m:acc>`;
      return over
        ? `<m:limUpp>${arg("e", a)}${arg("lim", b)}</m:limUpp>`
        : `<m:limLow>${arg("e", a)}${arg("lim", b)}</m:limLow>`;
    }
    case "munderover":
      if (NARY.test(operator(a))) return nary(element, "");
      return `<m:limUpp><m:e><m:limLow>${arg("e", a)}${arg("lim", b)}</m:limLow></m:e>${arg("lim", c)}</m:limUpp>`;
    case "mtable":
      return matrix(element);
    default:
      return row(children);
  }
}

const omath = (content: string) => `<m:oMath>${content || run(" ")}</m:oMath>`;

export type MathLine = { math: string; number: string };

/** The lines of a formula with their equation numbers; most formulas are one line. */
export function formulaLines(katex: Element): MathLine[] {
  const math = katex.querySelector("math");
  const content = math?.querySelector("semantics")?.firstElementChild;
  if (!content) return [];
  if (content.localName === "mtable" && content.getAttribute("width") === "100%") {
    const cells = kids(content.firstElementChild ?? undefined);
    return [
      {
        math: omath(cells[1] ? convert(cells[1]) : ""),
        number: (cells[3]?.textContent ?? "").trim(),
      },
    ];
  }
  const source = math?.querySelector("annotation")?.textContent ?? "";
  if (content.localName === "mtable" && /^\s*\\begin\{(align|gather|alignat)\*?\}/.test(source)) {
    // The numbers of a multi-line formula stand only in its source, in the order of the lines.
    const numbers = [...source.matchAll(/\\tag\{([^}]*)\}/g)].map((match) => `(${match[1]})`);
    return kids(content).map((line) => {
      const cells = kids(line);
      const numbered = cells.some((cell) => cell.getAttribute("class") === "mml-eqn-num");
      return {
        math: omath(cells.map(convert).join("")),
        number: numbered ? (numbers.shift() ?? "") : "",
      };
    });
  }
  return [{ math: omath(convert(content)), number: "" }];
}
