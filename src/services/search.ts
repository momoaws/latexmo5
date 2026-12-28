import { isImageFile } from "./assets";

export type SearchHit = {
  file: string;
  line: number;
  /** Where the match starts in the file. */
  index: number;
  /** The found line, shortened around the match. */
  before: string;
  match: string;
  after: string;
};
export type SearchResult = {
  hits: SearchHit[];
  /** Number of places found; `hits` holds at most `limit` of them. */
  total: number;
  files: number;
  /** The regular expression is not a valid one. */
  invalid?: boolean;
};
export type SearchOptions = { matchCase: boolean; wholeWord: boolean; regex: boolean };
export const PLAIN_SEARCH: SearchOptions = { matchCase: false, wholeWord: false, regex: false };

const LEAD = 14;
const TAIL = 90;
/** An expression such as ".*" would otherwise find something in every line of a large project. */
const MOST = 20_000;

/** What is searched for as one expression; null when it is too short, throws when it is wrong. */
function patternOf(query: string, options: SearchOptions): RegExp | null {
  // Blanks at the ends can be meant in an expression, elsewhere they come from pasting.
  const needle = options.regex ? query : query.trim();
  if (needle.trim().length < (options.regex ? 1 : 2)) return null;
  const text = options.regex ? needle : needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Letters with accents belong to a word as well, which \b does not know.
  const whole = options.wholeWord ? `(?<![\\p{L}\\p{N}_])(?:${text})(?![\\p{L}\\p{N}_])` : text;
  const flags = options.matchCase ? "gmu" : "gimu";
  try {
    return new RegExp(whole, flags);
  } catch (error) {
    // "\_" and similar are only allowed without the strict flag.
    if (!options.regex || options.wholeWord) throw error;
    return new RegExp(whole, flags.replace("u", ""));
  }
}

/** Finds a text or a regular expression in every source file of the project. */
export function searchFiles(
  files: Record<string, string>,
  query: string,
  limit = 200,
  options: SearchOptions = PLAIN_SEARCH,
): SearchResult {
  const result: SearchResult = { hits: [], total: 0, files: 0 };
  let pattern: RegExp | null;
  try {
    pattern = patternOf(query, options);
  } catch {
    return { ...result, invalid: true };
  }
  if (!pattern) return result;
  for (const [file, text] of Object.entries(files)) {
    if (isImageFile(file)) continue;
    let line = 1;
    let counted = 0;
    let found = false;
    for (const match of text.matchAll(pattern)) {
      if (!match[0]) continue;
      if (result.total >= MOST) break;
      found = true;
      result.total++;
      if (result.hits.length >= limit) continue;
      const index = match.index;
      for (
        let at = text.indexOf("\n", counted);
        at >= 0 && at < index;
        at = text.indexOf("\n", counted)
      ) {
        line++;
        counted = at + 1;
      }
      const start = counted;
      const newline = text.indexOf("\n", index);
      const end = newline < 0 ? text.length : newline;
      const lead = text.slice(start, index).trimStart();
      const stop = Math.min(end, index + match[0].length);
      const tail = text.slice(stop, end).trimEnd();
      result.hits.push({
        file,
        line,
        index,
        before: lead.length > LEAD ? `…${lead.slice(-LEAD)}` : lead,
        match: text.slice(index, stop),
        after: tail.length > TAIL ? `${tail.slice(0, TAIL)}…` : tail,
      });
    }
    if (found) result.files++;
  }
  return result;
}

/** In an expression, $1 and $<name> stand for its groups, $& for the match and $$ for a dollar. */
function expand(replacement: string, match: RegExpMatchArray): string {
  return replacement.replace(/\$(?:([$&])|(\d)|<([^>]+)>)/g, (whole, sign, digit, name) => {
    if (sign) return sign === "$" ? "$" : match[0];
    if (digit) return Number(digit) > 0 && Number(digit) < match.length ? (match[Number(digit)] ?? "") : whole;
    return match.groups && name in match.groups ? (match.groups[name] ?? "") : whole;
  });
}

/** Which matches are meant: all of them, those of one file, or the one at one place. */
export type ReplaceScope = { file?: string; index?: number };

/** Replaces what `searchFiles` finds with the same words and options. Pictures stay untouched. */
export function replaceInFiles(
  files: Record<string, string>,
  query: string,
  replacement: string,
  options: SearchOptions = PLAIN_SEARCH,
  scope: ReplaceScope = {},
): { files: Record<string, string>; count: number; changed: number } {
  const next = { ...files };
  let count = 0;
  let changed = 0;
  let pattern: RegExp | null = null;
  try {
    pattern = patternOf(query, options);
  } catch {
    /* An invalid expression finds nothing. */
  }
  if (!pattern) return { files: next, count, changed };
  for (const [file, text] of Object.entries(files)) {
    if (isImageFile(file) || (scope.file !== undefined && scope.file !== file)) continue;
    let result = "";
    let end = 0;
    let found = 0;
    for (const match of text.matchAll(pattern)) {
      if (!match[0] || (scope.index !== undefined && scope.index !== match.index)) continue;
      result +=
        text.slice(end, match.index) + (options.regex ? expand(replacement, match) : replacement);
      end = match.index + match[0].length;
      found++;
    }
    if (!found) continue;
    count += found;
    changed++;
    next[file] = result + text.slice(end);
  }
  return { files: next, count, changed };
}
