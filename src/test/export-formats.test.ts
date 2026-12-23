import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportDocx, pictureSize } from "../services/docx";
import { exportMarkdown, toMarkdown } from "../services/markdown";
import { readDocument } from "../services/document-model";
import { buildSubmission } from "../services/submission";
import { removeComments } from "../services/tex-refs";
import { readExport } from "../services/migrate";
import { PNG, overleafExport, zipFile } from "./sample-exports";

const wrap = (body: string, preamble = "") =>
  `\\documentclass{article}\n${preamble}\\begin{document}\n${body}\n\\end{document}\n`;

describe("Kommentare entfernen", () => {
  it("drops remarks but keeps percent signs that are text", () => {
    expect(removeComments("a % weg\nb")).toBe("a %\nb");
    expect(removeComments("a\n  % ganze Zeile\nb")).toBe("a\nb");
    expect(removeComments("50\\% bleibt")).toBe("50\\% bleibt");
    expect(removeComments("Zeile\\\\% weg")).toBe("Zeile\\\\%");
    expect(removeComments("\\url{https://a.de/x%20y} \\verb|%x|")).toBe(
      "\\url{https://a.de/x%20y} \\verb|%x|",
    );
    const code = "\\begin{lstlisting}\n% Code\n\\end{lstlisting}";
    expect(removeComments(code)).toBe(code);
    expect(removeComments("a\n\\begin{comment}\ngeheim\n\\end{comment}\nb")).toBe("a\nb");
    expect(removeComments("a\n\\iffalse geheim \\fi\nb")).toBe("a\nb");
  });
});

describe("Abgabe-ZIP und arXiv-Paket", () => {
  it("packs what the document uses, without comments, notes and leftovers", async () => {
    const { files } = await readExport([await zipFile(overleafExport)]);
    const { files: packed, left, notes } = buildSubmission(files, "abgabe");
    expect(left).toEqual(["figures/photos/unused.png"]);
    expect(notes).toEqual([]);
    const text = Object.values(packed).join("\n");
    for (const secret of ["geheime Bemerkung", "nicht im Druck", "ohne Klammern", "Alte Notiz"])
      expect(text).not.toContain(secret);
    expect(packed["chapters/03-results.tex"]).toContain("100\\% sicher");
    expect(packed["style/notation.sty"]).toBeDefined();
  });

  it("adds the arXiv instructions and names what arXiv would refuse", async () => {
    const { files } = await readExport([await zipFile(overleafExport)]);
    const { files: packed, notes } = buildSubmission(files, "arxiv");
    expect(JSON.parse(packed["00README.json"] ?? "")).toEqual({
      spec_version: 1,
      process: { compiler: "pdflatex" },
      sources: [{ filename: "main.tex", usage: "toplevel" }],
    });
    expect(notes.join(" ")).toContain("figures/old/scan.eps");
  });

  it("chooses classic LaTeX for EPS figures, and none for LuaLaTeX", () => {
    const eps = {
      "main.tex": wrap("\\includegraphics{a}"),
      "a.eps": "data:application/postscript;base64,eA==",
    };
    expect(buildSubmission(eps, "arxiv").files["00README.json"]).toContain('"latex"');
    const lua = buildSubmission({ "main.tex": wrap("x", "\\usepackage{luacode}") }, "arxiv");
    expect(lua.files["00README.json"]).toBeUndefined();
    expect(lua.notes.join(" ")).toContain("LuaLaTeX");
  });

  it("keeps everything when a macro builds the file names", () => {
    const files = {
      "main.tex": wrap("\\bild{a}", "\\newcommand{\\bild}[1]{\\includegraphics{img/#1}}\n"),
      "img/a.png": "x",
    };
    const { files: packed, notes } = buildSubmission(files, "abgabe");
    expect(packed["img/a.png"]).toBeDefined();
    expect(notes.join(" ")).toContain("Makro");
  });

  it("moves a document out of its subfolder and reports missing files", () => {
    const { files, notes } = buildSubmission(
      { "paper/a.tex": wrap("\\input{teil}\\includegraphics{fehlt}"), "paper/teil.tex": "x" },
      "abgabe",
    );
    expect(Object.keys(files).sort()).toEqual(["a.tex", "teil.tex"]);
    expect(notes.join(" ")).toContain("fehlt");
  });
});

const sample = {
  "main.tex": String.raw`\documentclass{article}
\usepackage[ngerman]{babel}
\title{Titel \& mehr}\author{Ada}\date{2026}
\begin{document}\maketitle
\begin{abstract}Kurz *gesagt*.\end{abstract}
\tableofcontents
\section{Anfang}\label{sec:a}
Text mit \textbf{fett}, $x^2$ und Fußnote\footnote{Siehe \url{https://example.org/?a=1&b=2}.} aus \cite{k}.
\begin{equation}\sum_{i=1}^{n} \frac{a_i}{\sqrt{b}} = \hat{c}\end{equation}
\begin{align}a&=b\\c&=d\end{align}
\begin{enumerate}\item Eins \begin{itemize}\item Innen\end{itemize}\item Zwei\end{enumerate}
\begin{table}\caption{Werte}\begin{tabular}{lr}\toprule A & B \\ \midrule 1 & 2 \\ \multicolumn{2}{c}{Ende} \\ \bottomrule\end{tabular}\end{table}
\begin{figure}\includegraphics[width=0.5\textwidth]{img/bild.png}\caption{Punkt}\end{figure}
\begin{figure}\includegraphics{img/plan.pdf}\caption{Plan}\end{figure}
\begin{verbatim}
a < b & c
\end{verbatim}
\bibliographystyle{plain}\bibliography{refs}
\end{document}`,
  "refs.bib": "@book{k, author={Knuth, Donald}, title={TeX}, year={1984}}",
  "img/bild.png": `data:image/png;base64,${PNG}`,
  "img/plan.pdf": "data:application/pdf;base64,eA==",
};

describe("Markdown-Export", () => {
  it("writes headings, formulas, footnotes, tables and references", () => {
    const text = toMarkdown(readDocument(sample));
    expect(text).toContain("# Titel & mehr");
    expect(text).toContain("## Zusammenfassung\n\nKurz \\*gesagt\\*.");
    expect(text).toMatch(/\*\*fett\*\*, \$x\^2\$ und Fußnote\[\^1\]/);
    expect(text).toContain(
      "[^1]: Siehe [https://example.org/?a=1&b=2](<https://example.org/?a=1&b=2>).",
    );
    expect(text).toContain("$$\n\\sum_{i=1}^{n} \\frac{a_i}{\\sqrt{b}} = \\hat{c}\\tag{1}\n$$");
    expect(text).toContain("1. Eins\n\n   - Innen\n2. Zwei");
    expect(text).toContain("| A | B |\n| --- | --: |\n| 1 | 2 |\n| Ende |  |");
    expect(text).toContain("![](<img/bild.png>)");
    expect(text).toContain("```\na < b & c\n```");
    expect(text).toContain("## Literaturverzeichnis\n\n\\[1\\] Knuth");
  });

  it("packs figures next to the text, and is a single file without any", async () => {
    const { blob, extension } = await exportMarkdown(sample);
    expect(extension).toBe("zip");
    const zip = await JSZip.loadAsync(blob);
    expect(await zip.file("img/bild.png")?.async("base64")).toBe(PNG);
    expect(zip.file("dokument.md")).not.toBeNull();
    expect((await exportMarkdown({ "main.tex": wrap("x") })).extension).toBe("md");
  });
});

describe("Word-Export", () => {
  it("builds well-formed parts with footnotes, formulas, tables and images", async () => {
    const { blob, notes } = await exportDocx(sample);
    const zip = await JSZip.loadAsync(blob);
    for (const name of Object.keys(zip.files).filter((n) => /\.(xml|rels)$/.test(n))) {
      const xml = (await zip.file(name)?.async("string")) ?? "";
      const parsed = new DOMParser().parseFromString(xml, "application/xml");
      expect(parsed.querySelector("parsererror"), name).toBeNull();
    }
    const document = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(document).toContain('<w:pStyle w:val="Heading1"/>');
    expect(document).toContain('<w:footnoteReference w:id="1"/>');
    expect(document).toContain('<m:chr m:val="∑"/>');
    expect(document).toContain("<m:rad>");
    for (const number of ["(1)", "(2)", "(3)"]) expect(document).toContain(`>${number}<`);
    expect(document).toContain('<w:gridSpan w:val="2"/>');
    expect(document).toContain('r:embed="image1"');
    expect(document).not.toContain("\u0001");
    expect(await zip.file("word/media/image1.png")?.async("base64")).toBe(PNG);
    expect(await zip.file("word/_rels/footnotes.xml.rels")?.async("string")).toContain(
      "a=1&amp;b=2",
    );
    expect(notes.join(" ")).toContain("img/plan.pdf");
  });

  it("reads the size of a picture from its header", () => {
    expect(pictureSize(PNG)).toEqual({ type: "png", width: 1, height: 1 });
    expect(pictureSize(btoa("kein Bild"))).toBeNull();
  });
});
