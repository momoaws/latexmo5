import { describe, expect, it, vi } from "vitest";
import {
  checkParts,
  inspectDocument,
  readDocument,
  readPart,
  requestsFor,
} from "../services/document-check";

const wrap = (body: string) => `\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}`;
const texts = (body: string, more: Record<string, string> = {}) =>
  inspectDocument({ "main.tex": wrap(body), ...more }).map((item) => `${item.line}: ${item.text}`);
const long = (word: string) => Array.from({ length: 40 }, (_, i) => `${word}${"abcdefghij"[i % 10]}`).join(" ");

describe("rules of the document check", () => {
  it("finds nothing in a clean document", () => {
    expect(
      texts(
        "\\section{Eins}\\label{s}\nWie Abbildung \\ref{fig:a} zeigt \\cite{k}, siehe \\ref{s}.\n\\begin{figure}\n\\includegraphics{a}\n\\caption{A}\\label{fig:a}\n\\end{figure}\n\\section{Zwei}\n\\subsection{A}\nText\n\\subsection{B}\nText",
        { "references.bib": "@misc{k, title={T}}", "a.png": "data:image/png;base64,AA" },
      ),
    ).toEqual([]);
  });

  it("finds broken references, citations and figures with their line", () => {
    const found = texts(
      "\\section{Eins}\nSiehe \\ref{weg} und \\cite{fehlt}. % \\ref{egal}\n\\begin{figure}\n\\label{fig:b}\n\\caption{B}\n\\end{figure}\n\\begin{table}\nx\n\\end{table}\nSiehe \\cref{fig:b}. \\label{x} \\label{x}",
    );
    expect(found).toEqual([
      "12: Das Label „x“ gibt es zweimal, zuerst in main.tex, Zeile 12.",
      "4: Der Verweis auf „weg“ führt ins Leere, im PDF steht dort „??“.",
      "4: Der Beleg „fehlt“ steht nicht in der Literaturdatei.",
      "5: \\label{fig:b} steht vor \\caption. Der Verweis zeigt dann die Nummer des Abschnitts statt der Abbildung.",
      "9: Die Tabelle hat keine Beschriftung.",
      "9: Die Tabelle hat kein \\label, der Text kann nicht auf sie verweisen.",
    ]);
  });

  it("follows the outline through \\input files", () => {
    const found = inspectDocument({
      "main.tex": wrap("\\section{Eins}\n\\input{teil}\n\\section{Leer}\n\\section{Drei}\nText"),
      "teil.tex": "\\subsubsection{Tief}\nText",
      "lose.tex": "\\ref{nirgends}",
    }).map((item) => `${item.file}:${item.line} ${item.text}`);
    expect(found).toEqual([
      "teil.tex:1 „Tief“ überspringt eine Gliederungsebene.",
      "main.tex:5 Der Abschnitt „Leer“ hat noch keinen Inhalt.",
    ]);
  });

  it("notices short forms used before they are explained, or explained twice", () => {
    expect(
      texts("Das CNN lernt.\n\nEin Convolutional Neural Network (CNN) hat Schichten.\n\nEin Convolutional Neural Network (CNN) ist tief."),
    ).toEqual([
      "7: Die Abkürzung CNN wird noch einmal eingeführt, zuerst in main.tex, Zeile 5.",
      "3: CNN steht hier, bevor die Abkürzung erklärt wird (main.tex, Zeile 5).",
    ]);
  });
});

describe("reading by the AI", () => {
  const files = {
    "main.tex": wrap(`\\section{Eins}\n${long("wort")}\nDas ist ein Feler im Text mit 40 Personen \\cite{a}.\n\\section{Zwei}\n${long("silbe")}`),
  };
  const parts = checkParts(files, 0);

  it("joins small sections and leaves out the preamble", () => {
    expect(parts).toHaveLength(1);
    expect(requestsFor(parts)).toBe(1);
    const thesis = { "main.tex": wrap(Array.from({ length: 6 }, (_, i) => `\\section{S${i}}\n${long("wort").repeat(10)}`).join("\n")) };
    expect(checkParts(thesis, 0).length).toBeGreaterThan(2);
    expect(requestsFor(checkParts(thesis, 0))).toBe(checkParts(thesis, 0).length + 1);
  });

  it("keeps only findings that stand in the text and corrections that are safe", () => {
    const answer = JSON.stringify({
      findings: [
        { area: "text", quote: "ein Feler im\nText", problem: "Tippfehler", replacement: "ein Fehler im Text" },
        { area: "text", quote: "40 Personen \\cite{a}", problem: "Zahl", replacement: "400 Personen \\cite{b}" },
        { area: "text", quote: "Das steht nirgends", problem: "Erfunden" },
      ],
      terms: ["CNN"],
      summary: "Teil eins.",
    });
    const read = readPart(`Hier:\n\`\`\`json\n${answer}\n\`\`\``, parts[0]!);
    expect(read.dropped).toBe(1);
    expect(read.findings).toHaveLength(2);
    expect(read.findings[0]).toMatchObject({ file: "main.tex", line: 5, original: "ein Feler im Text", replacement: "ein Fehler im Text" });
    expect(read.findings[1]?.replacement).toBeUndefined();
    expect(() => readPart("Alles gut!", parts[0]!)).toThrow();
  });

  it("goes on after an unusable answer and stops on an error of the provider", async () => {
    const two = [parts[0]!, { ...parts[0]!, title: "Teil B" }];
    const ask = vi
      .fn<(system: string, prompt: string) => Promise<string>>()
      .mockResolvedValueOnce("kein JSON")
      .mockResolvedValueOnce('{"findings":[],"terms":["Schlaf"],"summary":"S"}')
      .mockResolvedValueOnce('{"findings":[{"area":"struktur","part":2,"problem":"Reihenfolge"}]}');
    const seen: number[] = [];
    const run = await readDocument({ files, parts: two, ask, signal: new AbortController().signal, onProgress: (now) => seen.push(now.done) });
    expect(run).toMatchObject({ done: 3, total: 3, failed: [parts[0]!.title] });
    expect(run.findings.map((item) => item.text)).toEqual(["Reihenfolge"]);
    expect(seen).toEqual([0, 1, 2, 3]);
    await expect(
      readDocument({ files, parts: two, ask: () => Promise.reject(new Error("429")), signal: new AbortController().signal, onProgress: () => undefined }),
    ).rejects.toThrow("429");
  });
});

it("points to the command that names a missing file, not to a word that contains its name", () => {
  const found = inspectDocument({
    "main.tex":
      "\\documentclass{article}\n\\usepackage{graphicx}\n\\begin{document}\n\\includegraphics{x}\n\\end{document}\n",
  }).find((item) => item.text.includes("„x“"));
  expect(found?.line).toBe(4);
});
