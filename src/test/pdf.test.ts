import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildPdfRequest,
  compilePdf,
  pickCompiler,
  syncPreamble,
  takeRecords,
} from "../services/pdf";
import { canRepair, parseLatexLog, repairPrompt } from "../services/latex-log";
import { areaOf, parseSyncTex, sourceAt } from "../services/synctex";
import { currentLine } from "../components/studio/useRealPdf";

describe("Echtes PDF", () => {
  it("sends the main file as main, other sources as text and images as bytes", () => {
    const request = buildPdfRequest({
      "paper.tex": "\\documentclass{article}\\begin{document}x\\end{document}",
      "sections/a.tex": "A",
      "refs.bib": "@book{k}",
      "fig/p.png": "data:image/png;base64,QUJD",
      "fig/broken.png": "not an image",
      "fig/chart.pdf": "data:application/pdf;base64,eA==",
    });
    expect(request.compiler).toBe("pdflatex");
    expect(request.resources).toEqual([
      { main: true, content: "\\documentclass{article}\\begin{document}x\\end{document}" },
      { path: "sections/a.tex", content: "A" },
      { path: "refs.bib", content: "@book{k}" },
      { path: "fig/p.png", file: "QUJD" },
      { path: "fig/chart.pdf", file: "eA==" },
    ]);
  });

  it("never sends anything but project files", () => {
    const keys = buildPdfRequest({ "main.tex": "\\documentclass{a}" });
    expect(Object.keys(keys).sort()).toEqual(["compiler", "resources"]);
  });

  it("picks the engine the document needs", () => {
    expect(pickCompiler("\\usepackage{amsmath}")).toBe("pdflatex");
    expect(pickCompiler("\\usepackage{fontspec}")).toBe("xelatex");
    expect(pickCompiler("\\usepackage[math-style=ISO]{unicode-math}")).toBe("xelatex");
    expect(pickCompiler("\\usepackage{luacode}")).toBe("lualatex");
    expect(pickCompiler("% \\usepackage{fontspec}\n\\usepackage{amsmath}")).toBe("pdflatex");
  });

  it("refuses a project without a main file", () => {
    expect(() => buildPdfRequest({ "refs.bib": "x" })).toThrow("keine LaTeX-Hauptdatei");
  });

  it("asks for SyncTeX without moving any line of the document", () => {
    const source = "\\documentclass{article}\n\\begin{document}\nx\n\\end{document}";
    for (const compiler of ["pdflatex", "xelatex", "lualatex"] as const)
      expect(syncPreamble(compiler)).not.toContain("\n");
    const main = buildPdfRequest({ "main.tex": source }, true).resources[0];
    const sent = main && "content" in main ? main.content : "";
    expect(sent.endsWith(source)).toBe(true);
    expect(sent.startsWith("\\synctex=1")).toBe(true);
  });
});

describe("When the service turns a project away", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [413, "zu groß"],
    [429, "warte eine Minute"],
    [503, "ausgelastet"],
    [504, "zu lange gedauert"],
  ])("explains status %i and keeps the log", async (status, text) => {
    const log = "! Emergency stop.";
    vi.stubGlobal("fetch", async () => Response.json({ log_files: { "a.log": log } }, { status }));
    const failure = compilePdf({ "main.tex": "\\documentclass{article}" });
    await expect(failure).rejects.toMatchObject({ message: expect.stringContaining(text), log });
  });
});

const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

describe("SyncTeX", () => {
  it("takes the record out of the PDF and leaves no trace of it", async () => {
    const { gzipSync } = await import("node:zlib");
    const record = gzipSync("Input:1:/tmp/job/geheim.tex").toString("latin1");
    const pdf = bytes(
      `%PDF-1.5\n9 0 obj\n<<\n/LXSyncTeX true\n/Length ${record.length}      \n>>\nstream\n${record}\nendstream\nendobj\n%%EOF`,
    );
    const result = await takeRecords(pdf);
    expect(result.sync).toBe("Input:1:/tmp/job/geheim.tex");
    expect(result.pdf.length).toBe(pdf.length);
    expect(Buffer.from(result.pdf).toString("latin1")).not.toContain(record);
  });

  it("returns a PDF without a record unchanged", async () => {
    const pdf = bytes("%PDF-1.5\n%%EOF");
    expect(await takeRecords(pdf)).toEqual({ pdf, sync: null, log: "" });
  });

  // Two typeset lines: one from main.tex, one from a chapter. 65781.76 units are one point.
  const at = (points: number) => Math.round(points * 65781.76);
  const record = (output: string) =>
    [
      "SyncTeX Version:1",
      "Input:1:/tmp/job/./__main_document__.tex",
      "Input:2:/usr/share/texmf/article.cls",
      "Input:7:/tmp/job/./chapters/a.tex",
      `Output:${output}`,
      "Magnification:1000",
      "Unit:1",
      "Content:",
      "{1",
      `[1,9:${at(0)},${at(800)}:${at(500)},${at(800)},0`,
      `(1,6:${at(100)},${at(100)}:${at(300)},${at(8)},${at(2)}`,
      `x1,4:${at(150)},${at(100)}`,
      `g1,4:${at(155)},=`,
      `x1,5:${at(300)},=`,
      ")",
      `(7,3:${at(100)},${at(120)}:${at(300)},${at(8)},${at(2)}`,
      `x7,2:${at(200)},${at(120)}`,
      ")",
      `(2,40:${at(100)},${at(400)}:${at(300)},${at(8)},${at(2)}`,
      ")",
      "]",
      "}1",
    ].join("\n");
  const names = ["main.tex", "chapters/a.tex"];

  it("finds the source line of a clicked word", () => {
    const map = parseSyncTex(record("pdf"), names, "main.tex");
    expect(sourceAt(map, { page: 1, x: 120, y: 97 })).toEqual({ file: "main.tex", line: 4 });
    expect(sourceAt(map, { page: 1, x: 250, y: 97 })).toEqual({ file: "main.tex", line: 5 });
    expect(sourceAt(map, { page: 1, x: 120, y: 118 })).toEqual({ file: "chapters/a.tex", line: 2 });
    expect(sourceAt(map, { page: 1, x: 120, y: 397 })).toBeNull();
    expect(sourceAt(map, { page: 2, x: 120, y: 97 })).toBeNull();
  });

  it("finds the place of a source line in the PDF", () => {
    const area = areaOf(parseSyncTex(record("pdf"), names, "main.tex"), "chapters/a.tex", 2);
    expect(area?.page).toBe(1);
    expect(area?.y).toBeCloseTo(112);
  });

  it("adds the one-inch origin of XeLaTeX runs", () => {
    const area = areaOf(parseSyncTex(record("xdv"), names, "main.tex"), "chapters/a.tex", 2);
    expect(area?.x).toBeCloseTo(172);
  });
});

describe("LaTeX-Fehler", () => {
  const files = {
    "main.tex":
      "\\documentclass{article}\n\\usepackage{gibtsnicht}\n\\begin{document}\n\\input{chapters/a}\n\\end{document}",
    "chapters/a.tex": "\\section{A}\nEin \\textbff{Wort} mehr.",
  };

  it("names file, line and reason of an error in a chapter", () => {
    const log =
      "(./__main_document__.tex (/usr/share/article.cls)\n(./chapters/a.tex\n! Undefined control sequence.\nl.2 Ein \\textbff\n                {Wort} mehr.\nThe control sequence\n)";
    const [problem, ...rest] = parseLatexLog(log, files, "main.tex");
    expect(rest).toEqual([]);
    expect(problem).toMatchObject({ file: "chapters/a.tex", line: 2, severity: "error" });
    expect(problem?.message).toContain("\\textbff");
  });

  it("finds the right file even when brackets in the log mislead", () => {
    const log =
      "(./__main_document__.tex (./chapters/a.tex :-) )\n! Undefined control sequence.\nl.2 Ein \\textbff\n                {Wort} mehr.\n";
    expect(parseLatexLog(log, files, "main.tex")[0]?.file).toBe("chapters/a.tex");
  });

  it("reads the file:line: style of the service, also for errors inside packages", () => {
    const own =
      "(./__main_document__.tex (./chapters/a.tex\n./chapters/a.tex:2: Undefined control sequence.\nl.2 Ein \\textbff\n                {Wort} mehr.\n)";
    expect(parseLatexLog(own, files, "main.tex")).toMatchObject([
      { file: "chapters/a.tex", line: 2, severity: "error" },
    ]);
    const foreign =
      "(./__main_document__.tex (/usr/share/x.sty\n/usr/share/x.sty:40: Package x Error: Falsche Option.\n\nl.40 \\x\n";
    const [problem] = parseLatexLog(foreign, files, "main.tex");
    expect(problem).toMatchObject({ file: "main.tex", raw: "Package x Error: Falsche Option." });
    expect(problem?.line).toBeUndefined();
  });

  it("reports a missing source but never asks the AI to make one up", () => {
    const log =
      "(./chapters/a.tex\nPackage natbib Warning: Citation `x2020' on page 1 undefined on input line 2.\n";
    const [problem] = parseLatexLog(log, files, "main.tex");
    expect(problem).toMatchObject({ severity: "warning", file: "chapters/a.tex", line: 2 });
    expect(problem && canRepair(problem)).toBe(false);
  });

  it("points a missing package at the line that loads it", () => {
    const log =
      "(./__main_document__.tex\n! LaTeX Error: File `gibtsnicht.sty' not found.\n\nType X to quit\n\nl.3 \\begin\n         {document}\n! Emergency stop.\nl.3 \\begin\n";
    const problems = parseLatexLog(log, files, "main.tex");
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ file: "main.tex", line: 2 });
  });

  it("follows its line through edits and disappears once the line was rewritten", () => {
    const log = "(./chapters/a.tex\n! Undefined control sequence.\nl.2 Ein \\textbff\n";
    const problem = parseLatexLog(log, files, "main.tex")[0];
    if (!problem) throw new Error("Kein Fehler gefunden");
    expect(currentLine(problem, `Neu\n${files["chapters/a.tex"]}`)).toBe(3);
    expect(currentLine(problem, "\\section{A}\nEin \\textbf{Wort} mehr.")).toBeUndefined();
    const prompt = repairPrompt([problem], files);
    expect(prompt).toContain("chapters/a.tex, Zeile 2");
    expect(prompt).toContain("\\textbff{Wort}");
  });
});
