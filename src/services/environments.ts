import { onlyCommands } from "./tex-refs";

/** \begin{name} or \end{name}, with the place of the name between its braces. */
export type Tag = { from: number; to: number; nameFrom: number; nameTo: number };
export type Environment = { name: string; begin: Tag; end: Tag };
type Found = {
  /** Pairs in the order of their \begin. */
  pairs: Environment[];
  /** \begin and \end without a partner. */
  single: Array<{ name: string; tag: Tag }>;
};

const TAG = /\\(begin|end)[ \t]*\{([^{}\n\\]*)\}/g;

/** Reads which \begin belongs to which \end; comments and verbatim text do not count. */
export function environmentsOf(source: string): Found {
  const text = onlyCommands(source);
  const open: Array<{ name: string; tag: Tag }> = [];
  const found: Found = { pairs: [], single: [] };
  for (const match of text.matchAll(TAG)) {
    // Behind a line break (\\) "begin" is an ordinary word.
    const slashes = /\\*$/.exec(text.slice(Math.max(0, match.index - 20), match.index))?.[0].length;
    if ((slashes ?? 0) % 2) continue;
    const name = match[2] ?? "";
    const to = match.index + match[0].length;
    const tag = { from: match.index, to, nameFrom: to - 1 - name.length, nameTo: to - 1 };
    if (match[1] === "begin") {
      open.push({ name, tag });
      continue;
    }
    const at = open.map((item) => item.name).lastIndexOf(name);
    const begin = open[at];
    if (!begin) found.single.push({ name, tag });
    else {
      found.single.push(...open.splice(at).slice(1));
      found.pairs.push({ name, begin: begin.tag, end: tag });
    }
  }
  found.single.push(...open);
  found.pairs.sort((a, b) => a.begin.from - b.begin.from);
  return found;
}

/**
 * The name of the other half when the range lies in the name of a \begin or \end. Null while
 * another \begin or \end of that name stands alone, because then it is open which two belong
 * together, as when one environment is being typed inside another of the same name.
 */
export function partnerName(source: string, from: number, to: number): Tag | null {
  const { pairs, single } = environmentsOf(source);
  const within = (tag: Tag) => tag.nameFrom <= from && to <= tag.nameTo;
  const pair = pairs.find(({ begin, end }) => within(begin) || within(end));
  if (!pair || single.some((item) => item.name === pair.name)) return null;
  return within(pair.begin) ? pair.end : pair.begin;
}

/**
 * Where to go from here: from \begin to its \end and back, from anywhere inside to the \begin of
 * the innermost environment.
 */
export function otherEnd(source: string, at: number): number | null {
  const { pairs } = environmentsOf(source);
  const on = (tag: Tag) => tag.from <= at && at <= tag.to;
  const begins = pairs.find(({ begin }) => on(begin));
  if (begins) return begins.end.from;
  const inner = pairs.filter(({ begin, end }) => begin.from <= at && at <= end.to).at(-1);
  return inner ? inner.begin.from : null;
}
