import { fitPictures } from "./pdf-images";
import { t } from "@/lib/i18n";
import { dataUrlBase64, isImageDataUrl, isImageFile } from "./assets";
import {
  NORMAL_RUN,
  chosenCompiler,
  chosenTexLive,
  type CompileOptions,
  type PdfCompiler,
} from "./compile-settings";
import { mainOr } from "./migrate";
import { readBundle, readKnitr, syncToSource, type Knitr } from "./own-pdf";
import { WORDS_FILE } from "./project-words";
import { sourcePdfs } from "./source-pdfs";
import { parseSyncTex, type SyncMap } from "./synctex";
import { folderOf, normalizePath } from "./tex-refs";

/**
 * The outside service that turns the project into a real PDF. Visitors agree before first use.
 * Set `location` to "eu" only with proof that the service processes and stores data in the EU:
 * the consent dialog and the privacy page (/datenschutz) then promise it to visitors.
 * `own` once this is our own service (pdf-service/): then the studio offers what only that can do,
 * such as the TeX Live version and a comparison as PDF.
 */
export const PDF_SERVICE: {
  name: string;
  url: string;
  location: "eu" | "unverified";
  own: boolean;
} = {
  name: "latex.ytotech.com",
  url: "https://latex.ytotech.com/builds/sync",
  location: "unverified",
  own: false,
};
const CONSENT_KEY = "latex-studio-pdf-consent";

export type { PdfCompiler };
type Resource =
  | { main: true; content: string }
  | { path: string; content: string }
  | { path: string; file: string };
export type PdfRequest = {
  compiler: PdfCompiler;
  resources: Resource[];
  options?: {
    compiler?: { halt_on_error: true };
    /** These only for our own service. */
    result?: "bundle";
    texlive?: string;
    cache?: string;
    before?: Resource[];
  };
};

/**
 * What the document asks for. Without a choice, documents that load system fonts need XeLaTeX, Lua
 * code needs LuaLaTeX, everything else pdfLaTeX.
 */
export function pickCompiler(source: string): PdfCompiler {
  const chosen = chosenCompiler(source);
  if (chosen) return chosen;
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

/** Mark the records inside the PDF. */
const SYNC_MARK = "/LXSyncTeX true";
const LOG_MARK = "/LXLog true";
/** An extra line in the .aux file: TeX then always runs twice, also for the shortest document. */
const RUN_TWICE =
  "\\immediate\\write\\csname @auxout\\endcsname{\\string\\providecommand\\string\\lxsync{}}";
/** Everything in the log from here on is filler. */
const LOG_END = "LXLOGEND";
/** TeX holds back the last few thousand characters of its log; 16,000 more push them out. */
const FLUSH_LOG = `\\begingroup\\def\\lxfill{${".".repeat(64)}}${"\\edef\\lxfill{\\lxfill\\lxfill}".repeat(8)}\\immediate\\write-1{^^J${LOG_END}\\lxfill}\\endgroup`;

/**
 * The service returns nothing but the PDF, and it returns one even when LaTeX reported errors.
 * So the document brings its SyncTeX record and its log along inside the PDF. Stands before the
 * first line of the main file, without a line break, so line numbers stay as they are.
 */
export function syncPreamble(compiler: PdfCompiler): string {
  const record = "\\jobname.synctex.gz";
  const log = "\\jobname.log";
  if (compiler === "xelatex") {
    // The PDF is written after the last run, so both files are complete by then.
    const attach = (name: string, file: string, mark: string) =>
      `\\special{pdf:fstream @${name} (${file}) <<${mark}>>}\\special{pdf:put @catalog <<${mark.replace(" true", "Ref")} @${name}>>}`;
    return `\\synctex=1\\relax\\ifdefined\\AddToHook\\AddToHook{shipout/firstpage}{${attach("lxsynctex", record, SYNC_MARK)}${attach("lxlog", log, LOG_MARK)}}\\AddToHook{enddocument/end}{${FLUSH_LOG}}\\fi `;
  }
  const embed = compiler === "lualatex" ? "\\immediate\\pdfextension obj" : "\\immediate\\pdfobj";
  // The SyncTeX record comes from the previous run, the log from this one.
  return `\\synctex=1\\relax\\AtEndDocument{${RUN_TWICE}\\IfFileExists{${record}}{${embed} stream attr{${SYNC_MARK}} file{${record}}}{}}\\ifdefined\\AddToHook\\AddToHook{enddocument/end}{${FLUSH_LOG}${embed} stream attr{${LOG_MARK}} file{${log}}}\\fi `;
}

/**
 * Numbers every printed line, like the manuscripts journals send to reviewers. The package comes last
 * and only for this run, so the project stays as it is; one the document loads itself keeps its
 * options. In two columns the numbers stand outside. Slides have no lines to count.
 */
const LINE_NUMBERS =
  "\\ifdefined\\AddToHook\\AddToHook{begindocument/before}{\\csname @ifclassloaded\\endcsname{beamer}{}{\\csname @ifpackageloaded\\endcsname{lineno}{}{\\csname if@twocolumn\\endcsname\\RequirePackage[switch]{lineno}\\else\\RequirePackage{lineno}\\fi}\\linenumbers}}\\fi ";

/** How one PDF is made: `cache` lets our own service reuse intermediate files (own-pdf.ts). */
export type PdfRun = CompileOptions & {
  cache?: string;
  /** An older state of the project: the PDF then shows what has changed since. */
  before?: Record<string, string>;
  /** The document to typeset, where the project holds several. */
  main?: string;
};

const TEX_SOURCE = /\.(tex|ltx|cls|sty|tikz|pgf)$/i;

/**
 * The files as the service needs them. It always puts the main file at the top, but LaTeX looks for
 * files from the main file's own folder. So a main file in a folder moves up together with that
 * folder, and paths that lead out of it ("../bilder/a.png") start at the top instead.
 */
function fromMainFolder(files: Record<string, string>, main: string): Record<string, string> {
  const folder = folderOf(main);
  if (!folder) return files;
  const names = Object.keys(files);
  const lift = (source: string) =>
    source.replace(/([{,[]\s*)((?:\.\.\/)+[^{}[\],]*)/g, (whole, before: string, path: string) => {
      const target = normalizePath(folder + path);
      if (target.startsWith("..") || !names.some((name) => name.startsWith(target))) return whole;
      return `${before}${target || "."}${/\/\s*$/.test(path) ? "/" : ""}`;
    });
  const texts = names.filter((name) => TEX_SOURCE.test(name));
  // Paths written from the top of the project go on working; pictures only go out twice if needed.
  const fromTop = texts.some((name) => files[name]?.includes(folder));
  const placed: Record<string, string> = {};
  const inside: Record<string, string> = {};
  for (const name of names) {
    const content = TEX_SOURCE.test(name) ? lift(files[name] ?? "") : (files[name] ?? "");
    if (!name.startsWith(folder)) placed[name] = content;
    else {
      inside[name.slice(folder.length)] = content;
      if (fromTop && name !== main) placed[name] = content;
    }
  }
  return { ...placed, ...inside };
}

/** An older state for a comparison: its pictures are not needed. */
function textOf(files: Record<string, string>, document?: string): Resource[] {
  const root = mainOr(files, document);
  if (!files[root]?.trim()) throw new PdfError(t("Der frühere Stand hat keine LaTeX-Hauptdatei."));
  const main = root.slice(folderOf(root).length);
  return Object.entries(fromMainFolder(files, root))
    .filter(([path]) => !isImageFile(path) && path !== WORDS_FILE)
    .map(([path, content]) => (path === main ? { main: true, content } : { path, content }));
}

/** Everything the document needs, and nothing else: sources as text, images as their bytes. */
export function buildPdfRequest(
  files: Record<string, string>,
  sync = false,
  run: PdfRun = NORMAL_RUN,
): PdfRequest {
  const root = mainOr(files, run.main);
  if (!files[root]?.trim()) throw new PdfError(t("Das Projekt hat keine LaTeX-Hauptdatei."));
  // Papers somebody reads for the work are not part of it.
  const papers = new Set([...sourcePdfs(files), WORDS_FILE]);
  const sent = fromMainFolder(
    Object.fromEntries(Object.entries(files).filter(([path]) => path === root || !papers.has(path))),
    root,
  );
  const main = root.slice(folderOf(root).length);
  const source = sent[main] ?? "";
  const compiler = pickCompiler(source);
  // Stands on the first line as well, so line numbers stay as they are.
  const draft = run.draft ? "\\PassOptionsToPackage{draft}{graphicx}" : "";
  // Our own service hands over the record and the log beside the PDF.
  const before =
    draft + (run.lines ? LINE_NUMBERS : "") + (sync && !PDF_SERVICE.own ? syncPreamble(compiler) : "");
  const resources: Resource[] = [
    { main: true, content: before ? before + source.replace(/^\uFEFF/, "") : source },
  ];
  for (const [path, value] of Object.entries(sent)) {
    if (path === main) continue;
    if (isImageFile(path)) {
      if (isImageDataUrl(value)) resources.push({ path, file: dataUrlBase64(value) });
    } else resources.push({ path, content: value });
  }
  const year = chosenTexLive(source);
  const options: PdfRequest["options"] = {
    ...(run.halt ? { compiler: { halt_on_error: true as const } } : {}),
    ...(PDF_SERVICE.own
      ? {
          result: "bundle" as const,
          ...(year ? { texlive: year } : {}),
          ...(run.cache ? { cache: run.cache } : {}),
          ...(run.before ? { before: textOf(run.before, run.main) } : {}),
        }
      : {}),
  };
  return { compiler, resources, ...(Object.keys(options).length ? { options } : {}) };
}

export class PdfError extends Error {
  constructor(
    message: string,
    readonly log = "",
    readonly knitr: Knitr | null = null,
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

type Bytes = Uint8Array<ArrayBuffer>;

/** Reads one record and blanks its bytes in place, so every position inside the PDF stays valid. */
async function takeRecord(pdf: Bytes, name: string, gzipped: boolean): Promise<Bytes | null> {
  const mark = find(pdf, name);
  if (mark < 0) return null;
  const keyword = find(pdf, "stream", mark + name.length);
  if (keyword < 0) return null;
  const dictionary = new TextDecoder("latin1").decode(pdf.subarray(mark, keyword));
  let start = keyword + 6;
  if (pdf[start] === 13) start++;
  if (pdf[start] === 10) start++;
  const length = /\/Length\s+(\d+)(?!\s+\d+\s+R)\b/.exec(dictionary)?.[1];
  const end = length ? start + Number(length) : find(pdf, "\nendstream", start);
  if (end < start || end > pdf.length) return null;
  const packed = dictionary.includes("/FlateDecode");
  const record = pdf.slice(start, end);
  pdf.fill(0, start, end);
  if (packed) pdf.set(EMPTY_STREAM.slice(0, end - start), start);
  try {
    const plain = packed ? await inflate(record, "deflate") : record;
    return gzipped ? await inflate(plain, "gzip") : plain;
  } catch {
    return null;
  }
}

/**
 * Takes the SyncTeX record and the log out of the PDF. The file people see and download then
 * carries neither source file names nor pieces of the source.
 */
export async function takeRecords(
  original: Bytes,
): Promise<{ pdf: Bytes; sync: string | null; log: string }> {
  const pdf = original.slice();
  const sync = await takeRecord(pdf, SYNC_MARK, true);
  const log = await takeRecord(pdf, LOG_MARK, false);
  const decoder = new TextDecoder();
  return {
    pdf,
    sync: sync && decoder.decode(sync),
    log: log ? (decoder.decode(log).split(`\n${LOG_END}`)[0] ?? "") : "",
  };
}

export type RealPdf = {
  data: Uint8Array<ArrayBuffer>;
  /** Links places in the PDF with source lines; null when the run brought no record. */
  sync: SyncMap | null;
  /** The log of the run: LaTeX often makes a PDF in spite of errors. */
  log: string;
  /** Set when the document holds R code. */
  knitr?: Knitr | null;
  /** Pictures that went out with fewer pixels, because the project was too large for the service. */
  shrunk?: string[];
};

/** What the service means when it turns a project away, apart from errors in the document. */
function refusalText(status: number): string | null {
  switch (status) {
    case 413:
      return t("Das Projekt oder sein PDF ist für den LaTeX-Dienst zu groß.");
    case 429:
      return t("Zu viele PDFs in kurzer Zeit. Bitte warte eine Minute.");
    case 503:
      return t("Der LaTeX-Dienst ist gerade ausgelastet. Bitte versuche es gleich noch einmal.");
    case 504:
      return t(
        "Das Übersetzen hat zu lange gedauert und wurde abgebrochen. Oft steckt eine Endlosschleife dahinter.",
      );
    default:
      return null;
  }
}

export async function compilePdf(
  files: Record<string, string>,
  signal?: AbortSignal,
  run?: PdfRun,
): Promise<RealPdf> {
  const main = mainOr(files, run?.main);
  const request = buildPdfRequest(files, true, run);
  const shrunk = await fitPictures(request.resources);
  if (!shrunk) throw new PdfError(refusalText(413) ?? "");
  signal?.throwIfAborted();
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
      t(
        "Der LaTeX-Dienst {0} ist gerade nicht erreichbar. Bitte später erneut versuchen.",
        PDF_SERVICE.name,
      ),
    );
  }
  if (response.ok && (response.headers.get("content-type") ?? "").includes("application/pdf")) {
    const { pdf, sync, log } = await takeRecords(new Uint8Array(await response.arrayBuffer()));
    return {
      data: pdf,
      log,
      ...(shrunk.length ? { shrunk } : {}),
      sync: sync ? parseSyncTex(sync, Object.keys(files), main) : null,
    };
  }
  const refusal = refusalText(response.status);
  let log = "";
  let knitr: Knitr | null = null;
  try {
    const answer: unknown = await response.json();
    if (typeof answer === "object" && answer !== null) {
      const record = answer as Record<string, unknown>;
      const bundle = response.ok ? readBundle(answer) : null;
      if (bundle) {
        const trace = bundle.synctex && (await inflate(bundle.synctex, "gzip").catch(() => null));
        const map =
          trace && parseSyncTex(new TextDecoder().decode(trace), Object.keys(files), main);
        return {
          data: bundle.pdf,
          log: bundle.log,
          knitr: bundle.knitr,
          ...(shrunk.length ? { shrunk } : {}),
          sync: map && bundle.knitr ? syncToSource(map, main, bundle.knitr) : map,
        };
      }
      if (record["error"] === "unknown_texlive")
        throw new PdfError(
          t(
            "Der LaTeX-Dienst hat die gewünschte TeX-Live-Version nicht. Bitte wähle in den Einstellungen für das PDF eine andere.",
          ),
        );
      knitr = readKnitr(record["knitr"]);
      const texLogs = record["log_files"];
      const parts =
        typeof texLogs === "object" && texLogs !== null
          ? Object.values(texLogs).filter((part): part is string => typeof part === "string")
          : [];
      const fallback = record["logs"];
      log = parts.length ? parts.join("\n") : typeof fallback === "string" ? fallback : "";
    }
  } catch (error) {
    if (error instanceof PdfError) throw error;
    /* No readable answer: the generic message below still explains what happened. */
  }
  if (refusal) throw new PdfError(refusal, log, knitr);
  throw new PdfError(
    /^!|^\S+:\d+: /m.test(log)
      ? t("LaTeX hat Fehler gemeldet, deshalb wurde kein PDF erstellt.")
      : t("Das PDF konnte nicht erstellt werden."),
    log,
    knitr,
  );
}

export function hasPdfConsent(): boolean {
  try {
    return localStorage.getItem(CONSENT_KEY) === "yes";
  } catch {
    return false;
  }
}
export function withdrawPdfConsent(): void {
  try {
    localStorage.removeItem(CONSENT_KEY);
  } catch {
    /* Without storage nothing was kept. */
  }
}
export function savePdfConsent(): void {
  try {
    localStorage.setItem(CONSENT_KEY, "yes");
  } catch {
    /* Without storage the question simply comes again next time. */
  }
}
