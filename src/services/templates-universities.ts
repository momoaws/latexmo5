import type { Template } from "./templates";

/**
 * Theses that follow what each faculty publishes about title page, front matter and declaration.
 * Every template names its source; none of them is approved by the university.
 */

const CHECKED = "23.12.2026";

const BIB = String.raw`@book{eco2020,
  title = {Wie man eine wissenschaftliche Abschlußarbeit schreibt},
  author = {Eco, Umberto},
  year = {2020},
  edition = {14},
  publisher = {facultas},
  address = {Wien}
}
`;

type Parts = {
  /** Lines for the top of main.tex on where the layout comes from. */
  origin: string[];
  classOptions?: string;
  /** Everything between \begin{document} and the table of contents. */
  front: string;
  /** Pages after the bibliography. */
  back: string;
};

const CHAPTERS: Record<string, string> = {
  "kapitel/einleitung.tex": String.raw`\chapter{Einleitung}
\section{Motivation}
Beschreibe, warum das Thema wichtig ist und welche Lücke die Arbeit schließt.

\section{Zielsetzung}
Formuliere die Forschungsfrage so genau, dass sie am Ende beantwortet werden kann.

\section{Aufbau der Arbeit}
Gib einen kurzen Überblick über die folgenden Kapitel.
`,
  "kapitel/grundlagen.tex": String.raw`\chapter{Grundlagen}
\section{Begriffe}
Kläre die zentralen Begriffe. Hinweise zum wissenschaftlichen Arbeiten gibt \citet{eco2020}.

\section{Verwandte Arbeiten}
Ordne die wichtigsten Arbeiten ein und zeige, woran deine Arbeit anknüpft.
`,
  "kapitel/methode.tex": String.raw`\chapter{Methode}
Beschreibe Vorgehen, Daten und Auswertung so, dass andere die Arbeit nachvollziehen können.
`,
  "kapitel/ergebnisse.tex": String.raw`\chapter{Ergebnisse und Diskussion}
Stelle die Ergebnisse dar, vergleiche sie mit der Literatur und benenne Grenzen der Arbeit.
`,
  "kapitel/fazit.tex": String.raw`\chapter{Fazit und Ausblick}
Beantworte die Forschungsfrage und zeige, welche Fragen offen bleiben.
`,
};

const files = (parts: Parts): Record<string, string> => ({
  "main.tex": String.raw`${parts.origin.map((line) => `% ${line}`).join("\n")}
% Inoffizielle Vorlage, geprüft am ${CHECKED}. Es gelten Prüfungsordnung und Absprachen mit der Betreuung.
\documentclass[${parts.classOptions ?? "11pt,a4paper,oneside"},parskip=half,bibliography=totoc]{scrreprt}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage[english,ngerman]{babel}
\usepackage{csquotes}
\usepackage{amsmath,graphicx,booktabs}
\usepackage{setspace}
\usepackage[left=3cm,right=2.5cm,top=2.5cm,bottom=2.5cm]{geometry}
\usepackage[numbers]{natbib}
\usepackage[hidelinks]{hyperref}
\onehalfspacing

\begin{document}
\pagenumbering{roman}
${parts.front}
\tableofcontents
\cleardoublepage
\pagenumbering{arabic}

\input{kapitel/einleitung}
\input{kapitel/grundlagen}
\input{kapitel/methode}
\input{kapitel/ergebnisse}
\input{kapitel/fazit}

\bibliographystyle{plainnat}
\bibliography{references}

${parts.back}
\end{document}
`,
  ...CHAPTERS,
  "references.bib": BIB,
});

const abstracts = (hint: string) => String.raw`\chapter*{Zusammenfassung}
${hint}

\begin{otherlanguage}{english}
\chapter*{Abstract}
English version of the summary with the same content.
\end{otherlanguage}
`;

const SIGNATURE = String.raw`
\vspace{2cm}
\noindent Ort, Datum \hfill Unterschrift
`;

const TUM_COVER = String.raw`  {\Large Technische Universität München\par}
  \vspace{0.5cm}
  {\large School of Computation, Information and Technology\par}
  {\large -- Informatik --\par}
  \vspace{3cm}
  {\Large Bachelorarbeit in Informatik\par}
  \vspace{1.5cm}`;

const tum = files({
  origin: [
    "TU München, School of Computation, Information and Technology, Informatik.",
    "Quelle: https://www.cit.tum.de/cit/studium/studierende/abschlussarbeit-abschluss/informatik/",
    "Matrikelnummer, Geburtsdatum, Firmenname und Firmenlogo dürfen nicht in der Arbeit stehen.",
  ],
  front: String.raw`% Äußeres Deckblatt: Titel in der Sprache der Arbeit
\begin{titlepage}
  \centering
${TUM_COVER}
  {\huge\bfseries Titel der Arbeit\par}
  \vspace{2cm}
  {\Large Vorname Nachname\par}
  \vfill
\end{titlepage}

% Seite 1: Angaben des Deckblatts, dazu beide Titel, Prüfung, Betreuung und Abgabe
\begin{titlepage}
  \centering
${TUM_COVER}
  {\LARGE\bfseries Titel der Arbeit auf Deutsch\par}
  \vspace{0.8cm}
  {\LARGE\bfseries Title of the Thesis in English\par}
  \vspace{2cm}
  \begin{tabular}{ll}
    Verfasser/in: & Vorname Nachname \\
    Prüfer/in: & Prof. Dr. Vorname Nachname \\
    Betreuer/in: & Titel Vorname Nachname \\
    Abgabedatum: & TT.MM.JJJJ \\
  \end{tabular}
  \vfill
\end{titlepage}

\chapter*{Erklärung}
Ich versichere, dass ich diese Bachelorarbeit selbstständig verfasst und nur die angegebenen
Quellen und Hilfsmittel verwendet habe.
${SIGNATURE}
${abstracts("Fasse Fragestellung, Vorgehen und Ergebnisse auf höchstens einer Seite zusammen.")}`,
  back: String.raw`\appendix
\chapter{Anhang}
Ergänzendes Material.
`,
});

const lmu = files({
  origin: [
    "LMU München, Institut für Informatik, Lehr- und Forschungseinheit Medieninformatik.",
    "Aufbau: https://www.medien.ifi.lmu.de/studierende/abschlussarbeiten/richtlinien.xhtml",
    "Erklärung: https://www.ifi.lmu.de/studium/studienverlauf/abschlussarbeiten/psto2022/index.html",
    "Die Medieninformatik schreibt für die Abgabe ihre eigene LaTeX-Vorlage vor (dort verlinkt).",
  ],
  classOptions: "11pt,a4paper,twoside,openright",
  front: String.raw`\begin{titlepage}
  \centering
  {\Large Ludwig-Maximilians-Universität München\par}
  \vspace{0.3cm}
  {\large Institut für Informatik\par}
  {\large Lehr- und Forschungseinheit Medieninformatik\par}
  \vspace{3cm}
  {\Large Bachelorarbeit\par}
  \vspace{1cm}
  {\huge\bfseries Titel der Arbeit\par}
  \vspace{1.5cm}
  {\Large Vorname Nachname\par}
  \vfill
  \begin{tabular}{ll}
    Studiengang: & Name des Studiengangs \\
    Verantwortliche/r Hochschullehrer/in: & Prof. Dr. Vorname Nachname \\
    Betreuer/in: & Vorname Nachname \\
    Abgabe: & TT.MM.JJJJ \\
  \end{tabular}
\end{titlepage}

${abstracts("Etwa 250 Wörter zu Fragestellung, Vorgehen und Ergebnissen.")}`,
  back: String.raw`\appendix
\chapter{Anhang}
Programmcode mit mehr als 20 Zeilen und weiteres Material.

\chapter*{Verwendete Hilfsmittel}
Nenne alle Hilfsmittel und ihren Zweck, auch KI-Werkzeuge.

\begin{tabular}{ll}
  \toprule
  Hilfsmittel & Verwendungszweck \\
  \midrule
  Name des Werkzeugs, Version & Wofür und in welchen Kapiteln \\
  \bottomrule
\end{tabular}
${SIGNATURE}
\chapter*{Selbstständigkeitserklärung}
Hiermit versichere ich, dass ich die vorliegende Arbeit selbstständig und nur mit den angegebenen
Hilfsmitteln verfasst habe. Alle Passagen, die ich aus der Literatur oder aus anderen Quellen
übernommen habe, habe ich als Zitat mit Angabe der Quelle kenntlich gemacht. Das gedruckte
Exemplar ist ein Ausdruck der elektronisch eingereichten Fassung.
${SIGNATURE}`,
});

const rwth = files({
  origin: [
    "RWTH Aachen, Fachgruppe Informatik.",
    "Zwei Prüfende und digitale Abgabe: https://sc.informatik.rwth-aachen.de/en/abschlussarbeiten/",
    "Amtliches Formular zur eidesstattlichen Versicherung, für die Abgabe bitte dieses verwenden:",
    "https://sc-static.informatik.rwth-aachen.de/Eidesstattliche_Versicherung_neu.pdf",
  ],
  front: String.raw`\begin{titlepage}
  \centering
  {\large Die vorliegende Arbeit wurde vorgelegt am\par}
  {\large Lehrstuhl für Name des Lehrstuhls\par}
  \vspace{0.5cm}
  {\Large RWTH Aachen University\par}
  {\large Fakultät für Informatik\par}
  \vspace{3cm}
  {\Large Bachelorarbeit\par}
  \vspace{1cm}
  {\huge\bfseries Titel der Arbeit\par}
  \vspace{1.5cm}
  {\Large Vorname Nachname\par}
  {\large Matrikelnummer 000000\par}
  \vfill
  \begin{tabular}{ll}
    Erstprüfer/in: & Prof. Dr. Vorname Nachname \\
    Zweitprüfer/in: & Prof. Dr. Vorname Nachname \\
    Betreuer/in: & Vorname Nachname \\
    Abgabe: & Aachen, TT.MM.JJJJ \\
  \end{tabular}
\end{titlepage}

\chapter*{Eidesstattliche Versicherung}
Ich versichere hiermit an Eides Statt, dass ich die vorliegende Bachelorarbeit selbstständig und
ohne unzulässige fremde Hilfe erbracht habe. Ich habe keine anderen als die angegebenen Quellen und
Hilfsmittel benutzt; dazu zählen auch Software und Dienste zur Sprach-, Text- und Medienproduktion.
Reiche ich die Arbeit in mehreren Formen ein, stimmen alle Fassungen überein. Die Arbeit hat in
gleicher oder ähnlicher Form noch keiner Prüfungsbehörde vorgelegen.
${SIGNATURE}
\section*{Belehrung}
\textbf{§ 156 StGB: Falsche Versicherung an Eides Statt.} Wer vor einer zur Abnahme einer
Versicherung an Eides Statt zuständigen Behörde eine solche Versicherung falsch abgibt oder unter
Berufung auf eine solche Versicherung falsch aussagt, wird mit Freiheitsstrafe bis zu drei Jahren
oder mit Geldstrafe bestraft.

\textbf{§ 161 StGB: Fahrlässiger Falscheid; fahrlässige falsche Versicherung an Eides Statt.}
(1) Wenn eine der in den §§ 154 bis 156 bezeichneten Handlungen aus Fahrlässigkeit begangen worden
ist, so tritt Freiheitsstrafe bis zu einem Jahr oder Geldstrafe ein. (2) Straflosigkeit tritt ein,
wenn der Täter die falsche Angabe rechtzeitig berichtigt. Die Vorschriften des § 158 Abs. 2 und 3
gelten entsprechend.

Die vorstehende Belehrung habe ich zur Kenntnis genommen.
${SIGNATURE}
${abstracts("Fasse Fragestellung, Vorgehen und Ergebnisse auf höchstens einer Seite zusammen.")}`,
  back: String.raw`\appendix
\chapter{Anhang}
Ergänzendes Material.
`,
});

const hu = files({
  origin: [
    "Humboldt-Universität zu Berlin, Institut für Informatik.",
    "Titelblatt und Erklärung nach einer dort veröffentlichten Bachelorarbeit:",
    "https://sar.informatik.hu-berlin.de/research/publications/SAR-PR-2021-01/SAR-PR-2021-01_.pdf",
    "Das aktuelle Merkblatt des Prüfungsbüros bitte selbst vergleichen.",
  ],
  front: String.raw`\begin{titlepage}
  \centering
  {\Large\scshape Humboldt-Universität zu Berlin\par}
  {\large Mathematisch-Naturwissenschaftliche Fakultät\par}
  {\large Institut für Informatik\par}
  \vspace{3cm}
  {\huge\bfseries Titel der Arbeit\par}
  \vspace{1.5cm}
  {\Large Bachelorarbeit\par}
  \vspace{0.5cm}
  zur Erlangung des akademischen Grades\par
  Bachelor of Science (B.\,Sc.)\par
  \vfill
  \begin{tabular}{ll}
    eingereicht von: & Vorname Nachname \\
    geboren am: & TT.MM.JJJJ \\
    geboren in: & Ort \\[1ex]
    Gutachter/innen: & Prof. Dr. Vorname Nachname \\
     & Prof. Dr. Vorname Nachname \\[1ex]
    eingereicht am: & \rule{3cm}{0.4pt} \\
    verteidigt am: & \rule{3cm}{0.4pt} \\
  \end{tabular}
\end{titlepage}

${abstracts("Fasse Fragestellung, Vorgehen und Ergebnisse auf höchstens einer Seite zusammen.")}`,
  back: String.raw`\appendix
\chapter{Anhang}
Ergänzendes Material.

\chapter*{Selbständigkeitserklärung}
Ich erkläre hiermit, dass ich die vorliegende Arbeit selbständig verfasst und noch nicht für andere
Prüfungen eingereicht habe. Alle Quellen einschließlich Internetquellen, die unverändert oder
abgewandelt wiedergegeben werden, insbesondere Quellen für Texte, Grafiken, Tabellen und Bilder,
sind als solche kenntlich gemacht. Mir ist bekannt, dass bei Verstößen gegen diese Grundsätze ein
Verfahren wegen Täuschungsversuchs eingeleitet wird.
${SIGNATURE}`,
});

const heidelberg = files({
  origin: [
    "Universität Heidelberg, Fakultät für Mathematik und Informatik.",
    "Quelle: https://backend.mathinf.uni-heidelberg.de/de/dokumente/handreichung-abschlussarbeit/download",
    "Logos sind auf dem Titelblatt nicht erlaubt, auch nicht das der Universität.",
    "Die Erklärung muss zusätzlich unterschrieben auf Papier beim Prüfungsamt eingehen.",
  ],
  front: String.raw`\begin{titlepage}
  \centering
  {\Large Ruprecht-Karls-Universität Heidelberg\par}
  \vspace{0.3cm}
  {\large Fakultät für Mathematik und Informatik\par}
  \vspace{3.5cm}
  {\Large Bachelor-Arbeit\par}
  \vspace{1cm}
  {\huge\bfseries Titel der Arbeit\par}
  \vfill
  \begin{tabular}{ll}
    Name: & Vorname Nachname \\
    Matrikelnummer: & 0000000 \\
    Betreuer/in: & Prof. Dr. Vorname Nachname \\
    Datum der Abgabe: & TT.MM.JJJJ \\
  \end{tabular}
\end{titlepage}

\chapter*{Eigenständigkeitserklärung}
Ich versichere, dass ich diese Arbeit selbstständig verfasst und nur die angegebenen Quellen und
Hilfsmittel benutzt habe. Aus fremden Werken übernommene Inhalte habe ich kenntlich gemacht.
${SIGNATURE}
${abstracts("Eine halbe bis ganze Seite: Kontext, Problem, Ziele, Methoden und Ergebnisse.")}`,
  back: String.raw`\appendix
\chapter{Anhang}
Ergänzendes Material.
`,
});

const university = (
  id: string,
  name: string,
  description: string,
  content: Record<string, string>,
  url: string,
  label = `Vorgaben der Fakultät, ${CHECKED}`,
): Template => ({
  id: `uni-${id}`,
  group: "Hochschule",
  name,
  description: `${description} Inoffiziell.`,
  title: `Abschlussarbeit ${name}`,
  files: content,
  source: { label, url },
});

export const UNIVERSITY_TEMPLATES: Template[] = [
  university(
    "tum",
    "TU München · Informatik",
    "Deckblatt und Titelseite mit beiden Titeln, ohne Matrikelnummer, wie von der School CIT verlangt.",
    tum,
    "https://www.cit.tum.de/cit/studium/studierende/abschlussarbeit-abschluss/informatik/",
  ),
  university(
    "lmu",
    "LMU München · Medieninformatik",
    "Doppelseitig, Zusammenfassung auf Deutsch und Englisch, Liste der Hilfsmittel samt KI. Für die Abgabe verlangt der Lehrstuhl seine eigene Vorlage.",
    lmu,
    "https://www.medien.ifi.lmu.de/studierende/abschlussarbeiten/richtlinien.xhtml",
  ),
  university(
    "rwth",
    "RWTH Aachen · Informatik",
    "Zwei Prüfende und eidesstattliche Versicherung mit Belehrung. Titelblatt frei gestaltet, weil es keine Vorgabe gibt.",
    rwth,
    "https://sc.informatik.rwth-aachen.de/en/abschlussarbeiten/",
  ),
  university(
    "hu-berlin",
    "HU Berlin · Informatik",
    "Titelblatt mit Geburtsangaben, Gutachten und Verteidigung, nach einer dort veröffentlichten Arbeit.",
    hu,
    "https://sar.informatik.hu-berlin.de/research/publications/SAR-PR-2021-01/SAR-PR-2021-01_.pdf",
    "Veröffentlichte Bachelorarbeit des Instituts",
  ),
  university(
    "heidelberg",
    "Universität Heidelberg · Mathematik und Informatik",
    "Titelblatt in der vorgeschriebenen Reihenfolge und ohne Logo, Eigenständigkeitserklärung.",
    heidelberg,
    "https://backend.mathinf.uni-heidelberg.de/de/dokumente/handreichung-abschlussarbeit/download",
  ),
];
