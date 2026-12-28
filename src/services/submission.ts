import { t } from "@/lib/i18n";
import JSZip from "jszip";
import { dataUrlBase64, isImageDataUrl, isImageFile } from "./assets";
import { findMainFile } from "./migrate";
import { pickCompiler } from "./pdf";
import { WORDS_FILE } from "./project-words";
import { sourcePdfs } from "./source-pdfs";
import { folderOf, removeComments, usedFiles } from "./tex-refs";

export type SubmissionKind = "abgabe" | "arxiv";
export type Submission = {
  /** The files as they go into the package. */
  files: Record<string, string>;
  /** Project files that stay out because the document does not use them. */
  left: string[];
  /** What the author should fix or know before handing it in. */
  notes: string[];
};

const figuresOf = (names: string[], pattern: RegExp) => names.filter((name) => pattern.test(name));
const list = (names: string[]) =>
  `${names.slice(0, 3).join(", ")}${names.length > 3 ? t(" und {0} weitere", names.length - 3) : ""}`;

/** Source files lose their comments and whatever follows the end of the document. */
function cleanSource(name: string, content: string): string {
  if (!/\.(tex|ltx|tikz|pgf)$/i.test(name)) return content;
  const clean = removeComments(content);
  const end = clean.indexOf("\\end{document}");
  return end < 0 ? clean : `${clean.slice(0, end)}\\end{document}\n`;
}

/**
 * The project as it can be handed in: only files the document uses, without comments, chat notes
 * or build leftovers. For arXiv also what its own checks ask for.
 * Rules: https://info.arxiv.org/help/submit_tex.html and https://info.arxiv.org/help/00README.html
 */
export function buildSubmission(files: Record<string, string>, kind: SubmissionKind): Submission {
  const main = findMainFile(files);
  const source = files[main];
  if (!source?.trim()) throw new Error(t("Das Projekt hat keine LaTeX-Hauptdatei."));
  const notes: string[] = [];
  const { used, missing, uncertain } = usedFiles(files, main);
  if (uncertain)
    notes.push(
      t(
        "Einige Dateinamen setzt ein Makro zusammen. Deshalb sind alle Projektdateien im Paket, auch vielleicht ungenutzte.",
      ),
    );
  const papers = new Set([...sourcePdfs(files), WORDS_FILE]);
  const names = Object.keys(files).filter(
    (name) => used.has(name) || (uncertain && !papers.has(name)),
  );
  if (missing.length)
    notes.push(t("Im Projekt fehlt: {0}.", list([...new Set(missing.map((item) => item.path))])));

  // Everything compiles from the top folder, so a main file in a subfolder moves up with its files.
  const folder = folderOf(main);
  const movable = folder !== "" && names.every((name) => name.startsWith(folder));
  if (folder && !movable)
    notes.push(
      t(
        "Die Hauptdatei liegt im Unterordner {0} und nutzt Dateien außerhalb davon. Übersetzt wird vom obersten Ordner aus, bitte die Pfade prüfen.",
        folder,
      ),
    );
  const packed: Record<string, string> = {};
  for (const name of names)
    packed[movable ? name.slice(folder.length) : name] = cleanSource(name, files[name] ?? "");
  const top = movable ? main.slice(folder.length) : main;

  if (kind === "arxiv") {
    const kept = Object.keys(packed);
    const compiler = pickCompiler(source);
    const eps = figuresOf(kept, /\.eps$/i);
    const bitmaps = figuresOf(kept, /\.(pdf|png|jpe?g)$/i);
    const foreign = figuresOf(kept, /\.(svg|webp)$/i);
    // Classic LaTeX draws only EPS, pdfLaTeX and XeLaTeX only the others; arXiv converts nothing.
    const classic = compiler === "pdflatex" && eps.length > 0 && bitmaps.length === 0;
    if (eps.length && bitmaps.length)
      notes.push(
        t("arXiv mischt EPS nicht mit PDF, PNG oder JPG. Bitte als PDF speichern: {0}.", list(eps)),
      );
    else if (eps.length && !classic)
      notes.push(t("Bitte als PDF statt EPS speichern: {0}.", list(eps)));
    if (foreign.length)
      notes.push(
        t(
          "arXiv nimmt SVG und WebP nicht an. Bitte als PDF oder PNG speichern: {0}.",
          list(foreign),
        ),
      );
    const odd = kept.filter((name) => !/^[A-Za-z0-9_+\-.,=/]+$/.test(name));
    if (odd.length)
      notes.push(
        t("Dateinamen ohne Umlaute, Leerzeichen und Sonderzeichen verwenden: {0}.", list(odd)),
      );
    if (compiler === "lualatex")
      notes.push(
        t("arXiv unterstützt LuaLaTeX nicht. Das Dokument muss mit pdfLaTeX oder XeLaTeX laufen."),
      );
    else
      packed["00README.json"] = `${JSON.stringify(
        {
          spec_version: 1,
          process: { compiler: classic ? "latex" : compiler },
          sources: [{ filename: top, usage: "toplevel" }],
        },
        null,
        2,
      )}\n`;
  }
  const left = Object.keys(files).filter((name) => !names.includes(name));
  return { files: packed, left, notes };
}

export async function zipSubmission(files: Record<string, string>): Promise<Blob> {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files))
    if (isImageFile(name) && isImageDataUrl(content))
      zip.file(name, dataUrlBase64(content), { base64: true });
    else zip.file(name, content);
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}
