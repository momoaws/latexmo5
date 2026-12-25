import type { Template } from "./templates";

/**
 * Theses that follow what each faculty publishes about title page, front matter and declaration.
 * Every template names its source; none of them is approved by the university.
 */

const CHECKED = "23.12.2026";
const CHECKED_LATER = "25.12.2026";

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
  /** Day the source was read; the first five were read on CHECKED. */
  checked?: string;
  /** Options of natbib; without them sources are numbered. */
  citation?: string;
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
% Inoffizielle Vorlage, geprüft am ${parts.checked ?? CHECKED}. Es gelten Prüfungsordnung und Absprachen mit der Betreuung.
\documentclass[${parts.classOptions ?? "11pt,a4paper,oneside"},parskip=half,bibliography=totoc]{scrreprt}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage[english,ngerman]{babel}
\usepackage{csquotes}
\usepackage{amsmath,graphicx,booktabs}
\usepackage{setspace}
\usepackage[left=3cm,right=2.5cm,top=2.5cm,bottom=2.5cm]{geometry}
\usepackage[${parts.citation ?? "numbers"}]{natbib}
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

const DECLARATION = String.raw`Ich versichere, dass ich diese Arbeit selbstständig verfasst und nur die angegebenen Quellen und
Hilfsmittel benutzt habe. Wörtlich oder sinngemäß übernommene Stellen sind gekennzeichnet, auch
solche, die mit KI-Werkzeugen entstanden sind. Die Arbeit lag in gleicher oder ähnlicher Form noch
keiner anderen Prüfungsbehörde vor.`;

const stuttgart = files({
  checked: CHECKED_LATER,
  origin: [
    "Universität Stuttgart, Fachbereich Informatik.",
    "Quelle: https://www.f05.uni-stuttgart.de/informatik/dokumente/Formulare/Formvorgaben-Abschlussarbeiten.pdf",
    "Die Erklärung muss auf der letzten Seite stehen; bitte den Wortlaut aus der Quelle übernehmen.",
    "Für die gedruckte Fassung schreibt der Fachbereich einheitliche Front- und Rückencover vor.",
  ],
  front: String.raw`\begin{titlepage}
  \centering
  {\large Name des Instituts\par}
  {\large Name der Abteilung\par}
  \vspace{0.5cm}
  {\large Universität Stuttgart\par}
  {\large Straße und Hausnummer des Instituts\par}
  {\large 70569 Stuttgart\par}
  \vspace{3cm}
  {\Large Bachelorarbeit\par}
  \vspace{1cm}
  {\huge\bfseries Titel der Arbeit\par}
  \vspace{1.5cm}
  {\Large Vorname Nachname\par}
  \vfill
  \begin{tabular}{ll}
    Studiengang: & Name des Studiengangs \\
    Prüfer/in: & Prof. Dr. Vorname Nachname \\
    Betreuer/in: & Vorname Nachname \\
    Abgabe: & TT.MM.JJJJ \\
  \end{tabular}
\end{titlepage}

${abstracts("Fasse Fragestellung, Vorgehen und Ergebnisse auf höchstens einer Seite zusammen.")}`,
  back: String.raw`\appendix
\chapter{Nutzung von KI-Tools}
Trage ein, wo Ausgaben von KI-Werkzeugen übernommen wurden, oder vermerke, dass dies nirgends der
Fall ist. Reine Recherche und Rechtschreibkorrektur müssen laut Fachbereich nicht genannt werden.

\begin{tabular}{lll}
  \toprule
  KI-Tool & Art der Nutzung & Ort der Übernahme \\
  \midrule
  Name, Version & Wofür & Kapitel oder Seite \\
  \bottomrule
\end{tabular}

\chapter*{Erklärung}
${DECLARATION} Für alle Inhalte, auch für KI-generierte, trage ich die volle Verantwortung. Die
Arbeit ist noch nicht veröffentlicht. Das elektronische Exemplar stimmt mit den anderen Exemplaren
überein.
${SIGNATURE}`,
});

const kit = files({
  checked: CHECKED_LATER,
  origin: [
    "Karlsruher Institut für Technologie, KIT-Fakultät für Physik.",
    "Quelle: https://www.physik.kit.edu/downloads/Studium-Allgemein/Musterdeckblatt-KIT-de.pdf",
    "Die Erklärung nennt die Satzung des KIT mit dem Datum ihrer gültigen Fassung.",
  ],
  front: String.raw`\begin{titlepage}
  \centering
  \vspace*{2cm}
  {\huge\bfseries Titel der Arbeit\par}
  \vspace{2cm}
  {\Large Bachelorarbeit von\par}
  \vspace{0.5cm}
  {\Large Vorname Nachname\par}
  \vspace{1.5cm}
  {\large an der KIT-Fakultät für Physik\par}
  {\large Name des Instituts\par}
  \vfill
  \begin{tabular}{ll}
    Erstgutachter/in: & Prof. Dr. Vorname Nachname \\
    Zweitgutachter/in: & Prof. Dr. Vorname Nachname \\
    Betreuer/in: & Vorname Nachname \\
    Abgabedatum: & TT.MM.JJJJ \\
  \end{tabular}
\end{titlepage}

\chapter*{Erklärung}
Ich versichere wahrheitsgemäß, dass ich diese Arbeit selbstständig verfasst, alle benutzten
Hilfsmittel vollständig angegeben und alles kenntlich gemacht habe, was aus Arbeiten anderer
unverändert oder verändert übernommen wurde. Die Satzung des KIT zur Sicherung guter
wissenschaftlicher Praxis in der Fassung vom TT.MM.JJJJ habe ich beachtet.
${SIGNATURE}
${abstracts("Fasse Fragestellung, Vorgehen und Ergebnisse auf höchstens einer Seite zusammen.")}`,
  back: String.raw`\appendix
\chapter{Anhang}
Ergänzendes Material.
`,
});

const koeln = files({
  checked: CHECKED_LATER,
  citation: "round",
  origin: [
    "Universität zu Köln, Wirtschafts- und Sozialwissenschaftliche Fakultät.",
    "Titelblatt: https://www.bfit.uni-koeln.de/sites/fakultaet/dokumente/PA/formulare/Mustertitelblatt.pdf",
    "Amtliches Formular der eidesstattlichen Versicherung, für die Abgabe bitte dieses verwenden:",
    "https://wiso.uni-koeln.de/sites/fakultaet/dokumente/PA/formulare/eidesstattliche_erklaerung_02.pdf",
  ],
  front: String.raw`\begin{titlepage}
  \centering
  {\Large Vorname Nachname\par}
  \vspace{3cm}
  {\large Thema\par}
  \vspace{0.5cm}
  {\huge\bfseries Titel der Arbeit\par}
  \vspace{3cm}
  {\Large Bachelorarbeit\par}
  \vspace{1cm}
  {\large Themensteller/in: Prof. Dr. Vorname Nachname\par}
  \vfill
  Vorgelegt in der Bachelorprüfung\par
  im Studiengang Name des Studiengangs\par
  der Wirtschafts- und Sozialwissenschaftlichen Fakultät\par
  der Universität zu Köln\par
  \vspace{1cm}
  Köln, Monat JJJJ\par
\end{titlepage}
`,
  back: String.raw`\appendix
\chapter{Anhang}
Ergänzendes Material.

\chapter*{Eidesstattliche Versicherung}
${DECLARATION} Die elektronische Fassung entspricht vollständig der gedruckten. Mir ist bekannt,
dass eine falsche Versicherung nach den §§ 156 und 161 StGB strafbar ist.
${SIGNATURE}`,
});

const dresden = files({
  checked: CHECKED_LATER,
  origin: [
    "Technische Universität Dresden, Fakultät Mathematik.",
    "Quelle: https://tu-dresden.de/mn/math/ressourcen/dateien/studium/pruefungsamt/formularcenter/ba_math/ba-deckblatt-und-erklaerung.pdf",
    "Das Deckblatt folgt der Reihenfolge des Musters für die Bachelorarbeit.",
  ],
  front: String.raw`\begin{titlepage}
  \centering
  {\large Technische Universität Dresden · Fakultät Mathematik\par}
  \vspace{3.5cm}
  {\huge\bfseries Titel der Arbeit\par}
  \vspace{2cm}
  {\Large Bachelorarbeit\par}
  \vspace{0.5cm}
  zur Erlangung des ersten Hochschulgrades\par
  \vspace{0.5cm}
  {\large Bachelor of Science (B.\,Sc.)\par}
  \vfill
  vorgelegt von\par
  \vspace{0.3cm}
  {\Large Vorname Nachname\par}
  \vspace{0.3cm}
  (geboren am TT.MM.JJJJ in Ort)\par
  \vspace{1.5cm}
  Tag der Einreichung: TT.MM.JJJJ\par
  \vspace{0.5cm}
  Prof. Dr. Vorname Nachname (Name des Instituts)\par
\end{titlepage}
`,
  back: String.raw`\appendix
\chapter{Anhang}
Ergänzendes Material.

\chapter*{Erklärung}
Ich erkläre, dass ich die vorliegende Arbeit selbstständig verfasst, Zitate kenntlich gemacht und
keine anderen als die angegebenen Hilfsmittel verwendet habe.
${SIGNATURE}`,
});

const hamburg = files({
  checked: CHECKED_LATER,
  citation: "round",
  origin: [
    "Universität Hamburg, Fachbereiche Sprache, Literatur, Medien.",
    "Quelle: https://www.slm.uni-hamburg.de/studium/studienbuero/formulare/vorlage-ba-titelblatt-u-eidesstattl-versicherung-slm-ii-2024.pdf",
    "Der Titel muss genau so lauten wie im Zulassungsbescheid.",
    "Logos und weitere Angaben sind auf dem Titelblatt nicht erlaubt.",
    "Für die Versicherung bitte den Wortlaut aus der Quelle übernehmen.",
  ],
  front: String.raw`\begin{titlepage}
  \centering
  \vspace*{4cm}
  {\huge\bfseries Titel der Bachelorarbeit\par}
  \vspace{3cm}
  {\Large Wissenschaftliche Hausarbeit\par}
  \vspace{0.5cm}
  zur Erlangung des akademischen Grades B.\,A.\par
  \vspace{0.5cm}
  im Studiengang Name des Studiengangs\par
  der Universität Hamburg\par
  \vfill
  vorgelegt von\par
  \vspace{0.3cm}
  {\Large Vorname Nachname\par}
  \vspace{1cm}
  Hamburg, JJJJ\par
\end{titlepage}
`,
  back: String.raw`\chapter*{Eidesstattliche Versicherung}
${DECLARATION} Wird die Arbeit gedruckt und digital eingereicht, stimmen beide Fassungen in Inhalt
und Form überein.
${SIGNATURE}`,
});

const freiburg = files({
  checked: CHECKED_LATER,
  origin: [
    "Universität Freiburg, Mathematisches Institut.",
    "Quelle: https://www.math.uni-freiburg.de/static/pdf/pruefungsamt/Muster-Titelblatt.pdf",
    "Das Muster regelt nur das Titelblatt; die Erklärung bitte nach der Prüfungsordnung anpassen.",
  ],
  front: String.raw`\begin{titlepage}
  \centering
  \vspace*{2cm}
  {\huge\bfseries Titel der Arbeit\par}
  \vspace{2.5cm}
  {\Large Bachelor-Arbeit im Fach Mathematik\par}
  \vspace{0.8cm}
  zur Erlangung des akademischen Grades\par
  \vspace{0.3cm}
  {\large Bachelor of Science\par}
  \vfill
  vorgelegt an der\par
  \vspace{0.3cm}
  {\large Albert-Ludwigs-Universität Freiburg\par}
  \vspace{1cm}
  von\par
  \vspace{0.3cm}
  {\Large Vorname Nachname\par}
  \vspace{0.3cm}
  aus Geburtsort\par
  \vspace{1cm}
  im Wintersemester JJJJ/JJ\par
\end{titlepage}
`,
  back: String.raw`\appendix
\chapter{Anhang}
Ergänzendes Material.

\chapter*{Erklärung}
${DECLARATION}
${SIGNATURE}`,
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

const LATER = `Vorgaben der Fakultät, ${CHECKED_LATER}`;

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
  university(
    "stuttgart",
    "Universität Stuttgart · Informatik",
    "Titelblatt mit Institut und Anschrift, Tabelle zur Nutzung von KI und Erklärung auf der letzten Seite.",
    stuttgart,
    "https://www.f05.uni-stuttgart.de/informatik/dokumente/Formulare/Formvorgaben-Abschlussarbeiten.pdf",
    LATER,
  ),
  university(
    "kit",
    "KIT Karlsruhe · Physik",
    "Deckblatt mit zwei Gutachten nach dem Muster der Fakultät, Erklärung mit Verweis auf die Satzung.",
    kit,
    "https://www.physik.kit.edu/downloads/Studium-Allgemein/Musterdeckblatt-KIT-de.pdf",
    LATER,
  ),
  university(
    "koeln",
    "Universität zu Köln · Wirtschaft und Soziales",
    "Titelblatt nach dem Muster der WiSo-Fakultät mit Themensteller/in, Quellen mit Autor und Jahr.",
    koeln,
    "https://www.bfit.uni-koeln.de/sites/fakultaet/dokumente/PA/formulare/Mustertitelblatt.pdf",
    LATER,
  ),
  university(
    "dresden",
    "TU Dresden · Mathematik",
    "Deckblatt und Erklärung in der Reihenfolge des Musters für die Bachelorarbeit.",
    dresden,
    "https://tu-dresden.de/mn/math/ressourcen/dateien/studium/pruefungsamt/formularcenter/ba_math/ba-deckblatt-und-erklaerung.pdf",
    LATER,
  ),
  university(
    "hamburg",
    "Universität Hamburg · Sprache, Literatur, Medien",
    "Knappes Titelblatt ohne Logo, eidesstattliche Versicherung, Quellen mit Autor und Jahr.",
    hamburg,
    "https://www.slm.uni-hamburg.de/studium/studienbuero/formulare/vorlage-ba-titelblatt-u-eidesstattl-versicherung-slm-ii-2024.pdf",
    LATER,
  ),
  university(
    "freiburg",
    "Universität Freiburg · Mathematik",
    "Titelblatt nach dem Muster des Prüfungsamts mit Geburtsort und Semester.",
    freiburg,
    "https://www.math.uni-freiburg.de/static/pdf/pruefungsamt/Muster-Titelblatt.pdf",
    LATER,
  ),
];
