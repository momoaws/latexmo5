import { describe, expect, it } from "vitest";
import { setMain } from "../services/compile-settings";
import { compileProject } from "../services/compiler";
import { preparePreamble } from "../services/inline-actions";
import { parseLatexLog } from "../services/latex-log";
import { asMain, documentFor, findMainFile } from "../services/migrate";
import { buildPdfRequest } from "../services/pdf";

const doc = (body: string, head = "") =>
  `\\documentclass{article}\n${head}\\begin{document}\n${body}\n\\end{document}\n`;
const files = {
  "paper.tex": doc("Paper \\input{intro}"),
  "supplement.tex": doc("Supplement \\input{extra}"),
  "intro.tex": "Intro",
  "extra.tex": "Extra",
  "refs.bib": "@book{k}",
};
const run = { draft: false, halt: false, lines: false };
const sentMain = (all: Record<string, string>, main: string) => {
  const first = buildPdfRequest(all, false, { ...run, main }).resources[0];
  return first && "content" in first ? first.content : "";
};
const sentPaths = (all: Record<string, string>, main: string) =>
  buildPdfRequest(all, false, { ...run, main }).resources.flatMap((item) =>
    "path" in item ? [item.path] : [],
  );

describe("Projekt mit zwei Dokumenten", () => {
  it("takes the document that is open, and its chapters with it", () => {
    expect(documentFor(files, "paper.tex")).toBe("paper.tex");
    expect(documentFor(files, "supplement.tex")).toBe("supplement.tex");
    expect(documentFor(files, "extra.tex")).toBe("supplement.tex");
    expect(documentFor(files, "intro.tex", "supplement.tex")).toBe("paper.tex");
    // Shared files leave the choice where it was.
    expect(documentFor(files, "refs.bib", "supplement.tex")).toBe("supplement.tex");
    expect(documentFor(files, "refs.bib")).toBe("paper.tex");
  });

  it("works beside a main.tex and when both files name themselves", () => {
    const beside = { "main.tex": doc("a"), "letter.tex": doc("b") };
    expect(documentFor(beside, "letter.tex")).toBe("letter.tex");
    const own = {
      "a.tex": `% !TEX root = a.tex\n${doc("a")}`,
      "b.tex": `% !TEX root = b.tex\n${doc("b")}`,
    };
    expect(documentFor(own, "b.tex")).toBe("b.tex");
  });

  it("lets the open document win over a chosen main file, and never takes a part for the document", () => {
    const chosen = setMain(files, "paper.tex");
    expect(documentFor(chosen, "supplement.tex")).toBe("supplement.tex");
    expect(documentFor(chosen, "extra.tex")).toBe("supplement.tex");
    expect(documentFor(chosen, "refs.bib")).toBe("paper.tex");
    const figure = { "main.tex": doc("x"), "plot.tex": "\\documentclass{standalone}" };
    expect(documentFor(figure, "plot.tex")).toBe("plot.tex");
    const thesis = {
      "main.tex": doc("\\subfile{one}"),
      "one.tex": "\\documentclass[main]{subfiles}\\begin{document}1\\end{document}",
      "head.tex": "\\documentclass{book}",
    };
    expect(documentFor(thesis, "one.tex")).toBe("main.tex");
    const split = { "main.tex": "\\input{head}\\begin{document}x\\end{document}", "head.tex": "\\documentclass{book}" };
    expect(documentFor(split, "head.tex")).toBe("main.tex");
  });

  it("sends, draws and exports the chosen document", () => {
    expect(sentMain(files, "supplement.tex")).toContain("Supplement");
    expect(sentMain(files, "paper.tex")).toContain("Paper");
    expect(compileProject(files, { main: "supplement.tex" }).body).toContain("Extra");
    expect(compileProject(files).body).toContain("Intro");
    expect(findMainFile(asMain(files, "supplement.tex"))).toBe("supplement.tex");
    expect(asMain(files, "paper.tex")).toBe(files);
  });

  it("adds a package to the document that needs it", () => {
    const two = { "a.tex": doc("a", "\\usepackage{booktabs}\n"), "b.tex": doc("b") };
    const pre = preparePreamble(two, "\\toprule", [], "b.tex");
    expect(pre.file).toBe("b.tex");
    expect(pre.insert).toContain("booktabs");
  });
});

describe("Dokument in einem Unterordner", () => {
  const nested = {
    "a/main.tex": doc("\\input{part}\\includegraphics{fig/x}\\includegraphics{../shared/y.png}"),
    "a/part.tex": "one\n\\oops",
    "a/fig/x.png": "data:image/png;base64,QUJD",
    "b/main.tex": doc("\\input{part}"),
    "b/part.tex": "two",
    "shared/y.png": "data:image/png;base64,QUJD",
  };
  it("sends its files where LaTeX looks for them", () => {
    expect(sentPaths(nested, "a/main.tex").sort()).toEqual(
      ["b/main.tex", "b/part.tex", "fig/x.png", "part.tex", "shared/y.png"].sort(),
    );
    expect(sentMain(nested, "a/main.tex")).toContain("{shared/y.png}");
  });
  it("keeps paths written from the top of the project", () => {
    const top = { "a/main.tex": doc("\\input{a/part}"), "a/part.tex": "x" };
    expect(sentPaths(top, "a/main.tex").sort()).toEqual(["a/part.tex", "part.tex"]);
  });
  it("leads errors back to the right file", () => {
    const log = "./part.tex:2: Undefined control sequence.\nl.2 \\oops\n";
    expect(parseLatexLog(log, nested, "a/main.tex")[0]).toMatchObject({ file: "a/part.tex", line: 2 });
  });
});
