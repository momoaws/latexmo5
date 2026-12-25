import { describe, expect, it } from "vitest";
import { buildPdfRequest } from "../services/pdf";
import { parseBib } from "../services/bibliography";
import {
  citedPage,
  entryOf,
  fileField,
  joinPieces,
  linkSource,
  linkedFiles,
  loosePdfs,
  moveSource,
  passageContext,
  pickPassages,
  searchSources,
  sourcePdfs,
  type SourceText,
} from "../services/source-pdfs";

const PDF = "data:application/pdf;base64,JVBERg==";
const files = {
  "main.tex": "\\documentclass{article}\\begin{document}\\includegraphics{quellen/plot}\\includegraphics{bild}\\end{document}",
  "quellen/lang.pdf": PDF,
  "quellen/plot.pdf": PDF,
  "bild.pdf": PDF,
  "paper.pdf": PDF,
};
const page = (number: number, text: string, label = "") => ({ page: number, text, label });
const entry = parseBib(
  "@article{lang2020, author={Lang, Eva}, title={Sleep and Learning in Old Age}, pages={120--131}, doi={10.1234/sleep.5}}",
)[0]!;

describe("source PDFs", () => {
  it("tells papers from figures", () => {
    expect(sourcePdfs(files)).toEqual(["quellen/lang.pdf"]);
    expect(loosePdfs(files)).toEqual(["paper.pdf"]);
  });

  it("does not send papers to the LaTeX service", () => {
    const sent = buildPdfRequest(files).resources.flatMap((item) => ("path" in item ? [item.path] : []));
    expect(sent.sort()).toEqual(["bild.pdf", "paper.pdf", "quellen/plot.pdf"]);
  });

  it("joins lines and words split at a line end", () => {
    expect(
      joinPieces([{ str: "Die Unter-", hasEOL: true }, { str: "suchung zeigt", hasEOL: true }, { str: "viel." }]),
    ).toBe("Die Untersuchung zeigt viel.");
  });

  it("finds the entry by note, DOI or title", () => {
    const other = parseBib("@book{b, title={X}}")[0]!;
    expect(entryOf("a.pdf", [page(1, "doi: 10.1234/SLEEP.5. Text")], [other, entry])?.key).toBe("lang2020");
    expect(entryOf("a.pdf", [page(1, "SLEEP AND LEARNING IN OLD AGE Eva Lang")], [other, entry])?.key).toBe("lang2020");
    expect(entryOf("a.pdf", [page(1, "Etwas anderes")], [other, entry])).toBeUndefined();
    const noted = { ...other, fields: { ...other.fields, file: fileField("quellen/a.pdf") } };
    expect(linkedFiles(noted)).toEqual(["quellen/a.pdf"]);
    expect(entryOf("quellen/a.pdf", [page(1, "10.1234/sleep.5")], [entry, noted])?.key).toBe("b");
  });

  it("cites the printed page only when it is printed", () => {
    expect(citedPage(page(3, "Lang 122 Text"), entry)).toBe("122");
    expect(citedPage(page(3, "Text ohne Zahl"), entry)).toBe("3");
    expect(citedPage(page(3, "Text", "xii"), entry)).toBe("xii");
  });

  const sources: SourceText[] = [
    {
      name: "quellen/lang.pdf",
      entry,
      pages: [
        page(1, "Abstract. We study memory."),
        page(2, "The methods section describes 40 participants. 121"),
        page(3, "Sleep deprivation reduces memory consolidation in older adults."),
      ],
    },
    { name: "quellen/vulkan.pdf", pages: [page(1, "Volcanoes on Iceland erupt often.")] },
  ];

  it("ranks passages and knows their page", () => {
    const [best] = searchSources(sources, "sleep memory adults");
    expect(best).toMatchObject({ page: 3, key: "lang2020", words: 3 });
    expect(searchSources(sources, "Methoden")[0]?.page).toBe(2);
  });

  it("sends only passages that fit the question", () => {
    expect(pickPassages(sources, "Mach die Überschrift größer", 5000)).toEqual([]);
    expect(pickPassages(sources, "How does sleep deprivation act on memory?", 5000)[0]?.page).toBe(3);
    expect(pickPassages(sources, "Fasse meine Quellen zusammen", 5000).map((item) => item.page)).toEqual([1, 1]);
    expect(pickPassages(sources, "Was sagt lang2020?", 5000).every((item) => item.key === "lang2020")).toBe(true);
    expect(pickPassages(sources, "sleep memory", 20)).toEqual([]);
    const text = passageContext(pickPassages(sources, "Was steht in vulkan.pdf?", 5000));
    expect(text).toContain("noch ohne Eintrag");
    expect(passageContext([])).toBe("");
  });
});

describe("linking a PDF to an entry", () => {
  const files = {
    "refs.bib":
      "@article{a,\n  title = {One},\n  file = {:quellen/x.pdf:PDF;:other.pdf:PDF}\n}\n\n@article{b,\n  title = {Two}\n}\n",
  };
  const linked = (text: string) => parseBib(text).map((entry) => linkedFiles(entry));

  it("moves the link from one entry to another and keeps other files", () => {
    const next = linkSource(files, "quellen/x.pdf", "b");
    expect(linked(next["refs.bib"] ?? "")).toEqual([["other.pdf"], ["quellen/x.pdf"]]);
    expect(linkSource(next, "quellen/x.pdf", "b")).toEqual(next);
  });

  it("follows a renamed PDF", () => {
    const next = moveSource(files, "quellen/x.pdf", "quellen/y z.pdf");
    expect(linked(next["refs.bib"] ?? "")[0]).toEqual(["quellen/y z.pdf", "other.pdf"]);
    expect(moveSource(files, "nichts.pdf", "z.pdf")).toEqual(files);
  });
});
