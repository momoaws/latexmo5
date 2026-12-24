import { language } from "@/lib/i18n";
import type { ProposedDiff } from "./gemini";

export const starterFiles: Record<string, string> = {
  "main.tex": String.raw`\documentclass[11pt,a4paper]{article}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[ngerman]{babel}
\usepackage{amsmath,graphicx}
\usepackage{natbib}
\usepackage[margin=2.5cm]{geometry}

\title{KI-gestütztes Schreiben und die\ Produktivität von Studierenden}
\author{Anna Weber \and Lukas Fischer}
\date{20. Dezember 2026}

\begin{document}
\maketitle

\begin{abstract}
Künstliche Intelligenz verändert das akademische Schreiben.
Diese Arbeit untersucht, wie KI-gestützte Schreibwerkzeuge
 die Produktivität von Studierenden beeinflussen. Im Fokus
stehen Schreibqualität, kognitive Entlastung und akademische
Integrität. Unsere Ergebnisse zeigen: Der reflektierte Einsatz
von KI kann Schreibprozesse unterstützen, ersetzt jedoch
nicht das eigenständige wissenschaftliche Denken.
\end{abstract}

\section{Einleitung}
Wissenschaftliches Schreiben ist ein wesentlicher Bestandteil
der universitären Ausbildung. Es verlangt nicht nur fachliche
Kenntnisse, sondern auch die Fähigkeit, komplexe Gedanken
klar und nachvollziehbar zu formulieren.

KI-gestützte Werkzeuge bieten neue Möglichkeiten: Sie helfen
bei der Strukturierung von Argumenten, der sprachlichen
Überarbeitung und dem Umgang mit Schreibblockaden.
Dabei ist eine kritische Auseinandersetzung mit ihren Grenzen
unerlässlich \cite{einstein1905}.

\input{chapters/methodik.tex}

\section{Ergebnisse und Diskussion}
Die Produktivität wird als Verhältnis zwischen der Qualität
des Textes und der investierten Zeit operationalisiert:
\begin{equation}
P = \frac{Q_{\mathrm{Text}}}{t_{\mathrm{Schreiben}}}
\end{equation}
Die Ergebnisse deuten auf eine Verbesserung der Effizienz hin.
Eine weiterführende Studie wird diskutiert
\cite{fake_hallucination2026}.

\section{Fazit}
KI sollte als unterstützendes Werkzeug verstanden werden.
Transparenz, Quellenprüfung und eigenständige Reflexion
bleiben die Grundlage guter wissenschaftlicher Praxis.

\bibliographystyle{plainnat}
\bibliography{references}
\end{document}`,
  "chapters/methodik.tex": String.raw`\section{Methodik}
Für die Untersuchung wurde ein Mixed-Methods-Ansatz gewählt.
Insgesamt 120 Studierende nahmen an einer kontrollierten
Schreibaufgabe teil. Die Experimentalgruppe nutzte ein
KI-gestütztes Werkzeug, die Kontrollgruppe schrieb ohne KI.

\subsection{Studiendesign}
Die Teilnehmenden wurden zufällig den beiden Gruppen
zugeteilt. Schreibzeit und Textqualität wurden unabhängig
voneinander erhoben. Zwei Gutachter bewerteten die Texte
anhand eines standardisierten Kriterienkatalogs.

\subsection{Auswertung}
Die Auswertung kombiniert deskriptive Statistiken mit
qualitativen Interviews zur wahrgenommenen Entlastung.`,
  "references.bib": `@article{einstein1905,
  author = {Einstein, Albert},
  title = {Zur Elektrodynamik bewegter Körper},
  journal = {Annalen der Physik},
  year = {1905},
  volume = {322},
  pages = {891--921},
  doi = {10.1002/andp.19053221004}
}`,
};
export const introductionOriginal =
  "Wissenschaftliches Schreiben ist ein wesentlicher Bestandteil\nder universitären Ausbildung. Es verlangt nicht nur fachliche\nKenntnisse, sondern auch die Fähigkeit, komplexe Gedanken\nklar und nachvollziehbar zu formulieren.";
export const introductionImproved =
  "Wissenschaftliches Schreiben ist ein zentraler Bestandteil\nder universitären Ausbildung und ein Prozess der Wissensbildung.\nEs verbindet fachliche Expertise mit der Fähigkeit, komplexe\nGedanken präzise, strukturiert und nachvollziehbar zu formulieren.\nDiese Arbeit untersucht, inwiefern KI-gestützte Werkzeuge diesen\nProzess unterstützen und welche Grenzen dabei zu beachten sind.";

export const starterFilesEn: Record<string, string> = {
  "main.tex": String.raw`\documentclass[11pt,a4paper]{article}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{amsmath,graphicx}
\usepackage{natbib}
\usepackage[margin=2.5cm]{geometry}

\title{AI-Assisted Writing and\\ Student Productivity}
\author{Anna Weber \and Lukas Fischer}
\date{20 December 2026}

\begin{document}
\maketitle

\begin{abstract}
Artificial intelligence is changing academic writing. This paper
examines how AI-assisted writing tools affect the productivity
of students. It focuses on writing quality, cognitive relief and
academic integrity. Our results show that the considered use of
AI can support the writing process, but does not replace
independent scientific thinking.
\end{abstract}

\section{Introduction}
Academic writing is an essential part of a university education.
It calls for subject knowledge, and also for the ability to
express complex ideas clearly and in a way others can follow.

AI-assisted tools open up new options: they help with
structuring arguments, revising language and getting past
writer's block. A critical look at their limits remains
indispensable \cite{einstein1905}.

\input{chapters/methods.tex}

\section{Results and Discussion}
Productivity is defined as the ratio between the quality of
the text and the time invested:
\begin{equation}
P = \frac{Q_{\mathrm{text}}}{t_{\mathrm{writing}}}
\end{equation}
The results point to an improvement in efficiency.
A follow-up study is under discussion
\cite{fake_hallucination2026}.

\section{Conclusion}
AI should be understood as a supporting tool. Transparency,
checking sources and independent reflection remain the basis
of good scientific practice.

\bibliographystyle{plainnat}
\bibliography{references}
\end{document}`,
  "chapters/methods.tex": String.raw`\section{Methods}
The study used a mixed-methods approach. A total of 120 students
took part in a controlled writing task. The experimental group
used an AI-assisted tool, the control group wrote without AI.

\subsection{Study Design}
Participants were assigned to the two groups at random. Writing
time and text quality were measured independently of each other.
Two reviewers rated the texts against a standardised set of
criteria.

\subsection{Analysis}
The analysis combines descriptive statistics with qualitative
interviews on the relief participants perceived.`,
  "references.bib": starterFiles["references.bib"] ?? "",
};
const introductionOriginalEn =
  "Academic writing is an essential part of a university education.\nIt calls for subject knowledge, and also for the ability to\nexpress complex ideas clearly and in a way others can follow.";
const introductionImprovedEn =
  "Academic writing is a central part of a university education and\na way of building knowledge. It combines subject expertise with\nthe ability to express complex ideas precisely and in a clear\nstructure. This paper examines how far AI-assisted tools support\nthis process and which limits need to be kept in mind.";

/** The example a new project starts with, in the language of the interface. */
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
      title: "Einleitung präzisieren",
      original: introductionOriginal,
      replacement: introductionImproved,
      reason:
        "Ein konkreterer Einstieg verbindet den wissenschaftlichen Kontext mit deiner Forschungsfrage. Dies ist ein Beispielvorschlag, keine KI-generierte Antwort.",
    };
  if (main.includes(introductionOriginalEn))
    return {
      file: "main.tex",
      title: "Sharpen the introduction",
      original: introductionOriginalEn,
      replacement: introductionImprovedEn,
      reason:
        "A more specific opening ties the academic context to your research question. This is a sample suggestion, not an answer written by AI.",
    };
  return null;
}
