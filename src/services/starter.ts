import { language } from "@/lib/i18n";
import type { ProjectData } from "./cloud";
import type { ProposedDiff } from "./gemini";

/** Looked up in Crossref; the sample must never show a source that does not exist. */
const SAMPLE_BIB = `@article{knuth1984,
  author = {Knuth, Donald E.},
  title = {Literate Programming},
  journal = {The Computer Journal},
  year = {1984},
  volume = {27},
  number = {2},
  pages = {97--111},
  doi = {10.1093/comjnl/27.2.97}
}
`;

/** The sample is a short tour of the studio: no invented study, authors or sources. */
export const starterFiles: Record<string, string> = {
  "main.tex": String.raw`\documentclass[11pt,a4paper]{article}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[ngerman]{babel}
\usepackage{amsmath,graphicx,booktabs}
\usepackage{natbib}
\usepackage[margin=2.5cm]{geometry}

\title{Ein kurzer Rundgang}
\author{Dein Name}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
Dieses Dokument zeigt an kleinen Beispielen, wie eine Arbeit
in \LaTeX{} aufgebaut ist. Du kannst alles ändern und löschen.
\end{abstract}

\section{Text schreiben}
Links steht der Quelltext, rechts die Vorschau. Wenn du links
etwas änderst, siehst du es kurz darauf auf der rechten Seite.

Eine leere Zeile beginnt einen neuen Absatz. Wörter lassen sich
\textbf{fett} oder \emph{kursiv} setzen, und jede Überschrift
erscheint von selbst in der Gliederung.

\input{chapters/formeln.tex}

\section{Quellen angeben}
Quellen stehen in der Datei \verb|references.bib|. Im Text
nennst du nur ihren Schlüssel: Programme lassen sich als Texte
verstehen, die für Menschen geschrieben sind \citep{knuth1984}.
Das Literaturverzeichnis am Ende entsteht daraus von selbst.

\section{Wie es weitergeht}
Unter \emph{Meine Projekte} beginnst du dein eigenes Dokument, leer
oder mit einer Vorlage für deine Arbeit.

\bibliographystyle{plainnat}
\bibliography{references}
\end{document}
`,
  "chapters/formeln.tex": String.raw`\section{Formeln und Tabellen}
Lange Arbeiten verteilt man auf mehrere Dateien. Dieser
Abschnitt steht in einer eigenen Datei im Ordner chapters.

\subsection{Eine Formel}
Gleichungen werden von selbst nummeriert. Der Mittelwert ist
\begin{equation}
\bar{x} = \frac{1}{n} \sum_{i=1}^{n} x_i
\label{eq:mittelwert}
\end{equation}
und im Text verweist du mit einem Befehl auf
Gleichung~\ref{eq:mittelwert}.

\subsection{Eine Tabelle}
\begin{table}[h]
\centering
\caption{Häufige Befehle}
\begin{tabular}{ll}
\toprule
Zweck & Befehl \\
\midrule
Überschrift & \verb|\section| \\
Quelle & \verb|\citep| \\
Verweis & \verb|\ref| \\
\bottomrule
\end{tabular}
\end{table}
`,
  "references.bib": SAMPLE_BIB,
};
const introductionOriginal =
  "Links steht der Quelltext, rechts die Vorschau. Wenn du links\netwas änderst, siehst du es kurz darauf auf der rechten Seite.";
const introductionImproved =
  "Links steht der Quelltext, rechts die Vorschau. Jede Änderung\nauf der linken Seite erscheint kurz darauf rechts.";

export const starterFilesEn: Record<string, string> = {
  "main.tex": String.raw`\documentclass[11pt,a4paper]{article}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[english]{babel}
\usepackage{amsmath,graphicx,booktabs}
\usepackage{natbib}
\usepackage[margin=2.5cm]{geometry}

\title{A Short Tour}
\author{Your name}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
This document uses small examples to show how a paper is built
in \LaTeX{}. You can change and delete everything in it.
\end{abstract}

\section{Writing Text}
The source is on the left, the preview on the right. When you
change something on the left, you see it on the right shortly after.

An empty line starts a new paragraph. Words can be set in
\textbf{bold} or \emph{italics}, and every heading appears in
the outline by itself.

\input{chapters/formulas.tex}

\section{Citing Sources}
Sources are kept in the file \verb|references.bib|. In the text
you only give their key: programs can be seen as texts written
for people to read \citep{knuth1984}. The bibliography at the end
is made from these entries.

\section{What Comes Next}
Under \emph{My projects} you start your own document, empty or with a
template for your paper.

\bibliographystyle{plainnat}
\bibliography{references}
\end{document}
`,
  "chapters/formulas.tex": String.raw`\section{Formulas and Tables}
Long papers are split into several files. This section is in a
file of its own in the folder chapters.

\subsection{A Formula}
Equations are numbered by themselves. The mean is
\begin{equation}
\bar{x} = \frac{1}{n} \sum_{i=1}^{n} x_i
\label{eq:mean}
\end{equation}
and one command in the text refers to
Equation~\ref{eq:mean}.

\subsection{A Table}
\begin{table}[h]
\centering
\caption{Common commands}
\begin{tabular}{ll}
\toprule
Purpose & Command \\
\midrule
Heading & \verb|\section| \\
Source & \verb|\citep| \\
Reference & \verb|\ref| \\
\bottomrule
\end{tabular}
\end{table}
`,
  "references.bib": SAMPLE_BIB,
};
const introductionOriginalEn =
  "The source is on the left, the preview on the right. When you\nchange something on the left, you see it on the right shortly after.";
const introductionImprovedEn =
  "The source is on the left, the preview on the right. Every change\non the left shows up on the right a moment later.";

/** The sample project, in the language of the interface. Opens only when somebody asks for it. */
export const starterProject = (): Record<string, string> => ({
  ...(language() === "en" ? starterFilesEn : starterFiles),
});

/** What a new project starts with: a frame to write in, without the example's text. */
export const blankProject = (spoken = language()): Record<string, string> => {
  const english = spoken === "en";
  return {
    "main.tex": String.raw`\documentclass[11pt,a4paper]{article}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[${english ? "english" : "ngerman"}]{babel}
\usepackage{amsmath,graphicx}
\usepackage{natbib}
\usepackage[margin=2.5cm]{geometry}

\title{${english ? "Title of your paper" : "Titel deiner Arbeit"}}
\author{${english ? "Your name" : "Dein Name"}}
\date{\today}

\begin{document}
\maketitle

\section{${english ? "Introduction" : "Einleitung"}}
${english ? "Start writing here." : "Hier beginnt dein Text."}

% ${english ? "Remove the percent signs once you cite something:" : "Sobald du etwas zitierst, die Prozentzeichen entfernen:"}
% \bibliographystyle{plainnat}
% \bibliography{references}
\end{document}
`,
    "references.bib": "",
  };
};

/** The same untouched example or empty frame in the language of the interface, or null. */
export function inInterfaceLanguage(files: Record<string, string>): Record<string, string> | null {
  const names = Object.keys(files);
  const same = (other: Record<string, string>) =>
    names.length === Object.keys(other).length && names.every((name) => files[name] === other[name]);
  const other = language() === "en" ? "de" : "en";
  if (same(other === "en" ? starterFilesEn : starterFiles)) return starterProject();
  return same(blankProject(other)) ? blankProject() : null;
}

/**
 * The empty frame a new browser starts with, before anything was chosen, written or named. It is
 * not a project of the visitor yet: the list leaves it out and nothing keeps it.
 */
export const isBlankStart = (project: Pick<ProjectData, "title" | "files" | "messages">): boolean =>
  /^(?:Neues Projekt|New project)$/.test(project.title) &&
  !project.messages.length &&
  Object.keys(project.files).length === 2 &&
  (["de", "en"] as const).some((spoken) =>
    Object.entries(blankProject(spoken)).every(([name, text]) => project.files[name] === text),
  );

/** Whether these files are still an example nobody has written in. */
export const isStarter = (files: Record<string, string>): boolean =>
  [starterFiles, starterFilesEn].some((example) => {
    const names = Object.keys(files);
    return (
      names.length === Object.keys(example).length &&
      names.every((name) => files[name] === example[name])
    );
  });

/** The sample suggestion shown while the example's introduction is unchanged. */
export function exampleDiff(main: string): ProposedDiff | null {
  if (main.includes(introductionOriginal))
    return {
      file: "main.tex",
      title: "Ersten Absatz straffen",
      original: introductionOriginal,
      replacement: introductionImproved,
      reason:
        "So sehen Vorschläge der KI aus: alt und neu im Vergleich, zum Übernehmen oder Verwerfen. Dieser hier ist ein festes Beispiel, keine Antwort einer KI.",
    };
  if (main.includes(introductionOriginalEn))
    return {
      file: "main.tex",
      title: "Tighten the first paragraph",
      original: introductionOriginalEn,
      replacement: introductionImprovedEn,
      reason:
        "This is what suggestions from the AI look like: old and new side by side, to accept or discard. This one is a fixed sample, not an answer written by AI.",
    };
  return null;
}
