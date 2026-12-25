import { describe, expect, it } from "vitest";
import { compileProject, parseOutline } from "../services/compiler";
import { readDocument } from "../services/document-model";
import { toMarkdown } from "../services/markdown";

const BIB = `@book{a,author={Müller, Anna and Schmidt, Bernd},title={T},year={2020}}
@article{b,author={A, B and C, D and E, F},title={U},journaltitle={J},date={2019-05-01}}
@book{c4,author={A, B and C, D and E, F and G, H},title={V},date={2018-05-01}}`;
const project = (body: string, options = "style=authoryear", language = "ngerman", more = "") => ({
  "main.tex": `\\documentclass{scrreprt}\\usepackage[${language}]{babel}\\usepackage{csquotes}
\\usepackage[${options}]{biblatex}\\addbibresource{l.bib}\\usepackage{hyperref}\\usepackage{cleveref}\\usepackage[acronym]{glossaries}\\newacronym{ki}{KI}{K Intelligenz}${more}
\\begin{document}
${body}
\\end{document}`,
  "l.bib": BIB,
});
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html").body;
/** The visible text, with ordinary spaces. */
const textOf = (files: Record<string, string>) => {
  const body = parse(compileProject(files).body);
  body.querySelectorAll("annotation").forEach((item) => item.remove());
  return (body.textContent ?? "").replace(/[\s\u00a0]+/g, " ");
};

const NUMBERED = `\\chapter{Eins}\\label{c}\\section{Se}\\label{s}\\subsection{Ss}\\label{ss}
\\begin{figure}\\caption{A}\\label{f}\\end{figure}\\begin{figure}\\caption[Kurz]{B}\\label{g}\\end{figure}
\\begin{table}\\caption{T}\\label{t}\\end{table}
\\begin{equation}x\\label{e}\\end{equation}\\begin{satz}\\label{z}Q\\end{satz}\\begin{lem}\\label{y}Q\\end{lem}

`;
const THEOREMS = "\\newtheorem{satz}{Satz}[chapter]\\newtheorem{lem}[satz]{Lemma}";

// The expected texts are what pdfLaTeX (TeX Live) printed for the same source on 25 December 2026.
describe("the draft of a thesis reads like the real PDF", () => {
  it("numbers by chapter and names what \\autoref points to", () => {
    const body = `${NUMBERED}auto: \\autoref{c}; \\autoref{s}; \\autoref{ss}; \\autoref{f}; \\autoref{t}; \\autoref{e}; \\autoref{z}; \\autoref{y}; \\autoref{ap}; \\autoref{h}.
\\appendix\\chapter{Anh}\\label{ap}\\section{U}\\begin{figure}\\caption{C}\\label{h}\\end{figure}
\\chapter{Noch}\\begin{figure}\\caption{D}\\end{figure}`;
    const text = textOf(project(body, "style=authoryear", "ngerman", THEOREMS));
    expect(text).toContain(
      "auto: Kapitel 1; Abschnitt 1.1; Unterabschnitt 1.1.1; Abbildung 1.1; Tabelle 1.1; Gleichung 1.1; 1.1; 1.2; Anhang A; Abbildung A.1.",
    );
    expect(text).toContain("Abbildung B.1: D");
    expect(textOf(project(body, "style=authoryear", "english", THEOREMS))).toContain(
      "auto: chapter 1; section 1.1; subsection 1.1.1; Figure 1.1; Table 1.1; Equation 1.1; 1.1; 1.2; Appendix A; Figure A.1.",
    );
  });

  it("joins the labels of \\cref, in German only when the class is told so", () => {
    const body = `${NUMBERED}cref: \\cref{c}; \\cref{ss}; \\cref{f}; \\cref{e}; \\cref{f,g}; \\cref{f,g,t}; \\Cref{f}; \\Cref{e}.`;
    const files = project(body);
    expect(textOf(files)).toContain(
      "cref: chapter 1; section 1.1.1; fig. 1.1; eq. (1.1); figs. 1.1 and 1.2; figs. 1.1 and 1.2 and table 1.1; Figure 1.1; Equation (1.1).",
    );
    files["main.tex"] = files["main.tex"].replace("\\documentclass", "\\documentclass[ngerman]");
    expect(textOf(files)).toContain("Abbildungen 1.1 und 1.2 und Tabelle 1.1");
  });

  const CITES =
    "cite: \\cite{a}; \\parencite[S.~5]{a}; \\textcite{a}; \\parencite{b}; \\parencite{c4}; \\textcite[5]{b}; \\parencite{a,b}; \\parencite[vgl.][5]{a}; \\citeauthor{a}; \\citeyear{a}; \\citetitle{a}; \\autocite{a}. x\\footcite[5]{a}";
  it("cites by author and year", () => {
    const german = textOf(project(CITES, "style=authoryear,maxcitenames=4"));
    expect(german).toContain(
      "cite: Müller und Schmidt 2020; (Müller und Schmidt 2020, S. 5); Müller und Schmidt (2020); (A, C und E 2019); (A, C, E und G 2018); A, C und E (2019, S. 5); (Müller und Schmidt 2020; A, C und E 2019); (vgl. Müller und Schmidt 2020, S. 5); Müller und Schmidt; 2020; T; (Müller und Schmidt 2020). x1",
    );
    expect(german).toContain("Müller und Schmidt 2020, S. 5.");
    expect(textOf(project(CITES, "style=authoryear,maxcitenames=4", "english"))).toContain(
      "(A, C, and E 2019); (A, C, E, and G 2018); A, C, and E (2019, p. 5)",
    );
    expect(textOf(project("\\parencite{c4}"))).toContain("(A u. a. 2018)");
    expect(textOf(project("\\parencite{a} \\textcite{a}", "style=apa"))).toContain(
      "(Müller & Schmidt, 2020) Müller und Schmidt (2020)",
    );
    expect(textOf(project("\\parencites[vgl.][3]{a}[7]{b} Ende"))).toContain(
      "(vgl. Müller und Schmidt 2020, S. 3; A, C und E 2019, S. 7) Ende",
    );
  });

  it("keeps numbers where the style asks for them", () => {
    const text = textOf(project("\\cite{a} \\parencite[5]{b} \\textcite{a}", "style=numeric"));
    expect(text).toContain("[1] [2, S. 5] Müller und Schmidt [1]");
    expect(text).toContain("[1]Müller");
  });

  it("sorts the sources by name and knows the fields of biblatex", () => {
    const list = parse(compileProject(project("\\parencite{a} \\parencite{b}\\printbibliography")).body);
    const rows = [...list.querySelectorAll(".paper-bibliography li")].map((row) => row.textContent);
    expect(rows).toEqual([expect.stringContaining("(2019). U. J."), expect.stringContaining("(2020). T.")]);
  });

  it("writes abbreviations out once and lists them", () => {
    const text = textOf(
      project("\\gls{ki}; \\gls{ki}; \\glspl{ki}; \\acrfull{ki}; \\acrlong{ki}; \\gls{nix}.\n\n\\printglossary[type=\\acronymtype]"),
    );
    expect(text).toContain("K Intelligenz (KI); KI; KIs; K Intelligenz (KI); K Intelligenz; nix?.");
    expect(text).toContain("AbkürzungenKIK Intelligenz");
    const own = textOf(project("\\begin{acronym}[ABC]\\acro{hu}[HU]{Hausarbeit}\\end{acronym}\n\nDie \\ac{hu} und \\ac{hu}."));
    expect(own).toContain("HUHausarbeit");
    expect(own).toContain("Die Hausarbeit (HU) und HU.");
  });

  it("nests quotation marks in the language of the document", () => {
    expect(textOf(project("\\enquote{a \\enquote{b} c}"))).toContain("„a ‚b‘ c“");
    expect(textOf(project("\\enquote{a \\enquote{b} c}", "", "english"))).toContain("“a ‘b’ c”");
  });

  it("lists figures and tables with their short captions", () => {
    const body = parse(compileProject(project(`\\listoffigures\\listoftables\n${NUMBERED}`)).body);
    const lists = [...body.querySelectorAll(".paper-floats")].map((list) => list.textContent);
    expect(lists).toEqual(["Abbildungsverzeichnis1.1A1.2Kurz", "Tabellenverzeichnis1.1T"]);
    // A figure without a caption takes no number.
    expect(textOf(project("\\chapter{X}\\begin{figure}a\\end{figure}\\begin{figure}\\caption{B}\\end{figure}"))).toContain("Abbildung 1.1: B");
  });

  it("puts into the contents what LaTeX puts there", () => {
    const body = parse(
      compileProject(
        project(
          "\\tableofcontents\n\\chapter*{Still}\n\\chapter*{Vorwort}\\addcontentsline{toc}{chapter}{Vorwort}\n\\addchap{Dank}\n\\part{Theorie}\n\\chapter{Eins}\n\\appendix\n\\chapter{Bogen}",
        ),
      ).body,
    );
    expect([...body.querySelectorAll(".paper-toc li")].map((row) => row.textContent)).toEqual([
      "Vorwort",
      "Dank",
      "Teil ITheorie",
      "1Eins",
      "ABogen",
    ]);
  });

  it("shows one head of a long table and its caption", () => {
    const text = textOf(
      project(
        "\\chapter{X}\n\\begin{longtable}{ll}\\caption{Lang}\\label{l}\\\\\\hline Kopf & K\\\\\\endfirsthead Fortsetzung & F\\\\\\endhead Fuß\\\\\\endfoot x & y\\\\\\end{longtable}\nSiehe \\ref{l}.",
      ),
    );
    expect(text).toContain("Tabelle 1.1: LangKopfKxy");
    expect(text).toContain("Siehe 1.1.");
    expect(text).not.toMatch(/Fortsetzung|Fuß|\\end/);
  });

  it("reads a handwritten bibliography", () => {
    const files = {
      "main.tex":
        "\\documentclass{article}\\begin{document}Siehe \\cite{x} und \\cite[S.~2]{y}.\n\\begin{thebibliography}{9}\n\\bibitem{x} Erste \\emph{Quelle}.\n\\bibitem{y} Zweite.\n\\end{thebibliography}\\end{document}",
    };
    expect(textOf(files)).toContain("Siehe [1] und [2, S. 2].");
    expect(textOf(files)).toContain("[1]Erste Quelle.[2]Zweite.");
    expect(compileProject(files).diagnostics).toEqual([]);
  });

  it("knows small commands of real theses", () => {
    const text = textOf(
      project(
        "\\onehalfspacing \\setlength\\parindent{0pt}\\c{c} \\v{s} \\'{\\i} Fran\\c cois H\\\"aus\\-er E"
        + "\"=Mail \"`so\"' \\foreignlanguage{english}{word} \\hyperref[k]{dort} \\textcquote[5]{a}{Zitat} \\index{weg}Ende\\label{k}",
      ),
    );
    expect(text).toContain("ç š í François Häuser E-Mail „so“ word dort „Zitat“ (Müller und Schmidt 2020, S. 5) Ende");
  });

  it("exports the same text", () => {
    const text = toMarkdown(readDocument(project("\\chapter{A}\\gls{ki} nach \\textcite{a}.\n\\printbibliography")));
    expect(text).toContain("K Intelligenz (KI) nach Müller und Schmidt (2020).");
    expect(text).not.toContain("\\[\\]");
  });
});

it("shows chapters in the outline", () => {
  const files = project("\\chapter[Kurz]{Ein \\emph{Titel}}\n\\section{Zwei}\\label{x}\n\\subsection{Drei}\n\\subsubsection{Vier}");
  expect(parseOutline(files).map(({ title, level }) => [title, level])).toEqual([
    ["Ein Titel", 1],
    ["Zwei", 2],
    ["Drei", 3],
  ]);
});
