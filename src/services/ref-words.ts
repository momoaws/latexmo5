/** What \autoref and \cref put in front of a number, in the words of hyperref and cleveref. */
export type RefKind =
  | "part"
  | "chapter"
  | "section"
  | "subsection"
  | "subsubsection"
  | "appendix"
  | "figure"
  | "table"
  | "algorithm"
  | "equation"
  | "theorem";

type Words = Record<RefKind, string>;
const AUTO: { german: Words; english: Words } = {
  german: {
    part: "Teil",
    chapter: "Kapitel",
    section: "Abschnitt",
    subsection: "Unterabschnitt",
    subsubsection: "Unterunterabschnitt",
    appendix: "Anhang",
    figure: "Abbildung",
    table: "Tabelle",
    algorithm: "Algorithmus",
    equation: "Gleichung",
    theorem: "",
  },
  english: {
    part: "Part",
    chapter: "chapter",
    section: "section",
    subsection: "subsection",
    subsubsection: "subsubsection",
    appendix: "Appendix",
    figure: "Figure",
    table: "Table",
    algorithm: "Algorithm",
    equation: "Equation",
    theorem: "",
  },
};

/** One and several, as cleveref writes them. */
const CLEVER: { german: Record<RefKind, [string, string]>; english: Record<RefKind, [string, string]> } = {
  german: {
    part: ["Teil", "Teile"],
    chapter: ["Kapitel", "Kapitel"],
    section: ["Abschnitt", "Abschnitte"],
    subsection: ["Abschnitt", "Abschnitte"],
    subsubsection: ["Abschnitt", "Abschnitte"],
    appendix: ["Anhang", "Anhänge"],
    figure: ["Abbildung", "Abbildungen"],
    table: ["Tabelle", "Tabellen"],
    algorithm: ["Algorithmus", "Algorithmen"],
    equation: ["Gleichung", "Gleichungen"],
    theorem: ["", ""],
  },
  english: {
    part: ["part", "parts"],
    chapter: ["chapter", "chapters"],
    section: ["section", "sections"],
    subsection: ["section", "sections"],
    subsubsection: ["section", "sections"],
    appendix: ["appendix", "appendices"],
    figure: ["fig.", "figs."],
    table: ["table", "tables"],
    algorithm: ["algorithm", "algorithms"],
    equation: ["eq.", "eqs."],
    theorem: ["", ""],
  },
};
const LONG: Record<string, string> = {
  "fig.": "Figure",
  "figs.": "Figures",
  "eq.": "Equation",
  "eqs.": "Equations",
};

export const autoWord = (kind: RefKind, english: boolean): string =>
  AUTO[english ? "english" : "german"][kind];

/** `long` is what the package option noabbrev asks for, `capital` what \Cref does. */
export function cleverWord(
  kind: RefKind,
  style: { english: boolean; capital: boolean; long: boolean; several: boolean },
): string {
  const word = CLEVER[style.english ? "english" : "german"][kind][style.several ? 1 : 0];
  const full = LONG[word];
  if (style.capital) return full ?? word.replace(/^./, (letter) => letter.toUpperCase());
  return style.long && full ? full.toLowerCase() : word;
}

/** cleveref speaks German only when the class or the package itself is told so, not through babel. */
export function cleverStyle(source: string): { english: boolean; capital: boolean; long: boolean } {
  const options = [
    ...source.matchAll(/\\(?:documentclass|usepackage)\s*\[([^\]]*)\]\s*\{([^}]*)\}/g),
  ]
    .filter((match) => /\\documentclass/.test(match[0]) || /\bcleveref\b/.test(match[2] ?? ""))
    .map((match) => match[1] ?? "")
    .join(",");
  return {
    english: !/\b(n?german|naustrian|nswissgerman)\b/.test(options),
    capital: /\bcapitali[sz]e\b/i.test(options),
    long: /\bnoabbrev\b/.test(options),
  };
}
