import { locateBib } from "./bibliography";
import { usesIn, type SymbolName } from "./rename-symbol";
import { onlyCommands, pathsIn } from "./tex-refs";

type Files = Record<string, string>;
/** A place in the text that leads somewhere else. */
export type Link = { from: number; to: number } & (
  | { kind: "file"; path: string; target: string | null }
  | (SymbolName & { defines: boolean })
  | { kind: "macro" | "environment"; name: string }
);
/** Where it leads: a line of a source, or a file that is shown as a whole. */
export type Target = { file: string; line: number };

const isTex = (file: string) => /\.(tex|ltx|sty|cls)$/i.test(file);
const lineOf = (text: string, at: number) => text.slice(0, at).split("\n").length;

/** Every reference, citation and file name of one source, in the order of the text. */
export function linksIn(files: Files, main: string, file: string): Link[] {
  const text = files[file] ?? "";
  return [
    ...pathsIn(files, main, file).map(({ from, to, path, target }) => ({
      kind: "file" as const,
      from,
      to,
      path,
      target,
    })),
    ...usesIn(file, text).map(({ kind, name, from, to, defines }) => ({
      kind,
      name,
      from,
      to,
      defines,
    })),
  ].sort((a, b) => a.from - b.from);
}

/** Commands and environments the document defines itself. */
const DEFINITION =
  /\\(?:(?:re)?newcommand|providecommand|DeclareRobustCommand|DeclareMathOperator|(?:New|Renew|Provide|Declare)DocumentCommand)\*?\s*\{?\s*\\([a-zA-Z@]+)|\\[gex]?def\s*\\([a-zA-Z@]+)|\\let\s*\\([a-zA-Z@]+)|\\(?:(?:re)?newenvironment|newtheorem|(?:New|Renew)DocumentEnvironment)\*?\s*\{([^{}]+)\}/g;

function definitionOf(files: Files, link: { kind: string; name: string }): Target | null {
  for (const [file, text] of Object.entries(files)) {
    if (!isTex(file) || !text.includes(link.name)) continue;
    for (const match of onlyCommands(text).matchAll(DEFINITION)) {
      const name = link.kind === "macro" ? (match[1] ?? match[2] ?? match[3]) : match[4]?.trim();
      if (name === link.name) return { file, line: lineOf(text, match.index) };
    }
  }
  return null;
}

/** What stands at this place: a reference, a file name, or a command of the document itself. */
export function linkAt(files: Files, main: string, file: string, at: number, links?: Link[]): Link | null {
  const known = (links ?? linksIn(files, main, file)).find((link) => link.from <= at && at <= link.to);
  if (known || !isTex(file)) return known ?? null;
  const text = files[file] ?? "";
  const start = text.lastIndexOf("\n", at - 1) + 1;
  const stop = text.indexOf("\n", at);
  const line = text.slice(start, stop < 0 ? text.length : stop);
  for (const match of line.matchAll(/\\(?:begin|end)\s*\{([^{}]+)\}|\\([a-zA-Z@]+)/g)) {
    const from = start + match.index;
    const to = from + match[0].length;
    if (from <= at && at <= to)
      return match[1] !== undefined
        ? { kind: "environment", name: match[1].trim(), from, to }
        : { kind: "macro", name: match[2] ?? "", from, to };
  }
  return null;
}

/** Where a link leads; null when the project does not hold it. */
export function targetOf(files: Files, link: Link): Target | null {
  if (link.kind === "file") return link.target ? { file: link.target, line: 1 } : null;
  if (link.kind === "macro" || link.kind === "environment") return definitionOf(files, link);
  for (const [file, text] of Object.entries(files)) {
    if (link.kind === "cite" && /\.bib$/i.test(file)) {
      const entry = locateBib(text).find((item) => item.key === link.name);
      if (entry) return { file, line: lineOf(text, entry.start) };
      continue;
    }
    // Most files do not name it at all.
    if (!text.includes(link.name)) continue;
    const found = usesIn(file, text).find(
      (use) => use.defines && use.kind === link.kind && use.name === link.name,
    );
    if (found) return { file, line: lineOf(text, found.from) };
  }
  return null;
}
