import { describe, expect, it } from "vitest";
import { compileProject } from "../services/compiler";
import {
  checkFileName,
  duplicateFile,
  removeFile,
  renameFile,
  renameInMessages,
  usersOf,
} from "../services/project-files";

const png = "data:image/png;base64,AAAA";
const doc = (body: string, head = "") =>
  `\\documentclass{article}\n${head}\\begin{document}\n${body}\n\\end{document}\n`;

describe("renaming a file", () => {
  it("corrects every path that leads to it and keeps the way it was written", () => {
    const files = {
      "main.tex": doc(
        "\\input{kapitel/eins}\n\\include{kapitel/eins}\n\\input kapitel/eins.tex\n% \\input{kapitel/eins}\n\\input{kapitel/zwei}",
        "\\includeonly{kapitel/eins, kapitel/zwei}\n",
      ),
      "kapitel/eins.tex": "A",
      "kapitel/zwei.tex": "\\input{kapitel/eins}",
    };
    const { files: next, name, changed } = renameFile(files, "kapitel/eins.tex", "teile/anfang");
    expect(name).toBe("teile/anfang.tex");
    expect(changed).toBe(5);
    expect(Object.keys(next)).toEqual(["main.tex", "teile/anfang.tex", "kapitel/zwei.tex"]);
    expect(next["main.tex"]).toBe(
      doc(
        "\\input{teile/anfang}\n\\include{teile/anfang}\n\\input teile/anfang.tex\n% \\input{kapitel/eins}\n\\input{kapitel/zwei}",
        "\\includeonly{teile/anfang, kapitel/zwei}\n",
      ),
    );
    expect(next["kapitel/zwei.tex"]).toBe("\\input{teile/anfang}");
  });

  it("handles bibliographies, classes, packages and data", () => {
    const files = {
      "main.tex":
        "\\documentclass[a4paper]{meine}\n\\usepackage{amsmath,stil}\n\\addbibresource{lit.bib}\n\\begin{document}\n\\bibliography{andere,lit}\n\\lstinputlisting[language=R]{werte.csv}\n\\end{document}",
      "lit.bib": "",
      "andere.bib": "",
      "meine.cls": "",
      "stil.sty": "",
      "werte.csv": "",
    };
    let next: Record<string, string> = renameFile(files, "lit.bib", "quellen.bib").files;
    next = renameFile(next, "meine.cls", "uni.cls").files;
    next = renameFile(next, "stil.sty", "makros.sty").files;
    next = renameFile(next, "werte.csv", "daten/werte.csv").files;
    expect(next["main.tex"]).toBe(
      "\\documentclass[a4paper]{uni}\n\\usepackage{amsmath,makros}\n\\addbibresource{quellen.bib}\n\\begin{document}\n\\bibliography{andere,quellen}\n\\lstinputlisting[language=R]{daten/werte.csv}\n\\end{document}",
    );
  });

  it("keeps short figure names that work through \\graphicspath", () => {
    const files = {
      "main.tex": doc(
        "\\includegraphics[width=\\textwidth]{plot}\\includegraphics{bilder/plot.png}",
        "\\graphicspath{{bilder/}}\n",
      ),
      "bilder/plot.png": png,
    };
    expect(renameFile(files, "bilder/plot.png", "bilder/kurve.png").files["main.tex"]).toContain(
      "{kurve}\\includegraphics{bilder/kurve.png}",
    );
    expect(renameFile(files, "bilder/plot.png", "kurve.png").files["main.tex"]).toContain(
      "{kurve}\\includegraphics{kurve.png}",
    );
  });

  it("corrects the paths inside a main file that moves", () => {
    const files = {
      "thesis.tex": doc("\\input{kapitel/eins}\\includegraphics{a.png}"),
      "kapitel/eins.tex": "\\includegraphics{a.png}",
      "a.png": png,
    };
    const next = renameFile(files, "thesis.tex", "quelle/arbeit.tex").files;
    expect(next["quelle/arbeit.tex"]).toContain("\\input{kapitel/eins}");
    expect(compileProject(next).diagnostics.filter((item) => item.severity === "error")).toEqual(
      [],
    );
  });

  it("follows \\import and its folder", () => {
    const files = {
      "main.tex": doc("\\import{teil/}{eins}"),
      "teil/eins.tex": "\\input{zwei}",
      "teil/zwei.tex": "",
    };
    expect(renameFile(files, "teil/eins.tex", "neu/eins.tex").files["main.tex"]).toContain(
      "\\import{neu/}{eins}",
    );
    expect(renameFile(files, "teil/zwei.tex", "teil/drei.tex").files["teil/eins.tex"]).toBe(
      "\\input{drei}",
    );
  });

  it("refuses names that would break the project", () => {
    const files = { "main.tex": "", "a.png": png, "kapitel/eins.tex": "" };
    expect(() => renameFile(files, "a.png", "a.tex")).toThrow(/Endung .png/);
    expect(() => renameFile(files, "a.png", "a.jpg")).toThrow(/Endung .png/);
    expect(() => renameFile(files, "main.tex", "kapitel/eins.tex")).toThrow(/existiert/);
    for (const name of [
      "",
      "../x.tex",
      "/x.tex",
      "a//b.tex",
      "a{b}.tex",
      "x.exe",
      ".tex",
      "main.tex/a.tex",
    ])
      expect(() => checkFileName(name, files), name).toThrow();
    expect(checkFileName(" anhang/größe 2.tex ", files)).toBe("anhang/größe 2.tex");
  });

  it("keeps changes in the chat switchable", () => {
    const hunk = { file: "a.tex", line: 1, lead: [], before: [], after: ["x"], tail: [] };
    const messages = [{ role: "assistant" as const, content: "", changes: [hunk] }];
    expect(renameInMessages(messages, "a.tex", "b.tex")[0]?.changes?.[0]?.file).toBe("b.tex");
    expect(renameInMessages(messages, "c.tex", "d.tex")).toBe(messages);
  });
});

describe("duplicating and deleting a file", () => {
  it("finds a free name in the same folder", () => {
    const files = { "k/a.tex": "x", "k/a-2.tex": "" };
    const copy = duplicateFile(files, "k/a.tex");
    expect(copy.name).toBe("k/a-3.tex");
    expect(copy.files["k/a-3.tex"]).toBe("x");
  });

  it("says who still needs a file and keeps the last .tex", () => {
    const files = { "main.tex": doc("\\input{a}\\bibliography{lit}"), "a.tex": "", "lit.bib": "" };
    expect(usersOf(files, "lit.bib")).toEqual(["main.tex"]);
    expect(usersOf(files, "main.tex")).toEqual([]);
    expect(Object.keys(removeFile(files, "main.tex"))).toEqual(["a.tex", "lit.bib"]);
    expect(() => removeFile({ "main.tex": "", "lit.bib": "" }, "main.tex")).toThrow(/letzte/);
  });
});
