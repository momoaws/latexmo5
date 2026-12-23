import { dataUrlBase64, isImageDataUrl, isImageFile } from "./assets";
import { findMainFile } from "./migrate";
import { parseSyncTex, type SyncMap } from "./synctex";

/** The outside service that turns the project into a real PDF. Visitors agree before first use. */
export const PDF_SERVICE = {
  name: "latex.ytotech.com",
  url: "https://latex.ytotech.com/builds/sync",
} as const;
const CONSENT_KEY = "latex-studio-pdf-consent";

export type PdfCompiler = "pdflatex" | "xelatex" | "lualatex";
type Resource =
  | { main: true; content: string }
  | { path: string; content: string }
  | { path: string; file: string };
export type PdfRequest = { compiler: PdfCompiler; resources: Resource[] };

/** Documents that load system fonts need XeLaTeX, Lua code needs LuaLaTeX, everything else pdfLaTeX. */
export function pickCompiler(source: string): PdfCompiler {
  const code = source.replace(/(^|[^\\])%.*$/gm, "$1");
  if (
    /\\(usepackage|RequirePackage)(\[[^\]]*\])?\{[^}]*\b(luacode|luatextra|luaotfload)\b/.test(
      code,
    ) ||
    /\\directlua\b/.test(code)
  )
    return "lualatex";
  if (
    /\\(usepackage|RequirePackage)(\[[^\]]*\])?\{[^}]*\b(fontspec|unicode-math|polyglossia|xeCJK)\b/.test(
      code,
    )
  )
    return "xelatex";
  return "pdflatex";
}

/** Marks the SyncTeX record inside the PDF. */
const SYNC_MARK = "/LXSyncTeX true";
/** An extra line in the .aux file: TeX then always runs twice, also for the shortest document. */
const RUN_TWICE =
  "\\immediate\\write\\csname @auxout\\endcsname{\\string\\providecommand\\string\\lxsync{}}";

/**
 * The service only returns the PDF, so the document brings its SyncTeX record along inside it:
 * every run writes the record, and the last run embeds it. Stands before the first line of the
 * main file, without a line break, so line numbers stay as they are.
 */
export function syncPreamble(compiler: PdfCompiler): string {
  const record = "\\jobname.synctex.gz";
  if (compiler === "xelatex")
    return `\\synctex=1\\relax\\ifdefined\\AddToHook\\AddToHook{shipout/firstpage}{\\special{pdf:fstream @lxsynctex (${record}) <<${SYNC_MARK}>>}\\special{pdf:put @catalog <</LXSyncTeXRef @lxsynctex>>}}\\fi `;
  const embed = compiler === "lualatex" ? "\\immediate\\pdfextension obj" : "\\immediate\\pdfobj";
  return `\\synctex=1\\relax\\AtEndDocument{${RUN_TWICE}\\IfFileExists{${record}}{${embed} stream attr{${SYNC_MARK}} file{${record}}}{}}`;
}

/** Everything the document needs, and nothing else: sources as text, images as their bytes. */
export function buildPdfRequest(files: Record<string, string>, sync = false): PdfRequest {
  const main = findMainFile(files);
  const source = files[main];
  if (source === undefined || !source.trim())
    throw new PdfError("Das Projekt hat keine LaTeX-Hauptdatei.");
  const compiler = pickCompiler(source);
  const resources: Resource[] = [
    { main: true, content: sync ? syncPreamble(compiler) + source.replace(/^\uFEFF/, "") : source },
  ];
  for (const [path, value] of Object.entries(files)) {
    if (path === main) continue;
    if (isImageFile(path)) {
      if (isImageDataUrl(value)) resources.push({ path, file: dataUrlBase64(value) });
    } else resources.push({ path, content: value });
  }
  return { compiler, resources };
}

export class PdfError extends Error {
  constructor(
    message: string,
    readonly log = "",
  ) {
    super(message);
  }
}

async function inflate(
  data: Uint8Array<ArrayBuffer>,
  format: "gzip" | "deflate",
): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new DecompressionStream(format);
  const writer = stream.writable.getWriter();
  // A broken record rejects here and in the reader below; the reader reports it.
  writer
    .write(data)
    .then(() => writer.close())
    .catch(() => undefined);
  const reader = stream.readable.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
  }
  const result = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    result.set(part, at);
    at += part.length;
  }
  return result;
}

function find(data: Uint8Array, text: string, from = 0): number {
  const first = text.charCodeAt(0);
  outer: for (let i = data.indexOf(first, from); i >= 0; i = data.indexOf(first, i + 1)) {
    for (let j = 1; j < text.length; j++) if (data[i + j] !== text.charCodeAt(j)) continue outer;
    return i;
  }
  return -1;
}

/** A valid, empty compressed stream, so the emptied object stays readable. */
const EMPTY_STREAM = [0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01];

/**
 * Takes the SyncTeX record out of the PDF. Its bytes are blanked in place: the file people
 * download carries no source file names, and every position inside the PDF stays valid.
 */
export async function takeSyncTex(
  pdf: Uint8Array<ArrayBuffer>,
): Promise<{ pdf: Uint8Array<ArrayBuffer>; text: string | null }> {
  const mark = find(pdf, SYNC_MARK);
  if (mark < 0) return { pdf, text: null };
  const keyword = find(pdf, "stream", mark + SYNC_MARK.length);
  if (keyword < 0) return { pdf, text: null };
  const dictionary = new TextDecoder("latin1").decode(pdf.subarray(mark, keyword));
  let start = keyword + 6;
  if (pdf[start] === 13) start++;
  if (pdf[start] === 10) start++;
  const length = /\/Length\s+(\d+)(?!\s+\d+\s+R)\b/.exec(dictionary)?.[1];
  const end = length ? start + Number(length) : find(pdf, "\nendstream", start);
  if (end < start || end > pdf.length) return { pdf, text: null };
  const packed = dictionary.includes("/FlateDecode");
  const clean = pdf.slice();
  clean.fill(0, start, end);
  if (packed) clean.set(EMPTY_STREAM.slice(0, end - start), start);
  try {
    const record = pdf.slice(start, end);
    const text = await inflate(packed ? await inflate(record, "deflate") : record, "gzip");
    return { pdf: clean, text: new TextDecoder().decode(text) };
  } catch {
    return { pdf: clean, text: null };
  }
}

export type RealPdf = {
  data: Uint8Array<ArrayBuffer>;
  /** Links places in the PDF with source lines; null when the run brought no record. */
  sync: SyncMap | null;
};

export async function compilePdf(
  files: Record<string, string>,
  signal?: AbortSignal,
): Promise<RealPdf> {
  const request = buildPdfRequest(files, true);
  let response: Response;
  try {
    response = await fetch(PDF_SERVICE.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if ((error as DOMException).name === "AbortError") throw error;
    throw new PdfError(
      `Der LaTeX-Dienst ${PDF_SERVICE.name} ist gerade nicht erreichbar. Bitte später erneut versuchen.`,
    );
  }
  if (response.ok && (response.headers.get("content-type") ?? "").includes("application/pdf")) {
    const { pdf, text } = await takeSyncTex(new Uint8Array(await response.arrayBuffer()));
    return {
      data: pdf,
      sync: text ? parseSyncTex(text, Object.keys(files), findMainFile(files)) : null,
    };
  }
  let log = "";
  try {
    const answer: unknown = await response.json();
    if (typeof answer === "object" && answer !== null) {
      const record = answer as Record<string, unknown>;
      const texLogs = record["log_files"];
      const parts =
        typeof texLogs === "object" && texLogs !== null
          ? Object.values(texLogs).filter((part): part is string => typeof part === "string")
          : [];
      const fallback = record["logs"];
      log = parts.length ? parts.join("\n") : typeof fallback === "string" ? fallback : "";
    }
  } catch {
    /* No readable answer: the generic message below still explains what happened. */
  }
  throw new PdfError(
    /^!/m.test(log)
      ? "LaTeX hat Fehler gemeldet, deshalb wurde kein PDF erstellt."
      : "Das PDF konnte nicht erstellt werden.",
    log,
  );
}

export function hasPdfConsent(): boolean {
  try {
    return localStorage.getItem(CONSENT_KEY) === "yes";
  } catch {
    return false;
  }
}
export function savePdfConsent(): void {
  try {
    localStorage.setItem(CONSENT_KEY, "yes");
  } catch {
    /* Without storage the question simply comes again next time. */
  }
}
