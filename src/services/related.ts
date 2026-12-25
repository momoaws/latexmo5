import { t } from "@/lib/i18n";
import { plainText } from "./arxiv";
import { arxivId, normalizeDoi, titleSimilarity, yearOf } from "./bib-edit";
import type { BibEntry } from "./bibliography";
import type { LiteratureResult } from "./citations";

// Papers around a source, from OpenAlex: who cites it, what it builds on, what is close to it.

export type Relation = "citing" | "related" | "references";
export type RelatedWork = LiteratureResult & { id: string; citations: number };
export type RelatedPage = { works: RelatedWork[]; total: number };

const API = "https://api.openalex.org/works";
const FIELDS =
  "id,doi,title,publication_year,authorships,primary_location,cited_by_count,type,biblio";
const PER_PAGE = 25;

type OpenAlexItem = {
  id?: string;
  doi?: string | null;
  title?: string | null;
  publication_year?: number | null;
  authorships?: Array<{ author?: { display_name?: string | null } }>;
  primary_location?: {
    source?: { display_name?: string | null; host_organization_name?: string | null } | null;
  } | null;
  cited_by_count?: number;
  type?: string | null;
  biblio?: {
    volume?: string | null;
    issue?: string | null;
    first_page?: string | null;
    last_page?: string | null;
  } | null;
};

async function ask(query: string, signal?: AbortSignal): Promise<{ results: OpenAlexItem[]; count: number }> {
  const response = await fetch(`${API}?select=${FIELDS}&${query}`, signal ? { signal } : {});
  if (response.status === 429)
    throw new Error(
      t("Das kostenlose Tageskontingent von OpenAlex ist aufgebraucht. Bitte morgen erneut versuchen."),
    );
  if (!response.ok) throw new Error(t("OpenAlex ist gerade nicht erreichbar."));
  const data = (await response.json()) as {
    results?: OpenAlexItem[];
    meta?: { count?: number };
  };
  return { results: data.results ?? [], count: data.meta?.count ?? 0 };
}

const KINDS: Record<string, string> = {
  "book-chapter": "incollection",
  book: "book",
  dissertation: "phdthesis",
  report: "techreport",
  dataset: "misc",
  preprint: "misc",
};

export function readWork(item: OpenAlexItem): RelatedWork {
  const doi = normalizeDoi(item.doi ?? "");
  const arxiv = /^10\.48550\/arxiv\.(.+)$/i.exec(doi)?.[1];
  const source = item.primary_location?.source;
  const { volume, issue, first_page: from, last_page: to } = item.biblio ?? {};
  const names = (item.authorships ?? []).flatMap((entry) => entry.author?.display_name ?? []);
  return {
    id: item.id?.split("/").pop() ?? "",
    title: plainText(item.title ?? "") || t("Ohne Titel"),
    // A comma divides names here, so "Jr." must not bring one along.
    authors: names.map((name) => name.replace(/,/g, "")).join(", ") || t("Unbekannt"),
    year: item.publication_year ? String(item.publication_year) : "",
    journal: source?.display_name ?? "",
    doi,
    citations: item.cited_by_count ?? 0,
    ...(arxiv ? { arxiv } : {}),
    type: KINDS[item.type ?? ""] ?? "article",
    ...(source?.host_organization_name ? { publisher: source.host_organization_name } : {}),
    ...(volume ? { volume } : {}),
    ...(issue ? { number: issue } : {}),
    ...(from ? { pages: to && to !== from ? `${from}--${to}` : from } : {}),
  };
}

/** Finds a source of the bibliography at OpenAlex; null when it is not listed there. */
export async function findWork(entry: BibEntry, signal?: AbortSignal): Promise<RelatedWork | null> {
  const arxiv = arxivId(entry).replace(/v\d+$/, "");
  const doi = normalizeDoi(entry.fields["doi"]) || (arxiv ? `10.48550/arxiv.${arxiv}` : "");
  // "," and "|" divide filters there.
  if (/^10\.\S+$/.test(doi) && !/[,|]/.test(doi)) {
    const { results } = await ask(`per-page=1&filter=doi:${encodeURIComponent(doi)}`, signal);
    if (results[0]) return readWork(results[0]);
  }
  const title = entry.fields["title"]?.replace(/[{}\\,|:]/g, " ").trim();
  if (!title) return null;
  const { results } = await ask(
    `per-page=5&filter=title.search:${encodeURIComponent(title)}`,
    signal,
  );
  const year = Number(yearOf(entry));
  const match = results
    .map(readWork)
    .filter((work) => titleSimilarity(title, work.title) >= 0.85)
    // Preprint and printed version are often a year apart.
    .filter((work) => !year || !work.year || Math.abs(Number(work.year) - year) <= 2)
    .sort((a, b) => b.citations - a.citations)[0];
  return match ?? null;
}

const FILTER: Record<Relation, string> = {
  citing: "cites",
  related: "related_to",
  references: "cited_by",
};

export async function relatedWorks(
  id: string,
  relation: Relation,
  signal?: AbortSignal,
): Promise<RelatedPage> {
  const sort = relation === "related" ? "" : "&sort=cited_by_count:desc";
  const { results, count } = await ask(
    `per-page=${PER_PAGE}&filter=${FILTER[relation]}:${encodeURIComponent(id)}${sort}`,
    signal,
  );
  return { works: results.map(readWork), total: count };
}
