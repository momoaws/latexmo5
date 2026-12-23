import { describe, expect, it } from "vitest";
import { compileProject } from "../services/compiler";
import { findMainFile, findProjects, importNotice, readExport } from "../services/migrate";
import { PDF, overleafExport, prismExport, zipFile } from "./sample-exports";

const errors = (files: Record<string, string>) =>
  compileProject(files).diagnostics.filter((d) => d.severity === "error");

describe("Umzug mit Unterordnern und Abbildungen", () => {
  it("takes a nested Overleaf project over so that nothing is missing", async () => {
    const project = await readExport([await zipFile(overleafExport)]);
    expect(project.title).toBe("Verschachtelte Arbeit");
    expect(project.skipped).toEqual([]);
    expect(project.files["output.pdf"]).toBeUndefined(); // the result, not a figure
    expect(atob((project.files["figures/diagram.pdf"] ?? "").split(",")[1] ?? "")).toBe(PDF);
    expect(errors(project.files)).toEqual([]);
    const { body } = compileProject(project.files);
    for (const text of ["Tiefste Ebene", "Methode", "Ergebnisse", "Letztes Kapitel"])
      expect(body).toContain(text);
    expect(body).toContain('data-name="figures/diagram.pdf"');
    expect(body).toContain('data-name="figures/old/scan.eps"');
  });

  it("offers the projects of a Prism export one by one and leaves the chats out", async () => {
    const projects = await findProjects([await zipFile(prismExport)]);
    expect(projects.map((project) => project.title)).toEqual(["Paper on Nets", "My Thesis"]);
    const paper = await projects[0]?.load();
    expect(Object.keys(paper?.files ?? {}).sort()).toEqual([
      "figures/net.pdf",
      "main.tex",
      "references.bib",
      "sections/deep/more.tex",
      "sections/intro.tex",
    ]);
    expect(errors(paper?.files ?? {})).toEqual([]);
    expect(paper ? importNotice(paper) : "").toContain("export-errors.json");
    expect((await projects[1]?.load())?.active).toBe("thesis.tex");
    await expect(readExport([await zipFile(prismExport)])).rejects.toThrow("mehrere Projekte");
  });

  it("opens a single Prism project although chats lie beside its folder", async () => {
    const project = await readExport([
      await zipFile({
        "Paper/main.tex": "\\documentclass{article}\\begin{document}x\\end{document}",
        "Paper/a.bib": "",
        "conversations/a.json": "[]",
      }),
    ]);
    expect(Object.keys(project.files).sort()).toEqual(["a.bib", "main.tex"]);
  });

  it("keeps folders together that share files or have no document of their own", async () => {
    const doc = "\\documentclass{article}\\begin{document}x\\end{document}";
    for (const extra of [{ "shared/refs.bib": "" }, { "paper/more.tex": "\\input{../talk/a}" }]) {
      const projects = await findProjects([
        await zipFile({ "paper/main.tex": doc, "talk/main.tex": doc, ...extra }),
      ]);
      expect(projects).toHaveLength(1);
    }
  });

  it("reads documents in old encodings and says so to LaTeX", async () => {
    const latin = Uint8Array.from(
      "\\documentclass{article}\\usepackage[latin1]{inputenc}\\begin{document}Größe\\end{document}",
      (c) => c.charCodeAt(0),
    );
    const project = await readExport([await zipFile({ "main.tex": latin })]);
    expect(project.files["main.tex"]).toContain("Größe");
    expect(project.files["main.tex"]).toContain("[utf8]{inputenc}");
  });

  it("keeps a finished bibliography only when there is no .bib, and data the text loads", async () => {
    const main =
      "\\documentclass{article}\\begin{document}\\lstinputlisting{code/run.py}\\end{document}";
    const alone = await readExport([
      await zipFile({
        "main.tex": main,
        "main.bbl": "x",
        "code/run.py": "print(1)",
        "other.py": "x",
      }),
    ]);
    expect(Object.keys(alone.files).sort()).toEqual(["code/run.py", "main.bbl", "main.tex"]);
    expect(alone.skipped).toEqual(["other.py"]);
    const both = await readExport([
      await zipFile({ "main.tex": main, "main.bbl": "x", "a.bib": "" }),
    ]);
    expect(both.files["main.bbl"]).toBeUndefined();
  });

  it("matches umlauts in file names however the computer stored them", async () => {
    const project = await readExport([
      await zipFile({
        "main.tex": "\\documentclass{article}\\begin{document}\\input{Übersicht}\\end{document}",
        ["Übersicht.tex".normalize("NFD")]: "Hallo",
      }),
    ]);
    expect(errors(project.files)).toEqual([]);
  });

  it("splices in subfiles and imported folders with their own paths", () => {
    const files = {
      "book.tex":
        "\\documentclass{book}\\begin{document}\n\\subfile{parts/a}\n\\import{parts/b/}{main}\n\\end{document}",
      "parts/a.tex":
        "\\documentclass[../book]{subfiles}\n\\begin{document}\nTeil A\n\\end{document}",
      "parts/b/main.tex": "Teil B\n\\input{inner}",
      "parts/b/inner.tex": "Innen",
    };
    expect(findMainFile(files)).toBe("book.tex");
    const { body } = compileProject(files);
    expect(errors(files)).toEqual([]);
    for (const text of ["Teil A", "Teil B", "Innen"]) expect(body).toContain(text);
  });
});
