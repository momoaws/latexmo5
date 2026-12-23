/** Typographic characters models like to use and pdfLaTeX refuses or drops, as LaTeX writes them. */
export function plainCharacters(latex: string): string {
  return latex
    .replace(/\u2011/g, "-")
    .replace(/\u202f/g, "\\,")
    .replace(/[\u00ad\u200b\u2060\ufeff]/g, "");
}
