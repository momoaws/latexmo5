import type { Template } from "./templates";

/**
 * Papers in the publishers' own LaTeX classes. The classes ship with every TeX distribution, so
 * the templates contain none of them; the front matter follows the sample files of each class.
 */

const CHECKED = "Dezember 2026";

const BIB = String.raw`@article{lamport1978,
  author  = {Lamport, Leslie},
  title   = {Time, Clocks, and the Ordering of Events in a Distributed System},
  journal = {Communications of the ACM},
  year    = {1978},
  volume  = {21},
  number  = {7},
  pages   = {558--565},
  doi     = {10.1145/359545.359563}
}

@book{knuth1984,
  author    = {Knuth, Donald E.},
  title     = {The {\TeX}book},
  publisher = {Addison-Wesley},
  address   = {Reading, MA},
  year      = {1984}
}
`;

const table = (
  position: string,
  rules: "booktabs" | "hline",
) => String.raw`\begin{table}[${position}]
  \caption{Results on the test set}
  \label{tab:results}
  \centering
  \begin{tabular}{lcc}
    ${rules === "booktabs" ? "\\toprule" : "\\hline"}
    Method & Precision & Recall \\
    ${rules === "booktabs" ? "\\midrule" : "\\hline"}
    Baseline & 0.00 & 0.00 \\
    Ours & 0.00 & 0.00 \\
    ${rules === "booktabs" ? "\\bottomrule" : "\\hline"}
  \end{tabular}
\end{table}`;

const sections = (tableText: string) => String.raw`\section{Introduction}
State the problem, why it matters, and what this paper contributes. Earlier work laid the
foundations~\cite{lamport1978}.

\section{Related Work}
Place your work among the most relevant publications~\cite{knuth1984}.

\section{Method}
Describe the approach so that others can reproduce it. Number the equations you refer to:
\begin{equation}
  F_1 = 2 \cdot \frac{P \cdot R}{P + R}
  \label{eq:f1}
\end{equation}

\section{Results}
Table~\ref{tab:results} reports the scores computed with Eq.~\eqref{eq:f1}.

${tableText}

\section{Conclusion}
Summarize the findings, name the limitations, and point to future work.`;

const ieee = (kind: "conference" | "journal") => String.raw`\documentclass[${kind}]{IEEEtran}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{cite}
\usepackage{amsmath,amssymb}
\usepackage{graphicx}

\begin{document}

\title{Paper Title}
${
  kind === "conference"
    ? String.raw`
\author{\IEEEauthorblockN{First Author}
\IEEEauthorblockA{Department, University\\
City, Country\\
first.author@example.org}
\and
\IEEEauthorblockN{Second Author}
\IEEEauthorblockA{Department, University\\
City, Country\\
second.author@example.org}}`
    : String.raw`
\author{First~Author and Second~Author%
\thanks{F. Author and S. Author are with the Department, University, City, Country
(e-mail: first.author@example.org).}}

\markboth{Journal Name}{Author \MakeLowercase{\textit{et al.}}: Paper Title}`
}

\maketitle

\begin{abstract}
Summarize problem, method, and main result in one paragraph without citations or formulas.
\end{abstract}

\begin{IEEEkeywords}
first keyword, second keyword, third keyword
\end{IEEEkeywords}

${sections(table("t", "hline"))}

\bibliographystyle{IEEEtran}
\bibliography{references}

\end{document}
`;

const acm = (
  format: "sigconf" | "acmsmall",
) => String.raw`% For anonymous review use \documentclass[${format},review,anonymous]{acmart}
\documentclass[${format}]{acmart}

% ACM sends the final values for this block after acceptance.
\setcopyright{acmlicensed}
\copyrightyear{2026}
\acmYear{2026}
\acmDOI{XXXXXXX.XXXXXXX}
${
  format === "sigconf"
    ? String.raw`\acmConference[Conference '26]{Name of the Conference}{Month 01--03, 2026}{City, Country}
\acmISBN{978-1-4503-XXXX-X/2026/01}`
    : String.raw`\acmJournal{JACM}
\acmVolume{1}
\acmNumber{1}
\acmArticle{1}
\acmMonth{1}`
}

\begin{document}

\title{Paper Title}

\author{First Author}
\email{first.author@example.org}
\affiliation{%
  \institution{University}
  \city{City}
  \country{Germany}}

\author{Second Author}
\email{second.author@example.org}
\affiliation{%
  \institution{University}
  \city{City}
  \country{Germany}}

\renewcommand{\shortauthors}{Author et al.}

\begin{abstract}
Summarize problem, method, and main result in one paragraph.
\end{abstract}

% Replace with the terms you select at https://dl.acm.org/ccs
\begin{CCSXML}
<ccs2012>
 <concept>
  <concept_id>10010405.10010497</concept_id>
  <concept_desc>Applied computing~Document management and text processing</concept_desc>
  <concept_significance>500</concept_significance>
 </concept>
</ccs2012>
\end{CCSXML}
\ccsdesc[500]{Applied computing~Document management and text processing}

\keywords{first keyword, second keyword, third keyword}

\maketitle

${sections(table("t", "booktabs"))}

\begin{acks}
Thank funding agencies and helpers here.
\end{acks}

\bibliographystyle{ACM-Reference-Format}
\bibliography{references}

\end{document}
`;

const llncs = String.raw`\documentclass[runningheads]{llncs}
\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}
\usepackage{amsmath}
\usepackage{graphicx}

\begin{document}

\title{Paper Title}
\titlerunning{Short Title}

\author{First Author\inst{1}\orcidID{0000-0000-0000-0000} \and
Second Author\inst{2}}
\authorrunning{F. Author and S. Author}

\institute{University, City, Country\\
\email{first.author@example.org} \and
Institute, City, Country\\
\email{second.author@example.org}}

\maketitle

\begin{abstract}
Summarize the contents of the paper in 150 to 250 words.

\keywords{First keyword \and Second keyword \and Third keyword}
\end{abstract}

${sections(table("t", "hline"))}

\begin{credits}
\subsubsection{\ackname}
Name the funding of the study.

\subsubsection{\discintname}
The authors have no competing interests to declare that are relevant to the content of this
article.
\end{credits}

\bibliographystyle{splncs04}
\bibliography{references}

\end{document}
`;

const elsevier = String.raw`% Layout of a printed article: \documentclass[final,3p,times]{elsarticle}
% Double line spacing for reviewers: \documentclass[preprint,review,12pt]{elsarticle}
\documentclass[preprint,12pt]{elsarticle}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{amsmath,amssymb}
\usepackage{graphicx}

\journal{Name of the Journal}

\begin{document}

\begin{frontmatter}

\title{Paper Title}

\author[inst1]{First Author\corref{cor1}}
\ead{first.author@example.org}
\author[inst2]{Second Author}

\cortext[cor1]{Corresponding author}

\affiliation[inst1]{organization={University},
            city={City},
            country={Germany}}
\affiliation[inst2]{organization={Institute},
            city={City},
            country={Germany}}

\begin{abstract}
Summarize problem, method, and main result in one paragraph.
\end{abstract}

\begin{highlights}
\item First key result, at most 85 characters
\item Second key result
\item Third key result
\end{highlights}

\begin{keyword}
first keyword \sep second keyword \sep third keyword
\end{keyword}

\end{frontmatter}

${sections(table("t", "hline"))}

\section*{Declaration of competing interest}
The authors declare that they have no competing interests.

\bibliographystyle{elsarticle-num}
\bibliography{references}

\end{document}
`;

const paper = (
  id: string,
  name: string,
  description: string,
  main: string,
  source: NonNullable<Template["source"]>,
): Template => ({
  id,
  group: "Verlag",
  name,
  description,
  title: `Paper (${name})`,
  files: { "main.tex": main, "references.bib": BIB },
  source,
});

const ctan = (pkg: string, label: string) => ({
  label: `Klasse ${label}, ${CHECKED}`,
  url: `https://ctan.org/pkg/${pkg}`,
});

export const PUBLISHER_TEMPLATES: Template[] = [
  paper(
    "ieee-conference",
    "IEEE Konferenz",
    "Zweispaltig, Autorenblöcke mit Einrichtung, IEEE-Literaturstil.",
    ieee("conference"),
    ctan("ieeetran", "IEEEtran"),
  ),
  paper(
    "ieee-journal",
    "IEEE Zeitschrift",
    "Zweispaltig für IEEE Transactions, Zugehörigkeit als Fußnote.",
    ieee("journal"),
    ctan("ieeetran", "IEEEtran"),
  ),
  paper(
    "acm-sigconf",
    "ACM Konferenz",
    "Format sigconf mit CCS-Begriffen, Rechteblock und ACM-Literaturstil.",
    acm("sigconf"),
    ctan("acmart", "acmart"),
  ),
  paper(
    "acm-small",
    "ACM Zeitschrift",
    "Einspaltiges Format acmsmall für ACM-Zeitschriften.",
    acm("acmsmall"),
    ctan("acmart", "acmart"),
  ),
  paper(
    "springer-lncs",
    "Springer LNCS",
    "Konferenzbände der Lecture Notes in Computer Science, mit Erklärung zu Interessenkonflikten.",
    llncs,
    ctan("llncs", "llncs"),
  ),
  paper(
    "elsevier",
    "Elsevier Zeitschrift",
    "Manuskript mit Highlights, Schlüsselwörtern und nummeriertem Literaturstil.",
    elsevier,
    ctan("elsarticle", "elsarticle"),
  ),
];
