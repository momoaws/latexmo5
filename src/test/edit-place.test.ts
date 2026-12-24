import { describe, expect, it } from "vitest";
import { hunkState, planChanges } from "../services/changes";
import { applyDiff } from "../services/gemini";
import { readSource } from "../services/migrate";

const OLD = "We study the calibration of models\nand show that it is useful for the field.";
const NEW = "This paper is about the calibration of models and the way to use it.";
const env = (text: string) => `\\begin{abstract}\n${text}\n\\end{abstract}`;
const doc = (abstract: string) =>
  `\\documentclass{article}\n\\begin{document}\n\\maketitle\n${abstract}\n\\section{Intro}\nText.\n\\bibliography{r}\n\\end{document}\n`;
const edit = (original: string, replacement: string, file = "main.tex") => ({
  file,
  original,
  replacement,
  title: "",
  reason: "",
});

describe("where an edit goes", () => {
  it("replaces the present abstract instead of adding a second one at the end", () => {
    const files = { "main.tex": doc(env(OLD)) };
    for (const original of ["", "a quote that is nowhere", "\\maketitle"]) {
      const replacement = original === "\\maketitle" ? `\\maketitle\n\n${env(NEW)}` : env(NEW);
      const plan = planChanges(files, [edit(original, replacement)]);
      expect(plan.failed).toEqual([]);
      expect(plan.files["main.tex"]).toBe(doc(env(NEW)));
      expect(plan.hunks.every((hunk) => hunkState(plan.files, hunk) === "applied")).toBe(true);
    }
  });

  it("finds the abstract in another file and keeps the form \\abstract{...}", () => {
    const files = {
      "main.tex": doc("\\input{front}"),
      "front.tex": `% ${env("x")}\n\\abstract{Old \\emph{one}.}`,
    };
    const next = applyDiff(
      { ...files, "front.tex": "\\abstract{Old \\emph{one}.}" },
      edit("", env(NEW)),
    );
    expect(next["front.tex"]).toBe(`\\abstract{${NEW}}`);
    expect(next["main.tex"]).toBe(files["main.tex"]);
  });

  it("keeps an abstract in another language and refuses to guess between two", () => {
    const german = env("Die Arbeit ist von Nutzen und wird mit Daten belegt, die nicht neu sind.");
    const added = applyDiff({ "main.tex": doc(german) }, edit("", env(NEW)))["main.tex"];
    expect(added).toBe(doc(`${german}\n\n${env(NEW)}`));
    expect(() =>
      applyDiff({ "main.tex": doc(`${env(OLD)}\n${env(OLD)}`) }, edit("", env(NEW))),
    ).toThrow("eindeutig");
  });

  it("puts a first abstract below the title and leaves other additions at the end", () => {
    const files = { "main.tex": doc("") };
    expect(applyDiff(files, edit("", env(NEW)))["main.tex"]).toContain(
      `\\maketitle\n\n${env(NEW)}`,
    );
    expect(applyDiff(files, edit("", "\\section{Fazit}"))["main.tex"]).toContain(
      "\\section{Fazit}\n\n\\bibliography",
    );
  });

  it("takes the real main file when the answer names one that does not exist", () => {
    for (const name of ["paper/main.tex", "article.tex"]) {
      const next = applyDiff({ [name]: doc(env(OLD)) }, edit("", "\\section{Fazit}"));
      expect(Object.keys(next)).toEqual([name]);
      expect(next[name]).toContain("\\section{Fazit}");
      expect(applyDiff({ [name]: doc(env(OLD)) }, edit("Text.", "Neu."))[name]).toContain("Neu.");
    }
    expect(applyDiff({ "main.tex": doc("") }, edit("", "Neu", "anhang.tex"))["anhang.tex"]).toBe(
      "Neu",
    );
    expect(() => applyDiff({ "main.tex": doc("") }, edit("fehlt hier", "Neu", "weg.tex"))).toThrow(
      "weg.tex",
    );
  });

  it("finds a passage whose line breaks, indentation or spaces were quoted differently", () => {
    const wanted = doc(env(NEW));
    expect(
      applyDiff({ "main.tex": doc(env(OLD)) }, edit(OLD.replace("\n", " "), NEW))["main.tex"],
    ).toBe(wanted);
    const words = OLD.replace("\n", " ");
    expect(applyDiff({ "main.tex": doc(env(words)) }, edit(OLD, NEW))["main.tex"]).toBe(wanted);
    expect(
      applyDiff({ "main.tex": doc(env(words.replace(" and", "  and"))) }, edit(words, NEW))[
        "main.tex"
      ],
    ).toBe(wanted);
    expect(() =>
      applyDiff({ "main.tex": `${words}\n${OLD}\n${words}` }, edit(OLD.replace("\n", "\n  "), NEW)),
    ).toThrow();
  });

  it("reads Windows line breaks as the editor does", () => {
    expect(readSource(new TextEncoder().encode("a\r\nb\rc\n"))).toBe("a\nb\nc\n");
  });
});
