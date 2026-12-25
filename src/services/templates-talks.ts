import type { Template } from "./templates";

/**
 * Talks and posters in beamer. They use only themes that ship with beamer, so they typeset with
 * every TeX distribution, and drawings instead of picture files where a figure is shown.
 */

const BIB_DE = String.raw`@book{eco2020,
  title = {Wie man eine wissenschaftliche Abschlußarbeit schreibt},
  author = {Eco, Umberto},
  year = {2020},
  edition = {14},
  publisher = {facultas},
  address = {Wien}
}
`;

const BIB_EN = String.raw`@article{lamport1978,
  author  = {Lamport, Leslie},
  title   = {Time, Clocks, and the Ordering of Events in a Distributed System},
  journal = {Communications of the ACM},
  year    = {1978},
  volume  = {21},
  number  = {7},
  pages   = {558--565},
  doi     = {10.1145/359545.359563}
}
`;

const slides = (language: "ngerman" | "english", look: string) => String.raw`\documentclass[aspectratio=169,11pt]{beamer}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage[${language}]{babel}
\usepackage{csquotes}
\usepackage{amsmath,graphicx,booktabs}
\usepackage[numbers]{natbib}

${look}
\setbeamertemplate{navigation symbols}{}
`;

const PLAIN = String.raw`\usetheme{default}
\usefonttheme{structurebold}
\definecolor{akzent}{RGB}{24,78,119}
\setbeamercolor{structure}{fg=akzent}
\setbeamertemplate{footline}[frame number]
\setbeamertemplate{itemize items}[circle]`;

const talk = String.raw`${slides("ngerman", PLAIN)}
\title{Titel des Vortrags}
\subtitle{Seminar: Titel des Seminars}
\author{Vorname Nachname}
\institute{Name der Hochschule}
\date{TT.MM.JJJJ}

\begin{document}

\begin{frame}
  \titlepage
\end{frame}

\begin{frame}{Gliederung}
  \tableofcontents
\end{frame}

\section{Einstieg}
\begin{frame}{Worum geht es?}
  \begin{itemize}
    \item Die Frage, die der Vortrag beantwortet
    \item Warum sie wichtig ist
    \item Was das Publikum am Ende wissen soll
  \end{itemize}
\end{frame}

\section{Hauptteil}
\begin{frame}{Zwei Positionen im Vergleich}
  \begin{columns}[T]
    \begin{column}{0.48\textwidth}
      \begin{block}{Position A}
        Kernaussage in ein bis zwei Sätzen.
      \end{block}
    \end{column}
    \begin{column}{0.48\textwidth}
      \begin{block}{Position B}
        Was dagegen spricht oder sie ergänzt.
      \end{block}
    \end{column}
  \end{columns}
\end{frame}

\begin{frame}{Beleg}
  \begin{quote}
    Hier steht ein kurzes, wörtliches Zitat.
  \end{quote}
  Eine Folie trägt einen Gedanken. Hinweise zum wissenschaftlichen Arbeiten gibt \citet{eco2020}.
\end{frame}

\section{Schluss}
\begin{frame}{Fazit}
  \begin{enumerate}
    \item Antwort auf die Frage vom Anfang
    \item Was offen bleibt
    \item Frage an die Runde
  \end{enumerate}
\end{frame}

\begin{frame}{Literatur}
  \footnotesize
  \bibliographystyle{plainnat}
  \bibliography{references}
\end{frame}

\end{document}
`;

const defence = String.raw`${slides(
  "ngerman",
  String.raw`\usetheme{Madrid}
\definecolor{akzent}{RGB}{31,97,84}
\usecolortheme[named=akzent]{structure}
\setbeamertemplate{itemize items}[circle]`,
)}
\title[Kurztitel]{Titel der Abschlussarbeit}
\subtitle{Kolloquium zur Bachelorarbeit}
\author[V. Nachname]{Vorname Nachname}
\institute[Hochschule]{Name der Hochschule\\ Institut oder Lehrstuhl}
\date{TT.MM.JJJJ}

\begin{document}

\begin{frame}
  \titlepage
\end{frame}

\begin{frame}{Ablauf}
  \tableofcontents
\end{frame}

\section{Motivation und Fragestellung}
\begin{frame}{Ausgangslage}
  \begin{itemize}
    \item Welches Problem gibt es, und wen betrifft es?
    \item Was ist bekannt, und wo liegt die Lücke?
  \end{itemize}
  \begin{block}{Forschungsfrage}
    Die Frage der Arbeit in einem Satz.
  \end{block}
\end{frame}

\section{Vorgehen}
\begin{frame}{Methode}
  \begin{enumerate}
    \item Daten und Material
    \item Auswertung
    \item Prüfung der Ergebnisse
  \end{enumerate}
\end{frame}

\section{Ergebnisse}
\begin{frame}{Wichtigstes Ergebnis}
  \begin{table}
    \centering
    \caption{Eigene Werte eintragen}
    \begin{tabular}{lcc}
      \toprule
      Verfahren & Kennzahl 1 & Kennzahl 2 \\
      \midrule
      Vergleich & -- & -- \\
      Eigener Ansatz & -- & -- \\
      \bottomrule
    \end{tabular}
  \end{table}
\end{frame}

\begin{frame}{Einordnung}
  \begin{columns}[T]
    \begin{column}{0.48\textwidth}
      \begin{exampleblock}{Was die Arbeit zeigt}
        Beitrag in ein bis zwei Sätzen.
      \end{exampleblock}
    \end{column}
    \begin{column}{0.48\textwidth}
      \begin{alertblock}{Grenzen}
        Was die Ergebnisse nicht aussagen.
      \end{alertblock}
    \end{column}
  \end{columns}
\end{frame}

\section{Fazit}
\begin{frame}{Fazit und Ausblick}
  \begin{itemize}
    \item Antwort auf die Forschungsfrage
    \item Nächste sinnvolle Schritte
  \end{itemize}
\end{frame}

\begin{frame}{Literatur}
  \footnotesize
  Hinweise zum Aufbau einer Abschlussarbeit gibt \citet{eco2020}.
  \bibliographystyle{plainnat}
  \bibliography{references}
\end{frame}

% Folien nach \appendix sind für Rückfragen gedacht.
\appendix
\begin{frame}{Zusatzfolie: Details zur Methode}
  Einzelheiten, nach denen in der Diskussion gefragt werden könnte.
\end{frame}

\end{document}
`;

const conference = String.raw`${slides(
  "english",
  String.raw`\usetheme{default}
\usefonttheme{professionalfonts}
\definecolor{accent}{RGB}{140,45,25}
\setbeamercolor{structure}{fg=accent}
\setbeamercolor{frametitle}{fg=white,bg=accent}
\setbeamertemplate{footline}[frame number]
\setbeamertemplate{itemize items}[square]`,
)}
\title{Title of Your Talk}
\subtitle{Name of the Conference}
\author{First Author \and Second Author}
\institute{Name of the University}
\date{Month Year}

\begin{document}

\begin{frame}
  \titlepage
\end{frame}

\begin{frame}{The problem in one slide}
  \begin{itemize}
    \item What is difficult today, and for whom
    \item Why existing approaches fall short
    \item What this talk contributes
  \end{itemize}
\end{frame}

\begin{frame}{Background}
  Name the work you build on, for example the ordering of events in distributed
  systems \citep{lamport1978}.
  \begin{block}{Key idea}
    State the idea in one sentence before you explain it.
  \end{block}
\end{frame}

\begin{frame}{Approach}
  \begin{columns}[T]
    \begin{column}{0.48\textwidth}
      \begin{enumerate}
        \item First step
        \item Second step
        \item Third step
      \end{enumerate}
    \end{column}
    \begin{column}{0.48\textwidth}
      The central quantity is
      \begin{equation*}
        \bar{x} = \frac{1}{n} \sum_{i=1}^{n} x_i .
      \end{equation*}
    \end{column}
  \end{columns}
\end{frame}

\begin{frame}{Results}
  \begin{table}
    \centering
    \caption{Replace with your own numbers}
    \begin{tabular}{lcc}
      \toprule
      Method & Metric 1 & Metric 2 \\
      \midrule
      Baseline & -- & -- \\
      Ours & -- & -- \\
      \bottomrule
    \end{tabular}
  \end{table}
\end{frame}

\begin{frame}{Take-away}
  \begin{enumerate}
    \item The one result people should remember
    \item What it does not show
    \item Where to find paper, code and data
  \end{enumerate}
\end{frame}

\begin{frame}{References}
  \footnotesize
  \bibliographystyle{plainnat}
  \bibliography{references}
\end{frame}

\end{document}
`;

const lecture = String.raw`% Handzettel ohne Einblendungen: "handout" zu den Optionen der Klasse hinzufügen.
${slides(
  "ngerman",
  String.raw`\usetheme{Frankfurt}
\definecolor{akzent}{RGB}{72,61,139}
\usecolortheme[named=akzent]{structure}
\setbeamertemplate{footline}[frame number]
\newtheorem{satz}{Satz}
\theoremstyle{definition}
\newtheorem{aufgabe}{Aufgabe}`,
)}
\title{Titel der Vorlesung}
\subtitle{Kapitel 1: Thema der Sitzung}
\author{Vorname Nachname}
\institute{Name der Hochschule}
\date{Semester}

\begin{document}

\begin{frame}
  \titlepage
\end{frame}

\begin{frame}{Lernziele}
  Nach dieser Sitzung kannst du
  \begin{itemize}
    \item den zentralen Begriff erklären,
    \item den Satz anwenden,
    \item typische Fehler erkennen.
  \end{itemize}
\end{frame}

\section{Grundlagen}
\begin{frame}{Begriff und Satz}
  \begin{block}{Arithmetisches Mittel}
    Für Zahlen $x_1, \dots, x_n$ heißt $\bar{x} = \frac{1}{n}\sum_{i=1}^{n} x_i$ ihr arithmetisches Mittel.
  \end{block}
  \pause
  \begin{satz}
    Die Summe der Abweichungen vom Mittelwert ist null: $\sum_{i=1}^{n} (x_i - \bar{x}) = 0$.
  \end{satz}
\end{frame}

\begin{frame}{Beweis}
  \begin{align*}
    \sum_{i=1}^{n} (x_i - \bar{x}) &= \sum_{i=1}^{n} x_i - n\bar{x} \\
    &= n\bar{x} - n\bar{x} = 0
  \end{align*}
\end{frame}

\section{Übung}
\begin{frame}{Zum Mitrechnen}
  \begin{aufgabe}
    Berechne das Mittel der Zahlen 2, 4 und 9 und prüfe den Satz an diesem Beispiel.
  \end{aufgabe}
  \pause
  \begin{exampleblock}{Lösung}
    Das Mittel ist 5, die Abweichungen sind $-3$, $-1$ und $4$. Ihre Summe ist null.
  \end{exampleblock}
\end{frame}

\begin{frame}{Bis zur nächsten Sitzung}
  \begin{itemize}
    \item Übungsblatt bearbeiten
    \item Nachlesen, zum Beispiel in \citet{eco2020}
  \end{itemize}
  \footnotesize
  \bibliographystyle{plainnat}
  \bibliography{references}
\end{frame}

\end{document}
`;

const poster = (
  language: "ngerman" | "english",
  size: string,
  accent: string,
  body: string,
) => String.raw`\documentclass{beamer}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage[${language}]{babel}
\usepackage{csquotes}
\usepackage[${size}]{beamerposter}
\usepackage{amsmath,graphicx,booktabs}
\usepackage[numbers]{natbib}

\definecolor{akzent}{RGB}{${accent}}
\usetheme{default}
\setbeamercolor{structure}{fg=akzent}
\setbeamercolor{block title}{fg=white,bg=akzent}
\setbeamercolor{block body}{bg=akzent!6}
\setbeamercolor{block title alerted}{fg=white,bg=red!65!black}
\setbeamercolor{block body alerted}{bg=red!6}
\setbeamerfont{block title}{series=\bfseries,size=\large}
\setbeamertemplate{navigation symbols}{}
\setbeamertemplate{itemize items}[circle]
\setbeamertemplate{caption}[numbered]
\setlength{\leftmargini}{1.8em}

${body}`;

const posterDe = poster(
  "ngerman",
  "size=a0,orientation=portrait,scale=1.9",
  "24,78,119",
  String.raw`\begin{document}
\begin{frame}[t]
\vspace{1.5cm}
\begin{center}
  {\Huge\bfseries Titel des Posters\par}
  \vspace{1cm}
  {\Large Vorname Nachname, Vorname Nachname\par}
  \vspace{0.5cm}
  {\large Name der Hochschule, Institut oder Lehrstuhl\par}
\end{center}
\vspace{2cm}

\begin{columns}[T]
  \begin{column}{0.46\textwidth}
    \begin{block}{Worum geht es?}
      Zwei bis drei Sätze, die auch ohne Vorwissen verständlich sind.
      \begin{itemize}
        \item Welches Problem wird gelöst?
        \item Welche Frage beantwortet das Poster?
      \end{itemize}
    \end{block}
    \vspace{1.5cm}
    \begin{block}{Methode}
      Beschreibe Daten und Vorgehen in wenigen Schritten.
      \begin{enumerate}
        \item Erhebung
        \item Auswertung
        \item Prüfung
      \end{enumerate}
    \end{block}
    \vspace{1.5cm}
    \begin{block}{Zentrale Formel}
      \begin{equation}
        \bar{x} = \frac{1}{n} \sum_{i=1}^{n} x_i
      \end{equation}
    \end{block}
  \end{column}
  \begin{column}{0.46\textwidth}
    \begin{block}{Ergebnisse}
      Hier ist Platz für die wichtigste Abbildung oder Tabelle.
      \begin{table}
        \centering
        \caption{Eigene Werte eintragen}
        \begin{tabular}{lcc}
          \toprule
          Gruppe & Kennzahl 1 & Kennzahl 2 \\
          \midrule
          A & -- & -- \\
          B & -- & -- \\
          \bottomrule
        \end{tabular}
      \end{table}
    \end{block}
    \vspace{1.5cm}
    \begin{alertblock}{Fazit}
      Die eine Aussage, die man sich merken soll.
    \end{alertblock}
    \vspace{1.5cm}
    \begin{block}{Literatur und Kontakt}
      Hinweise zum wissenschaftlichen Arbeiten gibt \citet{eco2020}.

      \vspace{1cm}
      {\small
      \bibliographystyle{plainnat}
      \bibliography{references}}

      \vspace{1cm}
      Kontakt: E-Mail-Adresse
    \end{block}
  \end{column}
\end{columns}
\end{frame}
\end{document}
`,
);

const posterEn = poster(
  "english",
  "size=a0,orientation=landscape,scale=1.7",
  "140,45,25",
  String.raw`\begin{document}
\begin{frame}[t]
\vspace{1cm}
\begin{center}
  {\Huge\bfseries Title of Your Poster\par}
  \vspace{0.8cm}
  {\Large First Author, Second Author\par}
  \vspace{0.4cm}
  {\large Name of the University, Name of the Conference\par}
\end{center}
\vspace{1.5cm}

\begin{columns}[T]
  \begin{column}{0.3\textwidth}
    \begin{block}{Motivation}
      Two or three sentences that people outside your field understand.
      \begin{itemize}
        \item What is the problem?
        \item What does this poster answer?
      \end{itemize}
    \end{block}
    \vspace{1.2cm}
    \begin{block}{Background}
      Name the work you build on, such as \citet{lamport1978}.
    \end{block}
  \end{column}
  \begin{column}{0.3\textwidth}
    \begin{block}{Method}
      \begin{enumerate}
        \item Data and material
        \item Analysis
        \item Validation
      \end{enumerate}
      \begin{equation}
        \bar{x} = \frac{1}{n} \sum_{i=1}^{n} x_i
      \end{equation}
    \end{block}
    \vspace{1.2cm}
    \begin{alertblock}{Take-away}
      The one sentence people should remember.
    \end{alertblock}
  \end{column}
  \begin{column}{0.3\textwidth}
    \begin{block}{Results}
      This is the place for your most important figure or table.
      \begin{table}
        \centering
        \caption{Replace with your own numbers}
        \begin{tabular}{lcc}
          \toprule
          Method & Metric 1 & Metric 2 \\
          \midrule
          Baseline & -- & -- \\
          Ours & -- & -- \\
          \bottomrule
        \end{tabular}
      \end{table}
    \end{block}
    \vspace{1.2cm}
    \begin{block}{References and contact}
      {\small
      \bibliographystyle{plainnat}
      \bibliography{references}}

      \vspace{0.8cm}
      Contact: email address
    \end{block}
  \end{column}
\end{columns}
\end{frame}
\end{document}
`,
);

export const TALK_TEMPLATES: Template[] = [
  {
    id: "beamer-vortrag",
    group: "Präsentation",
    name: "Seminarvortrag",
    description: "Schlichte Folien im Format 16:9 mit Gliederung, Vergleich, Zitat und Literatur.",
    title: "Seminarvortrag",
    files: { "main.tex": talk, "references.bib": BIB_DE },
  },
  {
    id: "beamer-kolloquium",
    group: "Präsentation",
    name: "Kolloquium zur Abschlussarbeit",
    description: "Verteidigung mit Forschungsfrage, Methode, Ergebnissen, Grenzen und Zusatzfolien für Rückfragen.",
    title: "Kolloquium",
    files: { "main.tex": defence, "references.bib": BIB_DE },
  },
  {
    id: "beamer-vorlesung",
    group: "Präsentation",
    name: "Vorlesung oder Übung",
    description: "Folien mit Lernzielen, Sätzen, Aufgaben und Lösungen, die nacheinander erscheinen.",
    title: "Vorlesung",
    files: { "main.tex": lecture, "references.bib": BIB_DE },
  },
  {
    id: "beamer-conference",
    group: "Präsentation",
    name: "Konferenzvortrag (Englisch)",
    description: "Kurzer englischer Vortrag: Problem, Idee, Ergebnisse und eine Kernaussage.",
    title: "Konferenzvortrag",
    files: { "main.tex": conference, "references.bib": BIB_EN },
  },
  {
    id: "poster-hochformat",
    group: "Poster",
    name: "Poster A0 Hochformat",
    description: "Wissenschaftliches Poster mit zwei Spalten, Tabelle und hervorgehobenem Fazit.",
    title: "Poster",
    files: { "main.tex": posterDe, "references.bib": BIB_DE },
  },
  {
    id: "poster-landscape",
    group: "Poster",
    name: "Konferenzposter A0 Querformat (Englisch)",
    description: "Englisches Poster mit drei Spalten für Motivation, Methode und Ergebnisse.",
    title: "Konferenzposter",
    files: { "main.tex": posterEn, "references.bib": BIB_EN },
  },
];
