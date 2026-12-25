import { describe, expect, it } from "vitest";
import { compareProjects, comparisonPage } from "../services/compare";

const doc = (body: string) => ({
  "main.tex": `\\documentclass{article}\n\\title{Titel}\n\\begin{document}\n${body}\n\\end{document}`,
});
const html = (before: string, after: string) => {
  const result = compareProjects(doc(before), doc(after));
  return { ...result, html: result.blocks.map((block) => block.html).join("") };
};

describe("comparison of two versions as a document", () => {
  it("finds nothing when only the source moved", () => {
    const result = html("Ein Satz mit\nUmbruch.", "% Notiz\nEin Satz\nmit Umbruch.");
    expect(result.changes).toBe(0);
    expect(result.html).not.toMatch(/<ins|<del|compare-/);
  });

  it("marks words, not whole paragraphs, and puts neighbours together", () => {
    const result = html(
      "Die Studie umfasst 40 Personen aus Berlin und dauerte ein Jahr.",
      "Die Studie umfasst 52 Kinder aus Berlin und dauerte ein Jahr.",
    );
    expect(result.html).toContain("<del>40 Personen</del><ins>52 Kinder</ins>");
    expect(result).toMatchObject({ changes: 1, wordsAdded: 2, wordsRemoved: 2 });
  });

  it("keeps the formatting of the new state well formed", () => {
    const { html: text } = html(
      "Ein \\textbf{sehr wichtiger} Befund der ganzen Arbeit.",
      "Ein \\emph{wirklich wichtiger} Befund der ganzen Arbeit.",
    );
    const box = document.createElement("div");
    box.innerHTML = text;
    expect(box.innerHTML).toBe(text);
    box.querySelectorAll("del").forEach((item) => item.remove());
    expect(box.textContent).toContain("Ein wirklich wichtiger Befund der ganzen Arbeit.");
  });

  it("does not take a moved number for a change", () => {
    const old = "\\section{Methode}\\label{s:m}\nText der Methode.\n\nSiehe \\ref{s:m}.";
    const result = html(old, `\\section{Einleitung}\nNeu hier.\n\n${old}`);
    const changed = result.blocks.filter((block) => block.changed);
    expect(changed).toHaveLength(2);
    expect(changed.every((block) => block.html.includes("compare-added"))).toBe(true);
  });

  it("shows an old and a new formula as wholes", () => {
    const { html: text } = html("Es gilt $a=b$ für alle Werte.", "Es gilt $a=c$ für alle Werte.");
    expect(text).toMatch(/<del><span class="katex">.*<\/del><ins><span class="katex">/s);
  });

  it("compares tables cell by cell", () => {
    const table = (value: string, more = "") =>
      `\\begin{tabular}{ll}\nA & ${value} \\\\\nB & 2 \\\\\n${more}\\end{tabular}`;
    const { html: text } = html(table("1"), table("7", "C & 3 \\\\\n"));
    const box = document.createElement("div");
    box.innerHTML = text;
    expect(box.querySelectorAll("tr")).toHaveLength(3);
    expect(box.querySelector("tr.compare-added")?.textContent).toMatch(/C.*3/);
    expect(box.querySelector("tr td:nth-child(2) del, tr td:nth-child(2).compare-removed, td.compare-removed")?.textContent).toBe("1");
  });

  it("sees another source behind the same citation number", () => {
    const bib = { "references.bib": "@misc{a, title={A}}\n@misc{b, title={B}}" };
    const result = compareProjects(
      { ...doc("Das ist belegt \\cite{a} und klar."), ...bib },
      { ...doc("Das ist belegt \\cite{b} und klar."), ...bib },
    );
    expect(result.blocks[1]?.html).toMatch(/<del>.*ref-a.*<\/del><ins>.*ref-b/s);
  });

  it("exports one file without scripts, source names or outside addresses", () => {
    const page = comparisonPage(compareProjects(doc("Alt $x$"), doc("Neu <script>alert(1)</script> $x$")), {
      title: "A <b>",
      note: "Alt gegen neu",
      language: "de",
    });
    expect(page).toContain("<title>A &lt;b&gt;</title>");
    expect(page).toContain("<math");
    expect(page).not.toMatch(/<script|data-file|katex-html|https?:\/\/(?!www\.w3\.org)/);
  });
});
