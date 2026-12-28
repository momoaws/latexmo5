import type { Macros } from "./macros";

/** How a formula stands in the document. */
export type FormulaKind = "inline" | "display" | "numbered" | "lines" | "numbered-lines";
/** A formula taken apart: `open`, `body` and `close` together are its source again. */
export type Formula = {
  open: string;
  body: string;
  close: string;
  /** Null for an environment of another kind, which keeps the one it has. */
  kind: FormulaKind | null;
  /** The environment that shows several lines inside of another formula, for editing them drawn. */
  inner: "aligned" | "gathered" | null;
  label: string;
};

const KINDS: Record<string, FormulaKind> = {
  equation: "numbered",
  "equation*": "display",
  displaymath: "display",
  math: "inline",
  align: "numbered-lines",
  "align*": "lines",
};
const MARKS = String.raw`(?:\\label\{[^{}]*\}|\\tag\*?\{[^{}]*\}|\\(?:nonumber|notag)(?![a-zA-Z]))`;

export function splitFormula(source: string): Formula | null {
  const env = /^\\begin\{([a-zA-Z]+\*?)\}/.exec(source);
  const plain = /^(\$\$|\$|\\\(|\\\[)/.exec(source);
  const name = env?.[1] ?? "";
  const start = env?.[0] ?? plain?.[0];
  if (!start) return null;
  const end = env ? `\\end{${name}}` : ({ "\\(": "\\)", "\\[": "\\]" }[start] ?? start);
  if (!source.endsWith(end) || source.length < start.length + end.length) return null;
  let open = start;
  let body = source.slice(start.length, source.length - end.length);
  let close = end;
  const lines = /^(align|flalign|gather)\*?$/.test(name);
  // Labels and tags are no part of what is drawn; between the lines they stay where they are.
  const before = new RegExp(`^(?:\\s*${MARKS})*\\s*`).exec(body)?.[0] ?? "";
  if (!lines || !before.trim() || !/\\\\/.test(body)) {
    open += before;
    body = body.slice(before.length);
  }
  const after = new RegExp(`(?:\\s*${MARKS})*\\s*$`).exec(body)?.[0] ?? "";
  if (!lines || !after.trim() || !/\\\\/.test(body)) {
    close = after + close;
    body = body.slice(0, body.length - after.length);
  }
  return {
    open,
    body,
    close,
    kind: env ? (KINDS[name] ?? null) : start === "$" || start === "\\(" ? "inline" : "display",
    inner: name.startsWith("gather") ? "gathered" : lines ? "aligned" : null,
    label: /\\label\{([^{}]*)\}/.exec(open.slice(start.length) + close)?.[1] ?? "",
  };
}

/** Whether every brace has its other half, so the text around the formula stays what it is. */
export function balanced(code: string): boolean {
  let depth = 0;
  for (const [sign] of code.matchAll(/\\[^]|[{}]/g)) {
    if (sign === "{") depth++;
    else if (sign === "}" && --depth < 0) return false;
  }
  const count = (text: string) => code.split(text).length;
  return depth === 0 && !/(^|[^\\])(?:\\\\)*\\$/.test(code) && count("\\begin{") === count("\\end{") && !/\n[ \t]*\n/.test(code);
}

/** Whether a formula can be edited drawn at all; the rest is edited as code with its picture above. */
export const drawable = (formula: Formula): boolean =>
  !/(^|[^\\])%|\\(?:tag\*|(?:short)?intertext(?![a-zA-Z]))/.test(formula.body);

/** A formula's body for the drawn field, and back. */
export const toField = ({ body, inner }: Formula): string =>
  inner ? `\\begin{${inner}}${body}\\end{${inner}}` : body;

export function fromField(value: string, inner: Formula["inner"], indent = ""): string {
  let code = value
    .replace(/\\placeholder\{\}/g, "")
    // The field's names for signs that LaTeX writes in another way or does not know.
    .replace(/\\operatorname(\*?)\{\\mathrm\{([^{}]*)\}\}/g, "\\operatorname$1{$2}")
    .replace(/\^\{((?:\\(?:double|triple)?prime\s*)+)\}/g, (_, marks: string) =>
      marks
        .trim()
        .split(/\s*\\/)
        .map((mark) => ({ prime: "'", doubleprime: "''", tripleprime: "'''" })[mark] ?? "")
        .join(""),
    )
    .replace(/\\differentialD(?![a-zA-Z])/g, "\\mathrm{d}")
    .replace(/\\exponentialE(?![a-zA-Z])/g, "e")
    .replace(/\\imaginaryI(?![a-zA-Z])/g, "i")
    .replace(/\\lbrace(?![a-zA-Z])/g, "\\{")
    .replace(/\\rbrace(?![a-zA-Z])/g, "\\}");
  if (inner) {
    const lines = new RegExp(`^\\s*\\\\begin\\{${inner}\\}([\\s\\S]*)\\\\end\\{${inner}\\}\\s*$`).exec(code)?.[1];
    if (lines !== undefined) code = lines;
    code = topLines(code)
      // The field gives every line the same number of columns.
      .map((line) => line.replace(/(?:^|[^\\])(?:\s*&\s*)+$/, (end) => (/^[\s&]/.test(end) ? "" : (end[0] ?? ""))).trim())
      .join(` \\\\\n${indent}`);
  }
  return code.trim();
}

/** Splits at the line breaks that belong to no matrix inside the formula. */
function topLines(code: string): string[] {
  const lines = [""];
  let depth = 0;
  for (const [token] of code.matchAll(/\\begin\{|\\end\{|\\\\|\\[^]|[^\\]+/g)) {
    if (token === "\\begin{") depth++;
    else if (token === "\\end{") depth--;
    if (token === "\\\\" && depth === 0) lines.push("");
    else lines[lines.length - 1] += token;
  }
  return lines;
}

const SAME: Record<string, string> = { "\\leq": "\\le", "\\geq": "\\ge", "\\neq": "\\ne", "'": "\\prime" };

/** The signs of a formula in a fixed order, without blanks and without braces that change nothing. */
function signs(code: string): string[] {
  const tokens = (code.match(/\\[a-zA-Z]+|\\[^]|[^\s]/g) ?? []).map((token) => SAME[token] ?? token);
  let at = 0;
  const group = (): string[] => {
    const found: string[] = [];
    while (at < tokens.length && tokens[at] !== "}") found.push(...next());
    at++;
    // {} and {,} are there for the space they take away.
    return found.length === 0 || (found.length === 1 && /^[,.:;=<>+*/-]$/.test(found[0] ?? "")) ? [`{${found.join("")}}`] : found;
  };
  const one = (): string[] => {
    const token = tokens[at++];
    return token === "{" ? group() : token === undefined ? [] : [token];
  };
  const next = (): string[] => {
    if (tokens[at] !== "^" && tokens[at] !== "_") return tokens[at] === "\\prime" ? scripts() : one();
    return scripts();
  };
  /** x_i^2 and x^2_i are the same, and so are x' and x^\prime. */
  const scripts = (): string[] => {
    const below: string[] = [];
    const above: string[] = [];
    for (let sign = tokens[at]; sign === "^" || sign === "_" || sign === "\\prime"; sign = tokens[at]) {
      if (sign !== "\\prime") at++;
      const script = one();
      // As a script {*} takes no other space than *.
      (sign === "_" ? below : above).push(...(script.length === 1 ? [(script[0] ?? "").replace(/^\{(.)\}$/, "$1")] : script));
    }
    return [...(below.length ? ["_", ...below, "_"] : []), ...(above.length ? ["^", ...above, "^"] : [])];
  };
  const found: string[] = [];
  while (at < tokens.length) found.push(...next());
  return found;
}

/** Whether two ways of writing give the same formula, to tell if the field has changed it. */
export const sameFormula = (one: string, other: string): boolean =>
  signs(fromField(one, null)).join(" ") === signs(fromField(other, null)).join(" ");

/** The kinds a formula can become without losing a label others refer to or a line. */
export function kindsFor(formula: Formula): FormulaKind[] {
  if (!formula.kind) return [];
  const several = topLines(formula.body).length > 1 || /(^|[^\\])&/.test(outside(formula.body));
  if (several && formula.inner) return ["lines", "numbered-lines"];
  return formula.label ? ["numbered", "numbered-lines"] : ["inline", "display", "numbered", "lines", "numbered-lines"];
}
/** The text without its matrices, whose signs for columns are their own. */
const outside = (code: string) => code.replace(/\\begin\{[\s\S]*\\end\{[^}]*\}/g, "");

/**
 * Writes the formula as another kind. `before` and `after` tell whether text stands beside it in its
 * line, because a formula with lines of its own must not leave half a line behind.
 */
export function withKind(formula: Formula, kind: FormulaKind, indent: string, before: boolean, after: boolean): string {
  const body = formula.body.trim();
  if (kind === "inline") return `$${body.replace(/\s*\n\s*/g, " ")}$`;
  const label = formula.label ? `${indent}  \\label{${formula.label}}\n` : "";
  const [open, close] = {
    display: ["\\[", "\\]"],
    numbered: ["\\begin{equation}", "\\end{equation}"],
    lines: ["\\begin{align*}", "\\end{align*}"],
    "numbered-lines": ["\\begin{align}", "\\end{align}"],
  }[kind];
  return `${before ? `\n${indent}` : ""}${open}\n${label}${indent}  ${body}\n${indent}${close}${after ? `\n${indent}` : ""}`;
}

/** The smallest change that turns one text into another. */
export function difference(before: string, after: string): { from: number; to: number; insert: string } | null {
  if (before === after) return null;
  let from = 0;
  while (from < before.length && from < after.length && before[from] === after[from]) from++;
  let end = 0;
  while (end < before.length - from && end < after.length - from && before[before.length - 1 - end] === after[after.length - 1 - end])
    end++;
  return { from, to: before.length - end, insert: after.slice(from, after.length - end) };
}

/** Labels and numbers between the lines, shown small so that nobody deletes them unseen. */
const NOTES = {
  label: { def: "\\;\\textcolor{gray}{\\scriptstyle\\text{[#1]}}", args: 1, expand: false },
  tag: { def: "\\quad\\text{(#1)}", args: 1, expand: false },
  nonumber: { def: "\\;\\textcolor{gray}{\\scriptstyle\\text{[–]}}", args: 0, expand: false },
  notag: { def: "\\;\\textcolor{gray}{\\scriptstyle\\text{[–]}}", args: 0, expand: false },
} as const;

/** The document's own commands for the drawn field; one with an optional argument it cannot read. */
export function fieldMacros(macros: Macros): Record<string, { def: string; args: number; expand: false }> {
  const found: Record<string, { def: string; args: number; expand: false }> = { ...NOTES };
  for (const [name, command] of macros.commands)
    if (command.args <= 8 && command.defaults.every((value) => value === undefined))
      found[name] = { def: command.body, args: command.args, expand: false };
  return found;
}
