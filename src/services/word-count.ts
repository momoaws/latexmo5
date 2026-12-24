import { findMainFile } from "./migrate";
import { sourceWords } from "./spell-text";
import { usedFiles } from "./tex-refs";
import { HEADING_COMMANDS, parseVisual } from "./visual-parse";

export type WordCount = {
  /** Words of the running text. */
  text: number;
  headings: number;
  /** Words in captions and footnotes. */
  outside: number;
  inlineMath: number;
  displayMath: number;
  figures: number;
  tables: number;
};
export type ProjectCount = { total: WordCount; files: Array<{ name: string; count: WordCount }> };

const NONE: WordCount = {
  text: 0,
  headings: 0,
  outside: 0,
  inlineMath: 0,
  displayMath: 0,
  figures: 0,
  tables: 0,
};

/** Counts what a reader sees of one file; commands, comments and the preamble do not count. */
export function countWords(source: string): WordCount {
  const begin = source.indexOf("\\begin{document}");
  const start = begin < 0 ? 0 : begin + "\\begin{document}".length;
  const end = source.indexOf("\\end{document}", start);
  const text = source.slice(start, end < 0 ? undefined : end);
  const { nodes, environments } = parseVisual(text);
  const count = { ...NONE };
  const headings: Array<{ from: number; to: number }> = [];
  const outside: Array<{ from: number; to: number }> = [];
  for (const node of nodes) {
    if (node.kind === "math") count[node.display ? "displayMath" : "inlineMath"]++;
    if (node.kind !== "format") continue;
    if (HEADING_COMMANDS.test(node.command)) headings.push(node.inner);
    else if (/^(caption|footnote)$/.test(node.command)) outside.push(node.inner);
  }
  for (const env of environments) {
    if (/^(figure|wrapfigure|sidewaysfigure)\*?$/.test(env.name)) count.figures++;
    if (/^(table|wraptable|sidewaystable|longtable)\*?$/.test(env.name)) count.tables++;
  }
  const inside = (list: Array<{ from: number; to: number }>, at: number) =>
    list.some((span) => at >= span.from && at < span.to);
  for (const { from } of sourceWords(text, true))
    count[inside(headings, from) ? "headings" : inside(outside, from) ? "outside" : "text"]++;
  return count;
}

/** The whole document: its main file and every file it reads in. */
export function countProject(files: Record<string, string>): ProjectCount {
  const main = findMainFile(files);
  const { used } = usedFiles(files, main);
  const names = [main, ...[...used].filter((name) => name !== main && /\.(tex|ltx)$/i.test(name))].filter(
    (name) => files[name] !== undefined,
  );
  const counted = names.map((name) => ({ name, count: countWords(files[name] ?? "") }));
  const total = { ...NONE };
  for (const { count } of counted)
    for (const key of Object.keys(total) as Array<keyof WordCount>) total[key] += count[key];
  return {
    total,
    files: counted.filter(({ name, count }) => name === main || Object.values(count).some(Boolean)),
  };
}
