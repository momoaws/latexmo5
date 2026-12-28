import { readGroup, readOptional, skipSpace } from "./compiler";
import { readFigureGroup, type Group } from "./latex-figure";
import { TABLE_ENVS } from "./latex-table";

type Span = { from: number; to: number };
/**
 * What the visual editor shows differently from the source. All positions belong to the source, which
 * stays the only copy of the document.
 */
export type VisualNode = Span &
  (
    | {
        /** Text between two pieces of markup: \textbf{…}, \section{…}, \caption{…}. */
        kind: "format";
        command: string;
        /** Where the visible text starts and ends. */
        inner: Span;
        /** The colour of \textcolor or the address of \href. */
        value?: string;
      }
    | { kind: "math"; display: boolean }
    | { kind: "chip"; command: string; text: string }
    | { kind: "image"; path: string; options: string }
    | { kind: "table" }
    /** Several pictures side by side. */
    | { kind: "pictures"; group: Group }
    /** \begin or \end of an environment; `pair` is the other end. */
    | { kind: "edge"; env: string; open: boolean; title: string; pair: Span }
    | { kind: "item"; depth: number; ordered: boolean; label: string }
    | { kind: "char"; text: string }
    | { kind: "hidden" }
    | { kind: "comment" }
    | { kind: "preamble" }
    | { kind: "title" }
    | { kind: "place"; command: string }
  );
export type VisualEnvironment = Span & { name: string };
export type VisualDocument = { nodes: VisualNode[]; environments: VisualEnvironment[] };

export const HEADING_COMMANDS =
  /^(part|chapter|section|subsection|subsubsection|paragraph|subparagraph)$/;
const FORMATS =
  /^(textbf|textit|emph|underline|uline|texttt|textsc|textsf|textsl|textsuperscript|textsubscript|sout|st|hl|footnote|caption|url)$/;
const CHIPS = /^(label|[a-zA-Z]*ref|[a-zA-Z]*cite[a-zA-Z]*|input|include|subfile)$/;
/** Commands without a visible trace that stand alone; a brace behind them opens ordinary text. */
const QUIET =
  /^(centering|noindent|raggedright|raggedleft|tiny|scriptsize|footnotesize|small|normalsize|protect|frontmatter|mainmatter|backmatter|smallskip|medskip|bigskip|hfill|vfill|columnbreak|par)$/;
/** The same with arguments, which disappear as well. */
const SETTINGS =
  /^(bibliographystyle|setcounter|addcontentsline|vspace|hspace|pagestyle|thispagestyle|pagenumbering|selectlanguage|setlength|addtolength|renewcommand|captionsetup)$/;
/** Boxes around something larger, with the number of groups before the one that is shown. */
const WRAPPERS: Record<string, number> = { resizebox: 2, scalebox: 1, adjustbox: 1, rotatebox: 1, centerline: 0 };
/** Arguments of an environment: "o" in square brackets, "m" in braces, "t" in braces and its title. */
const ENV_ARGUMENTS: Record<string, string> = {
  wrapfigure: "omom",
  wraptable: "omom",
  subfigure: "ooom",
  subtable: "ooom",
  minipage: "ooom",
  multicols: "mo",
  tcolorbox: "om",
  frame: "ot",
  column: "om",
  adjustbox: "m",
  spacing: "m",
  SCfigure: "oo",
  SCtable: "oo",
};
const PLACES =
  /^(tableofcontents|listoffigures|listoftables|bibliography|printbibliography|newpage|clearpage|cleardoublepage|pagebreak|appendix)$/;
const MATH =
  /^(equation|align|gather|multline|flalign|alignat|eqnarray|displaymath|math|IEEEeqnarray)\*?$/;
const RAW = /^(verbatim|Verbatim|lstlisting|minted|tikzpicture|comment|filecontents|algorithmic|axis)\*?$/;
/** Environments whose square brackets hold settings instead of a title. */
const UNTITLED =
  /^(figure|table|wrapfigure|wraptable|subfigure|subtable|SCfigure|SCtable|sidewaysfigure|sidewaystable|itemize|enumerate|description|minipage|multicols|frame|columns|column|threeparttable)\*?$/;
const LIST = /^(itemize|enumerate|description)$/;
const CHARACTERS: Array<[RegExp, (match: RegExpExecArray) => string]> = [
  [/^\\([%&#$_{}])/, (match) => match[1] ?? ""],
  [/^\\(?:ldots|dots|textellipsis)(?![a-zA-Z])(?:\{\})?/, () => "…"],
  [/^\\textbackslash(?![a-zA-Z])(?:\{\})?/, () => "\\"],
  [/^\\(?:textasciitilde)(?![a-zA-Z])(?:\{\})?/, () => "~"],
  [/^\\ss(?![a-zA-Z])(?:\{\})?/, () => "ß"],
  [/^\\glqq(?![a-zA-Z])(?:\{\})?/, () => "„"],
  [/^\\grqq(?![a-zA-Z])(?:\{\})?/, () => "“"],
  [/^\\,/, () => "\u202f"],
  [/^\\-/, () => ""],
  [/^\{?\\"\{?([aouAOUei])\}{0,2}/, (match) => `${match[1] ?? ""}\u0308`.normalize("NFC")],
  [/^\\\\(?:\[[^\]\n]*\])?/, () => "↵"],
  [/^~/, () => "\u00a0"],
  [/^---/, () => "—"],
  [/^--/, () => "–"],
  [/^``/, () => "“"],
  [/^''/, () => "”"],
  [/^"`/, () => "„"],
  [/^"'/, () => "“"],
  [/^"=/, () => "-"],
];

/** Reads a source file once from front to back; everything it does not know stays plain source. */
export function parseVisual(text: string): VisualDocument {
  const nodes: VisualNode[] = [];
  const environments: VisualEnvironment[] = [];
  let start = 0;
  let stop = text.length;
  const begin = /^[^%\n]*\\begin\{document\}/m.exec(text);
  if (begin) {
    start = begin.index + begin[0].length;
    nodes.push({ kind: "preamble", from: 0, to: start });
    const finish = text.indexOf("\\end{document}", start);
    if (finish >= 0) stop = finish;
  }
  const lists: Array<{ ordered: boolean; count: number }> = [];
  const open: Array<{ name: string; from: number; to: number; title: string }> = [];
  /** Ends of formats whose inside is still being read, so that their contents are read as well. */
  const german = /\\usepackage\s*\[[^\]]*german/.test(text.slice(0, start));

  /** Where an environment ends; one of the same name inside it has an end of its own. */
  const closing = (env: string, from: number): number => {
    const first = `\\begin{${env}}`;
    const last = `\\end{${env}}`;
    // What stands in a listing is text, even when it looks like the beginning of another one.
    let inside = RAW.test(env) ? -1 : text.indexOf(first, from);
    let at = text.indexOf(last, from);
    while (inside >= 0 && at >= 0 && inside < at) {
      inside = text.indexOf(first, inside + first.length);
      at = text.indexOf(last, at + last.length);
    }
    return at < 0 || at > stop ? -1 : at + last.length;
  };
  const math = (from: number, to: number, display: boolean) => {
    // A formula never spans an empty line; then a dollar sign is missing somewhere.
    if (to <= from || /\n[ \t]*\n/.test(text.slice(from, to))) return from + 1;
    nodes.push({ kind: "math", from, to, display });
    return to;
  };

  let i = start;
  while (i < stop) {
    const ch = text[i];
    if (ch === "%") {
      const end = text.indexOf("\n", i);
      const to = end < 0 ? stop : end;
      nodes.push({ kind: "comment", from: i, to });
      i = to;
      continue;
    }
    if (ch === "$") {
      const double = text[i + 1] === "$";
      const mark = double ? "$$" : "$";
      let end = text.indexOf(mark, i + mark.length);
      while (end > 0 && text[end - 1] === "\\" && text[end - 2] !== "\\") end = text.indexOf(mark, end + 1);
      i = end < 0 || end >= stop || end === i + mark.length ? i + mark.length : math(i, end + mark.length, double);
      continue;
    }
    if (ch === "~" || ch === "-" || ch === "`" || ch === "'" || (ch === '"' && german) || (ch === "{" && text[i + 1] === "\\")) {
      const rest = text.slice(i, i + 12);
      const found = CHARACTERS.find(([pattern]) => pattern.test(rest));
      const match = found?.[0].exec(rest);
      if (found && match && (ch !== "{" || match[0].startsWith("{"))) {
        nodes.push({ kind: "char", from: i, to: i + match[0].length, text: found[1](match) });
        i += match[0].length;
      } else i++;
      continue;
    }
    if (ch !== "\\") {
      i++;
      continue;
    }
    if (text[i + 1] === "(" || text[i + 1] === "[") {
      const round = text[i + 1] === "(";
      const end = text.indexOf(round ? "\\)" : "\\]", i + 2);
      i = end < 0 || end >= stop ? i + 2 : math(i, end + 2, !round);
      continue;
    }
    const name = /^[a-zA-Z]+/.exec(text.slice(i + 1, i + 60))?.[0] ?? "";
    let after = i + 1 + name.length;
    if (name === "begin" || name === "end") {
      const group = readGroup(text, after);
      if (!group) {
        i = after;
        continue;
      }
      const env = group.content;
      if (name === "end") {
        const at = open.map((item) => item.name).lastIndexOf(env);
        const first = open[at];
        if (first) {
          open.splice(at);
          const pair = { from: i, to: group.end };
          nodes.push({ kind: "edge", env, open: true, title: first.title, from: first.from, to: first.to, pair });
          nodes.push({ kind: "edge", env, open: false, title: first.title, ...pair, pair: { from: first.from, to: first.to } });
          environments.push({ name: env, from: first.from, to: group.end });
        }
        if (LIST.test(env)) lists.pop();
        i = group.end;
        continue;
      }
      const end = closing(env, group.end);
      if (MATH.test(env) && end > 0) {
        i = math(i, end, env !== "math");
        continue;
      }
      if (RAW.test(env)) {
        if (end > 0) environments.push({ name: env, from: i, to: end });
        i = end > 0 ? end : group.end;
        continue;
      }
      if (TABLE_ENVS.test(env) && end > 0) {
        nodes.push({ kind: "table", from: i, to: end });
        i = end;
        continue;
      }
      let to = group.end;
      let title = "";
      for (const kind of ENV_ARGUMENTS[env.replace("*", "")] ?? "o") {
        const argument = kind === "o" ? readOptional(text, to) : readGroup(text, to);
        if (!argument) continue;
        to = argument.end;
        if (kind === "t") title = argument.content;
        else if (kind === "o" && env === "tcolorbox")
          title = /(?:^|,)\s*title\s*=\s*(\{[^{}]*\}|[^,]*)/.exec(argument.content)?.[1]?.replace(/^\{|\}$/g, "") ?? "";
        else if (kind === "o" && !UNTITLED.test(env)) title = argument.content;
      }
      if (LIST.test(env)) lists.push({ ordered: env === "enumerate", count: 0 });
      open.push({ name: env, from: i, to, title });
      i = to;
      continue;
    }
    if (!name) {
      const rest = text.slice(i, i + 40);
      const found = CHARACTERS.find(([pattern]) => pattern.test(rest));
      const match = found?.[0].exec(rest);
      if (found && match) nodes.push({ kind: "char", from: i, to: i + match[0].length, text: found[1](match) });
      i += match ? match[0].length : 2;
      continue;
    }
    if (text[after] === "*") after++;
    if (name === "verb") {
      const end = text.indexOf(text[after] ?? "", after + 1);
      i = end < 0 ? after : end + 1;
      continue;
    }
    if (name === "item" && lists.length) {
      const list = lists.at(-1);
      let to = after;
      let label = "";
      const option = readOptional(text, skipSpace(text, to));
      if (option && !text.slice(to, option.end).includes("\n")) {
        to = option.end;
        label = option.content;
      }
      if (/[ \t]/.test(text[to] ?? "")) to++;
      if (list) list.count++;
      nodes.push({
        kind: "item",
        from: i,
        to,
        depth: lists.length,
        ordered: list?.ordered ?? false,
        label: label || (list?.ordered ? `${list.count}.` : ""),
      });
      i = to;
      continue;
    }
    if (HEADING_COMMANDS.test(name) || FORMATS.test(name)) {
      const short = readOptional(text, after);
      const group = readGroup(text, short ? short.end : after);
      if (!group || group.end > stop || !group.content.trim() || /\n[ \t]*\n/.test(group.content)) {
        i = after;
        continue;
      }
      nodes.push({
        kind: "format",
        command: name,
        from: i,
        to: group.end,
        inner: { from: group.start, to: group.end - 1 },
        ...(name === "url" ? { value: group.content } : {}),
      });
      // The text inside is read like any other; only an address has no commands.
      i = name === "url" ? group.end : group.start;
      continue;
    }
    if (name === "textcolor" || name === "href" || name === "colorbox") {
      const value = readGroup(text, after);
      const group = value && readGroup(text, value.end);
      if (!value || !group?.content.trim() || group.end > stop || /\n[ \t]*\n/.test(group.content)) {
        i = after;
        continue;
      }
      nodes.push({
        kind: "format",
        command: name,
        from: i,
        to: group.end,
        inner: { from: group.start, to: group.end - 1 },
        value: value.content,
      });
      i = group.start;
      continue;
    }
    if (CHIPS.test(name)) {
      let to = after;
      const notes: string[] = [];
      for (let option = readOptional(text, to); option; option = readOptional(text, to)) {
        to = option.end;
        if (option.content.trim()) notes.push(option.content.trim());
      }
      const group = readGroup(text, to);
      if (!group || !group.content.trim()) {
        i = after;
        continue;
      }
      nodes.push({
        kind: "chip",
        command: name,
        text: [group.content.trim().replace(/\s*,\s*/g, ", "), ...notes].join(", "),
        from: i,
        to: group.end,
      });
      i = group.end;
      continue;
    }
    if (name === "includegraphics") {
      const option = readOptional(text, after);
      const group = readGroup(text, option ? option.end : after);
      if (group?.content.trim())
        nodes.push({ kind: "image", path: group.content.trim(), options: option?.content ?? "", from: i, to: group.end });
      i = group ? group.end : after;
      continue;
    }
    if (name === "maketitle") {
      nodes.push({ kind: "title", from: i, to: after });
      i = after;
      continue;
    }
    const wrapper = WRAPPERS[name];
    if (wrapper !== undefined) {
      let at = after;
      for (let count = 0; count < wrapper; count++) {
        at = readOptional(text, at)?.end ?? at;
        at = readGroup(text, at)?.end ?? -1;
        if (at < 0) break;
        at = readOptional(text, at)?.end ?? at;
      }
      const group = at < 0 ? null : readGroup(text, at);
      if (!group || group.end > stop) {
        i = after;
        continue;
      }
      // The percent sign that keeps the line break out of the box belongs to the box.
      const rest = /^%[ \t]*(?=\n)/.exec(text.slice(group.start, group.start + 20))?.[0].length ?? 0;
      const first = { from: i, to: group.start + rest };
      const last = { from: group.end - 1, to: group.end };
      nodes.push({ kind: "edge", env: name, open: true, title: "", ...first, pair: last });
      nodes.push({ kind: "edge", env: name, open: false, title: "", ...last, pair: first });
      i = first.to;
      continue;
    }
    if (QUIET.test(name)) {
      nodes.push({ kind: "hidden", from: i, to: after });
      i = after;
      continue;
    }
    if (PLACES.test(name) || SETTINGS.test(name)) {
      let to = after;
      for (;;) {
        const argument = readOptional(text, to) ?? readGroup(text, to);
        if (!argument) break;
        to = argument.end;
      }
      nodes.push(PLACES.test(name) ? { kind: "place", command: name, from: i, to } : { kind: "hidden", from: i, to });
      i = to;
      continue;
    }
    const rest = text.slice(i, i + 40);
    const found = CHARACTERS.find(([pattern]) => pattern.test(rest));
    const match = found?.[0].exec(rest);
    if (found && match) {
      nodes.push({ kind: "char", from: i, to: i + match[0].length, text: found[1](match) });
      i += match[0].length;
    } else i = after;
  }
  if (stop < text.length) nodes.push({ kind: "hidden", from: stop, to: text.length });
  let shown = nodes;
  let around = environments;
  for (const env of environments) {
    if (!/^(figure|SCfigure|sidewaysfigure)\*?$/.test(env.name)) continue;
    const group = readFigureGroup(text, env.from + env.name.length + 8, env.to - env.name.length - 6);
    if (!group) continue;
    const { from, to } = group;
    const outside = (span: Span) => span.from < from || span.to > to;
    shown = [...shown.filter(outside), { kind: "pictures", group, from, to }];
    around = around.filter(outside);
  }
  return { nodes: shown.sort((a, b) => a.from - b.from || b.to - a.to), environments: around };
}

/** What \title, \author and \date say. */
export function frontMatter(text: string): { title: string; author: string; date: string } {
  const field = (name: string) => {
    const found = new RegExp(`\\\\${name}\\s*(?=[\\[{])`).exec(text);
    if (!found) return "";
    const at = found.index + found[0].length;
    const short = readOptional(text, at);
    return readGroup(text, short ? short.end : at)?.content.trim() ?? "";
  };
  return { title: field("title"), author: field("author"), date: field("date") };
}

/**
 * Deleting across hidden markup must not leave half of a pair behind. Returns the markup inside the
 * deleted range whose other half stays, which therefore has to stay as well.
 */
export function orphans(document: VisualDocument, from: number, to: number): Span[] {
  const inside = (span: Span) => span.from >= from && span.to <= to;
  const touched = (span: Span) => span.from < to && span.to > from;
  const kept: Span[] = [];
  for (const node of document.nodes) {
    if (node.from >= to) break;
    if (node.kind === "format") {
      const first = { from: node.from, to: node.inner.from };
      const last = { from: node.inner.to, to: node.to };
      if (touched(first) !== touched(last)) kept.push(touched(first) ? first : last);
    } else if (node.kind === "edge" && touched(node) && !inside(node.pair)) kept.push({ from: node.from, to: node.to });
  }
  return kept.sort((a, b) => a.from - b.from);
}

/** Everything in the project that defines commands, colours or packages, for drawing formulas. */
export function definitionsOf(files: Record<string, string>): string {
  const parts: string[] = [];
  for (const [name, text] of Object.entries(files)) {
    if (/\.(sty|cls)$/i.test(name)) parts.push(text);
    if (!/\.(tex|ltx)$/i.test(name)) continue;
    const start = text.indexOf("\\begin{document}");
    if (start >= 0) parts.push(text.slice(0, start));
    // A file that is only read in counts when it is made of definitions, not when it holds a chapter.
    else if (/\\(?:(?:re)?newcommand|def|DeclareMathOperator|definecolor|graphicspath)\b/.test(text) && !/\\(?:chapter|section)\b/.test(text))
      parts.push(text);
  }
  return parts.join("\n");
}

const RANKS = ["part", "chapter", "section", "subsection", "subsubsection", "paragraph", "subparagraph"];

/** What belongs to each heading and can be folded away: from the end of its line to the next heading of its rank. */
export function sectionsOf(document: VisualDocument, text: string): Array<Span & { at: number }> {
  const headings = document.nodes.flatMap((node) =>
    node.kind === "format" && HEADING_COMMANDS.test(node.command)
      ? [{ at: node.from, end: node.to, rank: RANKS.indexOf(node.command) }]
      : [],
  );
  const last = document.nodes.at(-1);
  const stop = last?.kind === "hidden" && text.startsWith("\\end{document}", last.from) ? last.from : text.length;
  /** Headings whose end has not come yet, the highest first. */
  const waiting: Array<{ at: number; from: number; rank: number }> = [];
  const found: Array<Span & { at: number }> = [];
  const close = (rank: number, before: number) => {
    for (let top = waiting.at(-1); top && top.rank >= rank; top = waiting.at(-1)) {
      waiting.pop();
      const to = top.from + text.slice(top.from, before).trimEnd().length;
      if (to > top.from) found.push({ at: top.at, from: top.from, to });
    }
  };
  for (const { at, end, rank } of headings) {
    close(rank, text.lastIndexOf("\n", at) + 1);
    const line = text.indexOf("\n", end);
    waiting.push({ at, from: line < 0 ? text.length : line, rank });
  }
  close(0, stop);
  return found.sort((a, b) => a.at - b.at);
}

const NEW_THEOREM = /\\newtheorem\*?\s*\{([^{}]+)\}\s*(?:\[[^\]]*\]\s*)?\{([^{}]+)\}/g;
let theorems: { preamble: string; names: Map<string, string> } | null = null;
/** What the document calls its own theorem environments: "satz" is "Satz". */
export function theoremNames(preamble: string): ReadonlyMap<string, string> {
  if (theorems?.preamble !== preamble)
    theorems = {
      preamble,
      names: new Map([...preamble.matchAll(NEW_THEOREM)].map((match) => [match[1] ?? "", match[2] ?? ""])),
    };
  return theorems.names;
}
