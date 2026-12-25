import { t } from "@/lib/i18n";
import katex from "katex";
import "katex/contrib/mhchem";
import { isImageDataUrl, isPrintOnlyFigure } from "./assets";
import { findMainFile } from "./migrate";
import {
  mathColors,
  mixColor,
  modelColor,
  optionFor,
  readPalette,
  type Palette,
} from "./latex-colors";
import { expandMacros, noMacros, readMacros, type Macros } from "./macros";
import { angleHtml, numberHtml, quantityHtml, unitHtml } from "./siunitx";
import { formatBibEntry, parseBib, type BibEntry } from "./bibliography";
import {
  FIGURE_EXTENSIONS,
  TEX_EXTENSIONS,
  findInclusion,
  folderOf,
  graphicsFolders,
  resolveFile,
} from "./tex-refs";

export type OutlineItem = { title: string; level: number; file: string; line: number };
export type Diagnostic = {
  line: number;
  file: string;
  severity: "error" | "warning";
  message: string;
};
export type CompiledDocument = {
  /** LaTeX names figures, contents and so on in English unless babel loads German. */
  english: boolean;
  title: string;
  author: string;
  date: string;
  abstract: string;
  body: string;
  /** The body piece by piece, so the preview only has to redraw what changed. */
  blocks: string[];
  warnings: string[];
  diagnostics: Diagnostic[];
};
export type CompileOptions = {
  /** Maps an image file name to the URL the preview should load (defaults to its data URL). */
  assetUrl?: (name: string) => string | undefined;
  /** A picture of one page of a PDF figure; undefined while there is none. */
  figure?: (name: string, page: number) => FigurePicture | undefined;
};
/** `width` is the size LaTeX prints it in without further options, in pixels of the preview. */
export type FigurePicture = { url: string; width: number };

/** Whether LaTeX would name figures, contents and so on in English: its default without babel. */
export const isEnglish = (source: string): boolean =>
  !/\b(n?german|naustrian|nswissgerman)\b/.test(source);

export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}

export function resolveInputs(
  source: string,
  files: Record<string, string>,
  seen = new Set<string>(),
): string {
  return source.replace(/\\(?:input|include)\{([^}]+)\}/g, (_, path: string) => {
    const name = path.endsWith(".tex") ? path : `${path}.tex`;
    if (seen.has(name)) return `% Zirkuläre Einbindung: ${name}`;
    const text = files[name];
    if (text === undefined) return `% Datei fehlt: ${name}`;
    return resolveInputs(text, files, new Set([...seen, name]));
  });
}

/** The headings in the order of the finished document: an \input file stands where it is included. */
export function parseOutline(files: Record<string, string>): OutlineItem[] {
  const main = findMainFile(files);
  const flat = {
    lines: [] as string[],
    origins: [] as Origin[],
    verbatim: false,
    diagnostics: [] as Diagnostic[],
    visited: new Set<string>([main]),
  };
  flatten(main, files, new Set([main]), flat);
  // Files the document does not include (yet) stay reachable at the end.
  for (const file of Object.keys(files))
    if (file.endsWith(".tex") && !flat.visited.has(file)) {
      flat.verbatim = false;
      flat.visited.add(file);
      flatten(file, files, new Set([file]), flat);
    }
  return flat.lines.flatMap((line, index) => {
    const match = /\\(title|section|subsection)\*?\{([^}]+)\}/.exec(line);
    const origin = flat.origins[index];
    return match && origin
      ? [
          {
            title: (match[2] ?? "").replace(/\\\s?/g, " "),
            level: match[1] === "title" ? 0 : match[1] === "section" ? 1 : 2,
            ...origin,
          },
        ]
      : [];
  });
}

/** Every \label{...} defined in the project, for \ref completion. */
export function collectLabels(files: Record<string, string>): string[] {
  return [
    ...new Set(
      Object.entries(files)
        .filter(([name]) => name.endsWith(".tex"))
        .flatMap(([, text]) => [...text.matchAll(/\\label\{([^}]+)\}/g)].map((m) => m[1] ?? "")),
    ),
  ];
}

export function checkLayout(source: string): string[] {
  const problems: string[] = [];
  const stack: string[] = [];
  for (const match of source.matchAll(/\\(begin|end)\{([^}]+)\}/g)) {
    if (match[1] === "begin") stack.push(match[2] ?? "");
    else if (stack.pop() !== match[2])
      problems.push(t("Nicht zusammenpassende Umgebung: {0}", match[2]));
  }
  stack.forEach((name) => problems.push(t("Nicht geschlossene Umgebung: {0}", name)));
  if (source.split("\n").some((l) => /\S{95,}/.test(l)))
    problems.push(t("Lange untrennbare Zeichenfolge: mögliches Overfull \\hbox."));
  for (const match of source.matchAll(/\\begin\{figure\}([\s\S]*?)\\end\{figure\}/g)) {
    const label = /\\label\{([^}]+)\}/.exec(match[1] ?? "")?.[1];
    if (!label || !source.includes(`\\ref{${label}}`))
      problems.push(t("Abbildung ohne Verweis{0}.", label ? `: ${label}` : ""));
  }
  return [...new Set(problems)];
}

// ---------------------------------------------------------------------------
// Source flattening: \input files are spliced in and every line keeps its origin
// ---------------------------------------------------------------------------

type Origin = { file: string; line: number };
type Target = { text: string; id: string };
type Context = {
  english: boolean;
  files: Record<string, string>;
  assetUrl: (name: string) => string | undefined;
  picture: NonNullable<CompileOptions["figure"]>;
  figureFolders: string[];
  origin: (offset: number) => Origin;
  diagnostics: Diagnostic[];
  labels: Map<string, Target>;
  current: Target | null;
  refs: Array<{ label: string; eq: boolean; origin: Origin }>;
  bib: Map<string, BibEntry>;
  cited: string[];
  citeAll: boolean;
  footnotes: string[];
  toc: Array<{ level: number; number: string; title: string; id: string }>;
  sections: [number, number, number];
  /** Books and theses count sections within chapters. */
  chapters: boolean;
  unnumbered: number;
  equation: number;
  figure: number;
  table: number;
  theorems: Record<string, number>;
  /** The kinds of theorem the document defines itself. */
  ownTheorems: Macros["theorems"];
  algorithm: number;
  /** The float whose parts (a), (b) … are being counted. */
  part: { number: string; id: string; count: number } | null;
  colors: Palette;
  /** The first colour command, to say once that the package is missing. */
  colored: Origin | null;
  /** Set by \\rowcolors: from this row on, odd and even rows have these backgrounds. */
  rowColors: { from: number; odd: string; even: string } | null;
};

const VERBATIM = /\\(begin|end)\{(verbatim|lstlisting|minted)\*?\}/;

function flatten(
  name: string,
  files: Record<string, string>,
  seen: Set<string>,
  out: {
    lines: string[];
    origins: Origin[];
    verbatim: boolean;
    diagnostics: Diagnostic[];
    /** Collects every file that was spliced in. */
    visited?: Set<string>;
  },
  base = folderOf(name),
  subfile = false,
): void {
  out.visited?.add(name);
  // A \subfile is a small document of its own; only what is inside it belongs here.
  let outside = subfile;
  const push = (text: string, origin: Origin) => {
    out.lines.push(text);
    out.origins.push(origin);
  };
  (files[name] ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .forEach((raw, index) => {
      const origin = { file: name, line: index + 1 };
      const boundary = VERBATIM.exec(raw);
      if (out.verbatim || boundary?.[1] === "begin") {
        if (boundary) out.verbatim = boundary[1] === "begin" && !/\\end\{/.test(raw.slice(boundary.index + 1));
        push(raw, origin);
        return;
      }
      const line = raw.replace(/(^|[^\\])%.*$/, "$1");
      if (line !== raw && !line.trim()) return; // a comment-only line never breaks a paragraph
      if (subfile) {
        if (line.includes("\\begin{document}")) {
          outside = false;
          return;
        }
        if (line.includes("\\end{document}")) outside = true;
        if (outside) return;
      }
      let rest = line;
      for (let input = findInclusion(rest); input; input = findInclusion(rest)) {
        const path = `${input.folder}${input.path}`;
        const target =
          resolveFile(files, path, TEX_EXTENSIONS, [base, folderOf(name), ""]) ??
          (/\.\w+$/.test(path) ? path : `${path}.tex`);
        const before = rest.slice(0, input.index);
        rest = rest.slice(input.index + input.length);
        if (before.trim()) push(before, origin);
        if (seen.has(target))
          out.diagnostics.push({
            ...origin,
            severity: "error",
            message: t("Zirkuläre Einbindung: {0}", target),
          });
        else if (files[target] === undefined)
          out.diagnostics.push({ ...origin, severity: "error", message: t("Datei fehlt: {0}", target) });
        else
          flatten(
            target,
            files,
            new Set([...seen, target]),
            out,
            input.folder || input.subfile ? folderOf(target) : base,
            input.subfile,
          );
      }
      if (rest === line || rest.trim()) push(rest, origin);
    });
}

function environmentDiagnostics(lines: string[], origins: Origin[]): Diagnostic[] {
  const result: Diagnostic[] = [];
  const stack: Array<{ name: string; origin: Origin }> = [];
  let verbatim = false;
  lines.forEach((line, index) => {
    const origin = origins[index] ?? { file: "main.tex", line: index + 1 };
    for (const match of line.matchAll(/\\(begin|end)\{([^}]+)\}/g)) {
      const name = match[2] ?? "";
      const isVerbatim = /^(verbatim|lstlisting|minted)\*?$/.test(name);
      if (verbatim && !(match[1] === "end" && isVerbatim)) continue;
      if (match[1] === "begin") {
        stack.push({ name, origin });
        if (isVerbatim) verbatim = true;
      } else {
        verbatim = false;
        const matching = stack.map((open) => open.name).lastIndexOf(name);
        if (matching < 0) {
          result.push({
            ...origin,
            severity: "error",
            message: t("\\end{{0}} ohne passendes \\begin{{0}}.", name),
          });
          continue;
        }
        // Everything opened after the matching \begin was never closed: report it where it starts.
        for (const open of stack.splice(matching).slice(1))
          result.push({
            ...open.origin,
            severity: "error",
            message: t("Umgebung „{0}“ wird nicht geschlossen.", open.name),
          });
      }
    }
  });
  stack.forEach((open) =>
    result.push({
      ...open.origin,
      severity: "error",
      message: t("Umgebung „{0}“ wird nicht geschlossen.", open.name),
    }),
  );
  return result;
}

// ---------------------------------------------------------------------------
// Small parsing helpers
// ---------------------------------------------------------------------------

export function skipSpace(text: string, i: number): number {
  while (i < text.length && /\s/.test(text[i] ?? "")) i++;
  return i;
}

/** Reads a balanced {group} that starts at text[i]; returns its content and the index after it. */
export function readGroup(text: string, i: number): { content: string; end: number; start: number } | null {
  if (text[i] !== "{") return null;
  let depth = 0;
  for (let j = i; j < text.length; j++) {
    const ch = text[j];
    if (ch === "\\") j++;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0)
      return { content: text.slice(i + 1, j), end: j + 1, start: i + 1 };
  }
  return { content: text.slice(i + 1), end: text.length, start: i + 1 };
}

/** Takes front matter out of the text without moving anything, so lines keep their origin. */
function withoutFrontMatter(source: string): string {
  let text = source.replace(
    /\\begin\{(CCSXML|keyword|IEEEkeywords|highlights|graphicalabstract)\}[\s\S]*?\\end\{\1\}/g,
    (found) => found.replace(/[^\n]/g, " "),
  );
  const pattern = new RegExp(`\\\\(${Object.keys(FRONT_MATTER).join("|")})(?![a-zA-Z])\\*?`, "g");
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    let end = match.index + match[0].length;
    const count = FRONT_MATTER[match[1] ?? ""] ?? 0;
    for (let optional = readOptional(text, end); optional; optional = readOptional(text, end))
      end = optional.end;
    for (let n = 0; n < count; n++) {
      const group = readGroup(text, skipSpace(text, end));
      if (group) end = group.end;
    }
    text = blank(text, match.index, end);
    pattern.lastIndex = end;
  }
  return text;
}

export function readOptional(text: string, i: number): { content: string; end: number } | null {
  if (text[i] !== "[") return null;
  let depth = 0;
  for (let j = i + 1; j < text.length; j++) {
    const ch = text[j];
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (ch === "]" && depth <= 0) return { content: text.slice(i + 1, j), end: j + 1 };
  }
  return null;
}

/** Splits at separators that are not inside {groups} or nested environments. */
export function splitTopLevel(
  text: string,
  separator: (text: string, i: number) => number,
): Array<{ text: string; offset: number }> {
  const parts: Array<{ text: string; offset: number }> = [];
  let braces = 0;
  let envs = 0;
  let start = 0;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (braces === 0 && envs === 0) {
      const length = separator(text, i);
      if (length > 0) {
        parts.push({ text: text.slice(start, i), offset: start });
        i += length;
        start = i;
        continue;
      }
    }
    if (ch === "\\") {
      if (text.startsWith("\\begin{", i)) {
        envs++;
        i += 7;
      } else if (text.startsWith("\\end{", i)) {
        envs = Math.max(0, envs - 1);
        i += 5;
      } else i += 2;
      continue;
    }
    if (ch === "{") braces++;
    else if (ch === "}") braces = Math.max(0, braces - 1);
    i++;
  }
  parts.push({ text: text.slice(start), offset: start });
  return parts;
}

export const rowSeparator = (text: string, i: number): number => {
  if (text[i] !== "\\" || text[i + 1] !== "\\") return 0;
  let j = i + 2;
  if (text[j] === "*") j++;
  const optional = readOptional(text, j);
  return (optional ? optional.end : j) - i;
};
export const cellSeparator = (text: string, i: number): number => (text[i] === "&" ? 1 : 0);
const itemSeparator = (text: string, i: number): number =>
  text.startsWith("\\item", i) && !/[a-zA-Z]/.test(text[i + 5] ?? "") ? 5 : 0;

function findEnvEnd(
  text: string,
  env: string,
  from: number,
): { contentEnd: number; end: number } {
  const name = env.replace(/\*/g, "\\*");
  if (/^(verbatim|lstlisting|minted)/.test(env)) {
    const close = text.indexOf(`\\end{${env}}`, from);
    return close < 0
      ? { contentEnd: text.length, end: text.length }
      : { contentEnd: close, end: close + env.length + 6 };
  }
  const pattern = new RegExp(`\\\\(begin|end)\\{${name}\\}`, "g");
  pattern.lastIndex = from;
  let depth = 1;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    depth += match[1] === "begin" ? 1 : -1;
    if (depth === 0) return { contentEnd: match.index, end: match.index + match[0].length };
  }
  return { contentEnd: text.length, end: text.length };
}

/** Replaces a span with blanks of the same length so later offsets still point at the right line. */
function blank(text: string, from: number, to: number): string {
  return text.slice(0, from) + text.slice(from, to).replace(/[^\n]/g, " ") + text.slice(to);
}

const formulas = new Map<string, string>();
const MAX_FORMULAS = 5000;

function math(ctx: Context, expression: string, displayMode: boolean): string {
  const code = expression.replace(/\\ensuremath(?![a-zA-Z])\s*/g, "");
  const colored = mathColors(code, ctx.colors.names);
  // The preview is compiled again after every pause in typing, and hardly any formula has changed.
  const key = `${displayMode ? "D" : "I"}${colored}`;
  const known = formulas.get(key);
  if (known !== undefined) return known;
  const html = katex.renderToString(colored, { displayMode, throwOnError: false, trust: false });
  if (formulas.size >= MAX_FORMULAS) formulas.clear();
  formulas.set(key, html);
  return html;
}

function attrs(ctx: Context, offset: number, id?: string): string {
  const origin = ctx.origin(offset);
  return `${id ? ` id="${escapeHtml(id)}"` : ""} data-file="${escapeHtml(origin.file)}" data-line="${origin.line}"`;
}

function slug(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "-");
}

function safeUrl(url: string): string | null {
  const value = url.trim();
  return /^(https?:\/\/|mailto:)/i.test(value) ? value : null;
}

// ---------------------------------------------------------------------------
// Inline rendering
// ---------------------------------------------------------------------------

const ACCENTS: Record<string, string> = {
  '"': "\u0308",
  "'": "\u0301",
  "`": "\u0300",
  "^": "\u0302",
  "~": "\u0303",
};
const SYMBOLS: Record<string, string> = {
  LaTeX: "LaTeX",
  TeX: "TeX",
  ldots: "…",
  dots: "…",
  textbackslash: "\\",
  S: "§",
  ss: "ß",
  euro: "€",
  texteuro: "€",
  copyright: "©",
  glqq: "„",
  grqq: "“",
  quad: "\u2003",
  qquad: "\u2003\u2003",
  textbar: "|",
  textasciitilde: "~",
  ackname: "Acknowledgments",
  discintname: "Disclosure of Interests",
  degree: "°",
  textdegree: "°",
  checkmark: "✓",
  textregistered: "®",
  texttrademark: "™",
  pounds: "£",
  dag: "†",
  ddag: "‡",
  P: "¶",
  textperiodcentered: "·",
  textbullet: "•",
  textgreater: ">",
  textless: "<",
  textunderscore: "_",
  textendash: "–",
  textemdash: "—",
  textquotesingle: "'",
  lbrack: "[",
  rbrack: "]",
};
const WRAPPERS: Record<string, [string, string]> = {
  textbf: ["<strong>", "</strong>"],
  textit: ["<em>", "</em>"],
  emph: ["<em>", "</em>"],
  underline: ["<u>", "</u>"],
  texttt: ["<code>", "</code>"],
  textsc: ['<span class="paper-smallcaps">', "</span>"],
  textsuperscript: ["<sup>", "</sup>"],
  textsubscript: ["<sub>", "</sub>"],
  enquote: ["„", "“"],
  textrm: ["", ""],
  textsf: ["", ""],
  textnormal: ["", ""],
  textup: ["", ""],
  mbox: ["", ""],
  text: ["", ""],
  IEEEauthorblockN: ["", ""],
  IEEEauthorblockA: ["", ""],
  textsl: ["<em>", "</em>"],
  textmd: ["", ""],
  textquote: ["“", "”"],
  uline: ["<u>", "</u>"],
  uwave: ["<u>", "</u>"],
  ul: ["<u>", "</u>"],
  sout: ["<s>", "</s>"],
  xout: ["<s>", "</s>"],
  st: ["<s>", "</s>"],
  hl: ['<mark class="paper-highlight">', "</mark>"],
  fbox: ['<span class="paper-frame">', "</span>"],
  todo: ['<span class="paper-todo">', "</span>"],
  uppercase: ['<span class="paper-uppercase">', "</span>"],
  MakeUppercase: ['<span class="paper-uppercase">', "</span>"],
  Comment: ['<span class="paper-remark">▷ ', "</span>"],
  COMMENT: ['<span class="paper-remark">▷ ', "</span>"],
  // beamer and letters
  alert: ['<strong class="paper-alert">', "</strong>"],
  structure: ["<strong>", "</strong>"],
  only: ["", ""],
  onslide: ["", ""],
  uncover: ["", ""],
  visible: ["", ""],
  opening: ["", ""],
  closing: ["", ""],
  encl: ["", ""],
};
/** Switches that hold until the end of their group. */
const SWITCHES: Record<string, [string, string]> = {
  bfseries: ["<strong>", "</strong>"],
  itshape: ["<em>", "</em>"],
  slshape: ["<em>", "</em>"],
  em: ["<em>", "</em>"],
  ttfamily: ["<code>", "</code>"],
  scshape: ['<span class="paper-smallcaps">', "</span>"],
  ...Object.fromEntries(
    Object.entries({
      tiny: 0.5,
      scriptsize: 0.7,
      footnotesize: 0.8,
      small: 0.9,
      large: 1.2,
      Large: 1.44,
      LARGE: 1.73,
      huge: 2.07,
      Huge: 2.49,
    }).map(([name, size]): [string, [string, string]] => [
      name,
      [`<span style="font-size:${size}em">`, "</span>"],
    ]),
  ),
};
/** Layout switches that have no effect on the browser preview. */
const SILENT =
  /^(noindent|centering|raggedright|raggedleft|normalsize|normalfont|mdseries|upshape|rmfamily|sffamily|newpage|clearpage|cleardoublepage|pagebreak|medskip|bigskip|smallskip|hfill|vfill|maketitle|appendix|sloppy|par|item|protect|frontmatter|mainmatter|backmatter|nonumber|notag|indent|toprule|midrule|bottomrule|hline|pause|titlepage)$/;
const SILENT_WITH_ARGS: Record<string, number> = {
  vspace: 1,
  hspace: 1,
  setlength: 2,
  pagestyle: 1,
  thispagestyle: 1,
  definecolor: 3,
  providecolor: 3,
  colorlet: 2,
  pagecolor: 1,
  arrayrulecolor: 1,
  columncolor: 1,
  // What they scale, turn or box follows as a group and stays.
  resizebox: 2,
  scalebox: 1,
  rotatebox: 1,
  raisebox: 1,
  parbox: 1,
  makebox: 0,
  framebox: 0,
  centerline: 0,
  sisetup: 1,
  captionsetup: 1,
  lstset: 1,
  soulregister: 2,
  sethlcolor: 1,
  linespread: 1,
  setstretch: 1,
  listoftodos: 0,
  makeglossaries: 0,
  caption: 1,
  usepackage: 1,
  bibliographystyle: 1,
  setcounter: 2,
  addtocounter: 2,
  phantom: 1,
  pagenumbering: 1,
  hypersetup: 1,
  rule: 2,
  addcontentsline: 3,
  thanks: 1,
  inst: 1,
  orcidID: 1,
  corref: 1,
  fnref: 1,
  tnoteref: 1,
  Description: 1,
};
/** What publisher classes and \maketitle need to know; it is no text of the document itself. */
const FRONT_MATTER: Record<string, number> = {
  title: 1,
  subtitle: 1,
  titlerunning: 1,
  author: 1,
  authorrunning: 1,
  date: 1,
  institute: 1,
  affiliation: 1,
  address: 1,
  email: 1,
  ead: 1,
  orcid: 1,
  keywords: 1,
  journal: 1,
  markboth: 2,
  tnotetext: 1,
  cortext: 1,
  fntext: 1,
  authornote: 1,
  authornotemark: 0,
  setcopyright: 1,
  copyrightyear: 1,
  acmYear: 1,
  acmMonth: 1,
  acmDOI: 1,
  acmISBN: 1,
  acmPrice: 1,
  acmJournal: 1,
  acmVolume: 1,
  acmNumber: 1,
  acmArticle: 1,
  acmConference: 3,
  ccsdesc: 1,
  received: 1,
  renewcommand: 2,
  IEEEoverridecommandlockouts: 0,
  IEEEpeerreviewmaketitle: 0,
};
const CITE = /^(cite[a-zA-Z]*|parencite|textcite|autocite|footcite|nocite)$/;
const REF = /^(ref|eqref|autoref|cref|Cref|pageref|nameref)$/;

function renderImage(ctx: Context, options: string, name: string, offset: number): string {
  const wanted = name.trim();
  const base = wanted.split("/").pop() ?? wanted;
  const names = Object.keys(ctx.files);
  const near = folderOf(ctx.origin(offset).file);
  const match =
    resolveFile(ctx.files, wanted, FIGURE_EXTENSIONS, ["", ...ctx.figureFolders, near]) ??
    names.find((n) => /\.(png|jpe?g|svg|webp|pdf|eps)$/i.test(n) && n.replace(/\.[^.]+$/, "") === wanted) ??
    names.find((n) => (n.split("/").pop() ?? n).toLowerCase() === base.toLowerCase()) ??
    names.find(
      (n) =>
        /\.(png|jpe?g|svg|webp|pdf|eps)$/i.test(n) &&
        (n.split("/").pop() ?? n).replace(/\.[^.]+$/, "").toLowerCase() === base.toLowerCase(),
    );
  const data = match ? ctx.files[match] : undefined;
  if (!match || !isImageDataUrl(data)) {
    ctx.diagnostics.push({
      ...ctx.origin(offset),
      severity: "error",
      message: t("Bilddatei „{0}“ fehlt im Projekt.", wanted),
    });
    return `<span class="paper-missing-image">${t("Bild fehlt: {0}", escapeHtml(wanted))}</span>`;
  }
  const page = Number(/(?:^|,)\s*page\s*=\s*(\d+)/.exec(options)?.[1] ?? 1);
  const picture = isPrintOnlyFigure(match) ? ctx.picture(match, page) : undefined;
  if (/\.eps$/i.test(match))
    return `<span class="paper-missing-image paper-print-only" data-name="${escapeHtml(match)}">${t("Abbildung {0} – EPS lässt sich hier nicht anzeigen, bitte als PDF speichern", escapeHtml(match))}</span>`;
  if (isPrintOnlyFigure(match) && !picture)
    return `<span class="paper-missing-image paper-print-only" data-name="${escapeHtml(match)}">${t("Abbildung {0} – erscheint im heruntergeladenen PDF", escapeHtml(match))}</span>`;
  let width = "";
  const relative = /width\s*=\s*([\d.]*)\s*\\(?:textwidth|linewidth|columnwidth)/.exec(options);
  const absolute = /width\s*=\s*([\d.]+)\s*(cm|mm|in|pt|px|em)/.exec(options);
  const scale = /scale\s*=\s*([\d.]+)/.exec(options);
  if (relative) width = `${Math.min(100, Math.round(Number(relative[1] || 1) * 100))}%`;
  else if (absolute) width = `${absolute[1]}${absolute[2]}`;
  else if (scale && !picture) width = `${Math.min(100, Math.round(Number(scale[1]) * 100))}%`;
  if (picture && !width) width = `${Math.round(picture.width * (scale ? Number(scale[1]) : 1))}px`;
  const src = picture?.url ?? ctx.assetUrl(match) ?? data;
  return `<img class="paper-image" src="${escapeHtml(src)}" alt="${escapeHtml(wanted)}"${width ? ` style="width:${width}"` : ""}/>`;
}

function renderCitation(ctx: Context, name: string, notes: string[], keys: string, offset: number): string {
  const list = keys
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean);
  if (name === "nocite") {
    if (list.includes("*")) ctx.citeAll = true;
    list.forEach((key) => {
      if (ctx.bib.has(key) && !ctx.cited.includes(key)) ctx.cited.push(key);
    });
    return "";
  }
  const items = list.map((key) => {
    if (!ctx.bib.has(key)) {
      ctx.diagnostics.push({
        ...ctx.origin(offset),
        severity: "warning",
        message: t("Zitat „{0}“ ist in references.bib nicht definiert.", key),
      });
      return `<span class="paper-cite-missing" title="${t("Quelle fehlt in references.bib")}">${escapeHtml(key)}?</span>`;
    }
    if (!ctx.cited.includes(key)) ctx.cited.push(key);
    return `<a data-target="ref-${escapeHtml(slug(key))}">${ctx.cited.indexOf(key) + 1}</a>`;
  });
  const note = (text: string | undefined) => (text ? inline(text, ctx, offset, false) : "");
  const post = note(notes[notes.length - 1]);
  const pre = notes.length > 1 ? note(notes[0]) : "";
  return `<span class="paper-cite">[${pre ? `${pre} ` : ""}${items.join(", ")}${post ? `, ${post}` : ""}]</span>`;
}

/** The CSS colour of an xcolor argument; an unknown name is reported and leaves the text as it is. */
function cssColor(ctx: Context, model: string | undefined, value: string, offset: number): string {
  ctx.colored ??= ctx.origin(offset);
  if (value.trim() === ".") return "";
  const hex = model && model !== "named" ? modelColor(model, value) : mixColor(value, ctx.colors.names);
  if (hex) return `#${hex}`;
  const option = model ? null : optionFor(value);
  ctx.diagnostics.push({
    ...ctx.origin(offset),
    severity: "warning",
    message: option
      ? t("Farbe „{0}“ braucht \\usepackage[{1}]{xcolor}.", value.trim(), option)
      : t("Farbe „{0}“ ist nicht definiert.", value.trim()),
  });
  return "";
}

/** Reads the colour at the start of a command's arguments: [model]{value} or {name}. */
function readColor(ctx: Context, text: string, i: number, offset: number): { css: string; end: number } | null {
  const model = readOptional(text, skipSpace(text, i));
  const value = readGroup(text, skipSpace(text, model ? model.end : i));
  return value && { css: cssColor(ctx, model?.content, value.content, offset), end: value.end };
}

/** Where the group ends that surrounds text[i]. */
function groupEnd(text: string, i: number): number {
  let depth = 0;
  for (let j = i; j < text.length; j++) {
    const ch = text[j];
    if (ch === "\\") j++;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth < 0) return j;
  }
  return text.length;
}

function inline(text: string, ctx: Context, pos: number, exact = true): string {
  const at = (index: number) => (exact ? pos + index : pos);
  const command = /[a-zA-Z]+\*?/y;
  let out = "";
  let i = 0;
  const group = (): { content: string; start: number } | null => {
    const found = readGroup(text, skipSpace(text, i));
    if (!found) return null;
    i = found.end;
    return { content: found.content, start: found.start };
  };
  while (i < text.length) {
    const ch = text[i] ?? "";
    if (ch === "\\") {
      const next = text[i + 1] ?? "";
      if (next === "\\") {
        i += 2;
        if (text[i] === "*") i++;
        const optional = readOptional(text, i);
        if (optional) i = optional.end;
        i = skipSpace(text, i);
        out += "<br/>";
        continue;
      }
      if (next === "(" || next === "[") {
        const close = text.indexOf(next === "(" ? "\\)" : "\\]", i + 2);
        if (close >= 0) {
          out += math(ctx, text.slice(i + 2, close), next === "[");
          i = close + 2;
          continue;
        }
      }
      command.lastIndex = i + 1;
      const word = command.exec(text)?.[0];
      if (!word) {
        const accent = ACCENTS[next];
        const letter = text[i + 2] === "{" ? text[i + 3] : text[i + 2];
        if (accent && letter && /[a-zA-Z]/.test(letter)) {
          out += escapeHtml(`${letter}${accent}`.normalize("NFC"));
          i += text[i + 2] === "{" ? 5 : 3;
        } else {
          if ("%&_#${}".includes(next) && next) out += escapeHtml(next);
          else if (next === " " || next === "\n" || next === ",") out += " ";
          i += 2;
        }
        continue;
      }
      const start = i;
      i += 1 + word.length;
      const name = word.replace(/\*$/, "");
      const wrapper = WRAPPERS[name];
      const change = SWITCHES[name];
      if (change || name === "color") {
        let tags = change;
        if (!tags) {
          const color = readColor(ctx, text, i, at(start));
          if (color) i = color.end;
          tags = color?.css ? [`<span style="color:${color.css}">`, "</span>"] : ["", ""];
        }
        const end = groupEnd(text, i);
        i = Math.min(end, skipSpace(text, i));
        const rest = inline(text.slice(i, end), ctx, at(i), exact);
        out += rest.trim() ? `${tags[0]}${rest}${tags[1]}` : rest;
        i = end;
      } else if (wrapper) {
        const optional = name === "todo" || name === "hl" ? readOptional(text, i) : null;
        if (optional) i = optional.end;
        const arg = group();
        out += arg ? `${wrapper[0]}${inline(arg.content, ctx, at(arg.start), exact)}${wrapper[1]}` : "";
      } else if (CITE.test(name)) {
        const notes: string[] = [];
        for (let optional = readOptional(text, i); optional; optional = readOptional(text, i)) {
          notes.push(optional.content);
          i = optional.end;
        }
        out += renderCitation(ctx, name, notes, group()?.content ?? "", at(start));
      } else if (REF.test(name)) {
        const label = (group()?.content ?? "").trim();
        ctx.refs.push({ label, eq: name === "eqref", origin: ctx.origin(at(start)) });
        out += `\u0001R${ctx.refs.length - 1}\u0001`;
      } else if (name === "label") {
        const label = (group()?.content ?? "").trim();
        if (label && ctx.current) {
          if (ctx.labels.has(label))
            ctx.diagnostics.push({
              ...ctx.origin(at(start)),
              severity: "warning",
              message: t("Label „{0}“ ist mehrfach definiert.", label),
            });
          ctx.labels.set(label, ctx.current);
        }
      } else if (name === "footnote") {
        const arg = group();
        ctx.footnotes.push(arg ? inline(arg.content, ctx, at(arg.start), exact) : "");
        const n = ctx.footnotes.length;
        out += `<sup class="paper-footnote-mark" id="fnref-${n}"><a data-target="fn-${n}">${n}</a></sup>`;
      } else if (name === "url" || name === "href") {
        const url = group()?.content ?? "";
        const label = name === "href" ? group() : null;
        const safe = safeUrl(url);
        const shown = label
          ? inline(label.content, ctx, at(label.start), exact)
          : escapeHtml(url.trim());
        out += safe
          ? `<a class="paper-link" href="${escapeHtml(safe)}" target="_blank" rel="noreferrer noopener">${shown}</a>`
          : shown;
      } else if (name === "includegraphics") {
        const optional = readOptional(text, i);
        if (optional) i = optional.end;
        out += renderImage(ctx, optional?.content ?? "", group()?.content ?? "", at(start));
      } else if (name === "textcolor" || name === "colorbox" || name === "fcolorbox") {
        const frame = name === "fcolorbox" ? readColor(ctx, text, i, at(start)) : null;
        const color = readColor(ctx, text, frame ? frame.end : i, at(start));
        if (color) i = color.end;
        const arg = group();
        const inner = arg ? inline(arg.content, ctx, at(arg.start), exact) : "";
        if (name === "textcolor")
          out += color?.css ? `<span style="color:${color.css}">${inner}</span>` : inner;
        else
          out += `<span class="paper-colorbox" style="${color?.css ? `background-color:${color.css}` : ""}${frame?.css ? `;border:1px solid ${frame.css}` : ""}">${inner}</span>`;
      } else if (name === "rowcolors") {
        const commands = readOptional(text, i);
        if (commands) i = commands.end;
        const from = Number(group()?.content) || 1;
        const side = () => {
          const value = group()?.content.trim() ?? "";
          return value ? cssColor(ctx, undefined, value, at(start)) : "";
        };
        ctx.rowColors = { from, odd: side(), even: side() };
      } else if (name === "verb" || name === "lstinline" || name === "mintinline") {
        const optional = readOptional(text, i);
        if (optional) i = optional.end;
        if (name === "mintinline") group();
        const braces = name === "verb" ? null : readGroup(text, i);
        const close = braces ? braces.end - 1 : text.indexOf(text[i] ?? "", i + 1);
        if (close > i) {
          out += `<code>${escapeHtml(text.slice(i + 1, close))}</code>`;
          i = close + 1;
        }
      } else if (/^(SI|qty|num|si|unit|ang|SIrange|qtyrange|numrange)$/.test(name)) {
        const optional = readOptional(text, i);
        if (optional) i = optional.end;
        const first = group()?.content ?? "";
        const until = () => (ctx.english ? " to " : " bis ");
        if (name === "num") out += numberHtml(first);
        else if (name === "ang") out += angleHtml(first);
        else if (name === "si" || name === "unit") out += unitHtml(first);
        else if (name === "numrange")
          out += `${numberHtml(first)}${until()}${numberHtml(group()?.content ?? "")}`;
        else {
          const last = name.endsWith("range") ? (group()?.content ?? "") : null;
          const unit = group()?.content ?? "";
          out += quantityHtml(first, unit);
          if (last !== null) out += until() + quantityHtml(last, unit);
        }
      } else if (name === "ce") {
        out += math(ctx, `\\ce{${group()?.content ?? ""}}`, false);
      } else if (name === "multirow") {
        // The rows below keep their empty cells, so the text only has to stand in the first one.
        const position = readOptional(text, i);
        if (position) i = position.end;
        group();
        const lines = readOptional(text, i);
        if (lines) i = lines.end;
        group();
        const shift = readOptional(text, i);
        if (shift) i = shift.end;
        const arg = group();
        out += arg ? inline(arg.content, ctx, at(arg.start), exact) : "";
      } else if (name === "footnotemark") {
        const n = ctx.footnotes.length + 1;
        out += `<sup class="paper-footnote-mark" id="fnref-${n}"><a data-target="fn-${n}">${n}</a></sup>`;
      } else if (name === "footnotetext") {
        const arg = group();
        ctx.footnotes.push(arg ? inline(arg.content, ctx, at(arg.start), exact) : "");
      } else if (name === "Return" || name === "RETURN") {
        out += "<strong>return</strong> ";
        i = skipSpace(text, i);
      } else if (name === "Call") {
        const called = group();
        const arg = group();
        out += `<span class="paper-smallcaps">${called ? inline(called.content, ctx, at(called.start), exact) : ""}</span>(${arg ? inline(arg.content, ctx, at(arg.start), exact) : ""})`;
      } else if (name === "begin" || name === "end") {
        group();
        const optional = readOptional(text, i);
        if (name === "begin" && optional) i = optional.end;
      } else if (name === "ensuremath") {
        const formula = group();
        if (formula) out += math(ctx, formula.content, false);
      } else if (name === "newline" || name === "linebreak") {
        i = skipSpace(text, i);
        out += "<br/>";
      } else if (name === "and") {
        out += " &amp; ";
      } else if (name === "today") {
        out += escapeHtml(
          new Date().toLocaleDateString(ctx.english ? "en-US" : "de-DE", { day: "numeric", month: "long", year: "numeric" }),
        );
      } else if (SYMBOLS[name] !== undefined) {
        out += escapeHtml(SYMBOLS[name] ?? "");
        if (text[i] === "{" && text[i + 1] === "}") i += 2;
        else if (/[a-zA-Z]/.test(text[skipSpace(text, i)] ?? "")) i = skipSpace(text, i);
      } else if (SILENT_WITH_ARGS[name] !== undefined) {
        for (let optional = readOptional(text, i); optional; optional = readOptional(text, i))
          i = optional.end;
        for (let n = 0; n < (SILENT_WITH_ARGS[name] ?? 0); n++) group();
      } else if (SILENT.test(name)) {
        i = skipSpace(text, i);
      } else {
        out += escapeHtml(`\\${word}`);
      }
      continue;
    }
    if (ch === "$") {
      const display = text[i + 1] === "$";
      const from = i + (display ? 2 : 1);
      let close = from;
      while (close < text.length) {
        if (text[close] === "\\") close += 2;
        else if (text[close] === "$" && (!display || text[close + 1] === "$")) break;
        else close++;
      }
      if (close < text.length) {
        out += math(ctx, text.slice(from, close), display);
        i = close + (display ? 2 : 1);
      } else {
        out += "$";
        i++;
      }
      continue;
    }
    if (ch === "{" || ch === "}") i++;
    else if (ch === "~") {
      out += "&nbsp;";
      i++;
    } else if (ch === "-" && text.startsWith("---", i)) {
      out += "—";
      i += 3;
    } else if (ch === "-" && text[i + 1] === "-") {
      out += "–";
      i += 2;
    } else if (ch === "`" && text[i + 1] === "`") {
      out += "“";
      i += 2;
    } else if (ch === "'" && text[i + 1] === "'") {
      out += "”";
      i += 2;
    } else if (ch === "\n") {
      out += " ";
      i++;
    } else {
      out += escapeHtml(ch);
      i++;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Block rendering
// ---------------------------------------------------------------------------

const BLOCK =
  /\\begin\{([a-zA-Z]+\*?)\}|\\\[|\$\$|\\(chapter|section|subsection|subsubsection|paragraph|subparagraph)(\*?)\s*(?=[[{])|\\tableofcontents(?![a-zA-Z])|\\printbibliography(?![a-zA-Z])(?:\[[^\]]*\])?|\\bibliography\{[^}]*\}|\\bibliographystyle\{[^}]*\}|\\(?:maketitle|newpage|clearpage|pagebreak|par)(?![a-zA-Z])|\n[ \t]*\n\s*/g;

const MATH_ENVS = /^(equation|align|gather|multline|flalign|alignat|eqnarray|displaymath|cases)$/;
const THEOREMS: Record<
  string,
  { name: string; english?: string; italic: boolean; numbered: boolean }
> = {
  theorem: { name: "Theorem", italic: true, numbered: true },
  lemma: { name: "Lemma", italic: true, numbered: true },
  corollary: { name: "Korollar", english: "Corollary", italic: true, numbered: true },
  proposition: { name: "Proposition", italic: true, numbered: true },
  definition: { name: "Definition", italic: false, numbered: true },
  remark: { name: "Bemerkung", english: "Remark", italic: false, numbered: true },
  example: { name: "Beispiel", english: "Example", italic: false, numbered: true },
  proof: { name: "Beweis", english: "Proof", italic: false, numbered: false },
};

/** Pulls every \label{} out of a block, registers it for `target` and blanks it in place. */
function takeLabels(ctx: Context, content: string, target: Target): string {
  let result = content;
  for (const match of content.matchAll(/\\label\{([^}]+)\}/g)) {
    ctx.labels.set((match[1] ?? "").trim(), target);
    result = blank(result, match.index, match.index + match[0].length);
  }
  return result;
}

function renderMathEnv(ctx: Context, env: string, content: string, offset: number): string {
  const starred = env.endsWith("*");
  const base = env.replace(/\*$/, "");
  const clean = (row: string) => row.replace(/\\(?:nonumber|notag)(?![a-zA-Z])/g, "");
  const labelOf = (row: string) => /\\label\{([^}]+)\}/.exec(row)?.[1]?.trim();
  const dropLabel = (row: string) => row.replace(/\\label\{[^}]+\}/g, "");
  let firstId = "";
  const number = (row: string): string => {
    const n = ++ctx.equation;
    const target = { text: String(n), id: `eq-${n}` };
    if (!firstId) firstId = target.id;
    const label = labelOf(row);
    if (label) ctx.labels.set(label, target);
    return `\\tag{${n}}`;
  };
  let expression: string;
  if (base === "equation" || base === "displaymath" || base === "cases") {
    const body = base === "cases" ? `\\begin{cases}${content}\\end{cases}` : content;
    const numbered = base === "equation" && !starred && !/\\(nonumber|notag)(?![a-zA-Z])/.test(content);
    expression = `${clean(dropLabel(body)).trim()}${numbered ? number(content) : ""}`;
  } else {
    let body = content;
    if (base === "alignat") body = body.replace(/^\s*\{[^}]*\}/, "");
    if (base === "eqnarray") body = body.replace(/&\s*([^&\\]+?)\s*&/g, "&$1 ");
    const rows = splitTopLevel(body, rowSeparator).filter((row) => row.text.trim());
    const single = base === "multline";
    const inner = base === "gather" || single ? "gather" : "align";
    const rendered = rows.map((row, index) => {
      const numbered =
        !starred &&
        !/\\(nonumber|notag)(?![a-zA-Z])/.test(row.text) &&
        (!single || index === rows.length - 1);
      const tag = numbered ? number(single ? content : row.text) : starred ? "" : "\\notag";
      return `${clean(dropLabel(row.text)).trim()}${tag}`;
    });
    expression = `\\begin{${inner}${starred ? "*" : ""}}${rendered.join("\\\\")}\\end{${inner}${starred ? "*" : ""}}`;
  }
  return `<div class="paper-equation"${attrs(ctx, offset, firstId || undefined)}>${math(ctx, expression, true)}</div>`;
}

const LIST_STYLES: Record<string, string> = {
  alph: "lower-alpha",
  a: "lower-alpha",
  Alph: "upper-alpha",
  A: "upper-alpha",
  roman: "lower-roman",
  i: "lower-roman",
  Roman: "upper-roman",
  I: "upper-roman",
  arabic: "decimal",
};

function renderList(ctx: Context, env: string, content: string, base: number): string {
  const items = splitTopLevel(content, itemSeparator).slice(1);
  const description = env === "description";
  const tag = env === "enumerate" ? "ol" : description ? "dl" : "ul";
  const options = readOptional(content, skipSpace(content, 0))?.content ?? "";
  const counter = /\\(alph|Alph|roman|Roman|arabic)\*/.exec(options)?.[1];
  const short = /^\W*([aAiI])\W*$/.exec(options)?.[1];
  const style = LIST_STYLES[counter ?? short ?? ""];
  const html = items
    .map((item) => {
      let text = item.text;
      let offset = item.offset;
      const optional = readOptional(text, skipSpace(text, 0));
      let label = "";
      if (optional) {
        label = inline(optional.content, ctx, base + offset, false);
        offset += optional.end;
        text = text.slice(optional.end);
      }
      const inner = renderBlocks(text, base + offset, ctx);
      const single = /^<p[^>]*>([\s\S]*)<\/p>$/.exec(inner);
      const body = single && !(single[1] ?? "").includes("<p") ? (single[1] ?? "") : inner;
      if (description) return `<dt>${label}</dt><dd>${body}</dd>`;
      return `<li>${label ? `<strong>${label}</strong> ` : ""}${body}</li>`;
    })
    .join("");
  return `<${tag} class="paper-list"${tag === "ol" && style ? ` style="list-style-type:${style}"` : ""}${attrs(ctx, base)}>${html}</${tag}>`;
}

function renderTabular(ctx: Context, env: string, content: string, base: number): string {
  let i = 0;
  if (env !== "tabular") {
    const width = readGroup(content, skipSpace(content, i));
    if (width) i = width.end;
  }
  const position = readOptional(content, skipSpace(content, i));
  if (position) i = position.end;
  const spec = readGroup(content, skipSpace(content, i));
  const aligns: string[] = [];
  const columnColors: string[] = [];
  if (spec) {
    i = spec.end;
    const s = spec.content;
    for (let k = 0; k < s.length; k++) {
      const ch = s[k] ?? "";
      if (ch === "l" || ch === "c" || ch === "r") aligns.push(ch);
      else if ("pmbXLCR".includes(ch) && ch) {
        aligns.push(ch === "C" ? "c" : ch === "R" ? "r" : "l");
        const arg = readGroup(s, k + 1);
        if (arg) k = arg.end - 1;
      } else if (ch === "@" || ch === "!" || ch === ">" || ch === "<") {
        const arg = readGroup(s, k + 1);
        const colored = arg && ch === ">" ? /\\columncolor(?![a-zA-Z])/.exec(arg.content) : null;
        if (arg && colored)
          columnColors[aligns.length] =
            readColor(ctx, arg.content, colored.index + colored[0].length, base)?.css ?? "";
        if (arg) k = arg.end - 1;
      }
    }
  }
  const css = (align: string | undefined) =>
    align === "c" ? "center" : align === "r" ? "right" : "left";
  const rule =
    /^\s*\\(toprule|midrule|bottomrule|hline|cline|cmidrule|addlinespace|noalign)(?![a-zA-Z])(\([^)]*\))?(\[[^\]]*\])?(\{[^}]*\})?/;
  const rows: Array<{ cells: string; above: string; below: string }> = [];
  for (const row of splitTopLevel(content.slice(i), rowSeparator)) {
    let text = row.text;
    let above = "";
    for (let match = rule.exec(text); match; match = rule.exec(text)) {
      const kind = match[1] ?? "";
      if (kind === "toprule" || kind === "bottomrule") above = "heavy";
      else if (kind !== "addlinespace" && kind !== "noalign" && !above) above = "light";
      text = text.slice(match[0].length);
    }
    if (!text.trim()) {
      const last = rows[rows.length - 1];
      if (last && above) last.below = above;
      continue;
    }
    const number = rows.length + 1;
    const stripes = ctx.rowColors;
    let background =
      stripes && number >= stripes.from ? (number % 2 ? stripes.odd : stripes.even) : "";
    const whole = /^\s*\\rowcolor(?![a-zA-Z])/.exec(text);
    const rowColor = whole && readColor(ctx, text, whole[0].length, base + i + row.offset);
    if (rowColor) {
      background = rowColor.css;
      // How far the colour reaches past the row: [left][right].
      let end = rowColor.end;
      for (let more = readOptional(text, end); more; more = readOptional(text, end)) end = more.end;
      text = text.slice(end);
    }
    let column = 0;
    const cells = splitTopLevel(text, cellSeparator)
      .map((cell) => {
        let value = cell.text.trim();
        let span = 1;
        let align = aligns[column];
        const multi = /^\\multicolumn\s*/.exec(value);
        if (multi) {
          const count = readGroup(value, multi[0].length);
          const format = count ? readGroup(value, skipSpace(value, count.end)) : null;
          const body = format ? readGroup(value, skipSpace(value, format.end)) : null;
          span = Math.max(1, Number(count?.content) || 1);
          align = /[lcr]/.exec(format?.content ?? "")?.[0] ?? align;
          value = body?.content ?? "";
        }
        let fill = background || columnColors[column] || "";
        const own = /\\cellcolor(?![a-zA-Z])/.exec(value);
        const cellColor = own && readColor(ctx, value, own.index + own[0].length, base + i + row.offset);
        if (own && cellColor) {
          fill = cellColor.css;
          value = value.slice(0, own.index) + value.slice(cellColor.end);
        }
        column += span;
        return `<td style="text-align:${css(align)}${fill ? `;background-color:${fill}` : ""}"${span > 1 ? ` colspan="${span}"` : ""}>${inline(value, ctx, base + i + row.offset, false)}</td>`;
      })
      .join("");
    rows.push({ cells, above, below: "" });
  }
  const body = rows
    .map((row) => {
      const classes = [row.above && `rule-above-${row.above}`, row.below && `rule-below-${row.below}`]
        .filter(Boolean)
        .join(" ");
      return `<tr${classes ? ` class="${classes}"` : ""}>${row.cells}</tr>`;
    })
    .join("");
  return `<table class="paper-table"${attrs(ctx, base)}><tbody>${body}</tbody></table>`;
}

const FLOATS = {
  figure: { id: "fig", name: "Abbildung", english: "Figure" },
  table: { id: "tab", name: "Tabelle", english: "Table" },
  algorithm: { id: "alg", name: "Algorithmus", english: "Algorithm" },
};
type FloatKind = keyof typeof FLOATS;
const PARTS = /\\begin\{(subfigure|subtable)\}[\s\S]*?\\end\{\1\}/g;

/** Takes the caption out of a float; `outer` is the text without what has a caption of its own. */
function takeCaption(
  ctx: Context,
  body: string,
  outer: string,
  base: number,
): { caption: string; index: number; body: string } {
  const found = /\\caption\*?\s*(?=[[{])/.exec(outer);
  if (!found) return { caption: "", index: -1, body };
  let i = found.index + found[0].length;
  const short = readOptional(body, i);
  if (short) i = short.end;
  const group = readGroup(body, i);
  if (!group) return { caption: "", index: -1, body };
  return {
    caption: inline(group.content, ctx, base + group.start),
    index: found.index,
    body: blank(body, found.index, group.end),
  };
}

function renderFloat(ctx: Context, kind: FloatKind, content: string, base: number): string {
  const n = ++ctx[kind];
  const target = { text: String(n), id: `${FLOATS[kind].id}-${n}` };
  let body = content;
  const placement = readOptional(body, 0);
  if (placement) body = blank(body, 0, placement.end);
  const outside = (text: string) => text.replace(PARTS, (part) => part.replace(/[^\n]/g, " "));
  for (const match of outside(body).matchAll(/\\label\{([^}]+)\}/g)) {
    ctx.labels.set((match[1] ?? "").trim(), target);
    body = blank(body, match.index, match.index + match[0].length);
  }
  const taken = takeCaption(ctx, body, outside(body), base);
  body = taken.body;
  const contentIndex = body.search(/\\begin\{(?:tabular|subfigure|subtable|algorithmic)|\\includegraphics/);
  const previous = ctx.current;
  const { part, rowColors } = ctx;
  ctx.current = target;
  ctx.part = { number: target.text, id: target.id, count: 0 };
  const inner = renderBlocks(body, base, ctx);
  ctx.current = previous ?? target;
  ctx.part = part;
  ctx.rowColors = rowColors;
  const name = ctx.english ? FLOATS[kind].english : FLOATS[kind].name;
  const label = `<figcaption><strong>${name} ${n}:</strong> ${taken.caption}</figcaption>`;
  const above =
    kind === "algorithm" || (taken.index >= 0 && contentIndex >= 0 && taken.index < contentIndex);
  const style = { figure: "paper-figure", table: "paper-table-float", algorithm: "paper-algorithm" }[kind];
  return `<figure class="paper-float ${style}"${attrs(ctx, base, target.id)}>${above ? label : ""}${inner}${above ? "" : label}</figure>`;
}

/** One of several figures or tables side by side: (a), (b) … */
function renderPart(ctx: Context, content: string, base: number): string {
  let body = content;
  let i = 0;
  for (let optional = readOptional(body, i); optional; optional = readOptional(body, i))
    i = optional.end;
  const width = readGroup(body, skipSpace(body, i));
  if (width) i = width.end;
  body = blank(body, 0, i);
  const share = /^\s*([\d.]*)\s*\\(?:textwidth|linewidth|columnwidth)/.exec(width?.content ?? "");
  const percent = share ? Math.min(100, Math.round(Number(share[1] || 1) * 100)) : 48;
  const letter = String.fromCharCode(97 + (ctx.part ? ctx.part.count++ : 0));
  const target = {
    text: `${ctx.part?.number ?? ""}${letter}`,
    id: `${ctx.part?.id ?? "part"}${letter}`,
  };
  body = takeLabels(ctx, body, target);
  const taken = takeCaption(ctx, body, body, base);
  const inner = renderBlocks(taken.body, base, ctx);
  return `<div class="paper-part" style="width:${percent}%"${attrs(ctx, base, target.id)}>${inner}<p class="paper-part-caption">(${letter}) ${taken.caption}</p></div>`;
}

const STEPS =
  /\\(State|Statex|If|ElsIf|Else|EndIf|For|ForAll|EndFor|While|EndWhile|Repeat|Until|Loop|EndLoop|Procedure|EndProcedure|Function|EndFunction|Require|Ensure)(?![a-zA-Z])/gi;

/** Pseudocode of the packages algorithmic, algorithmicx and algpseudocode. */
function renderAlgorithm(ctx: Context, content: string, base: number): string {
  const body = blank(content, 0, readOptional(content, 0)?.end ?? 0);
  const steps = [...body.matchAll(STEPS)];
  let depth = 0;
  const lines = steps.map((step, index) => {
    const name = (step[1] ?? "").toLowerCase();
    let i = step.index + step[0].length;
    const argument = (): string => {
      const group = readGroup(body, skipSpace(body, i));
      if (!group) return "";
      i = group.end;
      return inline(group.content, ctx, base + group.start);
    };
    const word = (text: string) => `<strong>${text}</strong>`;
    let head = "";
    if (/^(end|else|elsif|until)/.test(name)) depth = Math.max(0, depth - 1);
    const level = depth;
    if (name === "if") head = `${word("if")} ${argument()} ${word("then")}`;
    else if (name === "elsif") head = `${word("else if")} ${argument()} ${word("then")}`;
    else if (name === "for") head = `${word("for")} ${argument()} ${word("do")}`;
    else if (name === "forall") head = `${word("for all")} ${argument()} ${word("do")}`;
    else if (name === "while") head = `${word("while")} ${argument()} ${word("do")}`;
    else if (name === "until") head = `${word("until")} ${argument()}`;
    else if (name === "procedure" || name === "function")
      head = `${word(name)} <span class="paper-smallcaps">${argument()}</span>(${argument()})`;
    else if (name === "require" || name === "ensure")
      head = word(name === "require" ? "Require:" : "Ensure:");
    else if (name.startsWith("end")) head = `${word("end")} ${word(name.slice(3))}`;
    else if (!name.startsWith("state")) head = word(name);
    if (/^(if|elsif|else|for|forall|while|repeat|loop|procedure|function)$/.test(name)) depth++;
    const rest = body.slice(i, steps[index + 1]?.index ?? body.length);
    const lead = rest.length - rest.trimStart().length;
    return `<p class="paper-step" style="padding-left:${level * 1.4}em"${attrs(ctx, base + step.index)}>${head} ${inline(rest.trim(), ctx, base + i + lead)}</p>`;
  });
  return `<div class="paper-steps">${lines.join("")}</div>`;
}

/** The frames of tcolorbox, mdframed and framed; the colours are those of the options. */
function renderBox(ctx: Context, content: string, base: number): string {
  const options = readOptional(content, skipSpace(content, 0));
  const option = (name: RegExp) => name.exec(options?.content ?? "")?.[1]?.trim();
  const back = option(/\b(?:colback|backgroundcolor)\s*=\s*(?:\\color\{)?([^,}\]]+)/);
  const frame = option(/\b(?:colframe|linecolor)\s*=\s*([^,\]]+)/);
  const title = option(/\b(?:title|frametitle)\s*=\s*(\{[^{}]*\}|[^,\]]+)/);
  const paint = (value: string | undefined) => (value ? cssColor(ctx, undefined, value, base) : "");
  const [backColor, frameColor] = [paint(back), paint(frame)];
  const styles = [
    backColor && `background-color:${backColor}`,
    frameColor && `border-color:${frameColor}`,
  ].filter(Boolean);
  const body = blank(content, 0, options?.end ?? 0);
  return `<div class="paper-box"${styles.length ? ` style="${styles.join(";")}"` : ""}${attrs(ctx, base)}>${title ? `<p><strong>${inline(title, ctx, base, false)}</strong></p>` : ""}${renderBlocks(body, base, ctx)}</div>`;
}

/** A slide of beamer: \\begin{frame}[options]{title}{subtitle}, or \\frametitle inside it. */
function renderSlide(ctx: Context, content: string, base: number): string {
  let i = 0;
  for (let optional = readOptional(content, i); optional; optional = readOptional(content, i))
    i = optional.end;
  const heads: string[] = [];
  for (let group = readGroup(content, i); group && heads.length < 2; group = readGroup(content, i)) {
    heads.push(inline(group.content, ctx, base + group.start));
    i = group.end;
  }
  let body = blank(content, 0, i);
  for (const [index, command] of ["frametitle", "framesubtitle"].entries()) {
    const found = new RegExp(`\\\\${command}\\s*(?=\\{)`).exec(body);
    const group = found && readGroup(body, found.index + found[0].length);
    if (!group) continue;
    heads[index] = inline(group.content, ctx, base + group.start);
    body = blank(body, found.index, group.end);
  }
  const inner = renderBlocks(body, base, ctx);
  const [title, subtitle] = heads;
  if (!inner && !title) return ""; // the title page; the preview shows the title above
  return `<div class="paper-slide"${attrs(ctx, base)}>${title ? `<p class="paper-slide-title"><strong>${title}</strong>${subtitle ? `<br/>${subtitle}` : ""}</p>` : ""}${inner}</div>`;
}

/** The boxes block, alertblock and exampleblock of beamer; their title is an argument. */
function renderSlideBlock(ctx: Context, content: string, base: number): string {
  const title = readGroup(content, skipSpace(content, 0));
  const body = title ? blank(content, 0, title.end) : content;
  return `<div class="paper-box"${attrs(ctx, base)}>${title?.content.trim() ? `<p><strong>${inline(title.content, ctx, base + title.start)}</strong></p>` : ""}${renderBlocks(body, base, ctx)}</div>`;
}

/** One of the columns that stand side by side on a slide. */
function renderColumn(ctx: Context, content: string, base: number): string {
  const start = readOptional(content, 0)?.end ?? 0;
  const width = readGroup(content, skipSpace(content, start));
  const share = /^\s*([\d.]+)\s*\\(?:textwidth|linewidth|columnwidth|paperwidth)/.exec(width?.content ?? "");
  const grow = share ? Math.max(0.05, Number(share[1]) || 1) : 1;
  return `<div class="paper-column" style="flex:${grow} 1 0"${attrs(ctx, base)}>${renderBlocks(blank(content, 0, width?.end ?? start), base, ctx)}</div>`;
}

function renderTheorem(ctx: Context, env: string, content: string, base: number): string {
  const known = THEOREMS[env.replace(/\*$/, "")];
  const own = ctx.ownTheorems.get(env);
  const kind: (typeof THEOREMS)[string] = {
    ...(known ?? { italic: !/^(def|bem|rem|bei|exa|anm|not)/i.test(env), numbered: true }),
    // The document's own words for it, whatever language they are in.
    ...(own ? { name: inline(own.name, ctx, base, false), english: "", numbered: own.numbered } : {}),
    ...(known || own ? {} : { name: env }),
  } as (typeof THEOREMS)[string];
  const numbered = kind.numbered && !env.endsWith("*");
  const key = env.replace(/\*$/, "");
  const n = numbered ? (ctx.theorems[key] = (ctx.theorems[key] ?? 0) + 1) : 0;
  const target = { text: String(n), id: `thm-${key}-${n}` };
  let body = content;
  let offset = base;
  const optional = readOptional(body, skipSpace(body, 0));
  let title = "";
  if (optional) {
    title = inline(optional.content, ctx, base, false);
    body = body.slice(optional.end);
    offset += optional.end;
  }
  if (numbered) ctx.current = target;
  const inner = renderBlocks(body, offset, ctx);
  const head = `${ctx.english ? kind.english || kind.name : kind.name}${numbered ? ` ${n}` : ""}${title ? ` (${title})` : ""}.`;
  return `<div class="paper-theorem${kind.italic ? " italic" : ""}"${attrs(ctx, base, numbered ? target.id : undefined)}><span class="paper-theorem-head">${head}</span> ${inner}${key === "proof" ? '<span class="paper-qed">∎</span>' : ""}</div>`;
}

function renderHeading(
  ctx: Context,
  kind: string,
  starred: boolean,
  title: { content: string; start: number },
  base: number,
  offset: number,
): string {
  const depth = ["section", "subsection", "subsubsection"].indexOf(kind);
  const level =
    kind === "chapter" ? 1 : depth < 0 ? 4 : Math.min(4, depth + (ctx.chapters ? 2 : 1));
  const tag = ["h2", "h3", "h4", "h5"][level - 1] ?? "h5";
  let number = "";
  let id = `sec-u${++ctx.unnumbered}`;
  if (!starred && level <= 3) {
    ctx.sections[level - 1] = (ctx.sections[level - 1] ?? 0) + 1;
    for (let deeper = level; deeper < 3; deeper++) ctx.sections[deeper] = 0;
    number = ctx.sections.slice(0, level).join(".");
    id = `sec-${ctx.sections.slice(0, level).join("-")}`;
    ctx.current = { text: number, id };
  }
  const html = inline(title.content, ctx, base + title.start);
  if (level <= 3) ctx.toc.push({ level, number, title: html, id });
  return `<${tag}${attrs(ctx, base + offset, id)}>${number ? `${number}&nbsp;&nbsp; ` : ""}${html}</${tag}>`;
}

/** Renders paragraphs and environments; `parts` receives them one by one. */
function renderBlocks(text: string, base: number, ctx: Context, parts: string[] = []): string {
  const pattern = new RegExp(BLOCK.source, "g");
  let paragraph = 0;
  const flush = (to: number) => {
    const raw = text.slice(paragraph, to);
    const lead = raw.length - raw.trimStart().length;
    if (!raw.trim()) return;
    const html = inline(raw.trim(), ctx, base + paragraph + lead);
    if (html.trim()) parts.push(`<p${attrs(ctx, base + paragraph + lead)}>${html}</p>`);
  };
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    const token = match[0];
    const index = match.index;
    if ((token === "\\[" || token === "$$") && text[index - 1] === "\\" && text[index - 2] !== "\\") {
      pattern.lastIndex = index + 1;
      continue;
    }
    if (token === "\\[" && text[index - 1] === "\\") {
      pattern.lastIndex = index + 2;
      continue; // "\\[2pt]" is a line break with spacing, not display math
    }
    let end = index + token.length;
    let block = "";
    if (match[1]) {
      const env = match[1];
      const name = env.replace(/\*$/, "");
      const close = findEnvEnd(text, env, end);
      const content = text.slice(end, close.contentEnd);
      const offset = base + end;
      if (name === "document") continue;
      flush(index);
      if (name === "abstract" || name === "thebibliography" || name === "comment") block = "";
      else if (MATH_ENVS.test(name)) block = renderMathEnv(ctx, env, content, offset);
      else if (name === "itemize" || name === "enumerate" || name === "description")
        block = renderList(ctx, name, content, offset);
      else if (name === "figure" || name === "table" || name === "algorithm")
        block = renderFloat(ctx, name, content, offset);
      else if (name === "wrapfigure" || name === "wraptable")
        // The text does not flow around it here; side and width are left out.
        block = renderFloat(
          ctx,
          name === "wrapfigure" ? "figure" : "table",
          content.replace(/^\s*(?:\[[^\]]*\]\s*)?\{[^{}]*\}\s*(?:\[[^\]]*\]\s*)?\{[^{}]*\}/, (m) =>
            m.replace(/[^\n]/g, " "),
          ),
          offset,
        );
      else if (name === "subfigure" || name === "subtable") block = renderPart(ctx, content, offset);
      else if (name === "algorithmic") block = renderAlgorithm(ctx, content, offset);
      else if (/^(tcolorbox|mdframed|framed|shaded)$/.test(name)) block = renderBox(ctx, content, offset);
      else if (name === "frame") block = renderSlide(ctx, content, offset);
      else if (/^(block|alertblock|exampleblock)$/.test(name) && !ctx.ownTheorems.has(env))
        block = renderSlideBlock(ctx, content, offset);
      else if (name === "columns")
        block = `<div class="paper-columns"${attrs(ctx, offset)}>${renderBlocks(blank(content, 0, readOptional(content, 0)?.end ?? 0), offset, ctx)}</div>`;
      else if (name === "column") block = renderColumn(ctx, content, offset);
      else if (/^(tabular|tabularx|tabulary|longtable)$/.test(name))
        block = renderTabular(ctx, name === "longtable" ? "tabular" : name, content, offset);
      else if (name === "quote" || name === "quotation")
        block = `<blockquote class="paper-quote"${attrs(ctx, offset)}>${renderBlocks(content, offset, ctx)}</blockquote>`;
      else if (/^(verbatim|lstlisting|minted)$/.test(name)) {
        const code = content.replace(/^\s*\[[^\]]*\]/, "").replace(/^(\{[^}]*\})?[ \t]*\n/, "");
        block = `<pre class="paper-code"${attrs(ctx, offset)}><code>${escapeHtml(code.replace(/\s+$/, ""))}</code></pre>`;
      } else if (name === "tikzpicture")
        block = `<span class="paper-missing-image paper-print-only"${attrs(ctx, offset)}>${t("TikZ-Grafik – erscheint im echten PDF")}</span>`;
      else if (THEOREMS[name] || ctx.ownTheorems.has(env)) block = renderTheorem(ctx, env, content, offset);
      else if (name === "titlepage")
        block = `<div class="paper-center paper-titlepage">${renderBlocks(content, offset, ctx)}</div>`;
      else if (name === "center")
        block = `<div class="paper-center">${renderBlocks(content, offset, ctx)}</div>`;
      else {
        // A box takes its width as an argument; it is not part of the text.
        const options = /^(minipage|multicols|otherlanguage)$/.test(name)
          ? /^\s*(?:\[[^\]]*\]\s*)*(?:\{[^{}]*\})?/
          : /^\[[^\]]*\]/;
        block = renderBlocks(content.replace(options, (m) => m.replace(/[^\n]/g, " ")), offset, ctx);
      }
      end = close.end;
    } else if (token === "\\[" || token === "$$") {
      const close = text.indexOf(token === "$$" ? "$$" : "\\]", end);
      const stop = close < 0 ? text.length : close;
      flush(index);
      block = `<div class="paper-equation"${attrs(ctx, base + index)}>${math(ctx, text.slice(end, stop).trim(), true)}</div>`;
      end = close < 0 ? text.length : close + 2;
    } else if (match[2]) {
      let i = end;
      const short = readOptional(text, i);
      if (short) i = short.end;
      const title = readGroup(text, i);
      if (!title) continue;
      flush(index);
      block = renderHeading(ctx, match[2], match[3] === "*", title, base, index);
      end = title.end;
    } else {
      flush(index);
      if (token.startsWith("\\tableofcontents")) block = "\u0001TOC\u0001";
      else if (token.startsWith("\\bibliography{") || token.startsWith("\\printbibliography"))
        block = "\u0001BIB\u0001";
    }
    if (block) parts.push(block);
    paragraph = end;
    pattern.lastIndex = end;
  }
  flush(text.length);
  return parts.join("");
}

// ---------------------------------------------------------------------------
// Document assembly
// ---------------------------------------------------------------------------

function renderToc(ctx: Context): string {
  if (!ctx.toc.length) return "";
  const rows = ctx.toc
    .map(
      (item) =>
        `<li class="level-${item.level}"><a data-target="${escapeHtml(item.id)}"><span>${item.number}</span>${item.title}</a></li>`,
    )
    .join("");
  return `<nav class="paper-toc"><h2>${ctx.english ? "Contents" : "Inhaltsverzeichnis"}</h2><ol>${rows}</ol></nav>`;
}

function renderBibliography(ctx: Context): string {
  const keys = ctx.citeAll
    ? [...ctx.cited, ...[...ctx.bib.keys()].filter((key) => !ctx.cited.includes(key))]
    : ctx.cited;
  if (!keys.length) return "";
  const render = (latex: string) => inline(latex, ctx, 0, false);
  const rows = keys
    .map((key, index) => {
      const entry = ctx.bib.get(key);
      return entry
        ? `<li id="ref-${escapeHtml(slug(key))}"><span>[${index + 1}]</span><div>${formatBibEntry(entry, render)}</div></li>`
        : "";
    })
    .join("");
  return `<section class="paper-bibliography"><h2>${ctx.english ? "References" : "Literaturverzeichnis"}</h2><ol>${rows}</ol></section>`;
}

/**
 * Whether no package brings the colour commands. Only said about the standard classes: others, and
 * packages lying in the project, may load xcolor themselves.
 */
function lacksColor(files: Record<string, string>, source: string): boolean {
  return (
    /\\documentclass\s*(?:\[[^\]]*\])?\s*\{(?:article|report|book|letter|scrartcl|scrreprt|scrbook|IEEEtran)\}/.test(
      source,
    ) &&
    !/\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{[^}]*\b(?:x?color|colortbl|tikz|pgf\w*|tcolorbox|mdframed|todonotes|circuitikz|forest|minted|changes|pdfcomment)\b/.test(
      source,
    ) &&
    !Object.keys(files).some((name) => /\.(?:sty|cls)$/i.test(name))
  );
}

export function compileProject(
  files: Record<string, string>,
  options: CompileOptions = {},
): CompiledDocument {
  const main = findMainFile(files);
  const flat = { lines: [] as string[], origins: [] as Origin[], verbatim: false, diagnostics: [] as Diagnostic[] };
  flatten(main, files, new Set([main]), flat);
  // Styles lying in the project may define commands as well.
  const macros = noMacros();
  const written = flat.lines.join("\n");
  for (const [name, text] of Object.entries(files))
    if (/\.(sty|cls)$/i.test(name) && written.includes(name.replace(/^.*\/|\.\w+$/g, "")))
      readMacros(text, macros);
  const expanded = expandMacros(written, macros);
  // Which slide shows an item first (<2->) says nothing about how it looks; lines stay as they are.
  const source = /\\documentclass\s*(?:\[[^\]]*\])?\s*\{beamer\}/.test(expanded.text)
    ? expanded.text.replace(
        /(\\(?:item|only|onslide|uncover|visible|alert|structure|pause|includegraphics|textbf|begin\{[a-zA-Z]+\*?\}))<[^<>\n]*>/g,
        "$1",
      )
    : expanded.text;
  const starts: number[] = [];
  let cursor = 0;
  for (const line of source.split("\n")) {
    starts.push(cursor);
    cursor += line.length + 1;
  }
  const origin = (offset: number): Origin => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if ((starts[middle] ?? 0) <= offset) low = middle;
      else high = middle - 1;
    }
    return flat.origins[expanded.lines[low] ?? 0] ?? { file: main, line: 1 };
  };

  const ctx: Context = {
    english: isEnglish(source),
    files,
    assetUrl: options.assetUrl ?? (() => undefined),
    picture: options.figure ?? (() => undefined),
    figureFolders: graphicsFolders(source).flatMap((folder) => [folder, `${folderOf(main)}${folder}`]),
    origin,
    diagnostics: [...flat.diagnostics, ...environmentDiagnostics(flat.lines, flat.origins)],
    labels: new Map(),
    current: null,
    refs: [],
    bib: new Map(
      Object.entries(files)
        .filter(([name]) => name.endsWith(".bib"))
        .flatMap(([, text]) => parseBib(text))
        .map((entry) => [entry.key, entry]),
    ),
    cited: [],
    citeAll: false,
    footnotes: [],
    toc: [],
    sections: [0, 0, 0],
    chapters: /\\chapter\*?\s*[[{]/.test(source),
    unnumbered: 0,
    equation: 0,
    figure: 0,
    table: 0,
    theorems: {},
    ownTheorems: macros.theorems,
    algorithm: 0,
    part: null,
    colors: readPalette(source),
    colored: null,
    rowColors: null,
  };

  const field = (name: string): string => {
    const found = new RegExp(`\\\\${name}\\s*(?=[\\[{])`).exec(source);
    if (!found) return "";
    let i = found.index + found[0].length;
    const short = readOptional(source, i);
    if (short) i = short.end;
    const group = readGroup(source, i);
    return group ? inline(group.content, ctx, group.start) : "";
  };
  const title = field("title");
  // Some classes take one \author per person instead of one for all.
  const author = [...source.matchAll(/\\author\s*(?:\[[^\]]*\]\s*)?(?=\{)/g)]
    .map((match) => readGroup(source, match.index + match[0].length))
    .map((group) => (group ? inline(group.content, ctx, group.start).trim() : ""))
    .filter(Boolean)
    .join(", ");
  const date = field("date");

  const text = withoutFrontMatter(source);
  const abstractStart = text.indexOf("\\begin{abstract}");
  const abstractEnd = text.indexOf("\\end{abstract}");
  const abstract =
    abstractStart >= 0 && abstractEnd > abstractStart
      ? inline(text.slice(abstractStart + 16, abstractEnd).trim(), ctx, abstractStart + 16, false)
      : "";
  const keywords = (
    field("keywords") ||
    inline(
      /\\begin\{(keyword|IEEEkeywords)\}([\s\S]*?)\\end\{\1\}/.exec(source)?.[2]?.replace(/\\sep(?![a-zA-Z])/g, ", ") ?? "",
      ctx,
      0,
      false,
    )
  )
    .replace(/\s*&amp;\s*/g, ", ")
    .replace(/\s+,/g, ",")
    .trim();

  const begin = text.indexOf("\\begin{document}");
  const bodyStart = begin >= 0 ? begin + 16 : 0;
  const finish = text.indexOf("\\end{document}", bodyStart);
  const parts: string[] = [];
  renderBlocks(text.slice(bodyStart, finish < 0 ? text.length : finish), bodyStart, ctx, parts);
  if (keywords)
    parts.unshift(
      `<p class="paper-keywords"><strong>${ctx.english ? "Keywords" : "Schlüsselwörter"}:</strong> ${keywords}</p>`,
    );

  /** Puts a list in place of the first mark for it and takes out the others. */
  const place = (mark: string, html: string): boolean => {
    let found = false;
    parts.forEach((part, index) => {
      if (!part.includes(mark)) return;
      parts[index] = part
        .split(mark)
        .reduce((before, after) => `${before}${found ? "" : ((found = true), html)}${after}`);
    });
    return found;
  };
  const bibliography = renderBibliography(ctx);
  if (!place("\u0001BIB\u0001", bibliography)) parts.push(bibliography);
  place("\u0001TOC\u0001", renderToc(ctx));
  if (ctx.footnotes.length)
    parts.push(
      `<section class="paper-footnotes"><ol>${ctx.footnotes
        .map((note, index) => `<li id="fn-${index + 1}"><span>${index + 1}</span><div>${note}</div></li>`)
        .join("")}</ol></section>`,
    );

  const reported = new Set<number>();
  const resolve = (html: string): string =>
    html.replace(/\u0001R(\d+)\u0001/g, (_, raw: string) => {
      const index = Number(raw);
      const ref = ctx.refs[index];
      if (!ref) return "";
      const target = ctx.labels.get(ref.label);
      if (!target) {
        if (!reported.has(index)) {
          reported.add(index);
          ctx.diagnostics.push({
            ...ref.origin,
            severity: "warning",
            message: t("Verweis auf „{0}“ ist nicht definiert.", ref.label),
          });
        }
        return `<span class="paper-ref-missing" title="${t("Label nicht definiert")}">??</span>`;
      }
      const text = ref.eq ? `(${target.text})` : target.text;
      return `<a class="paper-ref" data-label="${escapeHtml(ref.label)}" data-target="${escapeHtml(target.id)}">${escapeHtml(text)}</a>`;
    });

  if (ctx.colored && lacksColor(files, source))
    ctx.diagnostics.push({
      ...ctx.colored,
      severity: "error",
      message: t("Farben brauchen \\usepackage{xcolor} in der Präambel."),
    });

  const seen = new Set<string>();
  const diagnostics = () =>
    ctx.diagnostics
      .filter((d) => {
        const key = `${d.file}:${d.line}:${d.message}`;
        return seen.has(key) ? false : (seen.add(key), true);
      })
      .sort(
        (a, b) =>
          Number(b.severity === "error") - Number(a.severity === "error") ||
          a.file.localeCompare(b.file) ||
          a.line - b.line,
      );

  const abstractHtml = resolve(abstract);
  const blocks = parts.map(resolve).filter(Boolean);
  const result = {
    english: ctx.english,
    title: resolve(title),
    author: resolve(author),
    date: resolve(date),
    abstract: abstractHtml,
    body: blocks.join(""),
    blocks,
    warnings: checkLayout(source),
  };
  return { ...result, diagnostics: diagnostics() };
}

const snippets = new Map<string, string>();
/** A few words of LaTeX as HTML, for a table cell or a title; `preamble` brings colours and commands. */
export function renderSnippet(latex: string, preamble = ""): string {
  if (!/[\\${}~%&`'"-]/.test(latex)) return escapeHtml(latex);
  const key = `${latex}\u0000${preamble}`;
  const known = snippets.get(key);
  if (known !== undefined) return known;
  const head = preamble.includes("\\documentclass") ? preamble : `\\documentclass{article}\n${preamble}`;
  const { body } = compileProject({ "main.tex": `${head}\n\\begin{document}\n${latex}\n\\end{document}` });
  const html = body.replace(/^<p[^>]*>([\s\S]*)<\/p>$/, "$1");
  if (snippets.size > 2000) snippets.clear();
  snippets.set(key, html);
  return html;
}
