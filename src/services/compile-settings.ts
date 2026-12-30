import { normalizePath, folderOf } from "./tex-refs";

/**
 * Compiler and main file belong to the document, so they stand in its first lines as the comments
 * other LaTeX editors use too ("% !TEX program = xelatex", "% !TEX root = thesis.tex"). They
 * travel with the project to everybody who works on it.
 */
export type PdfCompiler = "pdflatex" | "xelatex" | "lualatex";
export const COMPILERS: Record<PdfCompiler, string> = {
  pdflatex: "pdfLaTeX",
  xelatex: "XeLaTeX",
  lualatex: "LuaLaTeX",
};

const PROGRAM = /^[ \t]*%[ \t]*!T[Ee]X[ \t]+(?:TS-)?program[ \t]*=[ \t]*([\w-]+)[ \t]*$/im;
const TEXLIVE = /^[ \t]*%[ \t]*!T[Ee]X[ \t]+texlive[ \t]*=[ \t]*(20\d\d)[ \t]*$/im;
const ROOT = /^[ \t]*%[ \t]*!T[Ee]X[ \t]+root[ \t]*=[ \t]*(.+?)[ \t]*$/im;
/** Such comments only count at the top of a file. */
const headOf = (text: string) => text.slice(0, 2000).split("\n", 12).join("\n");

/** The compiler the document asks for, or null when it leaves the choice to the app. */
export function chosenCompiler(source: string): PdfCompiler | null {
  const name = PROGRAM.exec(headOf(source))?.[1]?.toLowerCase();
  if (name === "latex") return "pdflatex";
  return name === "pdflatex" || name === "xelatex" || name === "lualatex" ? name : null;
}

/** Drops or adds one of those comments at the top of the file. */
function withComment(source: string, pattern: RegExp, line: string | null): string {
  const head = headOf(source);
  const found = pattern.exec(head);
  let text = source;
  if (found) {
    const end = found.index + found[0].length;
    if (line) return source.slice(0, found.index) + line + source.slice(end);
    text = source.slice(0, found.index) + source.slice(end).replace(/^\n/, "");
  }
  return line ? `${line}\n${text}` : text;
}

export const setCompiler = (source: string, compiler: PdfCompiler | null): string =>
  withComment(source, PROGRAM, compiler && `% !TEX program = ${compiler}`);

/** The TeX Live version the document wants, so that it looks the same years later. */
export const chosenTexLive = (source: string): string | null =>
  TEXLIVE.exec(headOf(source))?.[1] ?? null;

export const setTexLive = (source: string, year: string | null): string =>
  withComment(source, TEXLIVE, year && `% !TEX texlive = ${year}`);

const namesItself = (name: string, text: string) => rootOf(name, text) === name;

/** The file another one names as its main file, by "% !TEX root"; undefined without that line. */
export function rootOf(name: string, text: string): string | undefined {
  const root = ROOT.exec(headOf(text))?.[1];
  return root === undefined ? undefined : normalizePath(folderOf(name) + root);
}

/** The file that says of itself that it is the main one; undefined leaves the choice to the app. */
export function chosenMain(files: Record<string, string>): string | undefined {
  return Object.keys(files).find(
    (name) => /\.tex$/i.test(name) && namesItself(name, files[name] ?? ""),
  );
}

/** Makes a file the main one, or gives the choice back to the app (null). */
export function setMain(
  files: Record<string, string>,
  main: string | null,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(files).map(([name, text]) => {
      if (name === main)
        return [
          name,
          withComment(text, ROOT, `% !TEX root = ${name.slice(folderOf(name).length)}`),
        ];
      return [
        name,
        /\.tex$/i.test(name) && namesItself(name, text) ? withComment(text, ROOT, null) : text,
      ];
    }),
  );
}

/** How this person's PDFs are made; stays in this browser. */
export type CompileOptions = {
  /** Frames instead of pictures, for a faster run. */
  draft: boolean;
  /** Stops at the first error instead of making a PDF in spite of it. */
  halt: boolean;
  /** Numbers every printed line in the margin, for remarks and revisions. */
  lines: boolean;
};
export const NORMAL_RUN: CompileOptions = { draft: false, halt: false, lines: false };
const KEY = "latex-studio-compile";

export function loadCompileOptions(): CompileOptions {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (typeof saved !== "object" || saved === null) return NORMAL_RUN;
    const { draft, halt, lines } = saved as Partial<Record<keyof CompileOptions, unknown>>;
    return { draft: draft === true, halt: halt === true, lines: lines === true };
  } catch {
    return NORMAL_RUN;
  }
}

export function saveCompileOptions(options: CompileOptions): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(options));
  } catch {
    /* Without storage the choice lasts until the page closes. */
  }
}
