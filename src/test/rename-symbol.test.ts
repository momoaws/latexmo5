import { describe, expect, it } from "vitest";
import {
  nameProblem,
  projectSymbols,
  renameSymbol,
  symbolAt,
  symbolPlaces,
} from "../services/rename-symbol";

const files = {
  "main.tex": String.raw`\newcommand{\figref}[1]{Abb.~\ref{#1}}
\section{A}\label{sec:a}
\begin{lstlisting}[caption=Code, label=lst:x]
\ref{fig:a} % kein Verweis
\end{lstlisting}
\ref{fig:a}, \eqref{fig:a}, \autoref*{fig:a}, \cref{sec:a, fig:a,fig:ab}, \crefrange{fig:a}{fig:b}
\hyperref[fig:a]{fig:a} \figref{fig:a} \href{fig:a}{x} \verb|\ref{fig:a}| \ref{lst:x}
% \ref{fig:a}
\ref{fig:b}{fig:a} fig:a bleibt
\cite{mueller2020} \parencite[vgl.][S.~3]{alt, mueller2020} \cites{alt}[2]{mueller2020} \nocite{*}`,
  "kapitel/eins.tex": "\\begin{figure}\\label{fig:a}\\end{figure}\n\\textcite{mueller2020b}",
  "references.bib":
    "@book{mueller2020,\n  title = {mueller2020},\n}\n@inbook{alt,\n  crossref = {mueller2020},\n  related = {x, mueller2020}\n}\n",
  "bild.png": "data:image/png;base64,AAAA",
};

describe("renaming in the whole project", () => {
  it("renames a label and every reference to it, and nothing else", () => {
    const { files: next, count } = renameSymbol(files, { kind: "label", name: "fig:a" }, "fig:neu");
    expect(count).toBe(8);
    expect(next["kapitel/eins.tex"]).toContain("\\label{fig:neu}");
    const main = next["main.tex"];
    for (const part of [
      "\\ref{fig:neu}, \\eqref{fig:neu}, \\autoref*{fig:neu}, \\cref{sec:a, fig:neu,fig:ab}, \\crefrange{fig:neu}{fig:b}",
      "\\hyperref[fig:neu]{fig:a} \\figref{fig:neu} \\href{fig:a}{x} \\verb|\\ref{fig:a}|",
      "\\ref{fig:a} % kein Verweis",
      "% \\ref{fig:a}\n",
      "\\ref{fig:b}{fig:a} fig:a bleibt",
    ])
      expect(main).toContain(part);
    expect(next["references.bib"]).toBe(files["references.bib"]);
    expect(next["bild.png"]).toBe(files["bild.png"]);
  });

  it("renames the label of a listing", () => {
    const { files: next, count } = renameSymbol(files, { kind: "label", name: "lst:x" }, "lst:y");
    expect(count).toBe(2);
    expect(next["main.tex"]).toContain("label=lst:y]");
  });

  it("renames a source in the bibliography, its links and every citation", () => {
    const { files: next, count } = renameSymbol(
      files,
      { kind: "cite", name: "mueller2020" },
      "mueller21",
    );
    expect(count).toBe(6);
    expect(next["main.tex"]).toContain(
      "\\cite{mueller21} \\parencite[vgl.][S.~3]{alt, mueller21} \\cites{alt}[2]{mueller21} \\nocite{*}",
    );
    expect(next["references.bib"]).toBe(
      "@book{mueller21,\n  title = {mueller2020},\n}\n@inbook{alt,\n  crossref = {mueller21},\n  related = {x, mueller21}\n}\n",
    );
    expect(next["kapitel/eins.tex"]).toContain("{mueller2020b}");
  });

  it("knows what stands at the cursor", () => {
    const at = (file: keyof typeof files, text: string) =>
      symbolAt(file, files[file], files[file].indexOf(text) + 1);
    expect(at("main.tex", "sec:a}")).toEqual({ kind: "label", name: "sec:a" });
    expect(at("references.bib", "alt,")).toEqual({ kind: "cite", name: "alt" });
    expect(at("main.tex", "bleibt")).toBeNull();
  });

  it("lists names and places", () => {
    expect(projectSymbols(files).map((item) => item.name)).toEqual([
      "sec:a",
      "lst:x",
      "fig:a",
      "mueller2020",
      "alt",
    ]);
    expect(symbolPlaces(files, { kind: "cite", name: "alt" })[0]).toMatchObject({
      file: "main.tex",
      line: 10,
    });
    expect(symbolPlaces(files, { kind: "label", name: "sec:a" })[0]?.text).toBe(
      "\\section{A}\\label{sec:a}",
    );
  });

  it("refuses names that exist or break LaTeX", () => {
    expect(nameProblem(files, { kind: "label", name: "sec:a" }, "fig:a")).toContain(
      "gibt es schon",
    );
    expect(nameProblem(files, { kind: "label", name: "sec:a" }, "a,b")).toContain("Kommas");
    expect(nameProblem(files, { kind: "cite", name: "alt" }, "neu alt")).toContain("Leerzeichen");
    // A label and a source may share a name.
    expect(nameProblem(files, { kind: "cite", name: "alt" }, "fig:a")).toBe("");
  });
});
