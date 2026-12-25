import { projectBib, bibFile } from "./cite-guard";
import { normalizeDoi } from "./bib-edit";
import { parseBib } from "./bibliography";
import { titleSimilarity, toBibTex, type LiteratureResult } from "./citations";
import { findMainFile } from "./migrate";
import { folderOf, withoutComments } from "./tex-refs";

type Files = Record<string, string>;

/** The key a found source already has in the project, by DOI or by title and year. */
export function knownKey(files: Files, item: LiteratureResult): string | undefined {
  return parseBib(projectBib(files)).find((entry) => {
    const doi = normalizeDoi(entry.fields["doi"]).toLowerCase();
    if (doi && item.doi) return doi === item.doi.toLowerCase();
    return entry.fields["year"] === item.year && titleSimilarity(entry.fields["title"] ?? "", item.title) === 1;
  })?.key;
}

/**
 * The command that puts a source in brackets with this document's packages. \cite alone would write
 * "Eco (2020)" into the sentence with natbib and no brackets at all with biblatex.
 */
export function citeCommand(files: Files): string {
  const text = Object.entries(files)
    .filter(([name]) => /\.(tex|ltx|sty|cls)$/i.test(name))
    .map(([, content]) => withoutComments(content))
    .join("\n");
  const loads = (name: string) =>
    new RegExp(`\\\\(?:usepackage|RequirePackage)\\s*(?:\\[[^\\]]*\\])?\\s*\\{[^}]*\\b${name}\\b`).test(text);
  if (loads("biblatex")) return /\\autocite\b/.test(text) ? "autocite" : "parencite";
  return loads("natbib") ? "citep" : "cite";
}

/** Where text begins in a file: behind \begin{document}; 0 in a file that is only included. */
export function textStart(source: string): number {
  const begin = /\\begin\s*\{document\}[ \t]*\n?(?:\s*\\maketitle[ \t]*\n?)?/.exec(source);
  return begin ? begin.index + begin[0].length : 0;
}

/** Without \bibliography a cited source would stay "[?]"; a commented-out one is switched on. */
export function withBibliography(files: Files, bib: string): Files {
  const main = findMainFile(files);
  const source = files[main] ?? "";
  const all = Object.entries(files)
    .filter(([name]) => /\.(tex|ltx)$/i.test(name))
    .map(([, text]) => withoutComments(text))
    .join("\n");
  if (/\\(?:bibliography|addbibresource|printbibliography|begin\s*\{thebibliography\})/.test(all)) return files;
  const end = source.lastIndexOf("\\end{document}");
  if (end < 0) return files;
  const sleeping = /^[ \t]*%[^\n]*\n(?=[ \t]*%[ \t]*\\bibliographystyle)|^[ \t]*%[ \t]*(?=\\bibliography(?:style)?\{)/gm;
  if (/^[ \t]*%[ \t]*\\bibliography\{/m.test(source))
    return { ...files, [main]: source.replace(sleeping, "") };
  const folder = folderOf(main);
  const name = (bib.startsWith(folder) ? bib.slice(folder.length) : bib).replace(/\.bib$/i, "");
  const style = /\\bibliographystyle/.test(all)
    ? ""
    : `\\bibliographystyle{${/\\usepackage\s*(?:\[[^\]]*\])?\s*\{[^}]*\bnatbib\b/.test(all) ? "plainnat" : "plain"}}\n`;
  const before = source.slice(0, end).trimEnd();
  return { ...files, [main]: `${before}\n\n${style}\\bibliography{${name}}\n${source.slice(end)}` };
}

/** Puts a source into the .bib file, unless the project has it, and makes sure the list is printed. */
export function addToBib(files: Files, item: LiteratureResult): { files: Files; key: string; bib: string } {
  const bib = bibFile(files);
  const known = knownKey(files, item);
  if (known) return { files: withBibliography(files, bib), key: known, bib };
  const { key, entry } = toBibTex(item, projectBib(files));
  const old = (files[bib] ?? "").trimEnd();
  return {
    files: withBibliography({ ...files, [bib]: `${old}${old ? "\n\n" : ""}${entry}\n` }, bib),
    key,
    bib,
  };
}

/** Cites a source at a place of a .tex file: "Wort~\citep{key}", with entry and list of sources. */
export function citeAt(
  files: Files,
  item: LiteratureResult,
  file: string,
  at: number,
): { files: Files; key: string } {
  const added = addToBib(files, item);
  const text = files[file] ?? "";
  const before = text.slice(0, at);
  const space = before && !/[\s~([{]$/.test(before) ? "~" : "";
  const cited = `${before}${space}\\${citeCommand(files)}{${added.key}}${text.slice(at)}`;
  // The list of sources goes in last, because it may move the place of the citation.
  const bib = { ...files, [added.bib]: added.files[added.bib] ?? "", [file]: cited };
  return { files: withBibliography(bib, added.bib), key: added.key };
}
