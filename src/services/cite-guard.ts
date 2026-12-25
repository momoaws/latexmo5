import { t } from "@/lib/i18n";
import { lookupArxiv } from "@/lib/arxiv.functions";
import { parseBib } from "./bibliography";
import {
  bibKeys,
  searchLiterature,
  titleSimilarity,
  toBibTex,
  type LiteratureResult,
  type LiteratureSource,
} from "./citations";

/** What the model says about a source it cites. Nothing in here is trusted before a look-up. */
export type ClaimedSource = {
  key: string;
  title: string;
  author: string;
  year: string;
  doi: string;
  arxiv: string;
};
export type CiteCheck = {
  key: string;
  status: "bestätigt" | "abweichend" | "nicht gefunden" | "ohne Angaben" | "nicht erreichbar";
  detail: string;
  /** The register's own record, never the model's wording. */
  record?: LiteratureResult;
};

const CITE = /\\(?:[a-zA-Z]*cite[a-zA-Z]*)\*?\s*(?:\[[^\]]*\]\s*)*\{([^}]*)\}/g;
const NOT_A_CITE = /^\\(?:citestyle|setcitestyle|defcitealias|citetitlefont|DeclareCiteCommand)/;

/** Where every key of every \cite variant stands in a text. */
export function citations(source: string): Array<{ key: string; from: number; to: number }> {
  const found: Array<{ key: string; from: number; to: number }> = [];
  for (const match of source.matchAll(CITE)) {
    if (NOT_A_CITE.test(match[0])) continue;
    const line = source.slice(source.lastIndexOf("\n", match.index) + 1, match.index);
    if (/(^|[^\\])%/.test(line)) continue;
    let from = match.index + match[0].length - 1 - (match[1] ?? "").length;
    for (const part of (match[1] ?? "").split(",")) {
      const key = part.trim();
      const start = from + part.indexOf(key);
      if (key && key !== "*") found.push({ key, from: start, to: start + key.length });
      from += part.length + 1;
    }
  }
  return found;
}

export const citedKeys = (source: string): string[] => [
  ...new Set(citations(source).map((item) => item.key)),
];

export const projectBib = (files: Record<string, string>): string =>
  Object.entries(files)
    .filter(([name]) => /\.bib$/i.test(name))
    .map(([, text]) => text)
    .join("\n");

/** Where new sources go: references.bib, else the project's own .bib file. */
export const bibFile = (files: Record<string, string>): string =>
  files["references.bib"] !== undefined
    ? "references.bib"
    : (Object.keys(files).find((name) => /\.bib$/i.test(name)) ?? "references.bib");

/**
 * The sources an answer brings in: keys it cites that no .bib file had before, and entries it
 * writes into a .bib file itself, which can be just as invented.
 */
export function newSources(
  before: Record<string, string>,
  texts: Array<{ file: string; text: string }>,
  claimed: ClaimedSource[],
): ClaimedSource[] {
  const known = bibKeys(projectBib(before));
  const result = new Map<string, ClaimedSource>();
  for (const { file, text } of texts)
    if (/\.bib$/i.test(file))
      for (const entry of parseBib(text))
        if (!known.has(entry.key))
          result.set(entry.key, {
            key: entry.key,
            title: entry.fields["title"] ?? "",
            author: entry.fields["author"] ?? "",
            year: entry.fields["year"] ?? entry.fields["date"]?.slice(0, 4) ?? "",
            doi: entry.fields["doi"] ?? "",
            arxiv: entry.fields["eprint"] ?? "",
          });
  for (const { file, text } of texts)
    if (!/\.bib$/i.test(file))
      for (const key of citedKeys(text))
        // "\cite{...}" in an explanation names no source.
        if (/[\p{L}\p{N}]/u.test(key) && !known.has(key) && !result.has(key))
          result.set(
            key,
            claimed.find((source) => source.key === key) ?? {
              key,
              title: "",
              author: "",
              year: "",
              doi: "",
              arxiv: "",
            },
          );
  return [...result.values()];
}

const surname = (authors: string): string => {
  const first =
    authors
      .split(/\s+and\s+|;/i)[0]
      ?.replace(/[{}\\"']/g, "")
      .trim() ?? "";
  const name = first.includes(",")
    ? first.split(",")[0]
    : first
        .replace(/\s+et al\.?$/i, "")
        .split(/\s+/)
        .pop();
  return plain(name ?? "");
};
const plain = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Compares a register's record with what the model claimed about the source. */
export function judgeRecord(
  claim: ClaimedSource,
  record: LiteratureResult,
  register: string,
): CiteCheck {
  const found = `„${record.title}“ (${[record.authors.split(",")[0], record.year].filter(Boolean).join(", ")})`;
  const wrong: string[] = [];
  if (claim.title && titleSimilarity(claim.title, record.title) < 0.6) wrong.push(t("Titel"));
  const author = surname(claim.author);
  if (author && !plain(record.authors).includes(author)) wrong.push(t("Autor"));
  // Preprint and journal version are often a year apart.
  if (claim.year && record.year && Math.abs(Number(claim.year) - Number(record.year)) > 1)
    wrong.push(t("Jahr"));
  if (wrong.length)
    return {
      key: claim.key,
      status: "abweichend",
      detail: t(
        "{0} {1} nicht. {2} kennt {3}.",
        wrong.join(t(" und ")),
        wrong.length > 1 ? t("passen") : t("passt"),
        register,
        found,
      ),
      record,
    };
  return { key: claim.key, status: "bestätigt", detail: `${register}: ${found}`, record };
}

type Lookups = {
  doi: (doi: string) => Promise<LiteratureResult | null>;
  arxiv: (id: string) => Promise<LiteratureResult | null>;
  search: (query: string, source: LiteratureSource) => Promise<LiteratureResult[]>;
};

const CROSSREF_KINDS: Record<string, string> = {
  "book-chapter": "incollection",
  "proceedings-article": "inproceedings",
  book: "book",
  monograph: "book",
  "edited-book": "book",
  dissertation: "phdthesis",
  report: "techreport",
  dataset: "misc",
  "posted-content": "misc",
};

/** What Crossref has under a DOI, complete enough for an entry in the bibliography. */
export async function lookupDoi(doi: string): Promise<LiteratureResult | null> {
  const response = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(t("Crossref ist gerade nicht erreichbar."));
  const { message } = (await response.json()) as {
    message: {
      title?: string[];
      author?: Array<{ given?: string; family?: string }>;
      published?: { "date-parts"?: number[][] };
      "container-title"?: string[];
      DOI?: string;
      type?: string;
      volume?: string;
      issue?: string;
      page?: string;
      publisher?: string;
    };
  };
  return {
    title: message.title?.[0] ?? t("Ohne Titel"),
    authors:
      message.author?.map((a) => `${a.given ?? ""} ${a.family ?? ""}`.trim()).join(", ") ??
      t("Unbekannt"),
    year: String(message.published?.["date-parts"]?.[0]?.[0] ?? ""),
    journal: message["container-title"]?.[0] ?? "",
    doi: message.DOI ?? doi,
    type: CROSSREF_KINDS[message.type ?? ""] ?? "article",
    ...(message.volume ? { volume: message.volume } : {}),
    ...(message.issue ? { number: message.issue } : {}),
    ...(message.page ? { pages: message.page.replace(/\s*[-–]+\s*/, "--") } : {}),
    ...(message.publisher ? { publisher: message.publisher } : {}),
  };
}

const LOOKUPS: Lookups = {
  doi: lookupDoi,
  arxiv: (id) => lookupArxiv({ data: { id } }),
  search: searchLiterature,
};
const REGISTERS: Array<[LiteratureSource, string]> = [
  ["crossref", "Crossref"],
  ["arxiv", "arXiv"],
  ["pubmed", "PubMed"],
];

/** Looks a claimed source up by DOI, arXiv number or title in Crossref, arXiv and PubMed. */
export async function verifySource(
  claim: ClaimedSource,
  io: Lookups = LOOKUPS,
): Promise<CiteCheck> {
  const doi = claim.doi.replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, "").trim();
  const id = /^(?:arxiv:\s*)?(\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?$/i.exec(
    claim.arxiv.trim(),
  )?.[1];
  const title = claim.title.replace(/[{}]/g, "").trim();
  if (!doi && !id && !title)
    return {
      key: claim.key,
      status: "ohne Angaben",
      detail: t("Steht nicht in der .bib-Datei, und die KI hat keinen Titel dazu genannt."),
    };
  let failed = 0;
  let asked = 0;
  let different: CiteCheck | null = null;
  const attempt = async (run: () => Promise<CiteCheck | null>): Promise<CiteCheck | null> => {
    asked++;
    try {
      const check = await run();
      if (check?.status === "bestätigt") return check;
      different ??= check;
    } catch {
      failed++;
    }
    return null;
  };
  if (doi) {
    const check = await attempt(async () => {
      const record = await io.doi(doi);
      return record && judgeRecord(claim, record, "Crossref");
    });
    if (check) return check;
  }
  if (id) {
    const check = await attempt(async () => {
      const record = await io.arxiv(id);
      return record && judgeRecord(claim, record, "arXiv");
    });
    if (check) return check;
  }
  // A wrong number does not make the work itself invented, so the title is searched as well.
  if (title)
    for (const [source, register] of REGISTERS) {
      const query = source === "crossref" ? `${title} ${surname(claim.author)}`.trim() : title;
      const check = await attempt(async () => {
        const best = (await io.search(query.slice(0, 300), source))
          .map((record) => ({ record, score: titleSimilarity(title, record.title) }))
          .sort((a, b) => b.score - a.score)[0];
        return best && best.score >= 0.85 ? judgeRecord(claim, best.record, register) : null;
      });
      if (check) return check;
    }
  if (different) return different;
  if (failed)
    return {
      key: claim.key,
      status: "nicht erreichbar",
      detail: t(
        "{0} von {1} Abfragen sind fehlgeschlagen, die Quelle ist ungeprüft.",
        failed,
        asked,
      ),
    };
  return {
    key: claim.key,
    status: "nicht gefunden",
    detail: t("Crossref, arXiv und PubMed kennen diese Quelle nicht. Sie könnte erfunden sein."),
  };
}

/** A register's record as BibTeX under the key the text already cites. */
export const recordEntry = (key: string, record: LiteratureResult): string =>
  toBibTex(record, "").entry.replace(/^(@\w+\{)[^,]+/, (_, start: string) => `${start}${key}`);

/** Puts a record into the project's .bib file, in place of an entry the model wrote for the key. */
export function addSource(
  files: Record<string, string>,
  key: string,
  record: LiteratureResult,
): Record<string, string> {
  const entry = recordEntry(key, record);
  for (const [name, text] of Object.entries(files)) {
    if (!/\.bib$/i.test(name)) continue;
    const range = entryRange(text, key);
    if (range) return { ...files, [name]: text.slice(0, range[0]) + entry + text.slice(range[1]) };
  }
  const name = bibFile(files);
  const text = (files[name] ?? "").trimEnd();
  return { ...files, [name]: `${text}${text ? "\n\n" : ""}${entry}\n` };
}

function entryRange(bib: string, key: string): [number, number] | null {
  for (const match of bib.matchAll(/@\w+\s*\{\s*([^,\s{}]+)\s*,/g)) {
    if (match[1] !== key) continue;
    let depth = 0;
    for (let i = match.index; i < bib.length; i++) {
      if (bib[i] === "\\") i++;
      else if (bib[i] === "{") depth++;
      else if (bib[i] === "}" && --depth === 0) return [match.index, i + 1];
    }
  }
  return null;
}

/** Takes a key out of every \cite of the project, and the command with it when nothing is left. */
export function removeCitation(files: Record<string, string>, key: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(files).map(([name, text]) => {
      if (!/\.tex$/i.test(name) || !text.includes(key)) return [name, text];
      return [
        name,
        text.replace(
          new RegExp(`([ ~]?)(${CITE.source})`, "g"),
          (all: string, space: string, command: string, list: string) => {
            const keys = list.split(",").map((item) => item.trim());
            if (NOT_A_CITE.test(command) || !keys.includes(key)) return all;
            const rest = keys.filter((item) => item !== key);
            return rest.length
              ? `${space}${command.slice(0, command.length - list.length - 1)}${rest.join(",")}}`
              : "";
          },
        ),
      ];
    }),
  );
}
