import { beforeEach, describe, expect, it } from "vitest";
import { en } from "../lib/i18n-en";
import { applyDiff } from "../services/gemini";
import {
  HANDIN_AREAS,
  checkHandin,
  detectSchool,
  judgePdf,
  loadHandin,
  saveHandin,
  type HandinItem,
} from "../services/handin-check";
import { SCHOOLS } from "../services/handin-schools";
import { bodyOf, type PdfFacts } from "../services/pdf-facts";
import { TEMPLATES } from "../services/templates";

type Files = Record<string, string>;
const template = (id: string): Files => ({ ...TEMPLATES.find((item) => item.id === id)?.files });
const wrong = (items: HandinItem[]) =>
  items.filter((item) => item.state === "fehlt").map((item) => item.text);
const unsure = (items: HandinItem[]) =>
  items.filter((item) => item.state === "pruefen").map((item) => item.text);
const has = (texts: string[], part: string) => texts.some((text) => text.includes(part));

const BIB = "@book{k, title={T}, author={A}, year={2020}}";
const thesis = (
  change: { title?: string; end?: string; body?: string; cls?: string } = {},
): Files => ({
  "references.bib": BIB,
  "main.tex": String.raw`\documentclass${change.cls ?? "[a4paper]{report}"}
\begin{document}
\begin{titlepage}
${change.title ?? String.raw`Universität Musterstadt\\Bachelorarbeit\\Ada Beispiel, Matrikelnummer 4711\\Gutachten: Prof. B\\Studiengang Physik\\Abgabe: 3. Mai 2026`}
\end{titlepage}
\tableofcontents
\chapter{Einleitung}
${change.body ?? "Der Titel der Arbeit ist kurz \\cite{k}."}
\bibliography{references}
${
  change.end ??
  String.raw`\chapter*{Erklärung}
Ich versichere, dass ich die Arbeit selbstständig verfasst habe, auch ohne KI.

Ort, Datum \hfill Unterschrift`
}
\end{document}`,
});

describe("hand-in check of the sources", () => {
  it("has nothing to say about a complete thesis", () => {
    const items = checkHandin(thesis(), "allgemein");
    expect(items.filter((item) => item.state !== "ok")).toEqual([]);
    expect(items.length).toBeGreaterThan(5);
  });

  it("finds a missing title page, declaration, contents and bibliography", () => {
    const found = wrong(
      checkHandin(
        { "main.tex": "\\documentclass{article}\n\\begin{document}\nText\n\\end{document}" },
        "allgemein",
      ),
    );
    for (const part of [
      "Titelblatt",
      "Erklärung",
      "Inhaltsverzeichnis",
      "Literaturverzeichnis",
      "Letter",
    ])
      expect(has(found, part), part).toBe(true);
  });

  it("applies what each school publishes about its title page", () => {
    const files = thesis({
      title: String.raw`\includegraphics{logo}Bachelorarbeit, Matrikelnummer 1, geboren am 1.2.2000`,
    });
    expect(wrong(checkHandin(files, "tum"))).toEqual(
      expect.arrayContaining([
        "Auf dem Titelblatt fehlt: Prüfer/in oder Gutachter/in, Betreuer/in.",
        "Auf dem Titelblatt nicht erlaubt: Matrikelnummer, Geburtsdatum.",
      ]),
    );
    expect(has(wrong(checkHandin(files, "heidelberg")), "kein Logo")).toBe(true);
    expect(has(wrong(checkHandin(files, "allgemein")), "kein Logo")).toBe(false);
  });

  it("reads title pages in files of their own, with own commands, and from \\maketitle", () => {
    const files = thesis();
    const main = files["main.tex"] ?? "";
    const page = /\\begin\{titlepage\}[\s\S]*?\\end\{titlepage\}/.exec(main)?.[0] ?? "";
    const own = {
      ...files,
      "titel.tex": page.replace("Matrikelnummer", "\\nummer"),
      "main.tex": main
        .replace(page, "\\input{titel}")
        .replace("\\begin{document}", "\\newcommand{\\nummer}{Matrikelnummer}\n\\begin{document}"),
    };
    expect(unsure(checkHandin(own, "allgemein"))).toEqual([]);
    const made = {
      ...files,
      "main.tex": main
        .replace(page, "\\maketitle")
        .replace("\\begin{document}", "\\title{X}\\author{A}\n\\begin{document}"),
    };
    const items = checkHandin(made, "allgemein").filter((item) => item.area === "titel");
    expect(items.every((item) => item.state !== "fehlt")).toBe(true);
    expect(has(unsure(items), "Art der Arbeit")).toBe(true);
  });

  it("wants the declaration last and the AI appendix in Stuttgart", () => {
    const files = thesis();
    expect(has(wrong(checkHandin(files, "stuttgart")), "Anhang zur Nutzung von KI")).toBe(true);
    const front = {
      ...files,
      "main.tex": (files["main.tex"] ?? "").replace(
        "\\tableofcontents",
        "\\chapter*{Erklärung}\nIch versichere, dass ich alles selbständig verfasst habe. Unterschrift\n\\tableofcontents",
      ),
    };
    expect(has(wrong(checkHandin(front, "stuttgart")), "ganz am Ende")).toBe(true);
    expect(has(wrong(checkHandin(front, "allgemein")), "ganz am Ende")).toBe(false);
  });

  it("does not take a chapter that explains something for the declaration", () => {
    const files = thesis({
      end: "",
      body: "\\chapter{Erklärung der Methode}\nWir erklären das Verfahren \\cite{k}.",
    });
    expect(has(wrong(checkHandin(files, "allgemein")), "keine Erklärung")).toBe(true);
  });

  it("notices leftovers of the draft with their line, but not in comments", () => {
    const items = checkHandin(
      thesis({
        cls: "[draft]{report}",
        body: "% TT.MM.JJJJ\nVorname Nachname \\todo{x} \\cite{k}\n\\includeonly{a}\nBeschreibe, warum das Thema neu ist.",
      }),
      "allgemein",
    );
    const found = wrong(items);
    for (const part of ["Letter", "draft", "includeonly", "„Vorname Nachname“.", "\\todo"])
      expect(has(found, part), part).toBe(true);
    expect(items.find((item) => item.text.includes("Platzhalter"))?.line).toBe(9);
  });

  it("asks for the page of a literal quotation", () => {
    const quote = "„Dies ist ein wörtlich übernommener Satz aus dem Buch.“";
    const text = (body: string, school = "allgemein") => checkHandin(thesis({ body }), school);
    expect(has(unsure(text(`${quote} \\cite{k}`)), "Seitenzahl")).toBe(true);
    expect(has(wrong(text(`${quote} \\cite{k}`, "lmu")), "Seitenzahl")).toBe(true);
    expect(has(unsure(text(`${quote} \\cite[S.~5]{k}`)), "Seitenzahl")).toBe(false);
    expect(has(unsure(text("Der Begriff „Arbeit“ \\cite{k}")), "Seitenzahl")).toBe(false);
  });
});

describe("corrections of the hand-in check", () => {
  it.each(SCHOOLS.map((school) => school.id))("repairs what it offers to repair: %s", (id) => {
    let files = thesis({ end: "", cls: "[draft]{report}", body: "Text \\cite{k}." });
    const kinds = new Set<string>();
    for (let round = 0; round < 6; round++) {
      const fix = checkHandin(files, id).find((item) => item.fix && item.state !== "ok")?.fix;
      if (!fix) break;
      kinds.add(fix.label);
      files = applyDiff(files, fix.diff);
    }
    expect(checkHandin(files, id).filter((item) => item.fix)).toEqual([]);
    expect(kinds).toContain("Erklärung einfügen");
    const items = checkHandin(files, id);
    expect(wrong(items.filter((item) => item.area === "erklaerung"))).toEqual([]);
    expect(files["main.tex"]).toContain("\\documentclass[a4paper]{report}");
    expect(files["main.tex"]).not.toContain("\\toprule");
  });

  it("uses sections where the class has no chapters", () => {
    const files = thesis({ end: "", cls: "[a4paper]{article}" });
    files["main.tex"] = (files["main.tex"] ?? "").replace("\\chapter", "\\section");
    const fix = checkHandin(files, "rwth").find((item) => item.fix)?.fix;
    expect(fix?.diff.replacement).toContain("\\section*{Eidesstattliche Versicherung}");
    expect(fix?.diff.replacement).toContain("\\subsection*{Belehrung}");
    expect(fix?.diff.replacement).not.toContain("\\chapter");
  });
});

describe("schools", () => {
  it("recognises every school by its own template, and finds only what is still to fill in", () => {
    for (const school of SCHOOLS.filter((item) => item.source)) {
      const files = template(`uni-${school.id}`);
      expect(detectSchool(files), school.id).toBe(school.id);
      const open = checkHandin(files, school.id).filter((item) => item.state === "fehlt");
      expect(
        open.filter((item) => item.area !== "text"),
        school.id,
      ).toEqual([]);
      expect(has(wrong(open), "Platzhalter"), school.id).toBe(true);
      // Four chapters with hints and the main file.
      expect(open.filter((item) => item.text.includes("Vorlage")).length).toBeGreaterThanOrEqual(5);
    }
    expect(detectSchool(template("bachelor"))).toBe("allgemein");
  });

  it("names a source and the day it was read, and speaks English", () => {
    for (const school of SCHOOLS.slice(1)) {
      expect(school.source).toMatch(/^https:\/\//);
      expect(school.checked).toMatch(/^\d\d\.\d\d\.\d{4}$/);
    }
    const shown = [
      ...SCHOOLS.flatMap((school) => [school.name, ...school.own]),
      ...HANDIN_AREAS.map((area) => area.label),
    ];
    expect(shown.filter((text) => !(text in en))).toEqual([]);
  });
});

describe("hand-in check of the finished PDF", () => {
  const facts: PdfFacts = {
    pages: 60,
    bytes: 1_200_000,
    sizes: [{ page: 1, width: 595.28, height: 841.89 }],
    missingFonts: [],
    unresolved: [],
    body: { from: 7, to: 50 },
  };
  const none = { min: 0, max: 0 };
  const run = { errors: 0, draft: false };

  it("accepts a clean file, also with a landscape page", () => {
    const sizes = [...facts.sizes, { page: 9, width: 841.89, height: 595.28 }];
    expect(judgePdf({ ...facts, sizes }, none, run).every((item) => item.state === "ok")).toBe(
      true,
    );
  });

  it("names wrong paper, fonts, references, errors and size", () => {
    const items = judgePdf(
      {
        ...facts,
        bytes: 60_000_000,
        sizes: [{ page: 3, width: 612, height: 792 }],
        missingFonts: [12],
        unresolved: [4, 8],
      },
      none,
      { errors: 2, draft: true },
    );
    const found = wrong(items);
    for (const part of [
      "Seite 3 misst 216 × 279 mm",
      "Seite 12 ist eine Schrift",
      "Seite 4, 8",
      "2 Fehler",
      "Entwurf",
    ])
      expect(has(found, part), part).toBe(true);
    expect(has(unsure(items), "60 MB")).toBe(true);
  });

  it("compares the main text with the pages asked for", () => {
    expect(has(wrong(judgePdf(facts, { min: 0, max: 40 }, run)), "höchstens 40")).toBe(true);
    expect(has(wrong(judgePdf(facts, none, { ...run, lines: true })), "Zeilennummern")).toBe(true);
    expect(has(wrong(judgePdf(facts, { min: 45, max: 0 }, run)), "mindestens 45")).toBe(true);
    expect(wrong(judgePdf(facts, { min: 40, max: 44 }, run))).toEqual([]);
    expect(
      has(unsure(judgePdf({ ...facts, body: null }, { min: 1, max: 0 }, run)), "hyperref"),
    ).toBe(true);
  });

  it("finds the main text between the bookmarks", () => {
    const mark = (title: string, page: number, low = false) => ({ title, page, low });
    expect(
      bodyOf(
        [
          mark("Inhaltsverzeichnis", 3),
          mark("Einleitung", 5),
          mark("Inhaltsanalyse", 20),
          mark("Literaturverzeichnis", 41),
          mark("Anhang", 45),
        ],
        50,
      ),
    ).toEqual({ from: 5, to: 40 });
    expect(bodyOf([mark("1 Intro", 1, true), mark("References", 9, true)], 10)).toEqual({
      from: 1,
      to: 9,
    });
    expect(bodyOf([mark("Einleitung", 2), mark("Fazit", 8)], 9)).toEqual({ from: 2, to: 9 });
    expect(bodyOf([], 9)).toBeNull();
  });
});

describe("what the author chose", () => {
  beforeEach(() => localStorage.clear());
  it("is kept per project and survives damaged storage", () => {
    saveHandin("a", { school: "tum", min: 30, max: 60, done: ["x"] });
    expect(loadHandin("a")).toEqual({ school: "tum", min: 30, max: 60, done: ["x"] });
    expect(loadHandin("b").school).toBe("");
    localStorage.setItem("latex-studio-handin", '{"a":{"school":"weg","min":-3,"done":7}}');
    expect(loadHandin("a")).toEqual({ school: "", min: 0, max: 0, done: [] });
    localStorage.setItem("latex-studio-handin", "{");
    expect(loadHandin("a").min).toBe(0);
  });
});
