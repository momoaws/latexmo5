import { language, t } from "@/lib/i18n";
import { HEADING, inspectDocument, joined, lineAt, plainTitle } from "./document-check";
import { readingOrder } from "./ai-context";
import { schoolOf, SCHOOLS, type School, type TitleField } from "./handin-schools";
import type { ProposedDiff } from "./gemini";
import { expandMacros, noMacros, readMacros } from "./macros";
import { findMainFile } from "./migrate";
import type { PdfFacts } from "./pdf-facts";
import { TEMPLATES } from "./templates";
import { onlyCommands } from "./tex-refs";

// "Abgabe-Check": what an examination office would send back. Rules only, no AI, nothing leaves
// the browser. Rules of a school stand in `handin-schools.ts` with their source; the finished PDF
// is judged from the facts `pdf-facts.ts` reads.

type Files = Record<string, string>;

export type HandinArea = "titel" | "erklaerung" | "aufbau" | "text" | "pdf";
export const HANDIN_AREAS: Array<{ id: HandinArea; label: string }> = [
  { id: "titel", label: "Titelblatt" },
  { id: "erklaerung", label: "Erklärung und Hilfsmittel" },
  { id: "aufbau", label: "Aufbau und Form" },
  { id: "text", label: "Offene Stellen im Text" },
  { id: "pdf", label: "Fertiges PDF" },
];
export type HandinItem = {
  area: HandinArea;
  /** Must be put right, worth a look, or fine. */
  state: "fehlt" | "pruefen" | "ok";
  text: string;
  file?: string;
  line?: number;
  /** A change the app can make itself. */
  fix?: { label: string; diff: ProposedDiff };
};

type Part = { file: string; text: string; from: number };
type Place = { file: string; line: number };

const FIELDS: Record<TitleField, { label: string; pattern: RegExp }> = {
  art: {
    label: "Art der Arbeit",
    pattern:
      /(bachelor|master|diplom|magister|doktor|seminar|projekt|studien|haus|abschluss)[-\s]*(arbeit|thesis)|\bthesis\b|dissertation/i,
  },
  matrikel: {
    label: "Matrikelnummer",
    pattern: /matrikel|matr\.|matriculation|student (id|number)|registration number/i,
  },
  pruefung: {
    label: "Prüfer/in oder Gutachter/in",
    pattern: /prüfer|prüfende|gutacht|dozent|seminarleitung|referent|themensteller|examiner|reviewer/i,
  },
  betreuung: { label: "Betreuer/in", pattern: /betreu|supervis|advis[oe]r/i },
  datum: {
    label: "Datum der Abgabe",
    pattern:
      /\\today|abgabe|eingereicht|einreichung|submi(tted|ssion)|\d{1,2}\.\s?(\d{1,2}\.|\p{L}{3,9})\s?\d{4}|(januar|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember|january|february|march|may|june|july|october|december)\s+\d{4}|(?<!\d)20\d\d(?!\d)|JJJJ/iu,
  },
  studiengang: {
    label: "Studiengang",
    pattern: /studiengang|studienfach|\bim fach\b|degree program|course of study/i,
  },
  institut: { label: "Institut", pattern: /institut|lehrstuhl|department|\bchair\b/i },
  geburt: { label: "Geburtsdatum", pattern: /geboren|geburts|\bborn\b|date of birth/i },
  semester: { label: "Semester", pattern: /semester/i },
};

// The document --------------------------------------------------------------------------------

const lineIn = (part: Part, index: number) => part.from + lineAt(part.text, index) - 1;

function partsOf(files: Files): Part[] {
  const { linked } = readingOrder(files);
  return joined(
    files,
    linked.map((file) => ({ file, text: onlyCommands(files[file] ?? "") })),
  );
}

/** First match in reading order. */
function find(parts: Part[], pattern: RegExp): (Place & { index: number; at: number }) | null {
  for (const [index, part] of parts.entries()) {
    const at = part.text.search(pattern);
    if (at >= 0) return { index, at, file: part.file, line: lineIn(part, at) };
  }
  return null;
}

const COMMAND = /\\([a-zA-Z]+)\*?(?:\[[^\]]*\])?\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\}/g;
const NOT_TITLE =
  /^(?:usepackage|RequirePackage|documentclass|PassOptionsTo\w+|(?:re)?newcommand|providecommand|def|input|include|geometry|hypersetup|bibliography\w*|addbibresource|graphicspath|begin|end)$/;

type TitlePage = {
  text: string;
  place: Place;
  /** Read from \begin{titlepage}; otherwise the class decides what \maketitle prints. */
  exact: boolean;
};

function titlePage(parts: Part[]): TitlePage | null {
  const macros = noMacros();
  for (const part of parts) readMacros(part.text, macros);
  const own = parts.flatMap((part) =>
    [...part.text.matchAll(/\\begin\{titlepage\}([\s\S]*?)\\end\{titlepage\}/g)].map((match) => ({
      text: match[1] ?? "",
      place: { file: part.file, line: lineIn(part, match.index) },
    })),
  );
  // A title page kept in a file of its own is cut out of the environment by `joined`.
  const open = own.length ? null : find(parts, /\\begin\{titlepage\}/);
  if (open) {
    const rest = parts
      .slice(open.index)
      .map((part, index) => (index ? part.text : part.text.slice(open.at)))
      .join("\n");
    const end = rest.indexOf("\\end{titlepage}");
    if (end >= 0)
      own.push({ text: rest.slice(0, end), place: { file: open.file, line: open.line } });
  }
  const first = own[0];
  if (first)
    return {
      text: expandMacros(own.map((page) => page.text).join("\n"), macros).text,
      place: first.place,
      exact: true,
    };
  const made = find(parts, /\\maketitle(?![a-zA-Z])/);
  if (!made) return null;
  const before = parts
    .slice(0, made.index + 1)
    .map((part, index) => (index === made.index ? part.text.slice(0, made.at) : part.text))
    .join("\n");
  return {
    text: [...before.matchAll(COMMAND)]
      .filter((match) => !NOT_TITLE.test(match[1] ?? ""))
      .map((match) => `${match[1]} ${match[2]}`)
      .join("\n"),
    place: { file: made.file, line: made.line },
    exact: false,
  };
}

/** The school whose name stands on the title page; the general check otherwise. */
export function detectSchool(files: Files): string {
  const text = titlePage(partsOf(files))?.text ?? "";
  return (
    SCHOOLS.find((school) => school.detect.length && school.detect.every((name) => name.test(text)))
      ?.id ?? "allgemein"
  );
}

// Left over from a template --------------------------------------------------------------------

/** After an article the words belong to a sentence: "Der Titel der Arbeit lautet …". */
const NO_ARTICLE =
  "(?<!\\b(?:[Dd]er|[Dd]en|[Dd]em|[Dd]es|[Ii]m|[Zz]um|[Vv]om|[Dd]ieser|[Dd]iesem|[Mm]ein|[Tt]he)\\s)";
const PLACEHOLDERS = new RegExp(
  [
    "Vorname Nachname",
    `${NO_ARTICLE}\\b(?:Unter)?[Tt]itel der (?:Bachelor|Master|Haus|Seminar)?[Aa]rbeit\\b`,
    `${NO_ARTICLE}\\bTitel de(?:s Seminars|iner Arbeit)\\b`,
    "\\bStudiengang, Fachsemester\\b",
    "\\bE-Mail-Adresse · ",
    "\\{Dein Name\\}",
    "\\{Beschreibung der (?:Abbildung|Tabelle)\\}",
    `${NO_ARTICLE}\\bTitle of the Thesis\\b`,
    `${NO_ARTICLE}\\bName (?:des Instituts|der Abteilung|des Studiengangs|des Lehrstuhls|der Hochschule|des Werkzeugs)\\b`,
    "TT\\.MM\\.JJJJ",
    "(?<![.\\p{L}])JJJJ",
    "Straße und Hausnummer des Instituts",
    "\\baus Geburtsort\\b",
    "Fakultät · Institut oder Lehrstuhl",
    "(?<!\\d)0{6,8}(?!\\d)",
    "\\b[Ll]orem ipsum\\b",
    "\\\\(?:lipsum|blindtext|Blindtext|blinddocument|kant)\\b",
  ].join("|"),
  "gu",
);
/** How the templates tell the author what belongs somewhere. */
export const TEMPLATE_HINTS =
  /^(?:Beschreibe, warum das Thema|Formuliere die Forschungsfrage so|Gib einen kurzen Überblick über die folgenden|Kläre die zentralen Begriffe|Ordne die wichtigsten Arbeiten ein|Beschreibe Vorgehen, Daten und Auswertung|Stelle die Ergebnisse dar|Ordne die Ergebnisse ein|Beantworte die Forschungsfrage und zeige|Fasse (?:hier )?Fragestellung, Vorgehen|Ergänzendes Material|English version of the summary|Etwa 250 Wörter zu|Eine halbe bis ganze Seite:|Nenne alle Hilfsmittel und ihren Zweck|Trage ein, wo Ausgaben von KI|Hier beginnt dein Text|Führe zum Thema hin und nenne|Entwickle das Argument Schritt für Schritt und|Vergleiche Positionen und wäge sie gegeneinander|Fasse zusammen und beantworte die Fragestellung)/gm;

// Declaration ------------------------------------------------------------------------------------

const DECLARED =
  /(?:versicher|erklär|bestätig)[^.]{0,220}?(?:selbst(?:st)?ändig|eigenständig|ohne (?:unzulässige )?fremde hilfe)|(?:declare|certify|confirm|affirm)[^.]{0,220}?(?:my own|independently|on my own|unaided)/i;
const SIGNATURE =
  /unterschrift|signature|signed|\\includegraphics|\\rule|\\hrulefill|\\dotfill|_{5,}|\\underline/i;
const AI_WORDS =
  /\bKI\b|\bAI\b|künstliche\w* intelligenz|artificial intelligence|ChatGPT|Sprachmodell|language model/i;
const AIDS_TITLE =
  /hilfsmittel|\bKI\b|\bAI\b|künstliche intelligenz|artificial intelligence|\baids\b/i;

const templateSource = (school: School) => {
  const id = school.id === "allgemein" ? "bachelor" : `uni-${school.id}`;
  return Object.values(TEMPLATES.find((item) => item.id === id)?.files ?? {});
};

/** A section of the school's template, fitted to the document it goes into. */
function templateSection(
  school: School,
  title: RegExp,
  files: Files,
  page: TitlePage | null,
): string {
  const main = files[findMainFile(files)] ?? "";
  for (const source of templateSource(school))
    for (const match of source.matchAll(
      /\\chapter\*?\{([^{}]*)\}[\s\S]*?(?=\\chapter|\\end\{document\}|\\begin\{otherlanguage\}|\\tableofcontents|(?![\s\S]))/g,
    )) {
      if (!title.test(match[1] ?? "")) continue;
      let block = match[0].trim();
      const master = /master/i.test(FIELDS.art.pattern.exec(page?.text ?? "")?.[0] ?? "");
      if (master) block = block.replace(/Bachelorarbeit/g, "Masterarbeit");
      if (!/booktabs/.test(main)) block = block.replace(/\\(?:top|mid|bottom)rule/g, "\\hline");
      const chapters =
        /\\documentclass(?:\[[^\]]*\])?\{(?:scrreprt|scrbook|report|book|memoir)\}/.test(main) ||
        partsOf(files).some((part) => /\\chapter\b/.test(part.text));
      if (!chapters)
        block = `\\clearpage\n${block.replace(/\\section/g, "\\subsection").replace(/\\chapter/g, "\\section")}`;
      return block;
    }
  return "";
}

const count = (text: string, part: string) => text.split(part).length - 1;

/** Puts a section in front of a passage that stands only once in its file. */
function insertBefore(
  files: Files,
  file: string,
  anchor: string,
  block: string,
  label: string,
): HandinItem["fix"] {
  if (!block || !anchor || count(files[file] ?? "", anchor) !== 1) return undefined;
  return {
    label,
    diff: {
      file,
      title: label,
      original: anchor,
      replacement: `${block}\n\n${anchor}`,
      reason: "",
    },
  };
}

const END = "\\end{document}";

// The check --------------------------------------------------------------------------------------

/** Everything the sources tell. Files the document does not use are left out. */
export function checkHandin(files: Files, schoolId: string): HandinItem[] {
  const school = schoolOf(schoolId);
  const named = school.source !== "";
  const items: HandinItem[] = [];
  const add = (
    area: HandinArea,
    state: HandinItem["state"],
    text: string,
    place?: Place,
    fix?: HandinItem["fix"],
  ) =>
    items.push({
      area,
      state,
      text,
      ...(place ? { file: place.file, line: place.line } : {}),
      ...(fix ? { fix } : {}),
    });
  const main = findMainFile(files);
  if (!files[main]?.trim()) return items;
  const parts = partsOf(files);
  const page = titlePage(parts);
  const includesPdf = (name: RegExp) =>
    parts.some((part) =>
      [...part.text.matchAll(/\\includepdf(?:\[[^\]]*\])?\{([^}]+)\}/g)].some((match) =>
        name.test(match[1] ?? ""),
      ),
    );

  // Title page
  if (!page)
    if (includesPdf(/tit(el|le)|deck|cover/i))
      add(
        "titel",
        "pruefen",
        t(
          "Das Titelblatt ist eine eingefügte PDF-Datei. Bitte selbst ansehen, der Check liest sie nicht.",
        ),
      );
    else
      add(
        "titel",
        "fehlt",
        t("Kein Titelblatt gefunden, weder als titlepage noch mit \\maketitle."),
      );
  else {
    const has = (field: TitleField) => FIELDS[field].pattern.test(page.text);
    const label = (field: TitleField) => t(FIELDS[field].label);
    const names = (fields: TitleField[]) => fields.map(label).join(", ");
    const missing = school.title.needs.filter((field) => !has(field));
    const unusual = school.title.usual.filter((field) => !has(field));
    const banned = school.title.never.filter(has);
    if (missing.length)
      add(
        "titel",
        page.exact ? "fehlt" : "pruefen",
        page.exact
          ? t("Auf dem Titelblatt fehlt: {0}.", names(missing))
          : t(
              "Für das Titelblatt nicht gefunden: {0}. Was \\maketitle druckt, bestimmt die Dokumentklasse.",
              names(missing),
            ),
        page.place,
      );
    if (unusual.length)
      add(
        "titel",
        "pruefen",
        t("Auf den meisten Titelblättern steht auch: {0}.", names(unusual)),
        page.place,
      );
    if (banned.length)
      add("titel", "fehlt", t("Auf dem Titelblatt nicht erlaubt: {0}.", names(banned)), page.place);
    if (school.title.noLogo && page.exact && /\\includegraphics|\\includesvg/.test(page.text))
      add(
        "titel",
        "fehlt",
        t("Auf dem Titelblatt ist kein Logo erlaubt, auch nicht das der Universität."),
        page.place,
      );
    const found = [...school.title.needs, ...school.title.usual].filter(has);
    if (found.length)
      add("titel", "ok", t("Auf dem Titelblatt steht: {0}.", names(found)), page.place);
  }

  // Declaration and aids
  const headings = parts.flatMap((part, index) =>
    [...part.text.matchAll(HEADING)].map((match) => ({
      index,
      at: match.index,
      raw: match[0],
      title: plainTitle(match[3] ?? ""),
      file: part.file,
      line: lineIn(part, match.index),
    })),
  );
  const declared = find(parts, DECLARED);
  const contents = find(parts, /\\tableofcontents(?![a-zA-Z])/);
  let declaration: { text: string; heading: (typeof headings)[number] | undefined } | null = null;
  if (declared) {
    const own = headings.filter((item) => item.index === declared.index);
    const text = parts[declared.index]?.text ?? "";
    const heading = own.filter((item) => item.at <= declared.at).at(-1);
    const next = own.find((item) => item.at > declared.at);
    declaration = { text: text.slice(heading?.at ?? declared.at, next?.at), heading };
    add("erklaerung", "ok", t("Die Erklärung zur selbstständigen Arbeit ist da."), declared);
    if (!SIGNATURE.test(declaration.text))
      add(
        "erklaerung",
        "pruefen",
        t("Unter der Erklärung ist kein Platz für die Unterschrift zu erkennen."),
        declared,
      );
    const later = [
      ...headings,
      ...parts.flatMap((part, index) =>
        [...part.text.matchAll(/\\(?:bibliography|printbibliography)(?![a-zA-Z])/g)].map(
          (match) => ({
            index,
            at: match.index,
          }),
        ),
      ),
    ].some(
      (item) =>
        item.index > declared.index || (item.index === declared.index && item.at > declared.at),
    );
    if (school.declarationLast)
      if (later)
        add(
          "erklaerung",
          "fehlt",
          t("Die Erklärung muss ganz am Ende der Arbeit stehen."),
          declared,
        );
      else add("erklaerung", "ok", t("Die Erklärung steht am Ende der Arbeit."), declared);
  } else if (includesPdf(/erkl|versicher|eidesstatt|declar|affidavit/i))
    add("erklaerung", "ok", t("Die Erklärung ist als PDF eingefügt."));
  else
    add(
      "erklaerung",
      "fehlt",
      named && school.declaration
        ? t("Die vorgeschriebene Erklärung zur selbstständigen Arbeit fehlt.")
        : t(
            "Es gibt keine Erklärung zur selbstständigen Arbeit. Fast jede Prüfungsordnung verlangt sie.",
          ),
      undefined,
      insertBefore(
        files,
        main,
        END,
        templateSection(school, /erklärung|versicherung/i, files, page),
        t("Erklärung einfügen"),
      ),
    );

  const aids = headings.find((item) =>
    school.aids === "ki-anhang" ? AI_WORDS.test(item.title) : AIDS_TITLE.test(item.title),
  );
  if (aids) add("erklaerung", "ok", t("Der Abschnitt „{0}“ ist da.", aids.title), aids);
  else if (school.aids || !declaration || !AI_WORDS.test(declaration.text)) {
    const source = school.aids ? school : schoolOf("lmu");
    let block = templateSection(source, AIDS_TITLE, files, page);
    // An appendix is lettered only behind \appendix.
    if (
      school.aids === "ki-anhang" &&
      !parts.some((part) => /\\appendix(?![a-zA-Z])/.test(part.text))
    )
      block = block && `\\appendix\n${block}`;
    const heading = declaration?.heading;
    // In front of the declaration, unless that stands before the table of contents.
    const behind =
      heading &&
      (!contents ||
        heading.index > contents.index ||
        (heading.index === contents.index && heading.at > contents.at));
    add(
      "erklaerung",
      school.aids ? "fehlt" : "pruefen",
      school.aids === "ki-anhang"
        ? t(
            "Der vorgeschriebene Anhang zur Nutzung von KI fehlt. Er ist auch nötig, wenn du keine KI benutzt hast.",
          )
        : school.aids
          ? t("Die vorgeschriebene Angabe der Hilfsmittel samt KI-Werkzeugen fehlt.")
          : t(
              "Nirgends steht, ob KI-Werkzeuge benutzt wurden. Viele Hochschulen verlangen diese Angabe.",
            ),
      undefined,
      behind
        ? insertBefore(
            files,
            heading.file,
            heading.raw,
            block,
            t("Tabelle für Hilfsmittel einfügen"),
          )
        : insertBefore(files, main, END, block, t("Tabelle für Hilfsmittel einfügen")),
    );
  }

  // Structure and form
  if (contents) add("aufbau", "ok", t("Das Inhaltsverzeichnis ist da."), contents);
  else add("aufbau", "fehlt", t("Das Inhaltsverzeichnis fehlt (\\tableofcontents)."));
  const cites = find(parts, /\\(?:no)?[a-zA-Z]*cite[a-zA-Z]*\*?\s*[[{]/i);
  const list = find(
    parts,
    /\\(?:bibliography|printbibliography)(?![a-zA-Z])|\\begin\{thebibliography\}/,
  );
  if (list) add("aufbau", "ok", t("Das Literaturverzeichnis ist da."), list);
  else add("aufbau", "fehlt", t("Das Literaturverzeichnis fehlt."));
  if (!cites) add("aufbau", "pruefen", t("Im Text wird keine einzige Quelle zitiert."));
  const all = find(parts, /\\nocite\{\*\}/);
  if (all)
    add(
      "aufbau",
      "pruefen",
      t("\\nocite{*} setzt auch Quellen ins Verzeichnis, die im Text nie vorkommen."),
      all,
    );
  if (school.abstracts) {
    const german = headings.find((item) => /zusammenfassung|kurzfassung/i.test(item.title));
    const english = headings.find((item) => /^(abstract|summary)$/i.test(item.title));
    // With babel one environment serves both languages, so two of them count as well.
    const environments = parts.reduce(
      (sum, part) => sum + count(part.text, "\\begin{abstract}"),
      0,
    );
    if (environments >= 2 || (german && english) || (environments && (german || english)))
      add("aufbau", "ok", t("Die Zusammenfassung gibt es auf Deutsch und Englisch."));
    else
      add(
        "aufbau",
        "fehlt",
        t("Verlangt ist eine Zusammenfassung auf Deutsch und auf Englisch, je etwa 250 Wörter."),
      );
  }

  const cls = /\\documentclass\s*(?:\[([^\]]*)\])?\s*\{([^}]+)\}/.exec(parts[0]?.text ?? "");
  if (cls) {
    const place = { file: main, line: lineAt(parts[0]?.text ?? "", cls.index) };
    const options = (cls[1] ?? "")
      .split(",")
      .map((option) => option.trim())
      .filter(Boolean);
    const a4 = parts.some((part) =>
      /\\(?:geometry|usepackage\s*\[[^\]]*)\b[^\n]*a4paper|\\usepackage[^\n]*\{a4(?:wide)?\}/.test(
        part.text,
      ),
    );
    const replace = (label: string, wanted: string[]) => {
      const written = /\\documentclass\s*(?:\[[^\]]*\])?\s*\{[^}]+\}/.exec(
        (files[main] ?? "").slice(cls.index),
      )?.[0];
      return written && written === cls[0] && count(files[main] ?? "", written) === 1
        ? {
            label,
            diff: {
              file: main,
              title: label,
              original: written,
              replacement: `\\documentclass${wanted.length ? `[${wanted.join(",")}]` : ""}{${cls[2]}}`,
              reason: "",
            },
          }
        : undefined;
    };
    // The classes of KOMA-Script are set to A4 from the start, the old ones to US Letter.
    if (
      /^(?:article|report|book)$/.test(cls[2]?.trim() ?? "") &&
      !options.includes("a4paper") &&
      !a4
    )
      add(
        "aufbau",
        "fehlt",
        t("Die Seite ist auf amerikanisches Letter eingestellt statt auf DIN A4."),
        place,
        replace(t("Auf A4 umstellen"), [...options, "a4paper"]),
      );
    else add("aufbau", "ok", t("Das Papierformat ist nicht auf Letter eingestellt."), place);
    if (options.some((option) => /^draft(=true)?$/.test(option)))
      add(
        "aufbau",
        "fehlt",
        t("Das Dokument steht auf „draft“: Bilder fehlen im PDF, überlange Zeilen sind markiert."),
        place,
        replace(
          t("Entwurf ausschalten"),
          options.filter((option) => !/^draft(=true)?$/.test(option)),
        ),
      );
  }
  const leftovers: Array<[RegExp, string]> = [
    [/\\includeonly\s*\{/, t("\\includeonly lässt Kapitel weg.")],
    [
      /\\usepackage(?:\[[^\]]*\])?\{[^}]*\b(?:showframe|showkeys|showlabels|draftwatermark)\b/,
      t("Hier ist noch ein Hilfspaket für den Entwurf geladen, dessen Marken im PDF stehen."),
    ],
    [/\\linenumbers(?![a-zA-Z])/, t("Die Zeilennummern am Rand sind noch an.")],
    [/\\listoftodos(?![a-zA-Z])/, t("Die Liste offener Aufgaben wird noch gedruckt.")],
  ];
  for (const [pattern, text] of leftovers) {
    const place = find(parts, pattern);
    if (place) add("aufbau", "fehlt", text, place);
  }

  // Text
  const before = items.length;
  const byFile = new Map<string, { names: Set<string>; line: number }>();
  const hints = new Map<string, { number: number; line: number }>();
  for (const part of parts) {
    for (const match of part.text.matchAll(PLACEHOLDERS)) {
      const entry = byFile.get(part.file) ?? {
        names: new Set<string>(),
        line: lineIn(part, match.index),
      };
      entry.names.add(match[0]);
      byFile.set(part.file, entry);
    }
    for (const match of part.text.matchAll(TEMPLATE_HINTS)) {
      const entry = hints.get(part.file) ?? { number: 0, line: lineIn(part, match.index) };
      entry.number++;
      hints.set(part.file, entry);
    }
  }
  for (const [file, { names, line }] of byFile) {
    const shown = [...names]
      .slice(0, 5)
      .map((name) => `„${name.replace(/^\{|\}$| · $/g, "")}“`)
      .join(", ");
    add(
      "text",
      "fehlt",
      t("Hier stehen noch Platzhalter: {0}{1}.", shown, names.size > 5 ? t(" und weitere") : ""),
      { file, line },
    );
  }
  for (const [file, { number, line }] of hints)
    add(
      "text",
      "fehlt",
      number === 1
        ? t("Hier steht noch ein Hinweis aus der Vorlage statt deines Textes.")
        : t("Hier stehen noch {0} Hinweise aus der Vorlage statt deines Textes.", number),
      { file, line },
    );
  for (const item of inspectDocument(files))
    if (item.level === "fehler" || item.area === "text") add("text", "fehlt", item.text, item);
  if (items.length === before)
    add(
      "text",
      "ok",
      t("Keine Platzhalter, offenen Aufgaben, kaputten Verweise oder fehlenden Dateien."),
    );
  const quotes = parts.flatMap((part) =>
    [...part.text.matchAll(QUOTED)].flatMap((match) =>
      /\d/.test(match[2] ?? "") ? [] : [{ file: part.file, line: lineIn(part, match.index) }],
    ),
  );
  for (const place of quotes)
    add(
      "text",
      school.quotePages ? "fehlt" : "pruefen",
      t("Das wörtliche Zitat hat keine Seitenzahl im Beleg."),
      place,
    );
  return items;
}

/** A literal quotation of some length with its citation right behind it. */
const QUOTED = new RegExp(
  "(?:\\\\enquote\\{[^{}]{25,}\\}|„[^“”„]{25,}[“”]|``[^`']{25,}''|\"`[^\"`]{25,}\"')[\\s~]*" +
    "(\\\\[a-zA-Z]*cite[a-zA-Z]*\\*?)((?:\\[[^\\]]*\\])*)\\{",
  "g",
);

// The finished PDF -----------------------------------------------------------------------------

/** Pages of the main text the examination rules allow; 0 stands for no limit. */
export type PageLimits = { min: number; max: number };

const MM = 25.4 / 72;
const A4 = [210, 297];
const isA4 = (width: number, height: number) => {
  const [short, long] = [width, height].sort((a, b) => a - b);
  return (
    Math.abs((short ?? 0) * MM - (A4[0] ?? 0)) < 1.5 &&
    Math.abs((long ?? 0) * MM - (A4[1] ?? 0)) < 1.5
  );
};

/** What the finished PDF tells. `errors` are those LaTeX reported for it. */
export function judgePdf(
  facts: PdfFacts,
  limits: PageLimits,
  run: { errors: number; draft: boolean; lines?: boolean },
): HandinItem[] {
  const items: HandinItem[] = [];
  const add = (state: HandinItem["state"], text: string) =>
    items.push({ area: "pdf", state, text });
  if (run.draft) add("fehlt", t("Dieses PDF ist im Entwurfsmodus gesetzt, ohne Bilder."));
  if (run.lines)
    add("fehlt", t("Dieses PDF trägt Zeilennummern. Schalte sie über dem PDF aus."));
  if (run.errors)
    add(
      "fehlt",
      run.errors === 1
        ? t("LaTeX hat beim Setzen einen Fehler gemeldet. Er steht über dem PDF.")
        : t("LaTeX hat beim Setzen {0} Fehler gemeldet. Sie stehen über dem PDF.", run.errors),
    );
  else add("ok", t("LaTeX hat das PDF ohne Fehler gesetzt."));

  const odd = facts.sizes.filter((size) => !isA4(size.width, size.height));
  for (const size of odd)
    add(
      "fehlt",
      t(
        "Seite {0} misst {1} × {2} mm statt DIN A4.",
        size.page,
        Math.round(size.width * MM),
        Math.round(size.height * MM),
      ),
    );
  if (!odd.length) add("ok", t("Alle Seiten haben DIN A4."));

  if (facts.missingFonts.length)
    add(
      "fehlt",
      t(
        "Auf Seite {0} ist eine Schrift nicht eingebettet. Meist stammt sie aus einer eingefügten PDF-Abbildung.",
        facts.missingFonts.slice(0, 6).join(", "),
      ),
    );
  else add("ok", t("Alle Schriften sind eingebettet."));

  if (facts.unresolved.length)
    add(
      "fehlt",
      t(
        "Auf Seite {0} steht „??“ oder „[?]“, also ein Verweis ohne Ziel.",
        facts.unresolved.slice(0, 6).join(", "),
      ),
    );

  const megabytes = facts.bytes / 1_000_000;
  const size = megabytes.toLocaleString(language(), { maximumFractionDigits: 1 });
  // Wuppertal takes 50 MB, Duisburg-Essen 64 MB (both read on 25 December 2026).
  if (megabytes > 50)
    add("pruefen", t("Das PDF hat {0} MB. Manche Hochschulen nehmen höchstens 50 MB an.", size));
  else add("ok", t("Das PDF hat {0} MB.", megabytes < 0.1 ? t("weniger als 0,1") : size));

  const { min, max } = limits;
  const body = facts.body;
  if (!body)
    add(
      min || max ? "pruefen" : "ok",
      min || max
        ? t(
            "Das PDF hat {0} Seiten. Wo der Haupttext anfängt und endet, war nicht zu erkennen, weil dem PDF Lesezeichen fehlen (Paket hyperref).",
            facts.pages,
          )
        : t("Das PDF hat {0} Seiten.", facts.pages),
    );
  else {
    const pages = body.to - body.from + 1;
    const range = t(
      "Der Haupttext hat {0} Seiten (Seite {1} bis {2} im PDF, insgesamt {3}).",
      pages,
      body.from,
      body.to,
      facts.pages,
    );
    if (min && pages < min) add("fehlt", `${range} ${t("Verlangt sind mindestens {0}.", min)}`);
    else if (max && pages > max) add("fehlt", `${range} ${t("Erlaubt sind höchstens {0}.", max)}`);
    else add("ok", range);
  }
  return items;
}

// What the author chose --------------------------------------------------------------------------

export type HandinSettings = {
  /** Empty until the author picks one; the title page decides then. */
  school: string;
  min: number;
  max: number;
  /** Points of the author's own list that are ticked, as "school|text". */
  done: string[];
};
const SETTINGS_KEY = "latex-studio-handin";
const EMPTY: HandinSettings = { school: "", min: 0, max: 0, done: [] };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const pages = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) && value > 0 && value < 10_000 ? value : 0;

function readAll(): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}");
    return isRecord(value) ? value : {};
  } catch {
    return {};
  }
}

export function loadHandin(project: string): HandinSettings {
  const saved = readAll()[project];
  if (!isRecord(saved)) return EMPTY;
  return {
    school: SCHOOLS.some((school) => school.id === saved["school"]) ? String(saved["school"]) : "",
    min: pages(saved["min"]),
    max: pages(saved["max"]),
    done: Array.isArray(saved["done"])
      ? saved["done"].filter((item): item is string => typeof item === "string")
      : [],
  };
}

export function saveHandin(project: string, settings: HandinSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...readAll(), [project]: settings }));
  } catch {
    /* Without storage the choice lasts as long as the page. */
  }
}
