import { t } from "@/lib/i18n";
import type { BibEntry } from "./bibliography";
import { arxivId, findCitations, normalizeDoi } from "./bib-edit";

// Offline checks of the bibliography: missing fields, uneven formatting and the citation style.
// Whether a source exists or was retracted needs the registers, see checkSource in citations.ts.

type Files = Record<string, string>;
export type StyleId = "apa" | "ieee" | "din";
export const STYLES: Array<{ id: StyleId; label: string }> = [
  { id: "apa", label: "APA" },
  { id: "ieee", label: "IEEE" },
  { id: "din", label: "DIN ISO 690" },
];

export type BibIssue = {
  level: "fehler" | "hinweis";
  text: string;
  /** Fields that repair the issue without any judgement call. */
  fix?: Record<string, string>;
};

/** A needed field: the names that satisfy it (BibTeX and biblatex) and what to call it. */
type Need = { names: string[]; label: string };
const need = (label: string, ...names: string[]): Need => ({ names, label });
const AUTHOR = need("Autor", "author");
const AUTHOR_OR_EDITOR = need("Autor oder Herausgeber", "author", "editor");
const TITLE = need("Titel", "title");
const YEAR = need("Jahr", "year", "date");
const PAGES = need("Seiten", "pages", "eid", "articleno", "article-number");
const SCHOOL = need("Hochschule", "school", "institution");
const PUBLISHER = need("Verlag", "publisher");

const NEEDS: Record<string, { required: Need[]; useful: Need[] }> = {
  article: {
    required: [AUTHOR, TITLE, need("Zeitschrift", "journal", "journaltitle"), YEAR],
    useful: [need("Band", "volume"), PAGES],
  },
  inproceedings: {
    required: [AUTHOR, TITLE, need("Tagungsband", "booktitle"), YEAR],
    useful: [PAGES],
  },
  incollection: {
    required: [AUTHOR, TITLE, need("Buchtitel", "booktitle"), YEAR],
    useful: [need("Herausgeber", "editor"), PUBLISHER, PAGES],
  },
  book: { required: [AUTHOR_OR_EDITOR, TITLE, YEAR], useful: [PUBLISHER] },
  inbook: { required: [AUTHOR_OR_EDITOR, TITLE, YEAR], useful: [PUBLISHER, PAGES] },
  phdthesis: { required: [AUTHOR, TITLE, SCHOOL, YEAR], useful: [] },
  techreport: { required: [AUTHOR, TITLE, YEAR], useful: [SCHOOL] },
  misc: {
    required: [TITLE],
    useful: [
      AUTHOR_OR_EDITOR,
      YEAR,
      need("Adresse oder Kennung", "url", "doi", "eprint", "howpublished"),
    ],
  },
};
const ALIASES: Record<string, string> = {
  conference: "inproceedings",
  mastersthesis: "phdthesis",
  thesis: "phdthesis",
  report: "techreport",
  online: "misc",
  electronic: "misc",
  www: "misc",
  unpublished: "misc",
  collection: "book",
  proceedings: "book",
};

const has = (entry: BibEntry, item: Need) => item.names.some((name) => entry.fields[name]?.trim());

/** "12-15" and "12 – 15" become "12--15"; anything that is not a plain range stays. */
export const normalizePages = (pages: string): string =>
  pages.replace(/^\s*([A-Za-z]?\d+)\s*(?:-|–|—|---)\s*([A-Za-z]?\d+)\s*$/, "$1--$2");

/** Everything wrong with one entry on its own; `style` adds what that citation style needs. */
export function inspectEntry(
  entry: BibEntry,
  style: StyleId | null = null,
  thisYear = new Date().getFullYear(),
  lowercasesTitles = false,
): BibIssue[] {
  const issues: BibIssue[] = [];
  const f = entry.fields;
  // Entries that inherit from a parent get the missing fields from there.
  if (!f["crossref"] && !f["xdata"]) {
    const rules = NEEDS[ALIASES[entry.type] ?? entry.type] ?? NEEDS["misc"];
    const preprint = Boolean(arxivId(entry));
    const list = (needs: Need[]) =>
      needs.filter((item) => !has(entry, item)).map((item) => t(item.label));
    const missing = list(rules?.required ?? []);
    const useful = preprint ? [] : list(rules?.useful ?? []);
    if (missing.length)
      issues.push({ level: "fehler", text: t("Es fehlt: {0}", missing.join(", ")) });
    if (useful.length)
      issues.push({ level: "hinweis", text: t("Unvollständig, ohne {0}", useful.join(", ")) });
  }
  const year = (f["year"] ?? f["date"] ?? "").replace(/[{}]/g, "").trim();
  if (year) {
    const number = /^(\d{4})(?:$|[-/])/.exec(year)?.[1];
    if (!number && !/in press|im druck|im erscheinen|forthcoming|o\. ?j\.|n\. ?d\./i.test(year))
      issues.push({ level: "fehler", text: t("„{0}“ ist keine Jahreszahl", year) });
    else if (number && Number(number) > thisYear + 1)
      issues.push({ level: "fehler", text: t("Das Jahr {0} liegt in der Zukunft", number) });
  }
  const pages = f["pages"];
  if (pages && normalizePages(pages) !== pages)
    issues.push({
      level: "hinweis",
      text: t("Seitenbereich „{0}“ braucht in LaTeX zwei Striche", pages),
      fix: { pages: normalizePages(pages) },
    });
  const doi = f["doi"];
  if (doi && normalizeDoi(doi) !== doi.replace(/\\_/g, "_"))
    issues.push({
      level: "hinweis",
      text: t("Die DOI steht als Link statt als reine Kennung"),
      fix: { doi: normalizeDoi(doi) },
    });
  const title = f["title"] ?? "";
  if (lowercasesTitles && isGerman(entry) && /\s\p{Lu}/u.test(title.replace(/\{[^{}]*\}/g, "")))
    issues.push({
      level: "hinweis",
      text: t("Der Stil schreibt deutsche Substantive im Titel klein"),
      fix: { title: `{${title}}` },
    });
  if (style) issues.push(...inspectForStyle(entry, style));
  return issues;
}

/** By language field, or by words English titles do not have. */
const isGerman = (entry: BibEntry): boolean => {
  const language = entry.fields["langid"] ?? entry.fields["language"] ?? "";
  if (language) return /german|deutsch|^de\b/i.test(language);
  return /(^|\s)(der|die|das|dem|den|des|und|zur|zum|für|von|eine[rnms]?|ein|im|über|mit|bei|als|auf)(\s|$)|[äöüß]/i.test(
    entry.fields["title"] ?? "",
  );
};

function inspectForStyle(entry: BibEntry, style: StyleId): BibIssue[] {
  const f = entry.fields;
  const type = ALIASES[entry.type] ?? entry.type;
  const hint = (text: string): BibIssue => ({ level: "hinweis", text });
  const issues: BibIssue[] = [];
  const onlineOnly = Boolean(f["url"]) && !f["doi"] && type === "misc" && !arxivId(entry);
  if (style === "apa") {
    if (type === "article" && !f["doi"] && !f["url"] && !arxivId(entry))
      issues.push(hint(t("APA nennt die DOI, sofern es eine gibt")));
  } else if (style === "ieee") {
    if (onlineOnly && !f["urldate"] && !f["note"])
      issues.push(hint(t("IEEE nennt bei Webseiten das Abrufdatum (urldate)")));
    if (type === "inproceedings" && !f["address"] && !f["location"])
      issues.push(hint(t("IEEE nennt bei Tagungsbeiträgen den Ort (address)")));
  } else {
    if (onlineOnly && !f["urldate"] && !f["note"])
      issues.push(hint(t("DIN ISO 690 verlangt bei Webseiten das Abrufdatum (urldate)")));
    if ((type === "book" || type === "incollection") && !f["address"] && !f["location"])
      issues.push(hint(t("DIN ISO 690 nennt bei Büchern den Verlagsort (address)")));
  }
  return issues;
}

/** Unevenness that only shows when entries are compared with each other. */
export function inspectUniformity(entries: BibEntry[]): string[] {
  const notes: string[] = [];
  const authors = entries.flatMap((entry) =>
    (entry.fields["author"] ?? "")
      .split(/\s+and\s+/i)
      // {Organisations in braces} have no first name, single words neither.
      .filter((name) => name && !name.startsWith("{") && /[\s,]/.test(name.trim())),
  );
  const given = authors.map((name) =>
    (name.includes(",")
      ? (name.split(",").pop() ?? "")
      : name.split(/\s+/).slice(0, -1).join(" ")
    ).trim(),
  );
  const short = given.filter((name) => /^(?:\p{Lu}\.?[\s-]*)+$/u.test(name)).length;
  const full = given.filter((name) => /\p{Ll}{2}/u.test(name)).length;
  if (short && full)
    notes.push(
      t("Vornamen sind uneinheitlich: {0} ausgeschrieben, {1} nur als Initialen.", full, short),
    );
  const journals = [
    ...new Set(
      entries.map((entry) => entry.fields["journal"] ?? entry.fields["journaltitle"] ?? ""),
    ),
  ].filter(Boolean);
  const abbreviated = journals.filter((name) => /\p{L}\.(?:\s|$)/u.test(name)).length;
  if (abbreviated && abbreviated < journals.length)
    notes.push(
      t(
        "Zeitschriften sind uneinheitlich: {0} abgekürzt, {1} ausgeschrieben.",
        abbreviated,
        journals.length - abbreviated,
      ),
    );
  return notes;
}

// The style the document asks for ---------------------------------------------------------------

const FAMILY: Array<[StyleId, RegExp]> = [
  ["apa", /^(apa|apalike|apacite|apacitex|newapa|apa-.*|apa[67].*)$/i],
  ["ieee", /^ieee/i],
  ["din", /(^|[^a-z])din|^(alpha|plain|unsrt|abbrv|nat)din|^dinat|^iso-|^iso690/i],
];
const familyOf = (name: string): StyleId | null =>
  FAMILY.find(([, pattern]) => pattern.test(name))?.[0] ?? null;

export type DocumentStyle = {
  engine: "biblatex" | "bibtex" | null;
  /** Style names as written in the document. */
  names: string[];
  family: StyleId | null;
  /** Most .bst files turn titles into English sentence case, which ruins German nouns. */
  lowercasesTitles: boolean;
  problems: string[];
};

const BIBLATEX = /\\usepackage\s*(?:\[([^\]]*)\])?\s*\{biblatex\}/;
const NATBIB = /\\usepackage\s*(?:\[([^\]]*)\])?\s*\{([^}]*\bnatbib\b[^}]*)\}/;
const uncommented = (text: string) => text.replace(/(?<!\\)%.*/g, "");

export function documentStyle(files: Files): DocumentStyle {
  const source = Object.entries(files)
    .filter(([name]) => /\.(tex|sty|cls)$/.test(name))
    .map(([, text]) => uncommented(text))
    .join("\n");
  const biblatex = BIBLATEX.exec(source);
  const names = biblatex
    ? [/(?:^|,)\s*(?:bib)?style\s*=\s*\{?([\w-]+)/.exec(biblatex[1] ?? "")?.[1] ?? "numeric"]
    : [
        ...new Set(
          [...source.matchAll(/\\bibliographystyle\{([^}]+)\}/g)].map((m) => (m[1] ?? "").trim()),
        ),
      ];
  const problems: string[] = [];
  if (names.length > 1)
    problems.push(
      t("Das Dokument legt mehrere Stile fest ({0}); nur einer kann gelten.", names.join(", ")),
    );
  const commands = new Set(
    Object.entries(files)
      .filter(([name]) => name.endsWith(".tex"))
      .flatMap(([, text]) => findCitations(text).map((use) => use.command)),
  );
  const only = (list: string[]) =>
    list.filter((name) => commands.has(name)).map((name) => `\\${name}`);
  const fromBiblatex = only([
    "parencite",
    "textcite",
    "autocite",
    "footcite",
    "smartcite",
    "cites",
    "parencites",
  ]);
  if (!biblatex && names.length && fromBiblatex.length)
    problems.push(
      t(
        "{0} gibt es nur mit dem Paket biblatex, das hier nicht geladen ist.",
        fromBiblatex.join(", "),
      ),
    );
  const parenthetical = only(["citep", "parencite", "autocite"]);
  if (commands.has("cite") && parenthetical.length)
    problems.push(
      t(
        "\\cite und {0} werden gemischt; Belege sehen dadurch je nach Stil unterschiedlich aus.",
        parenthetical.join(", "),
      ),
    );
  return {
    engine: biblatex ? "biblatex" : names.length ? "bibtex" : null,
    names,
    family: names.length === 1 ? familyOf(names[0] ?? "") : null,
    lowercasesTitles:
      !biblatex && names.length > 0 && !names.every((name) => familyOf(name) === "din"),
    problems,
  };
}

/** Style files of a current TeX Live, by whether the document uses natbib. */
const BST: Record<StyleId, { natbib: string; plain: string }> = {
  apa: { natbib: "apalike", plain: "apalike" },
  ieee: { natbib: "IEEEtranN", plain: "IEEEtran" },
  din: { natbib: "natdin", plain: "plaindin" },
};
const BIBLATEX_STYLE: Record<StyleId, string> = { apa: "apa", ieee: "ieee", din: "iso-authoryear" };

/** Changes the document to another citation style; null when it does not declare one yet. */
export function switchStyle(files: Files, style: StyleId): Files | null {
  const { engine } = documentStyle(files);
  if (!engine) return null;
  const options = (current: string | undefined, drop: RegExp, add: string[]) =>
    [
      // Commas inside {…} belong to one option.
      ...(current ?? "")
        .split(/,(?![^{]*\})/)
        .map((option) => option.trim())
        .filter((option) => option && !drop.test(option)),
      ...add,
    ].join(",");
  const natbib = Object.values(files).some((text) => NATBIB.test(uncommented(text)));
  const next = { ...files };
  for (const [name, text] of Object.entries(files)) {
    if (!/\.(tex|sty|cls)$/.test(name)) continue;
    next[name] = text
      .split("\n")
      .map((line) => {
        if (/^\s*%/.test(line)) return line;
        if (engine === "biblatex")
          return line.replace(
            BIBLATEX,
            (_, current: string | undefined) =>
              `\\usepackage[${options(current, /^(bib|cite)?style\s*=/, [`style=${BIBLATEX_STYLE[style]}`])}]{biblatex}`,
          );
        return line
          .replace(
            /\\bibliographystyle\{[^}]+\}/,
            `\\bibliographystyle{${natbib ? BST[style].natbib : BST[style].plain}}`,
          )
          .replace(NATBIB, (_, current: string | undefined, packages: string) => {
            const list = options(
              current,
              /^(numbers|super|authoryear|sort&compress)$/,
              style === "ieee" ? ["numbers"] : [],
            );
            return `\\usepackage${list ? `[${list}]` : ""}{${packages}}`;
          });
      })
      .join("\n");
  }
  return next;
}
