import { parseBib, type BibEntry } from "./bibliography";
import { citedKeys } from "./cite-guard";
import { findMainFile } from "./migrate";
import type { AiSource } from "./ai";
import { FREE_AI } from "./free-ai";

/** One stretch of a source file, cut at headings so it can be sent on its own. */
export type Section = { file: string; from: number; to: number; title: string; text: string };
export type ContextPart = { file: string; from: number; to: number; title: string; whole: boolean };
export type AiContext = {
  /** What the model gets, ready for the system prompt. */
  text: string;
  /** What is in there, for the visitor to see. */
  parts: ContextPart[];
  /** Sections the model only knows from the outline. */
  omitted: number;
  bibEntries: number;
};
export type ContextRequest = {
  active: string;
  /** Line of the cursor in the active file. */
  line?: number;
  question: string;
  /** Most characters of source text to send. */
  budget: number;
  /** Files that go in before everything else, or, with `only`, the only ones considered. */
  pinned?: string[];
  only?: boolean;
};

/**
 * Characters of context per provider. Free plans of Groq and Cerebras refuse long requests. Groq
 * counts question and answer against 8,000 tokens a minute, and 24,000 characters used up nearly all.
 */
export function contextBudget(provider: AiSource): number {
  if (provider === "studio") return FREE_AI.budget;
  if (provider === "groq") return 16_000;
  if (provider === "cerebras") return 24_000;
  if (provider === "gemini") return 160_000;
  return 60_000;
}

const INPUT = /\\(?:input|include|subfile)\s*\{([^}]+)\}/g;
const HEADING =
  /\\(part|chapter|section|subsection)\*?\s*(?:\[[^\]]*\])?\{((?:[^{}]|\{[^{}]*\})*)\}/;
const LEVEL: Record<string, number> = { part: 0, chapter: 1, section: 2, subsection: 3 };
const REFERENCE = /\\(?:ref|eqref|autoref|cref|Cref|pageref|nameref|vref)\*?\{([^}]+)\}/g;
/** Longest section kept in one piece; longer ones are cut between paragraphs. */
const MAX_SECTION = 9_000;

const uncommented = (text: string) => text.replace(/(^|[^\\])%.*$/gm, "$1");
const isTex = (name: string) => /\.tex$/i.test(name);

/** The .tex files in reading order: the main file, then what it pulls in, then loose files. */
export function readingOrder(files: Record<string, string>): { linked: string[]; loose: string[] } {
  const linked: string[] = [];
  const visit = (name: string) => {
    if (files[name] === undefined || linked.includes(name)) return;
    linked.push(name);
    for (const match of uncommented(files[name] ?? "").matchAll(INPUT)) {
      const path = (match[1] ?? "").trim().replace(/^\.\//, "");
      visit(isTex(path) ? path : `${path}.tex`);
    }
  };
  visit(findMainFile(files));
  return {
    linked,
    loose: Object.keys(files).filter((name) => isTex(name) && !linked.includes(name)),
  };
}

/** Cuts a file at its headings. The pieces put together are the file again, to the character. */
export function splitSections(file: string, source: string): Section[] {
  const lines = source.split("\n");
  const sections: Section[] = [];
  let start = 0;
  let title = "";
  let size = 0;
  const close = (end: number) => {
    if (end > start)
      sections.push({
        file,
        from: start + 1,
        to: end,
        title,
        text: lines.slice(start, end).join("\n"),
      });
    start = end;
    size = 0;
  };
  lines.forEach((line, index) => {
    const heading = HEADING.exec(line.replace(/(^|[^\\])%.*$/, "$1"));
    if (heading || /^\s*\\begin\{document\}/.test(line)) close(index);
    if (heading) title = (heading[2] ?? "").replace(/\\[a-zA-Z]+\s*|[{}]/g, "").trim();
    size += line.length + 1;
    if ((size > MAX_SECTION && !line.trim()) || size > 2 * MAX_SECTION) close(index + 1);
  });
  close(lines.length);
  return sections;
}

const words = (text: string): string[] => [
  ...new Set(
    text
      .toLowerCase()
      .replace(/\\[a-z]+/gi, " ")
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 3),
  ),
];
const names = (text: string, pattern: RegExp): string[] =>
  [...text.matchAll(pattern)].flatMap((m) => (m[1] ?? "").split(",").map((name) => name.trim()));

function outlineOf(sections: Section[], sent: Set<Section>): string {
  return sections
    .flatMap((section) =>
      section.text.split("\n").flatMap((line, index) => {
        const heading = HEADING.exec(line.replace(/(^|[^\\])%.*$/, "$1"));
        if (!heading) return [];
        return `${"  ".repeat(LEVEL[heading[1] ?? ""] ?? 0)}${heading[2]} (${section.file}:${section.from + index})${sent.has(section) ? "" : " [nicht im Kontext]"}`;
      }),
    )
    .join("\n")
    .slice(0, 6_000);
}

const bibLine = (entry: BibEntry) =>
  [
    entry.key,
    entry.fields["author"]?.split(/\s+and\s+/i)[0],
    entry.fields["year"],
    entry.fields["title"]?.slice(0, 90),
  ]
    .filter(Boolean)
    .join(" | ");

/**
 * Picks what the model has to read for a question. Short projects go out whole. Of long ones it
 * takes the section being written, what that section refers to, what the question is about and
 * the neighbours, until the budget is used; the outline always lists the rest.
 */
export function buildContext(files: Record<string, string>, request: ContextRequest): AiContext {
  const pinned = request.pinned ?? [];
  const allowed = (name: string) => !request.only || pinned.includes(name);
  const { linked, loose } = readingOrder(files);
  const main = linked[0] ?? "";
  const order = [...linked, ...loose].filter(allowed);
  const sections = order.flatMap((name) => splitSections(name, files[name] ?? ""));

  const at = sections.findIndex(
    (s) =>
      s.file === request.active && (request.line ?? 1) >= s.from && (request.line ?? 1) <= s.to,
  );
  const current = sections[at];
  const refs = new Set(current ? names(current.text, REFERENCE) : []);
  const ownLabels = new Set(current ? names(current.text, /\\label\{([^}]+)\}/g) : []);
  const asked = words(request.question);
  const question = request.question.toLowerCase();
  const score = (section: Section, index: number): number => {
    let points = 0;
    if (section === current) points += 100;
    if (pinned.includes(section.file)) points += 60;
    if (section.file === main && section.from === 1) points += 50; // packages and commands
    if (section.file === request.active) points += 12;
    if (at >= 0 && Math.abs(index - at) === 1) points += 10;
    if (question.includes((section.file.split("/").pop() ?? section.file).toLowerCase()))
      points += 40;
    if (section.title.length > 2 && question.includes(section.title.toLowerCase())) points += 45;
    for (const label of names(section.text, /\\label\{([^}]+)\}/g)) {
      if (refs.has(label)) points += 25;
      if (question.includes(label.toLowerCase())) points += 40;
    }
    if (section !== current && names(section.text, REFERENCE).some((r) => ownLabels.has(r)))
      points += 8;
    const text = section.text.toLowerCase();
    if (asked.length)
      points += (20 * asked.filter((word) => text.includes(word)).length) / asked.length;
    if (loose.includes(section.file)) points -= 15;
    return points;
  };

  const bib = Object.entries(files).filter(([name]) => /\.bib$/i.test(name) && allowed(name));
  const bibSize = bib.reduce((sum, [, text]) => sum + text.length, 0);
  const bibBudget = Math.min(bibSize, Math.floor(request.budget / 4));
  let left = request.budget - bibBudget;
  const chosen = new Set<Section>();
  for (const { section } of sections
    .map((section, index) => ({ section, points: score(section, index), index }))
    .sort((a, b) => b.points - a.points || a.index - b.index)) {
    if (section.text.length > left) continue;
    chosen.add(section);
    left -= section.text.length;
  }

  // Sections that follow each other in a file go out as one block.
  const parts: Array<ContextPart & { text: string }> = [];
  for (const section of sections) {
    if (!chosen.has(section)) continue;
    const last = parts.at(-1);
    if (last && last.file === section.file && last.to === section.from - 1) {
      last.to = section.to;
      last.text += `\n${section.text}`;
      if (section.title && !last.title) last.title = section.title;
    } else
      parts.push({
        file: section.file,
        from: section.from,
        to: section.to,
        title: section.title,
        text: section.text,
        whole: false,
      });
  }
  for (const part of parts)
    part.whole = part.from === 1 && part.to === (files[part.file] ?? "").split("\n").length;

  const cited = new Set(parts.flatMap((part) => citedKeys(part.text)));
  let bibText = "";
  let bibEntries = 0;
  for (const [name, source] of bib) {
    const entries = parseBib(source);
    bibEntries += entries.length;
    if (bibSize <= bibBudget) bibText += `--- ${name} ---\n${source}\n`;
    else {
      const sorted = [...entries].sort(
        (a, b) => Number(cited.has(b.key)) - Number(cited.has(a.key)),
      );
      let list = "";
      for (const entry of sorted) {
        const line = `${bibLine(entry)}\n`;
        if (list.length + line.length > (bibBudget * source.length) / bibSize) break;
        list += line;
      }
      bibText += `--- ${name} (Kurzliste: Schlüssel | Autor | Jahr | Titel) ---\n${list}`;
    }
  }

  const labels = order.flatMap((name) =>
    names(uncommented(files[name] ?? ""), /\\label\{([^}]+)\}/g).map(
      (label) => `${label} (${name})`,
    ),
  );
  const text = [
    `Hauptdatei: ${main}. Geöffnet: ${request.active}${request.line ? `, Cursor in Zeile ${request.line}` : ""}.`,
    `Gliederung:\n${outlineOf(sections, chosen) || "(keine Überschriften)"}`,
    labels.length ? `Vorhandene Labels: ${labels.join(", ").slice(0, 3_000)}` : "",
    ...parts.map(
      (part) =>
        `--- ${part.file}${part.whole ? "" : ` (Ausschnitt, Zeilen ${part.from}–${part.to})`} ---\n${part.text}`,
    ),
    bibText,
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    text,
    parts: parts.map(({ file, from, to, title, whole }) => ({ file, from, to, title, whole })),
    omitted: sections.length - chosen.size,
    bibEntries,
  };
}
