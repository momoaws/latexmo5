import JSZip from "jszip";

/** Rebuilt exports in the layout Overleaf and Prism document; no real export was available. */

export const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

export const EPS = `%!PS-Adobe-3.0 EPSF-3.0
%%BoundingBox: 0 0 100 60
newpath 5 5 moveto 95 5 lineto 95 55 lineto 5 55 lineto closepath stroke
showpage
%%EOF
`;

/** A valid one-page PDF of 100 × 60 points with one rectangle. */
export const PDF = (() => {
  const drawing = "5 5 90 50 re S";
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 100 60]/Contents 4 0 R/Resources<<>>>>",
    `<</Length ${drawing.length}>>stream\n${drawing}\nendstream`,
  ];
  let text = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const at = text.length;
    text += `${index + 1} 0 obj${object}endobj\n`;
    return at;
  });
  const start = text.length;
  text += `xref\n0 5\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}`;
  return `${text}trailer<</Size 5/Root 1 0 R>>\nstartxref\n${start}\n%%EOF\n`;
})();

const BIB =
  "@book{knuth, author={Knuth, Donald}, title={The TeXbook}, publisher={Addison-Wesley}, year={1984}}\n";

/** Overleaf "Source": files at the top, chapters that include further files, all figure kinds. */
export const overleafExport: Record<string, string> = {
  "main.tex": String.raw`\documentclass{report}
\usepackage[utf8]{inputenc}
\usepackage{graphicx,style/notation}
\graphicspath{{figures/}{figures/photos/}}
\title{Verschachtelte Arbeit}\author{A. Autorin}
\begin{document}\maketitle
\include{chapters/01-intro}
\input chapters/02-method % ohne Klammern
\input{./chapters/03-results.tex}\input{chapters/04-end}
\bibliographystyle{plain}\bibliography{bib/refs}
\end{document}
Alte Notiz nach dem Ende
`,
  "style/notation.sty":
    "\\ProvidesPackage{style/notation}\n\\newcommand{\\R}{\\ensuremath{\\mathrm{R}}}\n",
  "chapters/01-intro.tex": "\\chapter{Einleitung}\n\\input{chapters/parts/motivation}\n",
  "chapters/parts/motivation.tex":
    "\\section{Motivation}\nTiefste Ebene mit \\R{} und \\cite{knuth}.\n% geheime Bemerkung an die Betreuerin\n",
  "chapters/02-method.tex":
    "\\chapter{Methode}\n\\includegraphics[width=3cm]{diagram}\n\\includegraphics[width=3cm]{old/scan.eps}\n",
  "chapters/03-results.tex":
    "\\chapter{Ergebnisse}\n\\includegraphics[width=2cm]{plot}\n100\\% sicher % nicht im Druck\n",
  "chapters/04-end.tex": "\\chapter{Schluss}\nLetztes Kapitel.\n",
  "bib/refs.bib": BIB,
  "figures/diagram.pdf": PDF,
  "figures/old/scan.eps": EPS,
  "figures/photos/plot.png": PNG,
  "figures/photos/unused.png": PNG,
  "output.pdf": PDF,
  "main.log": "x",
};

/** Prism "Export all projects": a folder for each project, chats, and a list of failures. */
export const prismExport: Record<string, string> = {
  "Paper on Nets/main.tex": String.raw`\documentclass{article}
\usepackage{graphicx}
\title{Paper on Nets}\author{A. Author}
\begin{document}\maketitle
\input{sections/intro}
\begin{figure}\includegraphics[width=3cm]{figures/net.pdf}\caption{A net}\label{fig:net}\end{figure}
Figure~\ref{fig:net}.
\bibliographystyle{plain}\bibliography{references}
\end{document}
`,
  "Paper on Nets/sections/intro.tex":
    "\\section{Introduction}\nSee \\cite{knuth}.\\input{sections/deep/more}\n",
  "Paper on Nets/sections/deep/more.tex": "Second level.\n",
  "Paper on Nets/figures/net.pdf": PDF,
  "Paper on Nets/references.bib": BIB,
  "Thesis/thesis.tex":
    "\\documentclass{book}\n\\title{My Thesis}\n\\begin{document}\n\\include{chapters/one}\n\\end{document}\n",
  "Thesis/chapters/one.tex": "\\chapter{One}\nText.\n",
  "conversations/Paper on Nets.json": "[]",
  "export-errors.json": "[]",
};

export async function zipFile(
  entries: Record<string, string | Uint8Array>,
  name = "export.zip",
): Promise<File> {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(entries))
    if (path.endsWith(".png") && typeof content === "string")
      zip.file(path, content, { base64: true });
    else zip.file(path, content);
  return new File([await zip.generateAsync({ type: "blob" })], name);
}
