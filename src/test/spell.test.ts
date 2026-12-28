import { readFileSync } from "node:fs";
import path from "node:path";
import { createHunspellFromFiles } from "hunspell-wasm";
import { beforeAll, describe, expect, it } from "vitest";
import { EXTRA_WORDS, isCorrect, suggestionsFor, type Dictionary } from "@/services/spell-rules";
import { documentLanguage, passageLanguage, sourceWords, type SpellLanguage } from "@/services/spell-text";
import { findMisspellings, type SpellEngine } from "@/services/spell";
import { TEMPLATES } from "@/services/templates";
import { starterFiles, starterFilesEn } from "@/services/starter";

const words = (text: string) => sourceWords(text).map((item) => item.word);

describe("words of a LaTeX source", () => {
  it("leaves out commands, keys, formulas, code and comments", () => {
    expect(
      words(
        String.raw`\section{Einleitung} Siehe \cite[S.~5]{mueller2020} und \ref{fig:abc}. % Komentar
Die Formel $a_b = \text{xyz}$ und \(q\) \[ zz \] steht \textbf{fett} da, 50\% davon.
\begin{equation} abc \end{equation}
\begin{lstlisting}[language=Python]
def foo(): pass
\end{lstlisting}
\verb|geheim| \href{https://a.de/xyz}{Verweis} \textcolor{red}{rot} https://example.org/abc
\begin{tabular}{lcr} Zelle & Wert \\ \end{tabular} \includegraphics[width=2cm]{bild.png}`,
      ),
    ).toEqual(["Einleitung", "Siehe", "und", "Die", "Formel", "und", "steht", "fett", "da", "davon", "Verweis", "rot", "Zelle", "Wert"]);
  });

  it("reads only the title of the preamble", () => {
    expect(
      words(String.raw`\documentclass{article}
\usepackage[ngerman]{babel}
\newcommand{\foo}{unsinn}
% \title{Altes}
\title{Mein Titel}
\author{Xaver Qwertz}
\begin{document}
\maketitle
Text
\end{document}`),
    ).toEqual(["Mein", "Titel", "Text"]);
  });

  it("writes out umlauts and break marks and keeps the place in the source", () => {
    const source = String.raw`Pr\"ufung gr\"o\ss er f"ur Stra\ss{}e Silben\-trennung M\"{u}ller E-Mail geht’s`;
    const found = sourceWords(source);
    expect(found.map((item) => item.word)).toEqual([
      "Prüfung", "größer", "für", "Straße", "Silbentrennung", "Müller", "E-Mail", "geht's",
    ]);
    expect(source.slice(found[0]?.from, found[0]?.to)).toBe(String.raw`Pr\"ufung`);
    expect(source.slice(found[4]?.from, found[4]?.to)).toBe(String.raw`Silben\-trennung`);
  });

  it("skips names, abbreviations and parts of words", () => {
    expect(words(String.raw`DNA GitHub \LaTeX{} H2O 3D \textbf{W}ort \gls{ki}basiert a@b.de PDFs`)).toEqual([]);
  });

  it("survives sources that are not finished", () => {
    for (const text of ["\\", "$offen", "\\begin{", "\\verb", "\\cite{abc", "\\foreignlanguage{", '"', "\\\"", "{\\"])
      expect(() => sourceWords(text)).not.toThrow();
  });
});

describe("language of a document", () => {
  it("follows babel, the class options, or the words", () => {
    expect(documentLanguage(String.raw`\usepackage[english,ngerman]{babel}`)).toBe("de");
    expect(documentLanguage(String.raw`\usepackage[main=english,ngerman]{babel}`)).toBe("en");
    expect(documentLanguage(String.raw`\usepackage[ngerman,french]{babel}`)).toBe("other");
    expect(documentLanguage(String.raw`% \usepackage[english]{babel}
\setmainlanguage{german}`)).toBe("de");
    expect(documentLanguage("The results of the study are clear and this is shown by the data.")).toBe("en");
    expect(documentLanguage("Die Ergebnisse der Studie sind klar und das ist gut.")).toBe("de");
  });
});

describe("with the real dictionaries", () => {
  const dictionaries = {} as Record<SpellLanguage, Dictionary>;
  const engine: SpellEngine = {
    wrong: async (language, list) =>
      list.map((item) => !isCorrect(dictionaries[language], language, item.word, item.after)),
    suggest: async (language, word) => suggestionsFor(dictionaries[language], word),
  };
  beforeAll(async () => {
    const load = async (language: SpellLanguage, names: string[]) => {
      const engines = await Promise.all(
        names.map((name) => {
          const folder = path.resolve(__dirname, "../../node_modules", name);
          return createHunspellFromFiles(`${folder}/index.aff`, `${folder}/index.dic`);
        }),
      );
      for (const word of EXTRA_WORDS[language]) engines[0]?.addWord(word);
      dictionaries[language] = {
        has: (word) => engines.some((item) => item.testSpelling(word)),
        suggest: (word) => engines.flatMap((item) => item.getSpellingSuggestions(word)),
      };
    };
    await load("de", ["dictionary-de"]);
    await load("en", ["dictionary-en", "dictionary-en-gb"]);
  });
  const find = async (text: string, language: SpellLanguage = "de", own: string[] = []) =>
    (await findMisspellings(text, language, { mixed: true, own, engine })).map((item) => item.word);

  it("knows German compounds and finds mistakes", async () => {
    expect(
      await find(
        "Die Regressionsanalyse, der Interviewleitfaden, KI-gestützte Verfahren, Vor- und Nachteile, z.B. die Forschungs- und Entwicklungsabteilung bzw. Straßen- und Schienenverkehr.",
      ),
    ).toEqual([]);
    expect(await find("Der Standart ist warscheinlich ein Feler, daß die straße nihct stimmt.")).toEqual([
      "Standart", "warscheinlich", "Feler", "daß", "straße", "nihct",
    ]);
  });

  it("checks an English abstract in a German thesis in English", async () => {
    expect(
      await find(
        String.raw`Diese Arbeit untersucht die Wirkung von Sprachmodellen auf das Schreiben.

This thesis examines how language models change the way students write thier papers at university.

\foreignlanguage{english}{another mistke} und \emph{weiter} im Text.`,
      ),
    ).toEqual(["thier", "mistke"]);
  });

  it("accepts British and American English and the visitor's own words", async () => {
    expect(await find("The colour and the color of the qwertzium are recieved.", "en", ["Qwertzium"])).toEqual(["recieved"]);
  });

  it("offers corrections", async () => {
    expect(await engine.suggest("de", "warscheinlich")).toContain("wahrscheinlich");
    expect(await engine.suggest("en", "recieved")).toContain("received");
  });

  it("raises no false alarms in the app's own templates", async () => {
    for (const [name, files] of [["start", starterFiles] as const, ["start-en", starterFilesEn] as const, ...TEMPLATES.map((item) => [item.name, item.files] as const)]) {
      const main = files["main.tex"] ?? "";
      const language = documentLanguage(main);
      if (language === "other") throw new Error(name);
      const found = await find(main, language);
      expect(found.filter((word) => word !== "Ruprecht-Karls-Universität"), name).toEqual([]);
    }
  });
});

describe("language of a passage", () => {
  it.each([
    ["The model is trained on data from two hospitals \\cite{mueller2020}.", "en"],
    ["Das Modell wird mit Daten aus zwei Kliniken trainiert.", "de"],
    ["\\textbf{Results} of the study are shown in \\ref{fig:der-die-das}.", "en"],
    ["Les résultats de la recherche sont présentés dans le tableau.", undefined],
    ["Los resultados de la investigación se muestran en la tabla.", undefined],
    ["De resultaten van het onderzoek zijn in de tabel weergegeven.", undefined],
    ["Deep Learning", undefined],
    ["", undefined],
  ])("%s", (text, language) => {
    expect(passageLanguage(text)).toBe(language);
  });
});
