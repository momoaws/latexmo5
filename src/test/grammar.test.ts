import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../lib/i18n";
import { findByRules, sentences } from "../services/grammar-rules";
import { findGrammar, type EnglishEngine } from "../services/grammar";
import { proseOf } from "../services/prose";
import { starterFiles, starterFilesEn } from "../services/starter";
import { TEMPLATES } from "../services/templates";

const rules = (text: string, language: "de" | "en" = "de") => findByRules(text, language).map((item) => item.rule);
const fixed = (text: string, language: "de" | "en" = "de") => {
  let result = text;
  for (const item of findByRules(text, language).reverse())
    if (item.insert !== undefined) result = result.slice(0, item.from) + item.insert + result.slice(item.to);
  return result;
};
const doc = (body: string, language = "ngerman") =>
  `\\documentclass{article}\n\\usepackage[${language}]{babel}\n\\begin{document}\n${body}\n\\end{document}\n`;
const silent: EnglishEngine = async () => null;

afterEach(() => setLanguage("de"));

describe("a LaTeX source as it reads in print", () => {
  it("joins words, puts substitutes for formulas and citations and keeps every place", () => {
    const source = String.raw`Die "gute"' Pr\"ufung~\cite{a} hat $x$ Werte % Notiz
in Abb.~\ref{x}, \emph{nicht} \textbf{W}ort \href{http://a.b}{Link}.`;
    const [prose] = proseOf(source);
    expect(prose?.text).toBe("Die \"gute“ Prüfung [1] hat X Werte in Abb. X, nicht Wort Link.");
    expect(prose?.starts).toHaveLength(prose?.text.length ?? 0);
    const at = prose?.text.indexOf("Prüfung") ?? 0;
    expect(source.slice(prose?.starts[at], prose?.ends[at + 6])).toBe(String.raw`Pr\"ufung`);
  });

  it("reads footnotes, cells and list entries on their own", () => {
    const texts = proseOf(
      "Das Wort\\footnote{Siehe Meier.} gilt.\n\\begin{itemize}\\item Eins\\item Zwei\\end{itemize}\\begin{tabular}{ll}a & b\\\\ c\\end{tabular}",
    ).map((prose) => prose.text.trim());
    expect(texts).toEqual(["Siehe Meier.", "Das Wort gilt.", "Eins", "Zwei", "a", "b", "c"]);
  });

  it("survives sources that are not finished", () => {
    for (const text of ["\\", "$offen", "\\begin{", "\\footnote{", "a\\footnote{b", "\\cite{abc", "\\foreignlanguage{", '"', "{\\"])
      expect(() => proseOf(text), text).not.toThrow();
  });
});

describe("German grammar by rules", () => {
  it("ends sentences where they end", () => {
    expect(
      sentences("Vgl. Dr. A. Müller, z. B. am 5. Mai. Das gilt. Und das?").map((item) => item.text),
    ).toEqual(["Vgl. Dr. A. Müller, z. B. am 5. Mai.", "Das gilt.", "Und das?"]);
  });

  it("corrects what is certain", () => {
    for (const [wrong, right] of [
      ["Die Studie zeigt, das die Werte steigen.", "Die Studie zeigt, dass die Werte steigen."],
      ["Er ging, ohne das er es wusste.", "Er ging, ohne dass er es wusste."],
      ["Dass ist ein wichtiger Punkt.", "Das ist ein wichtiger Punkt."],
      ["Die Autoren glauben dass es wirkt.", "Die Autoren glauben, dass es wirkt."],
      ["Der Wert sinkt weil die Last steigt.", "Der Wert sinkt, weil die Last steigt."],
      ["Es ist nicht rot sondern blau.", "Es ist nicht rot, sondern blau."],
      ["Je größer die Menge ist desto kleiner wird der Fehler.", "Je größer die Menge ist, desto kleiner wird der Fehler."],
      ["Wir nutzen das Modell um die Daten zu prüfen.", "Wir nutzen das Modell, um die Daten zu prüfen."],
      ["Der Wert ist höher wie im Vorjahr.", "Der Wert ist höher als im Vorjahr."],
      ["Das gilt seid 2019 so.", "Das gilt seit 2019 so."],
      ["Die Messungen wurde wiederholt.", "Die Messungen wurden wiederholt."],
      ["Im folgenden wird das erklärt.", "Im Folgenden wird das erklärt."],
      ["Das ist die einzigste Lösung.", "Das ist die einzige Lösung."],
      ["Es sind die selben Werte.", "Es sind dieselben Werte."],
      ["Die Umfrage lief am 5 Mai.", "Die Umfrage lief am 5. Mai."],
      ["Die Umfrage lief in 2020 online.", "Die Umfrage lief im Jahr 2020 online."],
      ["Das Modell ist ist schnell.", "Das Modell ist schnell."],
      ["Es endet hier.Danach kommt mehr,und zwar viel.", "Es endet hier. Danach kommt mehr, und zwar viel."],
      ["Das ist richtig. danach folgt mehr.", "Das ist richtig. Danach folgt mehr."],
    ] as const)
      expect(fixed(wrong), wrong).toBe(right);
  });

  it("points out what the author has to decide", () => {
    expect(rules("Wegen dem Ergebnis ändert sich alles.")).toEqual(["case"]);
    expect(rules("Weder die Zeit reicht aus.")).toEqual(["pair"]);
    expect(rules("Das ist eigentlich klar.")).toEqual(["filler"]);
    expect(rules("Danach kam A. Danach kam B. Danach kam C.".replace(/ ([ABC])\./g, " Wert$1."))).toEqual(["same-start"]);
    expect(rules(`Das ${"sehr ".repeat(1)}${"kleine neue ".repeat(25)}Haus steht.`)).toEqual(["long-sentence"]);
  });

  it("leaves correct sentences alone", () => {
    for (const text of [
      "Das Haus, das er kaufte, war alt, und die, die es sahen, staunten.",
      "Er glaubt, das Problem zu kennen, und hofft, das Ziel zu erreichen.",
      "Nicht nur weil es regnet, sondern auch weil es kalt ist, bleiben wir.",
      "Sie arbeitet so, dass alle folgen können, ohne dass es jemand merkt.",
      "Er ist so schnell, dass die anderen nicht mehr wie früher gewinnen.",
      "Es geht um die Frage, ob die Daten reichen, um das Modell zu prüfen.",
      "Die Befragung wurde seit dem Jahr 2015 jährlich wiederholt, z. B. in Kapitel 2.",
      "Im folgenden Kapitel und im allgemeinen Teil stehen die selben erstellten Tabellen.".replace("die selben", "dieselben"),
      "Sowohl die Lehre als auch die Forschung ist weder teuer noch langsam.",
      "Den Teilnehmenden wurden Fragen gestellt, die sie sich selbst stellen.",
      "Die Lösung sind zwei Verfahren. Die Ergebnisse zeigt Tabelle 1.",
      "Der Einfluss auf die Messungen ist groß, je nachdem wie gemessen wird.",
      "Natürliche Sprache und natürlich vorkommende Stoffe unterscheiden sich.",
      "Mit dem Modell und für den Nutzer, bei der Arbeit, von den Eltern.",
    ])
      expect(rules(text), text).toEqual([]);
  });
});

describe("grammar while typing", () => {
  it("marks the place in the source and keeps its line breaks", async () => {
    const source = doc("Die \\emph{Studie}~\\cite{a} zeigt, das die Werte steigen. Er sagt\ndass es gilt.");
    const issues = await findGrammar(source, source, silent);
    expect(issues.map((item) => [item.rule, source.slice(item.from, item.to), item.fix?.insert])).toEqual([
      ["das-dass", "das", "dass"],
      ["comma", "\ndass", ",\ndass"],
    ]);
  });

  it("can be switched off for the project and for one line", async () => {
    const line = "Die Studie zeigt, das die Werte steigen.";
    const quiet = doc(`${line} % check-off: das-dass`);
    expect(await findGrammar(quiet, quiet, silent)).toEqual([]);
    const off = `% !TEX checks-off = das-dass\n${doc(line)}`;
    expect(await findGrammar(off, off, silent)).toEqual([]);
  });

  it("asks the English check only about English paragraphs, and once", async () => {
    const asked: string[][] = [];
    const engine: EnglishEngine = async (texts) => {
      asked.push(texts);
      return texts.map(() => [{ rule: "ThenThan", from: 17, to: 21, message: "Did you mean than?", insert: "than" }]);
    };
    const source = doc("Das hier ist ein deutscher Absatz mit dem Text.\n\nThe model learns then the other one with the data.");
    const issues = await findGrammar(source, source, engine);
    expect(issues.map((item) => [item.rule, item.fix?.insert])).toEqual([["en-ThenThan", "than"]]);
    await findGrammar(source, source, engine);
    expect(asked).toEqual([["The model learns then the other one with the data."]]);
    const off = `% !TEX checks-off = english\n${source}`;
    expect(await findGrammar(off, off, engine)).toEqual([]);
  });

  it("says nothing about a language it does not know", async () => {
    const source = doc("Le le chat est dans la maison et les enfants sont dans le jardin.", "french");
    expect(await findGrammar(source, source, silent)).toEqual([]);
  });

  it("finds no mistakes in the app's own sample and templates", async () => {
    const found: string[] = [];
    for (const files of [starterFiles, starterFilesEn, ...TEMPLATES.map((item) => item.files)])
      for (const [name, text] of Object.entries(files))
        if (name.endsWith(".tex"))
          for (const item of await findGrammar(text, files["main.tex"] ?? text, silent))
            found.push(`${name} ${item.rule}: ${text.slice(item.from - 30, item.to + 30)}`);
    expect(found).toEqual([]);
  });
});
