import { afterEach, describe, expect, it, vi } from "vitest";
import { safeImageName } from "../services/assets";
import { searchLiterature, toBibTex, type LiteratureResult } from "../services/citations";
import { addToBib, citeAt, citeCommand, textStart } from "../services/cite-insert";
import { compileProject } from "../services/compiler";
import { checkHandin } from "../services/handin-check";
import { blankProject } from "../services/starter";
import { TEMPLATES } from "../services/templates";

afterEach(() => vi.unstubAllGlobals());

const item: LiteratureResult = {
  title: "Sleep and memory",
  authors: "Susanne Diekelmann, Jan Born",
  year: "2010",
  journal: "Nature Reviews",
  doi: "10.1038/nrn2762",
};
const doc = (preamble: string, body = "Ein Satz.") =>
  `\\documentclass{article}\n${preamble}\n\\begin{document}\n\\maketitle\n${body}\n\\end{document}\n`;

describe("citing a found source", () => {
  it("cites in brackets, with a space, in the way of the document's packages", () => {
    const files = {
      "main.tex": doc("\\usepackage[style=authoryear]{biblatex}\\addbibresource{lit.bib}", "Ein Satz.\n\\printbibliography"),
      "lit.bib": "@book{x,title={X},year={1999}}\n",
    };
    const at = files["main.tex"].indexOf("Satz") + 4;
    const cited = citeAt(files, item, "main.tex", at);
    expect(cited.files["main.tex"]).toContain("Ein Satz~\\parencite{diekelmann2010}.");
    // The project's own .bib file is the one the document reads.
    expect(Object.keys(cited.files)).toEqual(["main.tex", "lit.bib"]);
    expect(cited.files["lit.bib"]).toContain("@article{diekelmann2010,");
    expect(compileProject(cited.files).diagnostics).toEqual([]);
    expect(citeCommand({ "a.tex": "\\usepackage{natbib}" })).toBe("citep");
    expect(citeCommand({ "a.tex": "% \\usepackage{natbib}" })).toBe("cite");
  });

  it("takes the entry the project already has", () => {
    const once = addToBib({ "main.tex": doc(""), "references.bib": "" }, item);
    const twice = addToBib(once.files, { ...item, doi: "10.1038/NRN2762" });
    expect(twice.key).toBe("diekelmann2010");
    expect(twice.files).toEqual(once.files);
  });

  it("has the list of sources printed, also when it was only a comment", () => {
    const plain = addToBib({ "main.tex": doc("\\usepackage{natbib}") }, item).files["main.tex"];
    expect(plain).toContain("\\bibliographystyle{plainnat}\n\\bibliography{references}\n\\end{document}");
    const files = {
      "main.tex": doc("", "Text.\n\n% Sobald du etwas zitierst, die Prozentzeichen entfernen:\n% \\bibliographystyle{plainnat}\n% \\bibliography{references}\n\nMehr"),
      "references.bib": "",
    };
    const text = citeAt(files, item, "main.tex", files["main.tex"].indexOf("Mehr") + 4).files["main.tex"] ?? "";
    expect(text).toContain("Text.\n\n\\bibliographystyle{plainnat}\n\\bibliography{references}\n\nMehr~\\cite{diekelmann2010}\n");
  });

  it("knows where the text of a file begins", () => {
    const text = doc("");
    expect(text.slice(textStart(text))).toMatch(/^Ein Satz/);
    expect(textStart("Nur ein Kapitel")).toBe(0);
  });
});

describe("searching Crossref", () => {
  const work = {
    title: ["The memory function of sleep"],
    author: [{ given: "Susanne", family: "Diekelmann" }, { name: "Group, Sleep" }],
    issued: { "date-parts": [[2010]] },
    "container-title": ["Nature Reviews Neuroscience"],
    volume: "11",
    issue: "2",
    page: "114-126",
    type: "journal-article",
    DOI: "10.1038/nrn2762",
  };
  it("looks a DOI up instead of searching for its words", async () => {
    const fetched = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ message: work }))));
    vi.stubGlobal("fetch", fetched);
    const [found] = await searchLiterature("https://doi.org/10.1038/nrn2762.");
    expect(fetched).toHaveBeenCalledWith("https://api.crossref.org/works/10.1038%2Fnrn2762");
    const { entry } = toBibTex(found!, "");
    for (const line of ["volume = {11}", "number = {2}", "pages = {114--126}", "{Susanne Diekelmann and Group Sleep}"])
      expect(entry).toContain(line);
  });

  it("leaves out records without author, and never names an author „Unbekannt“", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(new Response(JSON.stringify({ message: { items: [{ title: ["Masthead"] }, { ...work, type: "book" }] } }))),
    );
    expect((await searchLiterature("sleep")).map((found) => [found.title, found.type])).toEqual([[work.title[0], "book"]]);
    expect(toBibTex({ ...item, authors: "Unbekannt" }, "").entry).not.toContain("author");
  });
});

it("finds what is left of the term paper template and of an empty document", () => {
  const template = TEMPLATES.find((entry) => entry.id === "hausarbeit")?.files ?? {};
  const texts = (files: Record<string, string>) => checkHandin(files, "allgemein").map((entry) => entry.text).join("\n");
  expect(texts(template)).toContain("„Titel der Hausarbeit“");
  expect(texts(template)).toContain("Hier stehen noch 4 Hinweise aus der Vorlage");
  expect(texts(template)).toContain("Auf dem Titelblatt steht: Art der Arbeit, Matrikelnummer, Prüfer/in");
  expect(texts(blankProject("de"))).toContain("„Dein Name“");
  expect(texts(blankProject("de"))).toContain("Hinweis aus der Vorlage");
});

it("writes umlauts of file names out", () => {
  expect(safeImageName("Große Übersicht.PNG", {})).toBe("Grosse-Uebersicht.png");
});
