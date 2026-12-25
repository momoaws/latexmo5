import { t } from "@/lib/i18n";
import { openPdf } from "@/lib/pdfjs";
import { dataUrlToBlob, isImageDataUrl } from "./assets";
import { bibFiles, editEntries, normalizeDoi, setFields } from "./bib-edit";
import { parseBib, type BibEntry } from "./bibliography";
import { withoutComments } from "./tex-refs";

// Papers the visitor reads for the work lie as PDFs in one folder of the project. They are read in
// the browser; only passages chosen for a question ever go to the AI provider.

type Files = Record<string, string>;

/** Moving a PDF into this folder makes it a source instead of a figure. */
export const SOURCE_FOLDER = "quellen/";

/** The PDFs in the folder for sources, except those the document shows as a figure. */
export function sourcePdfs(files: Files): string[] {
  const names = Object.keys(files).filter(
    (name) => name.startsWith(SOURCE_FOLDER) && /\.pdf$/i.test(name),
  );
  if (!names.length) return names;
  const shown = Object.entries(files)
    .filter(([name]) => /\.(tex|ltx|tikz|sty|cls)$/i.test(name))
    .flatMap(([, text]) => [
      ...withoutComments(text).matchAll(/\\(?:includegraphics|includepdf)[^{}]*\{([^{}]+)\}/g),
    ])
    .map((match) => (match[1] ?? "").trim().replace(/^\.\//, "").replace(/\.pdf$/i, ""));
  return names.filter((name) => {
    const path = name.replace(/\.pdf$/i, "");
    return !shown.some((used) => path === used || path.endsWith(`/${used}`));
  });
}

/** PDFs elsewhere in the project that no figure uses: probably papers in the wrong place. */
export function loosePdfs(files: Files): string[] {
  const text = Object.entries(files)
    .filter(([name]) => /\.(tex|ltx|tikz|sty|cls)$/i.test(name))
    .map(([, source]) => source)
    .join("\n");
  return Object.keys(files).filter(
    (name) =>
      /\.pdf$/i.test(name) &&
      !name.startsWith(SOURCE_FOLDER) &&
      !text.includes((name.split("/").pop() ?? name).replace(/\.pdf$/i, "")),
  );
}

// Reading ---------------------------------------------------------------------------------------

export type SourcePage = {
  /** Place in the file, from 1. */
  page: number;
  /** The number the file itself gives the page, when it is one readers would cite. */
  label: string;
  text: string;
};

type TextPiece = { str?: string; hasEOL?: boolean };

/** Lines of a page as running text; words split at a line end are put together again. */
export function joinPieces(pieces: TextPiece[]): string {
  return pieces
    .map((piece) => `${piece.str ?? ""}${piece.hasEOL ? "\n" : ""}`)
    .join("")
    .replace(/(\p{L})[-\u00ad]\n(\p{Ll})/gu, "$1$2")
    .replace(/\u00ad/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Pages read at once; more would only wait for the same worker. */
const BATCH = 8;

async function readPages(data: string): Promise<SourcePage[]> {
  if (!isImageDataUrl(data)) throw new Error(t("Die Datei fehlt oder ist beschädigt."));
  const bytes = new Uint8Array(await new Response(dataUrlToBlob(data)).arrayBuffer());
  const doc = await openPdf(bytes);
  try {
    const labels = await doc.getPageLabels().catch(() => null);
    const pages: SourcePage[] = [];
    for (let start = 1; start <= doc.numPages; start += BATCH) {
      const numbers = Array.from(
        { length: Math.min(BATCH, doc.numPages - start + 1) },
        (_, index) => start + index,
      );
      pages.push(
        ...(await Promise.all(
          numbers.map(async (number) => {
            const page = await doc.getPage(number);
            const content = await page.getTextContent();
            page.cleanup();
            const label = labels?.[number - 1] ?? "";
            return {
              page: number,
              label: /^(\d+|[ivxlc]+)$/i.test(label) ? label : "",
              text: joinPieces(content.items as TextPiece[]),
            };
          }),
        )),
      );
    }
    return pages;
  } finally {
    void doc.loadingTask.destroy();
  }
}

const read = new Map<string, { data: string; pages: Promise<SourcePage[]> }>();

/** The text of one source; every file is only read once per visit. */
export function pagesOf(name: string, data: string): Promise<SourcePage[]> {
  const known = read.get(name);
  if (known?.data === data) return known.pages;
  const pages = readPages(data);
  read.set(name, { data, pages });
  pages.catch(() => {
    if (read.get(name)?.pages === pages) read.delete(name);
  });
  return pages;
}

// Which entry of the bibliography is it? ----------------------------------------------------------

/** JabRef's way to note a file: "description:path:type", several divided by ";". */
export function linkedFiles(entry: BibEntry): string[] {
  return (entry.fields["file"] ?? "")
    .split(/(?<!\\);/)
    .map((part) => {
      const pieces = part.split(/(?<!\\):/);
      return (pieces.length >= 3 ? pieces.slice(1, -1).join(":") : part)
        .replace(/\\([:;_])/g, "$1")
        .trim();
    })
    .filter(Boolean);
}
export const fileField = (name: string): string => `:${name.replace(/([:;])/g, "\\$1")}:PDF`;

/** Ties a PDF to one entry of the bibliography and unties it from every other one. */
export function linkSource(files: Files, name: string, key: string): Files {
  const next = { ...files };
  for (const bib of bibFiles(files))
    next[bib] = editEntries(files[bib] ?? "", (entry, raw) => {
      const linked = linkedFiles(entry);
      if ((entry.key === key) === linked.includes(name)) return raw;
      const list = entry.key === key ? [...linked, name] : linked.filter((file) => file !== name);
      return setFields(raw, { file: list.map(fileField).join(";") });
    });
  return next;
}

/** Entries go on pointing to a PDF that was renamed. */
export function moveSource(files: Files, from: string, to: string): Files {
  const next = { ...files };
  for (const bib of bibFiles(files))
    next[bib] = editEntries(files[bib] ?? "", (entry, raw) => {
      const linked = linkedFiles(entry);
      return linked.includes(from)
        ? setFields(raw, { file: linked.map((file) => fileField(file === from ? to : file)).join(";") })
        : raw;
    });
  return next;
}

const compact = (text: string) =>
  text
    .replace(/\\[a-zA-Z]+|[{}$\\]/g, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

/** A DOI printed on the first two pages; the first one names the paper itself. */
export function printedDoi(pages: SourcePage[]): string {
  for (const page of pages.slice(0, 2)) {
    const found = /\b10\.\d{4,9}\/[^\s"<>,;]+/.exec(page.text)?.[0];
    if (found) return found.replace(/[.)\]]+$/, "");
  }
  return "";
}

/** The entry a PDF belongs to: noted by hand, by its DOI, or by its title on the first page. */
export function entryOf(name: string, pages: SourcePage[], entries: BibEntry[]): BibEntry | undefined {
  const noted = entries.find((entry) => linkedFiles(entry).includes(name));
  if (noted) return noted;
  const doi = printedDoi(pages).toLowerCase();
  const byDoi = doi && entries.find((entry) => normalizeDoi(entry.fields["doi"]).toLowerCase() === doi);
  if (byDoi) return byDoi;
  const top = compact((pages[0]?.text ?? "").slice(0, 3000));
  return entries.find((entry) => {
    const title = compact(entry.fields["title"] ?? "");
    return title.length >= 16 && top.includes(title);
  });
}

/**
 * The page number to cite. Journals count on across the year, so page 3 of the file is often page
 * 125. That number is only used when it is really printed on the page.
 */
export function citedPage(page: SourcePage, entry?: BibEntry): string {
  if (page.label && page.label !== String(page.page)) return page.label;
  const first = Number(/^\D{0,2}(\d+)/.exec(entry?.fields["pages"]?.trim() ?? "")?.[1]);
  if (first > 1) {
    const printed = String(first + page.page - 1);
    const edge = `${page.text.slice(0, 200)} ${page.text.slice(-200)}`;
    if (new RegExp(`(^|\\D)${printed}(\\D|$)`).test(edge)) return printed;
  }
  return String(page.page);
}

// Searching --------------------------------------------------------------------------------------

export type SourceText = { name: string; pages: SourcePage[]; entry?: BibEntry };
export type Passage = {
  name: string;
  page: number;
  /** The number to cite, see citedPage. */
  cited: string;
  key: string;
  text: string;
  score: number;
  /** How many different search words stand in it. */
  words: number;
};

const PASSAGE = 700;

/** Cuts a page into passages that end with a sentence. */
export function passagesOf(text: string): string[] {
  const parts: string[] = [];
  let current = "";
  for (const sentence of text.split(/(?<=[.!?])\s+(?=[\p{Lu}\d(„"])/u)) {
    if (current && current.length + sentence.length > PASSAGE) {
      parts.push(current);
      current = "";
    }
    current += `${current ? " " : ""}${sentence}`;
    while (current.length > 2 * PASSAGE) {
      const cut = current.lastIndexOf(" ", PASSAGE) + 1 || PASSAGE;
      parts.push(current.slice(0, cut).trim());
      current = current.slice(cut);
    }
  }
  if (current.trim()) parts.push(current);
  return parts;
}

const STOP = new Set(
  "aber alle als also auch auf aus bei bitte dann das dass dem den der des die dies diese diesem diesen dieser dieses doch ein eine einem einen einer eines für hat ich ihr ist kann mach mehr mein meine meiner mich mir mit nach nicht noch nur oder schreib sich sie sind über und uns unter vom von vor war was welche welcher welches wenn werden wie wir wird wurde zum zur zwischen about and any are because been but can did does for from has have how into its more not our she that the their them then there these they this was were what when where which who will with would you your cite section abschnitt text quelle quellen paper papers pdf studie studien source sources".split(
    " ",
  ),
);

/** The beginning of a word is enough: "Methode", "Methoden" and "method" are one. */
const stem = (word: string) => (word.length > 6 ? word.slice(0, 6) : word);
export const searchWords = (text: string): string[] => [
  ...new Set(
    text
      .replace(/\\[a-zA-Z]+/g, " ")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 2 && !STOP.has(word))
      .map(stem),
  ),
];
/** Stop words lose their accents in a text as well. */
for (const word of ["fur", "uber"]) STOP.add(word);

const countWords = (text: string): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const word of text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)) {
    if (word.length < 3) continue;
    const key = stem(word);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
};

type Prepared = Omit<Passage, "score" | "words" | "cited" | "key"> & {
  counts: Map<string, number>;
  size: number;
};
const prepared = new WeakMap<SourcePage[], Prepared[]>();
function prepare(source: SourceText): Prepared[] {
  const known = prepared.get(source.pages);
  if (known) return known;
  const list = source.pages.flatMap((page) =>
    passagesOf(page.text).map((text) => {
      const counts = countWords(text);
      return {
        name: source.name,
        page: page.page,
        text,
        counts,
        size: [...counts.values()].reduce((sum, count) => sum + count, 0),
      };
    }),
  );
  prepared.set(source.pages, list);
  return list;
}

/** The passages that fit the words best, rare words counting more (BM25). */
export function searchSources(sources: SourceText[], query: string, limit = 20): Passage[] {
  const words = searchWords(query);
  if (!words.length) return [];
  const all = sources.flatMap((source) => prepare(source).map((passage) => ({ source, passage })));
  if (!all.length) return [];
  const average = all.reduce((sum, { passage }) => sum + passage.size, 0) / all.length || 1;
  const weight = new Map(
    words.map((word) => {
      const found = all.filter(({ passage }) => passage.counts.has(word)).length;
      return [word, Math.log(1 + (all.length - found + 0.5) / (found + 0.5))] as const;
    }),
  );
  return all
    .flatMap(({ source, passage }) => {
      let score = 0;
      let hits = 0;
      for (const word of words) {
        const count = passage.counts.get(word) ?? 0;
        if (!count) continue;
        hits++;
        score +=
          ((weight.get(word) ?? 0) * count * 2.2) /
          (count + 1.2 * (0.25 + (0.75 * passage.size) / average));
      }
      if (!hits) return [];
      const page = source.pages[passage.page - 1];
      return [
        {
          name: passage.name,
          page: passage.page,
          cited: page ? citedPage(page, source.entry) : String(passage.page),
          key: source.entry?.key ?? "",
          text: passage.text,
          score,
          words: hits,
        },
      ];
    })
    .sort((a, b) => b.words * b.score - a.words * a.score)
    .slice(0, limit);
}

// For the AI ------------------------------------------------------------------------------------

/** Reads all sources of the project; files that cannot be read are left out. */
export async function readSources(files: Files): Promise<SourceText[]> {
  const entries = bibFiles(files).flatMap((name) => parseBib(files[name] ?? ""));
  const sources = await Promise.all(
    sourcePdfs(files).map(async (name): Promise<SourceText | null> => {
      try {
        const pages = await pagesOf(name, files[name] ?? "");
        const entry = entryOf(name, pages, entries);
        return { name, pages, ...(entry ? { entry } : {}) };
      } catch {
        return null;
      }
    }),
  );
  return sources.filter((source): source is SourceText => source !== null);
}

const ABOUT_SOURCES =
  /\b(quellen?|papers?|pdfs?|studien?|artikel|aufsatz|aufsätze|literatur|belege?|sources?|stud(?:y|ies)|articles?|literature|references?)\b/i;

/**
 * Passages worth sending along with a question: those that share at least two of its words, or
 * all of a short question. When it speaks of the sources in general or names one, their
 * beginnings go along, where the abstract stands.
 */
export function pickPassages(sources: SourceText[], question: string, budget: number): Passage[] {
  const needed = Math.min(2, searchWords(question).length);
  const lower = question.toLowerCase();
  const named = sources.filter(
    (source) =>
      lower.includes((source.name.split("/").pop() ?? "").replace(/\.pdf$/i, "").toLowerCase()) ||
      (source.entry && lower.includes(source.entry.key.toLowerCase())),
  );
  const pool = named.length ? named : sources;
  const found = searchSources(pool, question, 12).filter(
    (passage) => named.length > 0 || passage.words >= needed,
  );
  const first =
    named.length || (!found.length && ABOUT_SOURCES.test(question))
      ? pool.slice(0, 6).flatMap((source): Passage[] => {
          const page = source.pages.find((item) => item.text);
          const text = page && passagesOf(page.text).slice(0, 2).join(" ");
          return page && text
            ? [
                {
                  name: source.name,
                  page: page.page,
                  cited: citedPage(page, source.entry),
                  key: source.entry?.key ?? "",
                  text,
                  score: 0,
                  words: 0,
                },
              ]
            : [];
        })
      : [];
  const chosen: Passage[] = [];
  let left = budget;
  for (const passage of [...first, ...found]) {
    const size = passage.text.length + 80;
    if (size > left || chosen.some((item) => item.text.includes(passage.text))) continue;
    chosen.push(passage);
    left -= size;
  }
  return chosen;
}

/** The passages as part of the project context, with the rule how to cite them. */
export function passageContext(passages: Passage[]): string {
  if (!passages.length) return "";
  return [
    "--- Textstellen aus den Quellen-PDFs des Projekts ---",
    "Wörtlich aus den PDFs gelesen. Stützt du eine Aussage darauf, zitiere mit Schlüssel und Seite, z. B. \\cite[S.~12]{schluessel}, in englischen Dokumenten \\cite[p.~12]{schluessel}. Behaupte nichts über diese Quellen, was hier nicht steht.",
    ...passages.map(
      (passage) =>
        `[${passage.key ? `Schlüssel ${passage.key}` : `${passage.name}, noch ohne Eintrag in der .bib-Datei`}, Seite ${passage.cited}]\n${passage.text}`,
    ),
  ].join("\n\n");
}

/** "\cite[S.~12]{key}" as the document's language writes it. */
export const pageCitation = (key: string, page: string, english: boolean, command = "cite"): string =>
  `\\${command}[${english ? "p" : "S"}.~${page}]{${key}}`;
