/**
 * The document's own commands: \newcommand, \renewcommand, \def, \DeclareMathOperator, \let,
 * \newenvironment and \newtheorem. The preview replaces them by what they stand for before anything
 * is drawn, so text, formulas, Word and Markdown export all understand them.
 */
type Command = { args: number; defaults: Array<string | undefined>; body: string };
type Environment = Command & { end: string };
export type Macros = {
  commands: Map<string, Command>;
  environments: Map<string, Environment>;
  /** Names given with \newtheorem: what they are called, and whether they are numbered. */
  theorems: Map<string, { name: string; numbered: boolean; within?: string; shared?: string }>;
};
export const noMacros = (): Macros => ({
  commands: new Map(),
  environments: new Map(),
  theorems: new Map(),
});

/** Commands the preview draws itself; a class or author who restyles them must not hide them. */
const STRUCTURE =
  /^(part|chapter|(sub)*section|(sub)?paragraph|title|author|date|maketitle|label|[a-zA-Z]*ref|[a-zA-Z]*cite[a-zA-Z]*|caption|item|footnote|includegraphics|input|include|begin|end|bibliography|printbibliography|tableofcontents|documentclass|usepackage)$/;
const VERBATIM = /^(verbatim|lstlisting|minted|Verbatim|comment)\*?$/;
/** Guards against commands that call each other for ever, or grow without end. */
const DEEPEST = 40;
const LONGEST = 3_000_000;
const MOST = 50_000;

const space = (text: string, i: number): number => {
  while (i < text.length && /\s/.test(text[i] ?? "")) i++;
  return i;
};

/** The {group} or [option] at text[i], or null. */
function bracket(text: string, i: number, open = "{", close = "}"): { content: string; end: number } | null {
  if (text[i] !== open) return null;
  let depth = 0;
  for (let j = i; j < text.length; j++) {
    const ch = text[j];
    if (ch === "\\") j++;
    else if (open === "[" && depth === 1 && ch === close) return { content: text.slice(i + 1, j), end: j + 1 };
    else if (ch === "{" || (j === i && ch === open)) depth++;
    else if (ch === "}" && --depth === 0) return { content: text.slice(i + 1, j), end: j + 1 };
  }
  return null;
}

/** One argument as TeX reads it: a group, a command or a single character. */
function argument(text: string, from: number): { content: string; end: number } | null {
  const i = space(text, from);
  const group = bracket(text, i);
  if (group) return group;
  const token = /^(?:\\(?:[a-zA-Z]+|[^])|[^\\{}])/.exec(text.slice(i, i + 80))?.[0];
  return token ? { content: token, end: i + token.length } : null;
}

const commandName = (text: string): string | undefined => /^\s*\\([a-zA-Z@]+)\s*$/.exec(text)?.[1];

/** Whether a command would end up calling itself. */
function circular(name: string, commands: Map<string, Command>): boolean {
  const open = [name];
  const seen = new Set<string>();
  for (let next = open.pop(); next !== undefined; next = open.pop())
    for (const match of (commands.get(next)?.body ?? "").matchAll(/\\([a-zA-Z@]+)/g)) {
      const used = match[1] ?? "";
      if (used === name) return true;
      if (!seen.has(used)) {
        seen.add(used);
        open.push(used);
      }
    }
  return false;
}

function define(macros: Macros, name: string, command: Command, provide = false): void {
  if (STRUCTURE.test(name) || (provide && macros.commands.has(name))) return;
  const before = macros.commands.get(name);
  macros.commands.set(name, command);
  if (!circular(name, macros.commands)) return;
  if (before) macros.commands.set(name, before);
  else macros.commands.delete(name);
}

/** Reads a definition whose command `word` ends at `i`; returns where it stops, or null. */
function definition(text: string, word: string, start: number, macros: Macros): number | null {
  let i = start;
  if (text[i] === "*") i++;
  const count = () => {
    const option = bracket(text, space(text, i), "[", "]");
    if (option && /^\s*\d\s*$/.test(option.content)) {
      i = option.end;
      return Number(option.content);
    }
    return 0;
  };
  const optional = (args: number): Array<string | undefined> => {
    const option = args ? bracket(text, space(text, i), "[", "]") : null;
    if (!option) return [];
    i = option.end;
    return [option.content];
  };
  const group = () => {
    const found = bracket(text, space(text, i));
    if (found) i = found.end;
    return found?.content;
  };
  if (/^(newcommand|renewcommand|providecommand|DeclareRobustCommand)$/.test(word)) {
    const first = argument(text, i);
    const name = first && commandName(first.content);
    if (!first || !name) return null;
    i = first.end;
    const args = count();
    const defaults = optional(args);
    const body = argument(text, i);
    if (!body) return null;
    define(macros, name, { args, defaults, body: body.content }, word === "providecommand");
    return body.end;
  }
  if (/^DeclareMathOperator$/.test(word)) {
    const first = argument(text, i);
    const name = first && commandName(first.content);
    if (!first || !name) return null;
    i = first.end;
    const body = group();
    if (body === undefined) return null;
    const star = text[start] === "*" ? "*" : "";
    define(macros, name, { args: 0, defaults: [], body: `\\operatorname${star}{${body}}` });
    return i;
  }
  if (/^(New|Renew|Provide|Declare)DocumentCommand$/.test(word)) {
    const first = argument(text, i);
    const name = first && commandName(first.content);
    if (!first || !name) return null;
    i = first.end;
    const spec = group();
    const body = group();
    if (spec === undefined || body === undefined) return null;
    const kinds = [...spec.matchAll(/\s*(?:(m)|O\s*\{([^{}]*)\}|(\S))/g)];
    // Only what can be filled in without asking whether an argument was given.
    if (kinds.some((kind) => kind[3])) return i;
    define(macros, name, {
      args: kinds.length,
      defaults: kinds.map((kind) => (kind[1] ? undefined : (kind[2] ?? ""))),
      body,
    });
    return i;
  }
  if (/^(def|gdef|edef)$/.test(word)) {
    const found = /^\s*\\([a-zA-Z@]+)\s*((?:#\d)*)\s*(?=\{)/.exec(text.slice(i, i + 200));
    if (!found) return null;
    i += found[0].length;
    const body = group();
    if (body === undefined) return null;
    define(macros, found[1] ?? "", { args: (found[2] ?? "").length / 2, defaults: [], body });
    return i;
  }
  if (word === "let") {
    const found = /^\s*\\([a-zA-Z@]+)\s*=?\s*\\([a-zA-Z@]+)/.exec(text.slice(i, i + 200));
    if (!found) return null;
    const same = macros.commands.get(found[2] ?? "");
    define(macros, found[1] ?? "", same ?? { args: 0, defaults: [], body: `\\${found[2]}` });
    return i + found[0].length;
  }
  if (/^(re)?newenvironment$/.test(word)) {
    const name = group()?.trim();
    const args = count();
    const defaults = optional(args);
    const body = group();
    const end = group();
    if (!name || body === undefined || end === undefined) return null;
    // An environment built around itself would never end.
    if (!`${body}${end}`.includes(`\\begin{${name}}`))
      macros.environments.set(name, { args, defaults, body, end });
    return i;
  }
  if (word === "newtheorem") {
    const name = group()?.trim();
    const shared = bracket(text, space(text, i), "[", "]");
    if (shared) i = shared.end;
    const title = group();
    const within = bracket(text, i, "[", "]");
    if (within) i = within.end;
    if (!name || title === undefined) return null;
    macros.theorems.set(name, {
      name: title,
      numbered: text[start] !== "*",
      ...(within ? { within: within.content.trim() } : {}),
      ...(shared ? { shared: shared.content.trim() } : {}),
    });
    return i;
  }
  return null;
}

/** Fills the arguments after `from` into a body. Null when they are not all there. */
function fill(command: Command, text: string, from: number): { text: string; end: number } | null {
  let end = from;
  const values: string[] = [];
  for (let n = 0; n < command.args; n++) {
    const fallback = command.defaults[n];
    if (fallback !== undefined) {
      const given = bracket(text, space(text, end), "[", "]");
      values.push(given ? given.content : fallback);
      if (given) end = given.end;
      continue;
    }
    const value = argument(text, end);
    if (!value) return null;
    values.push(value.content);
    end = value.end;
  }
  const body = command.body.replace(/\s*\n\s*/g, (gap) => (/\n\s*\n/.test(gap) ? "\n\n" : " "));
  const filled = body.replace(/(\\[a-zA-Z]+)?#(\d)/g, (all, before: string | undefined, n: string) => {
    const value = values[Number(n) - 1];
    if (value === undefined) return all;
    // "\foo#1" with "x" is "\foo x", not the unknown command "\foox".
    return `${before ?? ""}${before && /^[a-zA-Z]/.test(value) ? " " : ""}${value}`;
  });
  return { text: filled, end };
}

/** Definitions of a file that is not part of the text itself, such as a .sty of the project. */
export function readMacros(source: string, macros: Macros = noMacros()): Macros {
  expandMacros(source.replace(/(^|[^\\])%.*$/gm, "$1"), macros);
  return macros;
}

/**
 * Replaces the document's own commands. `macros` holds those known so far and learns the ones the
 * text defines, in the order TeX would. `lines` says for each line of the result which line of the
 * text it comes from, counted from 0.
 */
export function expandMacros(source: string, macros: Macros = noMacros()): { text: string; lines: number[] } {
  const out: string[] = [];
  let size = 0;
  /** The end of what was emitted. */
  let tail = "";
  const lines = [0];
  let line = 0;
  let count = 0;
  /** Emits text; when it is a copy of the source, the lines go on counting. */
  const emit = (text: string, copied: boolean) => {
    for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) {
      if (copied) line++;
      lines.push(line);
    }
    if (!text) return;
    out.push(text);
    size += text.length;
    tail = (tail + text.slice(-60)).slice(-60);
  };
  const pass = (text: string) => {
    for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) line++;
  };
  const run = (text: string, depth: number) => {
    const top = depth === 0;
    const token = /\\([a-zA-Z]+|[^])/g;
    let done = 0;
    for (let match = token.exec(text); match; match = token.exec(text)) {
      const name = match[1] ?? "";
      const after = match.index + match[0].length;
      const replace = (end: number, action: () => void) => {
        emit(text.slice(done, match?.index), top);
        action();
        if (top) pass(text.slice(match?.index, end));
        done = end;
        token.lastIndex = end;
      };
      if (!/^[a-zA-Z]/.test(name)) continue;
      if (/^(verb|lstinline|mintinline)$/.test(name)) {
        const rest = /^\*?(?:\[[^\]]*\])?(?:\{\w+\})?([^\sa-zA-Z])/.exec(text.slice(after, after + 200));
        const close = rest ? text.indexOf(rest[1] === "{" ? "}" : (rest[1] ?? ""), after + rest[0].length) : -1;
        if (close > 0) token.lastIndex = close + 1;
        continue;
      }
      if (name === "begin" || name === "end") {
        const group = bracket(text, after);
        const env = group?.content.trim() ?? "";
        if (!group) continue;
        if (name === "begin" && VERBATIM.test(env)) {
          const close = text.indexOf(`\\end{${env}}`, group.end);
          token.lastIndex = close < 0 ? text.length : close;
          continue;
        }
        const own = macros.environments.get(env);
        if (!own || depth >= DEEPEST || size > LONGEST || ++count > MOST) continue;
        const filled = name === "begin" ? fill(own, text, group.end) : { text: own.end, end: group.end };
        if (filled) replace(filled.end, () => run(filled.text, depth + 1));
        continue;
      }
      const defined = definition(text, name, after, macros);
      if (defined !== null) {
        replace(defined, () => undefined);
        continue;
      }
      const command = macros.commands.get(name);
      if (!command || depth >= DEEPEST || size > LONGEST || ++count > MOST) continue;
      const filled = fill(command, text, after);
      if (!filled) continue;
      let { end } = filled;
      let body = filled.text;
      // TeX swallows the blanks behind a command's name, but an empty line still ends a paragraph.
      if (!command.args) {
        const blank = /^[ \t]*(?:\n(?![ \t]*\n)[ \t]*)?/.exec(text.slice(end))?.[0].length ?? 0;
        end += blank;
      }
      const next = text[end] ?? "";
      if (/\\xspace\s*$/.test(body))
        body = body.replace(/\\xspace\s*$/, next && !/[.,:;!?'’/)\]}~\-\s]/.test(next) ? " " : "");
      const before = text.slice(Math.max(0, match.index - 8), match.index);
      // As the argument of a power or a fraction it counts as one piece.
      if (/[_^]\s*$|\\[dt]?frac\s*$/.test(before)) body = `{${body}}`;
      replace(end, () => {
        run(body, depth + 1);
        if (/\\[a-zA-Z]+$/.test(tail) && /[a-zA-Z]/.test(next)) emit(" ", false);
      });
    }
    emit(text.slice(done), top);
  };
  run(source, 0);
  return { text: out.join(""), lines };
}
