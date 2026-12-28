import { t } from "@/lib/i18n";

/**
 * Templates with tab stops in the notation of CodeMirror: ${1:text} is a stop with a text to write
 * over, the number gives the order, a tab at the start of a line is one step of indentation.
 */

/** What follows \begin{name}, up to the last line before \end{name}. */
const BODIES: Record<string, () => string> = {
  figure: () =>
    `[htbp]\n\t\\centering\n\t\\includegraphics[width=\${4:0.8}\\textwidth]{\${1}}\n\t\\caption{\${2:${t("Beschreibung der Abbildung")}}}\n\t\\label{fig:\${3:name}}`,
  table: () =>
    `[htbp]\n\t\\centering\n\t\\caption{\${1:${t("Beschreibung der Tabelle")}}}\n\t\\label{tab:\${2:name}}\n\t\\begin{tabular}{\${3:lll}}\n\t\t\\toprule\n\t\t\${4:A & B & C} \\\\\n\t\t\\midrule\n\t\t\${5: &  & } \\\\\n\t\t\\bottomrule\n\t\\end{tabular}`,
  subfigure: () =>
    `[b]{\${4:0.45}\\textwidth}\n\t\\centering\n\t\\includegraphics[width=\\textwidth]{\${1}}\n\t\\caption{\${2:${t("Beschreibung der Abbildung")}}}\n\t\\label{fig:\${3:name}}`,
  wrapfigure: () =>
    `{\${4:r}}{\${5:0.4}\\textwidth}\n\t\\centering\n\t\\includegraphics[width=\\linewidth]{\${1}}\n\t\\caption{\${2:${t("Beschreibung der Abbildung")}}}\n\t\\label{fig:\${3:name}}`,
  itemize: () => "\n\t\\item ${1}",
  enumerate: () => "\n\t\\item ${1}",
  description: () => `\n\t\\item[\${1:${t("Begriff")}}] \${2}`,
  tabular: () => "{${1:lll}}\n\t${2}",
  tabbing: () => "\n\t${1}",
  array: () => "{${1:ccc}}\n\t${2}",
  "tabular*": () => "{\\textwidth}{${1:lll}}\n\t${2}",
  tabularx: () => "{\\textwidth}{${1:lXX}}\n\t${2}",
  longtable: () => "{${1:lll}}\n\t${2}",
  xltabular: () => "{\\textwidth}{${1:lXX}}\n\t${2}",
  alignat: () => "{${1:2}}\n\t${2}",
  "alignat*": () => "{${1:2}}\n\t${2}",
  minipage: () => "{${1:0.45}\\textwidth}\n\t${2}",
  multicols: () => "{${1:2}}\n\t${2}",
  column: () => "{${1:0.5}\\textwidth}\n\t${2}",
  frame: () => `{\${1:${t("Titel")}}}\n\t\${2}`,
  block: () => `{\${1:${t("Titel")}}}\n\t\${2}`,
  minted: () => "{${1:python}}\n${2}",
  lstlisting: () => "[language=${1:Python}]\n${2}",
  thebibliography: () => "{99}\n\t\\bibitem{${1}} ${2}",
  // What stands in these is printed as it is, or is not indented by habit.
  verbatim: () => "\n${1}",
  "verbatim*": () => "\n${1}",
  Verbatim: () => "\n${1}",
  document: () => "\n${1}",
};

/** Packages these environments come from and that preparePreamble does not know by itself. */
const PACKAGES: Record<string, string> = {
  wrapfigure: "wrapfig",
  subfigure: "subcaption",
  longtable: "longtable",
  xltabular: "xltabular",
  multicols: "multicol",
  minted: "minted",
  lstlisting: "listings",
};

/** A whole environment, from \begin to \end. */
export function environmentTemplate(name: string): string {
  const body = Object.hasOwn(BODIES, name) ? BODIES[name]?.() : undefined;
  return `\\begin{${name}}${body ?? "\n\t${1}"}\n\\end{${name}}`;
}

export const environmentSettings = (name: string): string[] =>
  Object.hasOwn(PACKAGES, name) ? [`\\usepackage{${PACKAGES[name]}}`] : [];

/** Every environment that starts with something to fill in behind its \begin{name}. */
export const takesArguments = (name: string): boolean =>
  Object.hasOwn(BODIES, name) && !BODIES[name]?.().startsWith("\n");

/** "\frac{}{}" with a stop in each pair of braces and a last one behind the command. */
export function commandTemplate(template: string): string {
  let stop = 0;
  return `${template.replace(/\{\}/g, () => `{\${${++stop}}}`)}\${0}`;
}
