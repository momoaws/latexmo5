import { isImageFile } from "./assets";

export type SearchHit = {
  file: string;
  line: number;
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
};

const LEAD = 14;
const TAIL = 90;

/** Finds a text in every source file of the project, ignoring upper and lower case. */
export function searchFiles(
  files: Record<string, string>,
  query: string,
  limit = 200,
): SearchResult {
  const result: SearchResult = { hits: [], total: 0, files: 0 };
  const needle = query.trim();
  if (needle.length < 2) return result;
  // A regular expression keeps positions right where lower-casing would change a text's length.
  const pattern = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu");
  for (const [file, text] of Object.entries(files)) {
    if (isImageFile(file)) continue;
    let line = 1;
    let counted = 0;
    let found = false;
    for (const match of text.matchAll(pattern)) {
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
        before: lead.length > LEAD ? `…${lead.slice(-LEAD)}` : lead,
        match: text.slice(index, stop),
        after: tail.length > TAIL ? `${tail.slice(0, TAIL)}…` : tail,
      });
    }
    if (found) result.files++;
  }
  return result;
}
