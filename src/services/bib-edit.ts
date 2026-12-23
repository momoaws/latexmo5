import { locateBib, type BibEntry, type LocatedEntry } from "./bibliography";

// Reading, comparing and changing bibliography entries in place. Everything here is offline and
// returns new text; entries that are not concerned keep their exact formatting.

type Files = Record<string, string>;

export const normalizeDoi = (value: string | undefined): string =>
  (value ?? "")
    .replace(/^\s*(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, "")
    .replace(/\\_/g, "_")
    .trim();

/** The arXiv number of an entry, wherever it is noted (eprint, DOI, address, journal, note). */
export function arxivId(entry: BibEntry): string {
  const eprint = (entry.fields["eprint"] ?? "").trim();
  if (/^(\d{4}\.\d{4,5}|[a-z-]+(\.[A-Z]{2})?\/\d{7})(v\d+)?$/.test(eprint)) return eprint;
  const viaDoi = /^10\.48550\/arxiv\.(\d{4}\.\d{4,5})/i.exec(
    normalizeDoi(entry.fields["doi"]),
  )?.[1];
  if (viaDoi) return viaDoi;
  const haystack = ["url", "journal", "note"].map((name) => entry.fields[name] ?? "").join(" ");
  return /arxiv(?:\.org\/(?:abs|pdf)\/|:\s*)(\d{4}\.\d{4,5})/i.exec(haystack)?.[1] ?? "";
}

const ascii = (value: string) =>
  value
    .replace(/\\ss(?![a-zA-Z])/g, "ss")
    .replace(/ß/g, "ss")
    // LaTeX accents such as {\"o}, \'{e} or \v{s} shrink to their letter.
    .replace(/\\(?:["'`^~=.]|[uvHtcdbrk](?![a-zA-Z]))\s*\{?\\?([a-zA-Z])\}?/g, "$1")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\\[a-zA-Z]+/g, " ")
    .toLowerCase();

const words = (value: string) =>
  new Set(
    ascii(value)
      .replace(/[{}$\\]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 2),
  );

/** How alike two titles are, from 0 (nothing in common) to 1 (the same words). */
export function titleSimilarity(a: string, b: string): number {
  const first = words(a);
  const second = words(b);
  if (!first.size || !second.size) return 0;
  let shared = 0;
  for (const word of first) if (second.has(word)) shared++;
  return shared / Math.max(first.size, second.size);
}

export const yearOf = (entry: BibEntry): string =>
  /\d{4}/.exec(entry.fields["year"] ?? entry.fields["date"] ?? "")?.[0] ?? "";

const firstAuthor = (entry: BibEntry): string => {
  const name =
    (entry.fields["author"] ?? entry.fields["editor"] ?? "").split(/\s+and\s+/i)[0] ?? "";
  const last = name.includes(",") ? name.split(",")[0] : name.trim().split(/\s+/).pop();
  return ascii(last ?? "").replace(/[^a-z]/g, "");
};

const FILLERS = new Set(
  "the and for with from der die das und des den dem von zur zum für ein eine".split(" "),
);

/**
 * Whether two entries with one DOI can be one work: a chapter is often filed under the DOI of its
 * book, and then the titles have next to nothing in common. A left-out subtitle is fine.
 */
function titlesAgree(a: BibEntry, b: BibEntry): boolean {
  const telling = (entry: BibEntry) =>
    new Set([...words(entry.fields["title"] ?? "")].filter((word) => !FILLERS.has(word)));
  const first = telling(a);
  const second = telling(b);
  if (!first.size || !second.size) return a.type === b.type;
  const shared = [...first].filter((word) => second.has(word)).length;
  return shared / Math.min(first.size, second.size) >= 0.5;
}

/** Whether two entries describe the same work. Differing DOIs always mean different works. */
export function sameWork(a: BibEntry, b: BibEntry): boolean {
  const doiA = normalizeDoi(a.fields["doi"]).toLowerCase();
  const doiB = normalizeDoi(b.fields["doi"]).toLowerCase();
  if (doiA && doiB) return doiA === doiB && titlesAgree(a, b);
  const arxivA = arxivId(a).replace(/v\d+$/, "");
  const arxivB = arxivId(b).replace(/v\d+$/, "");
  if (arxivA && arxivB) return arxivA === arxivB;
  const yearA = yearOf(a);
  const yearB = yearOf(b);
  if (yearA && yearB && yearA !== yearB) return false;
  const authorA = firstAuthor(a);
  const authorB = firstAuthor(b);
  if (!authorA || !authorB || authorA !== authorB) return false;
  // Volumes and parts share every word except a number or a short word the comparison skips.
  const compact = (entry: BibEntry) => ascii(entry.fields["title"] ?? "").replace(/[^a-z0-9]/g, "");
  if (!compact(a) || !compact(b)) return false;
  if (compact(a) === compact(b)) return true;
  const digits = (entry: BibEntry) => (entry.fields["title"] ?? "").replace(/\D+/g, " ").trim();
  return (
    digits(a) === digits(b) &&
    titleSimilarity(a.fields["title"] ?? "", b.fields["title"] ?? "") >= 0.9
  );
}

/**
 * Entries by what sameWork can match on (DOI, arXiv number, first author). Libraries hold
 * thousands of entries, and comparing each with each would freeze the page.
 */
export class WorkIndex {
  private readonly shelves = new Map<string, BibEntry[]>();

  constructor(entries: BibEntry[] = []) {
    entries.forEach((entry) => this.add(entry));
  }

  private static marks(entry: BibEntry): string[] {
    const doi = normalizeDoi(entry.fields["doi"]).toLowerCase();
    const arxiv = arxivId(entry).replace(/v\d+$/, "");
    const author = firstAuthor(entry);
    return [doi && `doi ${doi}`, arxiv && `arxiv ${arxiv}`, author && `author ${author}`].filter(
      Boolean,
    );
  }

  add(entry: BibEntry): void {
    for (const mark of WorkIndex.marks(entry)) {
      const shelf = this.shelves.get(mark);
      if (shelf) shelf.push(entry);
      else this.shelves.set(mark, [entry]);
    }
  }

  find(
    entry: BibEntry,
    accept: (candidate: BibEntry) => boolean = () => true,
  ): BibEntry | undefined {
    for (const mark of WorkIndex.marks(entry)) {
      const match = this.shelves
        .get(mark)
        ?.find((other) => accept(other) && sameWork(other, entry));
      if (match) return match;
    }
    return undefined;
  }
}

// Changing entries -------------------------------------------------------------------------------

const braced = (name: string, value: string) =>
  name === "month" && /^[a-z]{3}$/i.test(value) ? value.toLowerCase() : `{${value}}`;

export function renderEntry(entry: BibEntry): string {
  const fields = Object.entries(entry.fields).map(
    ([name, value]) => `  ${name} = ${braced(name, value)}`,
  );
  return `@${entry.type}{${entry.key},\n${fields.join(",\n")}\n}`;
}

/** Sets fields of one entry and leaves the rest of its text as it is. */
export function setFields(raw: string, fields: Record<string, string>): string {
  let text = raw;
  for (const [name, value] of Object.entries(fields)) {
    const entry = locateBib(text)[0];
    if (!entry) return raw;
    const span = entry.spans[name];
    if (span) {
      if (entry.fields[name] !== value)
        text = `${text.slice(0, span.start)}${name} = ${braced(name, value)}${text.slice(span.end)}`;
    } else {
      const body = text.slice(0, entry.end - 1).trimEnd();
      text = `${body}${body.endsWith(",") ? "" : ","}\n  ${name} = ${braced(name, value)}\n}${text.slice(entry.end)}`;
    }
  }
  return text;
}

/** Rewrites chosen entries of one file; returning null removes the entry. */
export function editEntries(
  text: string,
  edit: (entry: LocatedEntry, raw: string) => string | null,
): string {
  let result = text;
  for (const entry of locateBib(text).reverse()) {
    const raw = text.slice(entry.start, entry.end);
    const next = edit(entry, raw);
    if (next === raw) continue;
    if (next !== null) result = result.slice(0, entry.start) + next + result.slice(entry.end);
    else
      result =
        result.slice(0, entry.start) + result.slice(entry.end).replace(/^[ \t]*(\r?\n){1,2}/, "");
  }
  return result;
}

/** Key of the first entry that never closes. Nothing may edit such a file: positions are guesses. */
export function brokenEntry(text: string): string | null {
  const broken = locateBib(text).find((entry) => {
    const raw = text.slice(entry.start, entry.end);
    return !raw.endsWith("}") || /\n\s*@[a-zA-Z]+\s*\{/.test(raw);
  });
  return broken?.key ?? null;
}

export const bibFiles = (files: Files): string[] =>
  Object.keys(files).filter((name) => name.endsWith(".bib"));

/** The bibliography new entries go into. */
export const mainBib = (files: Files): string =>
  files["references.bib"] !== undefined
    ? "references.bib"
    : (bibFiles(files)[0] ?? "references.bib");

export function updateEntry(files: Files, key: string, fields: Record<string, string>): Files {
  const next = { ...files };
  for (const name of bibFiles(files))
    next[name] = editEntries(files[name] ?? "", (entry, raw) =>
      entry.key === key ? setFields(raw, fields) : raw,
    );
  return next;
}

// Citations in the text --------------------------------------------------------------------------

/** The same text with comments blanked out, so every position still fits. */
const withoutComments = (text: string) =>
  text.replace(/(?<!\\)((?:\\\\)*)%.*/g, (all, slashes: string) => slashes.padEnd(all.length));

const CITE =
  /\\(?!citestyle|citesetup|citereset|setcite)([a-zA-Z]*cite[a-zA-Z]*)\*?((?:\s*(?:\([^)]*\)|\[[^\]]*\]))*\s*\{[^{}]*\})((?:(?:\s*\[[^\]]*\])*\{[^{}]*\})*)/gi;

export type CitationUse = { key: string; command: string; start: number; end: number };

/** Every key in a \cite-like command (natbib and biblatex), with its position. Skips comments. */
export function findCitations(text: string): CitationUse[] {
  return [...withoutComments(text).matchAll(CITE)].flatMap((match) => {
    const command = match[1] ?? "";
    const first = match[2] ?? "";
    // Only \cites and its relatives take further {keys}; elsewhere the next group is plain text.
    const area = /cites$/i.test(command) ? first + (match[3] ?? "") : first;
    const offset = match.index + match[0].length - first.length - (match[3] ?? "").length;
    return [...area.matchAll(/\{([^{}]*)\}/g)].flatMap((group) =>
      [...(group[1] ?? "").matchAll(/[^,\s][^,]*/g)].map((part) => {
        const key = part[0].trim();
        const start = offset + group.index + 1 + part.index;
        return { key, command, start, end: start + key.length };
      }),
    );
  });
}

/** Keys the project uses; `all` when \nocite{*} lists the whole bibliography. */
export function citedKeys(files: Files): { keys: Set<string>; all: boolean } {
  const keys = new Set(
    Object.entries(files)
      .filter(([name]) => name.endsWith(".tex"))
      .flatMap(([, text]) => findCitations(text).map((use) => use.key)),
  );
  return { keys, all: keys.delete("*") };
}

export function renameCitation(files: Files, from: string, to: string): Files {
  const next = { ...files };
  for (const [name, text] of Object.entries(files)) {
    if (!name.endsWith(".tex")) continue;
    let result = text;
    for (const use of findCitations(text).reverse())
      if (use.key === from) result = result.slice(0, use.start) + to + result.slice(use.end);
    // Naming both duplicates in one command would now cite the same source twice.
    if (result !== text)
      result = result.replace(/\{([^{}]*)\}/g, (all, list: string) => {
        const keys = list.split(",").map((key) => key.trim());
        return keys.filter((key) => key === to).length > 1
          ? `{${[...new Set(keys)].join(", ")}}`
          : all;
      });
    next[name] = result;
  }
  return next;
}

// Duplicates ------------------------------------------------------------------------------------

/** Groups of entries that describe the same work or share a key, in file order. */
export function findDuplicates(entries: BibEntry[]): BibEntry[][] {
  const groups: BibEntry[][] = [];
  const index = new WorkIndex();
  const byKey = new Map<string, BibEntry>();
  const groupOf = new Map<BibEntry, BibEntry[]>();
  for (const entry of entries) {
    const twin = byKey.get(entry.key) ?? index.find(entry);
    const group = twin ? groupOf.get(twin) : undefined;
    if (group) {
      group.push(entry);
      groupOf.set(entry, group);
    } else {
      const own = [entry];
      groups.push(own);
      groupOf.set(entry, own);
    }
    if (!byKey.has(entry.key)) byKey.set(entry.key, entry);
    index.add(entry);
  }
  return groups.filter((group) => group.length > 1);
}

/** Whether every pair of a group really is one work; a shared key alone does not say so. */
export const isSafeToMerge = (group: BibEntry[]): boolean =>
  group.every((entry) => entry === group[0] || (group[0] && sameWork(group[0], entry)));

/**
 * Merges a duplicate group into one entry: a cited one if possible, then the most complete. It
 * gains the fields only the others had, and every citation of the others points to it.
 */
export function mergeDuplicates(files: Files, group: BibEntry[]): { files: Files; key: string } {
  const cited = citedKeys(files).keys;
  const rank = (entry: BibEntry) =>
    (cited.has(entry.key) ? 1000 : 0) + Object.keys(entry.fields).length;
  const [keep, ...others] = [...group].sort((a, b) => rank(b) - rank(a));
  if (!keep) return { files, key: "" };
  const extra: Record<string, string> = {};
  for (const other of others)
    for (const [name, value] of Object.entries(other.fields))
      if (!keep.fields[name] && !extra[name] && value) extra[name] = value;
  const keys = new Set(group.map((entry) => entry.key));
  let kept = false;
  let next = { ...files };
  for (const name of bibFiles(files)) {
    // editEntries walks from the end, so the one to keep is recognised by its content.
    next[name] = editEntries(files[name] ?? "", (entry, raw) => {
      if (!keys.has(entry.key)) return raw;
      const isKeep =
        !kept &&
        entry.key === keep.key &&
        JSON.stringify(entry.fields) === JSON.stringify(keep.fields);
      if (!isKeep) return null;
      kept = true;
      return setFields(raw, extra);
    });
  }
  for (const other of others)
    if (other.key !== keep.key) next = renameCitation(next, other.key, keep.key);
  return { files: next, key: keep.key };
}
