import { afterEach, describe, expect, it } from "vitest";
import { latexLinter } from "codemirror-lang-latex";
import { setLanguage } from "../lib/i18n";
import { lintLatex, packageMessage } from "../services/latex-lint";
import { starterFiles } from "../services/starter";
import { TEMPLATES } from "../services/templates";

const doc = (body: string, preamble = "\\usepackage[ngerman]{babel}") =>
  `\\documentclass{article}\n${preamble}\n\\begin{document}\n${body}\n\\end{document}\n`;
const lint = (body: string, preamble?: string, more: Record<string, string> = {}) =>
  lintLatex("main.tex", { "main.tex": doc(body, preamble), ...more });
/** The text after every offered correction has been taken. */
const fixed = (body: string, preamble?: string) => {
  let text = doc(body, preamble);
  for (const issue of lintLatex("main.tex", { "main.tex": text }).reverse())
    if (issue.fix) text = text.slice(0, issue.from) + issue.fix.insert + text.slice(issue.to);
  return text.slice(text.indexOf("\\begin{document}\n") + 17, text.indexOf("\n\\end{document}"));
};

afterEach(() => setLanguage("de"));

describe("checking LaTeX while it is written", () => {
  it("corrects straight quotation marks in the language of the document", () => {
    expect(fixed('Das "alte Haus", sagt er.')).toBe("Das „alte Haus“, sagt er.");
    expect(fixed('The "old house" is his.', "\\usepackage[english]{babel}")).toBe(
      "The ``old house'' is his.",
    );
    expect(fixed('Das "Haus" hier', "\\usepackage[ngerman]{babel}\n\\usepackage{csquotes}")).toBe(
      "Das \\enquote{Haus} hier",
    );
  });

  it("leaves babel's shorthands, accents, code and formulas alone", () => {
    for (const body of [
      '"Arger und "Ubermut, Druck"=Erzeugnis, "`richtig"\'',
      'M\\"uller und Sch\\"on',
      '\\verb|"Wort"  x| und \\url{http://a.de/"b"}',
      '$a  "b" c$ und \\begin{tikzpicture}\\node  {"Wort"}; \\foreach \\x in {1,...,5}\\end{tikzpicture}',
      '% Notiz  mit "Wort"\n\\begin{lstlisting}\nprint  ("Wort") ...\n\\end{lstlisting}',
      "\\begin{tabular}{ll}\na   & b \\\\\nccc & d \\\\\n\\end{tabular}",
      "  Eingerückt\n\n    noch mehr % ein  Kommentar",
    ])
      expect(lint(body), body).toEqual([]);
  });

  it("finds double spaces, dots and a number that could stand alone", () => {
    expect(fixed("Ein  Wort und so weiter ... Siehe Abbildung \\ref{a}.\\label{a}")).toBe(
      "Ein Wort und so weiter \\dots{} Siehe Abbildung~\\ref{a}.\\label{a}",
    );
  });

  it("notices a percent sign that hides the rest of the line", () => {
    expect(fixed("Etwa 5 % der Fälle und 7% davon")).toBe("Etwa 5 \\% der Fälle und 7% davon");
    expect(fixed("Etwa 5 \\% der Fälle\n\\hspace{2cm}% ein Kommentar")).toBe(
      "Etwa 5 \\% der Fälle\n\\hspace{2cm}% ein Kommentar",
    );
  });

  it("asks for the label of figures and tables, in the right place", () => {
    const messages = (body: string) => lint(body).map((issue) => issue.message);
    expect(messages("\\begin{figure}\n\\caption{A}\n\\end{figure}")[0]).toContain(
      "Abbildung hat kein",
    );
    expect(messages("\\begin{table*}\n\\caption{A}\n\\end{table*}")[0]).toContain(
      "Tabelle hat kein",
    );
    expect(messages("\\begin{figure}\n\\label{a}\\caption{A}\n\\end{figure}")[0]).toContain(
      "vor \\caption",
    );
    expect(messages("\\begin{figure}\n\\caption{A}\\label{a}\n\\end{figure}")).toEqual([]);
    expect(messages("\\begin{figure}\n\\caption*{A}\n\\end{figure}")).toEqual([]);
  });

  it("knows the labels of the whole project", () => {
    const other = { "kapitel.tex": "\\label{sec:b}" };
    expect(
      lint("\\ref{sec:b} \\cref{sec:b,sec:c}", undefined, other).map((issue) => issue.message),
    ).toEqual(["Das Label „sec:c“ gibt es im Projekt nicht."]);
    expect(lint("\\label{sec:b}", undefined, other)[0]).toMatchObject({ severity: "error" });
    expect(lint("\\label{x}\\label{x}")).toHaveLength(1);
    // Commands of the document pass their argument on.
    expect(lint("Text", "\\newcommand{\\figref}[1]{Abb.~\\ref{#1}}")).toEqual([]);
  });

  it("finds nothing to correct in the app's own sample and templates", () => {
    const found = [{ name: "Beispiel", files: starterFiles }, ...TEMPLATES].flatMap(
      ({ name, files }) =>
        Object.keys(files)
          .filter((file) => file.endsWith(".tex"))
          .flatMap((file) =>
            // A table nobody refers to needs no label.
            lintLatex(file, files)
              .filter((issue) => issue.fix || issue.severity !== "info")
              .map(
                (issue) =>
                  `${name} ${file}: ${issue.message} ${files[file]?.slice(issue.from - 20, issue.to + 20)}`,
              ),
          ),
    );
    expect(found).toEqual([]);
  });

  it("stays fast in a long thesis", () => {
    const body = 'Ein "Wort" im Text, siehe Abbildung \\ref{a} und \\cite{b}. $x$ '
      .repeat(12)
      .concat("\n\n")
      .repeat(600);
    const start = performance.now();
    lint(body);
    expect(performance.now() - start).toBeLessThan(1500);
  });

  it("translates every remark of the language package", async () => {
    const { EditorState } = await import("@codemirror/state");
    const { latexLanguage } = await import("codemirror-lang-latex");
    const text =
      "\\documentclass{article}\n\\begin{document}\n\\begin{itemize}\n\\end{enumerate}\n\\alpha {\\bf x} \\centerline{x} \\begin{eqnarray}a\\end{eqnarray} \\includegraphics{x} \\textbf{offen\n\n$$a$$ {auch offen\n\n\\end{document}\\begin{align}a\\end{align}";
    const state = EditorState.create({ doc: text, extensions: [latexLanguage] });
    const found = latexLinter({ checkMissingReferences: false })({ state } as never);
    expect(found.length).toBeGreaterThan(7);
    for (const { message } of found) {
      expect(packageMessage(message), message).not.toBe(message);
      expect(packageMessage(message)).not.toMatch(/undefined|\{\d\}| the /);
    }
  });
});
