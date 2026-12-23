import { describe, expect, it } from "vitest";
import { systemPrompt } from "../services/gemini";
import { CO_AUTHOR_STYLE, checkFacts, naturalRules, naturalTask, styleSample } from "../services/natural-style";

const same = { softer: [], missing: [], added: [], moved: false };

describe("natural wording", () => {
  it("notices a lost qualification, but not set phrases or another word for the same", () => {
    const lost = (before: string, after: string) => checkFacts(before, after).softer;
    expect(lost("Bäume können die Luft kühlen.", "Bäume kühlen die Luft.")).toEqual(["können"]);
    expect(lost("Das wirkt vermutlich nie.", "Das wirkt.")).toEqual(["vermutlich", "nie"]);
    expect(lost("Es ist möglicherweise so.", "Es könnte so sein.")).toEqual([]);
    expect(lost("Bäume spenden nicht nur Schatten, sondern kühlen.", "Bäume spenden Schatten und kühlen.")).toEqual([]);
    expect(lost("It may not work.", "It works.")).toEqual(["may", "not"]);
    expect(naturalTask("Tu es.", "Das kann sein.")).toContain("kann");
    expect(naturalTask("Tu es.", "Das ist so.")).toBe("Tu es.");
  });

  it("accepts new wording around unchanged facts", () => {
    expect(
      checkFacts(
        "Darüber hinaus spielt $E = mc^2$ eine entscheidende Rolle \\cite[S. 5]{ein05}, z.\\,B. bei 3,5\\,\\% der Fälle (siehe \\ref{fig:a}).",
        "Bei 3,5\\,\\% der Fälle zählt etwa $E = mc^2$ \\cite[S. 5]{ein05} (siehe \\ref{fig:a}).",
      ),
    ).toMatchObject({ missing: [], added: [] });
    expect(checkFacts("It is important to note that 12 of 40 failed.", "12 of 40 failed.")).toEqual(
      same,
    );
  });

  it.each([
    ["a number", "Es waren 12,5 Prozent.", "Es waren 12 Prozent.", ["12,5"], ["12"]],
    ["a formula", "Es gilt $a+b$.", "Es gilt $a-b$.", ["$a+b$"], ["$a-b$"]],
    ["a page", "So \\cite[S. 5]{a}.", "So \\cite{a}.", ["\\cite[S. 5]{a}"], ["\\cite{a}"]],
    ["a citation", "So \\parencite{a}.", "So.", ["\\parencite{a}"], []],
    [
      "a quotation",
      "Er sagt „es ist so“.",
      "Er sagt „so ist es“.",
      ["„es ist so“"],
      ["„so ist es“"],
    ],
    [
      "\\enquote",
      "\\enquote{alt \\emph{x}}",
      "\\enquote{neu}",
      ["\\enquote{alt \\emph{x}}"],
      ["\\enquote{neu}"],
    ],
    ["emphasis", "Ein \\emph{Wort}.", "Ein Wort.", ["\\emph"], []],
    ["a comment", "Text. % prüfen\nMehr.", "Text. Mehr.", ["% prüfen"], []],
  ])("notices a change to %s", (_name, before, after, missing, added) => {
    expect(checkFacts(before, after)).toMatchObject({ missing, added, moved: false });
  });

  it("keeps escaped signs apart from formulas and comments", () => {
    expect(
      checkFacts(
        "Das kostet 5\\$ und 6\\$, also 50\\% mehr.",
        "Es kostet 5\\$ und 6\\$, 50\\% mehr.",
      ),
    ).toEqual(same);
  });

  it("points out sources that changed places", () => {
    expect(checkFacts("A \\cite{a}. B \\cite{b}.", "B \\cite{b}. A \\cite{a}.").moved).toBe(true);
    expect(checkFacts("A \\cite{a}. B \\cite{b}.", "A \\cite{b}. B \\cite{a}.").moved).toBe(true);
  });

  it("ignores line breaks inside formulas", () => {
    expect(
      checkFacts("\\begin{align}\na &= b\n\\end{align}", "\\begin{align} a &= b \\end{align}"),
    ).toEqual(same);
  });

  it("shows the author's own prose, never the passage itself or code", () => {
    const own = "Wir messen jeden Tag. Das dauert. ".repeat(8).trim();
    const passage = "Dieser Absatz wird überarbeitet. Er ist lang. ".repeat(8).trim();
    const source = `\\usepackage{x}\n\\begin{document}\n\\section{A}\n${own}\n\n\\begin{table}\n${"Zelle. Zelle. ".repeat(30)}\n\\end{table}\n\n${passage}\n\\end{document}`;
    const from = source.indexOf(passage);
    const range = { from, to: from + passage.length };
    expect(styleSample({ "main.tex": source }, source, range)).toBe(own);
    const last = `${passage}\n\n${own}\n\\end{document}`;
    expect(styleSample({ "a.tex": last }, last, { from: 0, to: passage.length })).toBe(own);
    const other = own.replaceAll("Wir", "Ich");
    expect(styleSample({ "main.tex": source, "b.tex": other }, source, range)).toContain(
      "Ich messen",
    );
    expect(styleSample({ "a.tex": passage }, passage, { from: 0, to: passage.length })).toBe("");
    const long = "Ein Satz mit Inhalt. ".repeat(200);
    const cut = styleSample({ "a.tex": passage, "b.tex": long }, passage, {
      from: 0,
      to: passage.length,
    });
    expect(cut.length).toBeLessThanOrEqual(1_200);
    expect(cut.endsWith(".")).toBe(true);
    expect(naturalRules("")).not.toContain("<stilprobe>");
  });

  it("gives the co-author the style and leaves the other modes alone", () => {
    expect(systemPrompt("Co-Autor", {})).toContain(CO_AUTHOR_STYLE);
    expect(systemPrompt("LaTeX / TikZ", {})).not.toContain(CO_AUTHOR_STYLE);
  });
});
