import type { Template } from "./templates";

/** CVs and a cover letter. No dates or posts are invented: every entry says what belongs there. */

const lebenslauf = String.raw`\documentclass[11pt,a4paper]{scrartcl}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage[ngerman]{babel}
\usepackage{graphicx}
\usepackage{xcolor}
\usepackage{array}
\usepackage[left=2.5cm,right=2cm,top=2cm,bottom=2cm]{geometry}
\usepackage[hidelinks]{hyperref}
\definecolor{akzent}{RGB}{24,78,119}
\setkomafont{section}{\Large\color{akzent}}
\pagestyle{empty}
\setlength{\parindent}{0pt}
\renewcommand{\familydefault}{\sfdefault}

\begin{document}

{\Huge\bfseries Vorname Nachname}

\vspace{0.3cm}
Straße 1, 00000 Ort · Telefonnummer · E-Mail-Adresse

% Ein Foto ist freiwillig. Bild ins Projekt laden und diese Zeile einschalten:
% \includegraphics[width=3.5cm]{foto.jpg}

\section*{Berufserfahrung}
\begin{tabular}{@{}p{3.6cm}p{12cm}@{}}
  MM/JJJJ -- heute & \textbf{Bezeichnung der Stelle}, Unternehmen, Ort \\
   & Wichtigste Aufgabe und ein Ergebnis, das sich belegen lässt \\[1ex]
  MM/JJJJ -- MM/JJJJ & \textbf{Praktikum}, Unternehmen, Ort \\
   & Woran du gearbeitet und was du gelernt hast \\
\end{tabular}

\section*{Ausbildung}
\begin{tabular}{@{}p{3.6cm}p{12cm}@{}}
  MM/JJJJ -- MM/JJJJ & \textbf{Studiengang (Abschluss)}, Hochschule, Ort \\
   & Abschlussarbeit: Titel der Arbeit, Note \\[1ex]
  MM/JJJJ -- MM/JJJJ & \textbf{Abitur}, Name der Schule, Ort \\
\end{tabular}

\section*{Kenntnisse}
\begin{tabular}{@{}p{3.6cm}p{12cm}@{}}
  Sprachen & Deutsch (Muttersprache), Englisch (Niveau) \\
  Software & Programme und wie gut du sie beherrschst \\
  Weiterbildung & Kurse und Zertifikate mit Jahr \\
\end{tabular}

\section*{Ehrenamt und Interessen}
\begin{tabular}{@{}p{3.6cm}p{12cm}@{}}
  seit JJJJ & Tätigkeit, Verein oder Einrichtung \\
\end{tabular}

\vspace{1.5cm}
Ort, TT.MM.JJJJ

\end{document}
`;

const wissenschaftlich = String.raw`\documentclass[11pt,a4paper]{scrartcl}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage[ngerman]{babel}
\usepackage[left=2.5cm,right=2.5cm,top=2.5cm,bottom=2.5cm]{geometry}
\usepackage[hidelinks]{hyperref}
\setlength{\parindent}{0pt}

\begin{document}

\begin{center}
  {\LARGE\bfseries Dr. Vorname Nachname\par}
  \vspace{0.2cm}
  Institut · Hochschule · Ort\par
  E-Mail-Adresse · ORCID: 0000-0000-0000-0000\par
\end{center}

\section*{Forschungsschwerpunkte}
Drei bis fünf Schlagwörter, dazu ein Satz zur aktuellen Forschung.

\section*{Wissenschaftlicher Werdegang}
\begin{description}
  \item[seit MM/JJJJ] Wissenschaftliche Mitarbeit, Institut, Hochschule
  \item[MM/JJJJ -- MM/JJJJ] Promotion, Hochschule. Titel der Dissertation, Betreuung, Note
  \item[MM/JJJJ -- MM/JJJJ] Studium, Fach und Abschluss, Hochschule
\end{description}

\section*{Publikationen}
\subsection*{Zeitschriftenartikel mit Begutachtung}
\begin{enumerate}
  \item Nachname, V.; Nachname, V. (JJJJ): Titel des Artikels. In: Name der Zeitschrift, Band (Heft), Seiten. DOI.
\end{enumerate}

\subsection*{Beiträge zu Konferenzen}
\begin{enumerate}
  \item Nachname, V. (JJJJ): Titel des Beitrags. Name der Konferenz, Ort.
\end{enumerate}

\section*{Lehre}
\begin{description}
  \item[Semester] Titel der Veranstaltung, Art und Umfang, Hochschule
\end{description}

\section*{Drittmittel und Preise}
\begin{description}
  \item[JJJJ] Förderung oder Preis, Institution, Betrag
\end{description}

\section*{Gremien und Gutachten}
\begin{itemize}
  \item Mitarbeit in Gremien oder Fachgesellschaften
  \item Gutachten für Zeitschriften
\end{itemize}

\end{document}
`;

const cv = String.raw`\documentclass[11pt,a4paper]{article}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage[english]{babel}
\usepackage[margin=2.2cm]{geometry}
\usepackage[hidelinks]{hyperref}
\pagestyle{empty}
\setlength{\parindent}{0pt}

\newcommand{\entry}[4]{\textbf{#1}, #2 \hfill #3\par #4\par\medskip}

\begin{document}

\begin{center}
  {\LARGE\bfseries First Last\par}
  \vspace{0.2cm}
  City, Country · phone number · email address\par
\end{center}

\section*{Education}
\entry{Degree in Subject}{Name of the University}{YYYY--YYYY}{Thesis: Title of the thesis. Grade or distinction.}

\entry{Degree in Subject}{Name of the University}{YYYY--YYYY}{Relevant courses or a focus area.}

\section*{Experience}
\entry{Job Title}{Company, City}{MM/YYYY--present}{One result you can back up, starting with a verb.}

\entry{Job Title}{Company, City}{MM/YYYY--MM/YYYY}{What you were responsible for and what changed.}

\section*{Projects}
\begin{itemize}
  \item \textbf{Name of the project}: what it does, your part in it, where to see it
\end{itemize}

\section*{Skills}
\textbf{Languages:} language (level), language (level)\par
\textbf{Tools:} programming languages and software you know well\par

\end{document}
`;

const anschreiben = String.raw`\documentclass[DIN,fontsize=11pt,paper=a4,parskip=half,fromalign=right,foldmarks=false]{scrlttr2}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage[ngerman]{babel}

\setkomavar{fromname}{Vorname Nachname}
\setkomavar{fromaddress}{Straße 1\\ 00000 Ort}
\setkomavar{place}{Ort}
\setkomavar{date}{TT.MM.JJJJ}
\setkomavar{subject}{Bewerbung als Bezeichnung der Stelle}
\setkomavar{signature}{Vorname Nachname}

\begin{document}
\begin{letter}{Name des Unternehmens\\ Vorname Nachname\\ Straße 1\\ 00000 Ort}

\opening{Sehr geehrte Damen und Herren,}

nenne im ersten Satz, warum dich genau diese Stelle interessiert, und verzichte auf Floskeln.

Zeige danach an einem Beispiel aus Studium oder Beruf, dass du die wichtigste Anforderung der
Ausschreibung erfüllst. Eine belegbare Leistung überzeugt mehr als eine Liste von Eigenschaften.

Schreibe zum Schluss, ab wann du anfangen kannst. Eine Gehaltsvorstellung gehört nur hinein, wenn
die Ausschreibung danach fragt.

Über eine Einladung zum Gespräch freue ich mich.

\closing{Mit freundlichen Grüßen}

\encl{Lebenslauf, Zeugnisse}

\end{letter}
\end{document}
`;

export const CAREER_TEMPLATES: Template[] = [
  {
    id: "cv-tabellarisch",
    group: "Lebenslauf",
    name: "Tabellarischer Lebenslauf",
    description: "Eine Seite für Bewerbungen: Berufserfahrung, Ausbildung, Kenntnisse, Ehrenamt.",
    title: "Lebenslauf",
    files: { "main.tex": lebenslauf },
  },
  {
    id: "cv-wissenschaft",
    group: "Lebenslauf",
    name: "Wissenschaftlicher Lebenslauf",
    description: "Mit Forschungsschwerpunkten, Publikationen, Lehre, Drittmitteln und Gremien.",
    title: "Wissenschaftlicher Lebenslauf",
    files: { "main.tex": wissenschaftlich },
  },
  {
    id: "cv-english",
    group: "Lebenslauf",
    name: "Lebenslauf auf Englisch (CV)",
    description: "Eine Seite ohne Foto und Geburtsdatum, wie in Großbritannien und den USA üblich.",
    title: "CV",
    files: { "main.tex": cv },
  },
  {
    id: "anschreiben",
    group: "Lebenslauf",
    name: "Bewerbungsanschreiben",
    description: "Geschäftsbrief mit Anschriftfeld nach DIN, passend zum tabellarischen Lebenslauf.",
    title: "Anschreiben",
    files: { "main.tex": anschreiben },
  },
];
