import { t } from "@/lib/i18n";
import { searchArxiv, lookupArxiv } from "@/lib/arxiv.functions";
import { locateBib, parseBib, type BibEntry } from "./bibliography";
import {
  arxivId,
  bibFiles,
  clearlyDifferent,
  editEntries,
  findCitations,
  missingFields,
  normalizeDoi,
  setFields,
  titleSimilarity,
  WorkIndex,
  yearOf,
} from "./bib-edit";
export { titleSimilarity };
import { plainText as text } from "./arxiv";
export type Citation = { key: string; missing: boolean; doi: string; file: string };
export type LiteratureSource = "crossref" | "arxiv" | "pubmed";
export const LITERATURE_SOURCES: Array<{ id: LiteratureSource; label: string }> = [
  { id: "crossref", label: "Crossref" },
  { id: "arxiv", label: "arXiv" },
  { id: "pubmed", label: "PubMed" },
];
export type LiteratureResult = {
  title: string;
  authors: string;
  year: string;
  journal: string;
  doi: string;
  /** arXiv identifier such as 2401.01234, when the entry comes from arXiv. */
  arxiv?: string;
  /** PubMed identifier, when the entry comes from PubMed. */
  pmid?: string;
  /** Kind of BibTeX entry; an article when nothing is known. */
  type?: string;
  volume?: string;
  number?: string;
  pages?: string;
  publisher?: string;
};
export function bibKeys(bib: string): Set<string> {
  return new Set([...bib.matchAll(/@\w+\s*\{\s*([^,\s]+)\s*,/g)].map((m) => m[1] ?? ""));
}
export function missingCitations(source: string, bib: string): string[] {
  const keys = bibKeys(bib);
  return [
    ...new Set(
      [...source.matchAll(/\\cite(?:p|t)?(?:\[[^\]]*\])*\{([^}]+)\}/g)]
        .flatMap((m) => (m[1] ?? "").split(",").map((k) => k.trim()))
        .filter((k) => !keys.has(k)),
    ),
  ];
}
export function scanCitations(files: Record<string, string>): Citation[] {
  const entries = new Map(
    bibFiles(files).flatMap((name) =>
      parseBib(files[name] ?? "").map((entry) => [entry.key, entry] as const),
    ),
  );
  return Object.entries(files)
    .filter(([name]) => name.endsWith(".tex"))
    .flatMap(([file, text]) =>
      [...new Set(findCitations(text).map((use) => use.key))]
        .filter((key) => key !== "*")
        .map((key) => ({
          key,
          missing: !entries.has(key),
          doi: normalizeDoi(entries.get(key)?.fields["doi"]),
          file,
        })),
    );
}
export async function searchLiterature(
  query: string,
  source: LiteratureSource = "crossref",
): Promise<LiteratureResult[]> {
  if (source === "arxiv") return searchArxiv({ data: { query } });
  if (source === "pubmed") return searchPubmed(query);
  const offline = t("Crossref ist gerade nicht erreichbar. Bitte erneut versuchen.");
  // Crossref searches a DOI like any other words and answers with works that have nothing to do with it.
  const doi = /\b10\.\d{4,9}\/[^\s"<>]+/.exec(query)?.[0].replace(/[.,;)\]]+$/, "");
  if (doi) {
    const response = await crossref(`/${encodeURIComponent(doi)}`);
    if (response.status === 404) return [];
    if (!response.ok) throw new Error(offline);
    return [crossrefResult(((await response.json()) as { message: CrossrefWork }).message)];
  }
  const response = await crossref(`?query=${encodeURIComponent(query)}&rows=8`);
  if (!response.ok) throw new Error(offline);
  const data = (await response.json()) as { message: { items: CrossrefWork[] } };
  // Issues and mastheads without title or author are no source anybody could cite.
  return data.message.items
    .filter((item) => item.title?.[0] && (item.author?.length || item.editor?.length))
    .slice(0, 6)
    .map(crossrefResult);
}

const CROSSREF_TYPES: Record<string, string> = {
  "journal-article": "article",
  book: "book",
  monograph: "book",
  "edited-book": "book",
  "reference-book": "book",
  "book-chapter": "incollection",
  "book-section": "incollection",
  "reference-entry": "incollection",
  "proceedings-article": "inproceedings",
  dissertation: "phdthesis",
  report: "techreport",
  "posted-content": "misc",
};

/** A record with everything a list of sources needs, volume and pages included. */
function crossrefResult(work: CrossrefWork): LiteratureResult {
  const names = (work.author?.length ? work.author : work.editor) ?? [];
  const full = plainVenue(work.title?.[0]) || t("Ohne Titel");
  const sub = plainVenue(work.subtitle?.[0]);
  const year = (work.published ?? work.issued)?.["date-parts"]?.[0]?.[0];
  const some = (name: "volume" | "number" | "pages" | "publisher", value: string | undefined) =>
    value ? { [name]: value } : {};
  return {
    title: sub && !full.toLowerCase().includes(sub.toLowerCase()) ? `${full}: ${sub}` : full,
    // The commas between names part them, so none may stand inside of one.
    authors:
      names
        .map((name) => (name.name ?? `${name.given ?? ""} ${name.family ?? ""}`).replace(/,/g, "").trim())
        .filter(Boolean)
        .join(", ") || t("Unbekannt"),
    year: year ? String(year) : "",
    journal: plainVenue(work["container-title"]?.[0]),
    doi: work.DOI ?? "",
    type: CROSSREF_TYPES[work.type ?? ""] ?? "article",
    ...some("volume", work.volume),
    ...some("number", work.issue),
    ...some("pages", work.page?.replace(/^(\w+)-(\w+)$/, "$1--$2")),
    ...some("publisher", work.publisher),
  };
}
export async function verifyDoi(doi: string): Promise<boolean> {
  const response = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`);
  if (response.status === 404) return false;
  if (!response.ok) throw new Error(t("DOI-Prüfung momentan nicht verfügbar."));
  return true;
}
export function toBibTex(item: LiteratureResult, existing: string): { key: string; entry: string } {
  const safe = (v: string) => v.replace(/[{}\\]/g, "");
  const shown = (v: string) => escapeLatex(safe(v));
  const base =
    `${item.authors.split(",")[0]?.split(" ").pop() ?? "quelle"}${item.year}`
      .normalize("NFD")
      .replace(/[^a-zA-Z0-9]/g, "")
      .toLowerCase() || "quelle";
  const keys = bibKeys(existing);
  let key = base;
  let suffix = 2;
  while (keys.has(key)) key = `${base}_${suffix++}`;
  // "Unbekannt" is a word for the screen, not the name of an author.
  const author =
    item.authors && item.authors !== t("Unbekannt")
      ? `  author = {${shown(item.authors).replace(/, /g, " and ")}},\n`
      : "";
  if (item.arxiv)
    return {
      key,
      entry: `@misc{${key},\n  title = {${shown(item.title)}},\n${author}  year = {${safe(item.year)}},\n  eprint = {${safe(item.arxiv)}},\n  archivePrefix = {arXiv}${item.doi ? `,\n  doi = {${safe(item.doi)}}` : ""}\n}`,
    };
  const type = item.type ?? "article";
  const venue =
    type === "article"
      ? "journal"
      : type === "incollection" || type === "inproceedings"
        ? "booktitle"
        : type === "misc"
          ? "howpublished"
          : "";
  const publisher =
    type === "phdthesis" ? "school" : type === "techreport" ? "institution" : "publisher";
  const more: Array<[string, string | undefined]> = [
    ...(venue && (item.journal || venue === "journal")
      ? [[venue, shown(item.journal)] as [string, string]]
      : []),
    ["volume", item.volume],
    ["number", item.number],
    ["pages", item.pages],
    // Readers of an article need no publisher; the other kinds do.
    ...(type === "article" || type === "misc"
      ? []
      : [[publisher, item.publisher ?? item.journal] as [string, string]]),
  ];
  return {
    key,
    entry: `@${type}{${key},\n  title = {${shown(item.title)}},\n${author}  year = {${safe(item.year)}},\n${more
      .filter(([name, value]) => value || name === "journal")
      .map(([name, value]) => `  ${name} = {${name === "journal" || name === venue ? value : shown(value ?? "")}},\n`)
      .join("")}  doi = {${safe(item.doi)}}\n}`,
  };
}

const PUBMED = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";

export async function searchPubmed(query: string): Promise<LiteratureResult[]> {
  const unavailable = new Error(t("PubMed ist gerade nicht erreichbar. Bitte erneut versuchen."));
  const found = await fetch(
    `${PUBMED}/esearch.fcgi?db=pubmed&retmode=json&retmax=6&sort=relevance&term=${encodeURIComponent(query)}`,
  );
  if (!found.ok) throw unavailable;
  const ids = ((await found.json()) as { esearchresult?: { idlist?: string[] } }).esearchresult?.idlist ?? [];
  if (!ids.length) return [];
  const summary = await fetch(`${PUBMED}/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(",")}`);
  if (!summary.ok) throw unavailable;
  const result = ((await summary.json()) as { result?: Record<string, unknown> }).result ?? {};
  return ids.flatMap((id) => {
    const item = result[id] as
      | {
          title?: string;
          authors?: Array<{ name?: string }>;
          pubdate?: string;
          fulljournalname?: string;
          articleids?: Array<{ idtype?: string; value?: string }>;
        }
      | undefined;
    if (!item) return [];
    return [
      {
        title: text(item.title ?? "").replace(/\.$/, "") || t("Ohne Titel"),
        authors: item.authors?.map((author) => author.name ?? "").filter(Boolean).join(", ") || t("Unbekannt"),
        year: /\d{4}/.exec(item.pubdate ?? "")?.[0] ?? "",
        journal: item.fulljournalname ?? "",
        doi: item.articleids?.find((entry) => entry.idtype === "doi")?.value ?? "",
        pmid: id,
      },
    ];
  });
}

// Does every source really exist? ---------------------------------------------------------------

/** What happened to a published work afterwards, as Crossref and Retraction Watch record it. */
export type Notice = {
  kind: "zurückgezogen" | "teilweise zurückgezogen" | "Bedenken" | "Korrektur";
  date: string;
  doi: string;
};

export type SourceCheck = {
  status: "bestätigt" | "abweichend" | "nicht gefunden" | "nicht prüfbar";
  detail: string;
  /** Notices about the work; missing when no register could be asked about retractions. */
  notices?: Notice[];
  /** Fields the register knows and the entry lacks. */
  additions?: Record<string, string>;
  /** Freely readable PDF. */
  pdf?: string;
};

export const isRetracted = (check: SourceCheck): boolean =>
  Boolean(check.notices?.some((notice) => /zurückgezogen/.test(notice.kind)));

/**
 * Judges a source whose identifier (DOI, arXiv number) was looked up. `found` is the title the
 * register holds for it, null when the identifier does not exist. An identifier that exists but
 * belongs to a different work is the typical trace of an invented source.
 */
export function judgeIdentifier(claimed: string, found: string | null, register: string): SourceCheck {
  if (found === null)
    return { status: "nicht gefunden", detail: t("{0} kennt diese Kennung nicht.", register) };
  if (!claimed.trim() || titleSimilarity(claimed, found) >= 0.6)
    return { status: "bestätigt", detail: t("Bei {0} gefunden: „{1}“", register, found) };
  return {
    status: "abweichend",
    detail: t("Die Kennung gehört bei {0} zu einem anderen Titel: „{1}“", register, found),
  };
}

/** Judges a source without identifier by the best title a search returned. */
export function judgeTitle(claimed: string, candidates: Array<{ title: string; register: string }>): SourceCheck {
  let best: { title: string; register: string } | null = null;
  let score = 0;
  for (const candidate of candidates) {
    const similarity = titleSimilarity(claimed, candidate.title);
    if (similarity > score) {
      score = similarity;
      best = candidate;
    }
  }
  if (best && score >= 0.85)
    return { status: "bestätigt", detail: t("Bei {0} gefunden: „{1}“", best.register, best.title) };
  return {
    status: "nicht gefunden",
    detail:
      t("In Crossref und arXiv gibt es keinen passenden Titel. Bücher und graue Literatur fehlen dort oft – bitte von Hand prüfen."),
  };
}

type CrossrefWork = {
  title?: string[];
  subtitle?: string[];
  author?: Array<{ given?: string; family?: string; name?: string }>;
  editor?: Array<{ given?: string; family?: string; name?: string }>;
  issued?: { "date-parts"?: Array<Array<number | null>> };
  DOI?: string;
  page?: string;
  volume?: string;
  issue?: string;
  publisher?: string;
  type?: string;
  "container-title"?: string[];
  published?: { "date-parts"?: number[][] };
  "updated-by"?: Array<{ DOI?: string; type?: string; updated?: { "date-parts"?: number[][] } }>;
  "update-to"?: unknown[];
};

const NOTICE_KINDS: Record<string, Notice["kind"]> = {
  retraction: "zurückgezogen",
  removal: "zurückgezogen",
  withdrawal: "zurückgezogen",
  partial_retraction: "teilweise zurückgezogen",
  expression_of_concern: "Bedenken",
  correction: "Korrektur",
  corrigendum: "Korrektur",
  erratum: "Korrektur",
};
const dateOf = (parts: number[][] | undefined) =>
  (parts?.[0] ?? []).map((part) => String(part).padStart(2, "0")).join("-");

/** Retractions, concerns and corrections of a work, the gravest first. */
export function readNotices(work: CrossrefWork): Notice[] {
  const order: Array<Notice["kind"]> = ["zurückgezogen", "teilweise zurückgezogen", "Bedenken", "Korrektur"];
  const notices = (work["updated-by"] ?? []).flatMap((update) => {
    const kind = NOTICE_KINDS[(update.type ?? "").toLowerCase().replace(/[\s-]+/g, "_")];
    return kind ? [{ kind, date: dateOf(update.updated?.["date-parts"]), doi: update.DOI ?? "" }] : [];
  });
  // Some publishers only mark the title.
  if (/^\s*(retracted|withdrawn)\b/i.test(work.title?.[0] ?? "") && !notices.some((n) => n.kind === "zurückgezogen"))
    notices.push({ kind: "zurückgezogen", date: "", doi: work.DOI ?? "" });
  return notices
    .filter((notice, i) => notices.findIndex((n) => n.kind === notice.kind && n.doi === notice.doi) === i)
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

const escapeLatex = (value: string) => value.replace(/(?<!\\)([&%#_$])/g, "\\$1");

/** Gaps of an entry that its Crossref record fills. Existing values are never touched. */
export function readAdditions(entry: BibEntry, work: CrossrefWork): Record<string, string> {
  const f = entry.fields;
  const additions: Record<string, string> = {};
  const add = (name: string, value: string | undefined, ...aliases: string[]) => {
    if (value && ![name, ...aliases].some((alias) => f[alias]?.trim())) additions[name] = value;
  };
  const year = work.published?.["date-parts"]?.[0]?.[0];
  const venue = escapeLatex(plainVenue(work["container-title"]?.[0]));
  add("doi", work.DOI);
  add("year", year ? String(year) : undefined, "date");
  if (entry.type === "article") {
    add("journal", venue, "journaltitle");
    add("volume", work.volume);
    add("number", work.issue, "issue");
  }
  if (entry.type === "inproceedings" || entry.type === "incollection") add("booktitle", venue);
  if (/^(in)?book$|^incollection$/.test(entry.type)) add("publisher", escapeLatex(work.publisher ?? ""));
  if (entry.type !== "book")
    add("pages", work.page?.replace(/^(\w+)-(\w+)$/, "$1--$2"), "eid", "articleno", "article-number");
  return additions;
}
const plainVenue = (value: string | undefined) => text(value ?? "");

const crossref = async (path: string): Promise<Response> => {
  const url = `https://api.crossref.org/works${path}`;
  const response = await fetch(url);
  if (response.status !== 429) return response;
  await new Promise((resolve) => setTimeout(resolve, 1500));
  return fetch(url);
};

type OpenAlexWork = {
  doi?: string;
  title?: string | null;
  is_retracted?: boolean;
  best_oa_location?: { pdf_url?: string | null } | null;
};
export type OpenRecord = { title: string; retracted: boolean; pdf: string };

/**
 * Asks OpenAlex about many DOIs at once: free PDFs, a second opinion on retractions, and DOIs that
 * other agencies than Crossref registered (Zenodo, arXiv). Keys are lower-case DOIs.
 */
export async function lookupOpenAlex(dois: string[]): Promise<Map<string, OpenRecord>> {
  const records = new Map<string, OpenRecord>();
  // "," and "|" separate filters there, so the rare DOI with one of them cannot be asked for.
  const list = [...new Set(dois.map((doi) => normalizeDoi(doi).toLowerCase()))].filter(
    (doi) => /^10\.\S+$/.test(doi) && !/[,|]/.test(doi),
  );
  for (let start = 0; start < list.length; start += 50) {
    const filter = encodeURIComponent(`doi:${list.slice(start, start + 50).join("|")}`);
    const response = await fetch(
      `https://api.openalex.org/works?per-page=50&select=doi,title,is_retracted,best_oa_location&filter=${filter}`,
    );
    if (!response.ok) throw new Error(t("OpenAlex ist gerade nicht erreichbar."));
    const data = (await response.json()) as { results?: OpenAlexWork[] };
    for (const work of data.results ?? []) {
      const pdf = work.best_oa_location?.pdf_url ?? "";
      records.set(normalizeDoi(work.doi).toLowerCase(), {
        title: work.title ?? "",
        retracted: work.is_retracted === true,
        pdf: /^https?:\/\//i.test(pdf) ? pdf : "",
      });
    }
  }
  return records;
}

/** A notice about a work ("Retraction: …") carries nearly the same title but is not the work. */
const isNotice = (work: CrossrefWork) =>
  Boolean(work["update-to"]?.length) ||
  /^\s*(retraction|erratum|corrigendum|correction|expression of concern|withdrawal)\b/i.test(work.title?.[0] ?? "");

/**
 * Looks one bibliography entry up in the public registers (Crossref, OpenAlex, arXiv). `open` is
 * the answer of lookupOpenAlex, null when OpenAlex could not be reached.
 */
export async function checkSource(
  entry: BibEntry,
  open: Map<string, OpenRecord> | null = new Map(),
): Promise<SourceCheck> {
  const title = entry.fields["title"] ?? "";
  const doi = normalizeDoi(entry.fields["doi"]);
  const id = arxivId(entry);
  const record = open?.get(doi.toLowerCase());
  const extras = (work: CrossrefWork | null): Partial<SourceCheck> => {
    const notices = work ? readNotices(work) : [];
    if (record?.retracted && !notices.some((notice) => /zurückgezogen/.test(notice.kind)))
      notices.unshift({ kind: "zurückgezogen", date: "", doi });
    return {
      ...(work || record ? { notices } : {}),
      ...(record?.pdf ? { pdf: record.pdf } : {}),
    };
  };
  if (doi && !/^10\.48550\/arxiv\./i.test(doi)) {
    const response = await crossref(`/${encodeURIComponent(doi)}`);
    if (response.status === 404) {
      if (record) {
        const verdict = judgeIdentifier(title, record.title, "OpenAlex");
        return verdict.status === "bestätigt" ? { ...verdict, ...extras(null) } : verdict;
      }
      if (!open)
        return {
          status: "nicht prüfbar",
          detail: t("Crossref kennt diese DOI nicht, und OpenAlex ist gerade nicht erreichbar."),
        };
      return {
        ...judgeIdentifier(title, null, "Crossref"),
        detail: t("Weder Crossref noch OpenAlex kennen diese DOI."),
      };
    }
    if (!response.ok) throw new Error(t("Crossref ist gerade nicht erreichbar."));
    const work = ((await response.json()) as { message?: CrossrefWork }).message ?? {};
    const verdict = judgeIdentifier(title, work.title?.[0] ?? "", "Crossref");
    // Data and notices of a different work say nothing about this entry.
    if (verdict.status !== "bestätigt") return verdict;
    return { ...verdict, ...extras(work), additions: readAdditions(entry, work) };
  }
  if (id) {
    let found: LiteratureResult | null;
    try {
      found = await lookupArxiv({ data: { id } });
    } catch {
      if (!record) throw new Error(t("arXiv ist gerade nicht erreichbar."));
      const verdict = judgeIdentifier(title, record.title, "OpenAlex");
      return verdict.status === "bestätigt" ? { ...verdict, ...extras(null) } : verdict;
    }
    return {
      ...judgeIdentifier(title, found ? found.title : null, "arXiv"),
      ...extras(null),
      ...(found ? { pdf: `https://arxiv.org/pdf/${id}` } : {}),
    };
  }
  if (!title.trim())
    return { status: "nicht prüfbar", detail: t("Der Eintrag hat weder Titel noch DOI.") };
  const response = await crossref(
    `?rows=5&query.bibliographic=${encodeURIComponent(
      `${title} ${entry.fields["author"]?.split(/\s+and\s+/i)[0] ?? ""}`.trim(),
    )}`,
  );
  if (!response.ok) throw new Error(t("Crossref ist gerade nicht erreichbar."));
  const data = (await response.json()) as { message?: { items?: CrossrefWork[] } };
  const works = (data.message?.items ?? []).filter((work) => !isNotice(work));
  const candidates = works.map((work) => ({ title: work.title?.[0] ?? "", register: "Crossref" }));
  const first = judgeTitle(title, candidates);
  if (first.status === "bestätigt") {
    // Letters and reprints share a title, so only a single match in the same year is taken as the work.
    const year = yearOf(entry);
    const matches = works.filter(
      (work) =>
        titleSimilarity(title, work.title?.[0] ?? "") >= 0.85 &&
        String(work.published?.["date-parts"]?.[0]?.[0] ?? "") === year,
    );
    const match = matches.length === 1 ? matches[0] : undefined;
    return match
      ? { ...first, notices: readNotices(match), additions: readAdditions(entry, match) }
      : first;
  }
  const preprints = await searchArxiv({ data: { query: title } });
  return judgeTitle(title, [
    ...candidates,
    ...preprints.map((item) => ({ title: item.title, register: "arXiv" })),
  ]);
}

// Importing a .bib file -------------------------------------------------------------------------

export type BibMerge = {
  text: string;
  added: number;
  /** Already there, with nothing new. */
  skipped: number;
  /** Already there, and now with fields only the import had. */
  completed: number;
  /** Other works under a key that was taken; they came in under a new one. */
  renamed: Array<{ from: string; to: string }>;
};

/** Fields of an import that only fill space, or that a known entry should not take over. */
const NOT_COMPLETED = /^(abstract|file|keywords|groups|annote|annotation|note|comment.*|studiosync|key|language)$/;

/**
 * Adds the entries of `incoming` that the bibliography does not have yet, by key or by content.
 * Known works gain the fields they lack; nothing that is there changes.
 */
export function mergeBib(existing: string, incoming: string): BibMerge {
  const known = parseBib(existing);
  const byKey = new Map(known.map((entry) => [entry.key, entry]));
  const taken = new Set(byKey.keys());
  const index = new WorkIndex(known);
  const fresh: string[] = [];
  const gaps = new Map<string, Record<string, string>>();
  const renamed: BibMerge["renamed"] = [];
  let skipped = 0;
  const complete = (own: BibEntry, other: BibEntry) => {
    const extra = Object.fromEntries(
      Object.entries(missingFields(own, [other])).filter(([name]) => !NOT_COMPLETED.test(name)),
    );
    if (!known.includes(own) || !Object.keys(extra).length) skipped++;
    else gaps.set(own.key, { ...extra, ...gaps.get(own.key) });
  };
  for (const entry of locateBib(incoming)) {
    const raw = incoming.slice(entry.start, entry.end);
    const twin = index.find(entry);
    if (twin) {
      complete(twin, entry);
      continue;
    }
    const sameKey = byKey.get(entry.key);
    if (sameKey && !clearlyDifferent(sameKey, entry)) {
      skipped++;
      continue;
    }
    let key = entry.key;
    for (let n = 2; taken.has(key); n++) key = `${entry.key}_${n}`;
    if (key !== entry.key) renamed.push({ from: entry.key, to: key });
    taken.add(key);
    byKey.set(key, entry);
    index.add(entry);
    fresh.push(
      key === entry.key ? raw : raw.replace(/^(@\w+\s*\{\s*)[^,\s]+/, (_, start: string) => start + key),
    );
  }
  const base = gaps.size
    ? editEntries(existing, (entry, raw) => {
        const extra = gaps.get(entry.key);
        return extra ? setFields(raw, extra) : raw;
      })
    : existing;
  return {
    text: fresh.length
      ? `${base.trimEnd()}${base.trim() ? "\n\n" : ""}${fresh.join("\n\n")}\n`
      : base,
    added: fresh.length,
    skipped,
    completed: gaps.size,
    renamed,
  };
}
