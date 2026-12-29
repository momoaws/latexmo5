import { chosenMain, rootOf, setMain } from "./compile-settings";
import { t } from "@/lib/i18n";
import JSZip from "jszip";
import { imageMime, isImageFile } from "./assets";
import { projectBudget } from "./project-limits";
import { normalizePath, usedFiles, withoutComments } from "./tex-refs";

/** A project read from an Overleaf or Prism export, ready to open in the workspace. */
export type ImportedProject = {
  title: string;
  files: Record<string, string>;
  active: string;
  /** Files of the export that were left out because the workspace cannot use them yet. */
  skipped: string[];
  /** Prism noted files it could not export (export-errors.json). */
  exportErrors?: boolean;
};

/** One project found in an upload; its files are only unpacked once it is chosen. */
export type ExportedProject = { title: string; folder: string; load: () => Promise<ImportedProject> };

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
/** Prism packs every project into one ZIP; only the chosen one is unpacked. */
const MAX_ARCHIVE_BYTES = 200 * 1024 * 1024;
export const TEXT_FILE =
  /\.(tex|ltx|bib|cls|sty|bst|bbx|cbx|lbx|dbx|def|cfg|clo|ldf|fd|ist|lco|tikz|pgf|txt|csv|tsv|dat)$/i;
/** Build leftovers and system files: dropped without mentioning them. */
export const NOISE =
  /(^|\/)(\.DS_Store|Thumbs\.db|README\.md|review_notes\.md|\.gitignore|\.latexmkrc|latexmkrc)$|\.(aux|log|out|toc|lof|lot|blg|fls|fdb_latexmk|synctex\.gz|synctex|nav|snm|vrb|run\.xml|bcf|idx|ind|ilg|glo|gls|glg)$/i;

/** What Prism adds to an export of all projects: chats and a list of what it could not export. */
const PRISM_EXTRAS = /^(?:[^/]+\/)?(conversations\/.*\.json|export-errors\.json)$/i;

type Entry = { name: string; bytes: () => Promise<Uint8Array> };

/** Lists around the projects in OpenAI's archive; a project's own files lie in its folder. */
const LOOSE_EXTRAS = /^[^/]+\.(json|html?|csv|txt|md)$/i;

/** Older documents are not stored as UTF-8; read them right and tell LaTeX about the new encoding. */
export function decodeSource(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    const western = new TextDecoder("windows-1252").decode(bytes);
    const mac = /\[\s*applemac\s*\]\s*\{inputenc\}/.test(western);
    return (mac ? new TextDecoder("macintosh").decode(bytes) : western).replace(
        /(\\usepackage\s*\[)\s*(?:latin1|latin9|ansinew|cp1252|applemac)\s*(\]\s*\{inputenc\})/g,
        "$1utf8$2",
      );
  }
}

/** A source for the editor, which counts every line break as one character; Windows files use two. */
export const readSource = (bytes: Uint8Array): string => decodeSource(bytes).replace(/\r\n?/g, "\n");

function unsafe(name: string): boolean {
  return (
    name.startsWith("__MACOSX/") ||
    name.split("/").some((part) => part === ".." || part === ".git" || part === "")
  );
}

/** Exports often wrap everything in one folder; the project should start at its content. */
export function stripCommonRoot(names: string[]): (name: string) => string {
  const first = names[0]?.split("/")[0];
  const wrapped =
    first !== undefined &&
    names.length > 0 &&
    names.every((name) => name.includes("/") && name.split("/")[0] === first);
  return wrapped ? (name) => name.slice(first.length + 1) : (name) => name;
}

const hasDocumentClass = (text: string) => /^[^%\n]*\\documentclass\b/m.test(text);
/** Chapters and figures that can also be typeset alone; never the document itself. */
const isPartDocument = (text: string) =>
  /^[^%\n]*\\documentclass\s*(\[[^\]]*\]\s*)?\{(subfiles|standalone)\}/m.test(text);

/** The file the document starts in: the one chosen in it, then main.tex, else the top-most file with \documentclass. */
export function findMainFile(files: Record<string, string>): string {
  const chosen = chosenMain(files);
  if (chosen) return chosen;
  if (files["main.tex"] !== undefined) return "main.tex";
  const tex = Object.keys(files).filter((name) => /\.tex$/i.test(name));
  const depth = (name: string) => name.split("/").length;
  const roots = tex
    .filter((name) => hasDocumentClass(files[name] ?? ""))
    .sort(
      (a, b) =>
        Number(isPartDocument(files[a] ?? "")) - Number(isPartDocument(files[b] ?? "")) ||
        depth(a) - depth(b) ||
        a.localeCompare(b),
    );
  return roots[0] ?? tex.sort((a, b) => depth(a) - depth(b) || a.localeCompare(b))[0] ?? "main.tex";
}

/** Files that are a document of their own and not only a part of one. */
const documentsIn = (files: Record<string, string>): string[] =>
  Object.keys(files).filter(
    (name) =>
      /\.tex$/i.test(name) && hasDocumentClass(files[name] ?? "") && !isPartDocument(files[name] ?? ""),
  );

/** `main` while the project has that file, else the one the app finds. */
export const mainOr = (files: Record<string, string>, main: string | undefined): string =>
  main !== undefined && files[main] !== undefined ? main : findMainFile(files);

/**
 * The main file of the document a file belongs to. A project may hold several documents, such as a
 * paper and its supplement: then the file being worked in decides which one is meant, also against a
 * main file chosen for the project. A chapter leads to the document that reads it in. A file that
 * belongs to several or to none leaves it at `last`, the document shown before, else the main file.
 */
export function documentFor(files: Record<string, string>, file: string, last?: string): string {
  const text = files[file] ?? "";
  const named = /\.tex$/i.test(file) ? rootOf(file, text) : undefined;
  if (named !== undefined && hasDocumentClass(files[named] ?? "")) return named;
  const main = findMainFile(files);
  const documents = documentsIn(files);
  // A subfile or a standalone figure counts as a document as long as no other one reads it in.
  const alone = /\.tex$/i.test(file) && hasDocumentClass(text);
  if (file === main || (!alone && !documents.some((name) => name !== main))) return main;
  const holds = (root: string) => root !== file && usedFiles(files, root).used.has(file);
  if (documents.includes(file) && !holds(main)) return file;
  const before =
    last !== undefined && (last === main || hasDocumentClass(files[last] ?? "")) ? last : main;
  return [...new Set([before, main, ...documents])].find(holds) ?? (alone ? file : before);
}

/** The text of every other document in the project, which says nothing about this one. */
export function otherDocuments(files: Record<string, string>, main: string): Set<string> {
  const others = documentsIn(files).filter((name) => name !== main);
  if (!others.length) return new Set();
  const { used } = usedFiles(files, main);
  return new Set(others.filter((name) => !used.has(name)));
}

/** The project with `main` noted as its main file, for exports that read only the files. */
export const asMain = (files: Record<string, string>, main: string): Record<string, string> =>
  files[main] === undefined || findMainFile(files) === main ? files : setMain(files, main);

/** The document's own title (\title{...}) in plain words, or "" when it has none. */
export function readTitle(source: string): string {
  const start = /^[^%\n]*\\title\s*(\[[^\]]*\])?\s*\{/m.exec(source);
  if (!start) return "";
  let depth = 1;
  let index = start.index + start[0].length;
  let raw = "";
  while (index < source.length && depth > 0) {
    const char = source[index] ?? "";
    if (char === "{") depth++;
    else if (char === "}") depth--;
    if (depth > 0) raw += char;
    index++;
  }
  return raw
    .replace(/(^|[^\\])%.*$/gm, "$1")
    .replace(/\\\\(\[[^\]]*\])?/g, " ")
    .replace(/\\(thanks|footnote)\s*\{[^{}]*\}/g, "")
    .replace(/\\[a-zA-Z]+\*?\s*/g, "")
    .replace(/\\(.)/g, "$1")
    .replace(/[{}~]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

const isTex = (name: string) => /\.(tex|ltx)$/i.test(name);

/** Bytes that read as text: the document may load data or code files of any name. */
const looksLikeText = (bytes: Uint8Array) => !bytes.subarray(0, 4096).includes(0);

async function collect(entries: Entry[], fallbackTitle: string): Promise<ImportedProject> {
  const rename = stripCommonRoot(entries.map((entry) => entry.name));
  const files: Record<string, string> = {};
  const others: Array<{ name: string; entry: Entry }> = [];
  const count = projectBudget();
  const keep = (name: string, content: string) => {
    count(name, content);
    files[name] = content;
  };
  for (const entry of entries) {
    const name = normalizePath(rename(entry.name));
    if (!name) continue;
    if (isImageFile(name))
      keep(name, `data:${imageMime(name)};base64,${toBase64(await entry.bytes())}`);
    else if (TEXT_FILE.test(name)) keep(name, readSource(await entry.bytes()));
    else others.push({ name, entry });
  }
  if (!Object.keys(files).some(isTex))
    throw new Error(t("Im Export wurden keine LaTeX-Dateien (.tex) gefunden."));
  const active = findMainFile(files);
  const sources = Object.entries(files)
    .filter(([name]) => /\.(tex|ltx|cls|sty)$/i.test(name))
    .map(([, text]) => withoutComments(text))
    .join("\n");
  const skipped: string[] = [];
  const hasBib = Object.keys(files).some((name) => /\.bib$/i.test(name));
  for (const { name, entry } of others) {
    const named = sources.includes(name.split("/").pop() ?? name);
    // A finished bibliography is a build leftover, unless it is the only one there is.
    if (/\.bbl$/i.test(name)) {
      if (!hasBib || named) keep(name, readSource(await entry.bytes()));
      continue;
    }
    const bytes = named ? await entry.bytes() : null;
    if (bytes && looksLikeText(bytes)) keep(name, readSource(bytes));
    else skipped.push(name);
  }
  // The PDF made from the document is a result, not a figure.
  const { used, uncertain } = usedFiles(files, active);
  for (const result of [active.replace(/\.[^./]+$/, ".pdf"), "output.pdf"])
    if (files[result] !== undefined && !used.has(result) && !uncertain) delete files[result];
  const title = readTitle(files[active] ?? "") || fallbackTitle.trim() || t("Importiertes Projekt");
  return { title, files, active, skipped: skipped.sort((a, b) => a.localeCompare(b)) };
}

/** FileReader instead of file.arrayBuffer(): older Safari versions lack the latter. */
function bytesOf(file: File): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(new Error(t("„{0}“ konnte nicht gelesen werden.", file.name)));
    reader.readAsArrayBuffer(file);
  });
}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** The files inside a ZIP that lies in the upload, in a folder named after it. */
async function unpackInner(entry: Entry): Promise<Entry[]> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(await entry.bytes());
  } catch {
    throw new Error(t("„{0}“ im Archiv konnte nicht gelesen werden.", entry.name));
  }
  const inner = Object.values(zip.files).filter((file) => !file.dir && !unsafe(file.name));
  const rename = stripCommonRoot(inner.map((file) => file.name));
  const folder = entry.name.replace(/\.zip$/i, "").replace(/\//g, " - ");
  return inner
    .map((file) => ({
      name: `${folder}/${rename(file.name)}`,
      bytes: () => file.async("uint8array"),
    }))
    .filter((file) => !NOISE.test(file.name));
}

/**
 * Since Prism went offline, OpenAI hands the projects out in an archive of all account data, in a
 * folder called "Prism". Returns only what lies in there; any other upload stays as it is. How the
 * folder is laid out inside is not documented, so a ZIP for each project is read as well.
 */
async function prismFolder(entries: Entry[]): Promise<{ entries: Entry[]; folder?: string }> {
  const root = entries
    .map((entry) => /^(?:[^/]+\/)?prism\//i.exec(entry.name)?.[0])
    .find((prefix) => prefix !== undefined);
  // A project may have a folder of that name itself: then its sources also lie elsewhere.
  if (!root || entries.some((entry) => isTex(entry.name) && !entry.name.startsWith(root)))
    return { entries };
  let own = entries
    .filter((entry) => entry.name.startsWith(root))
    .map((entry) => ({ ...entry, name: entry.name.slice(root.length) }));
  if (!own.some((entry) => isTex(entry.name))) {
    const zips = own.filter((entry) => /\.zip$/i.test(entry.name));
    if (zips.length) own = (await Promise.all(zips.map(unpackInner))).flat();
  }
  // The sources lie directly in the folder: it is the project.
  if (own.some((entry) => isTex(entry.name) && !entry.name.includes("/"))) return { entries: own };
  own = own.filter((entry) => !LOOSE_EXTRAS.test(entry.name));
  const folders = new Set(
    own.filter((entry) => !PRISM_EXTRAS.test(entry.name)).map((entry) => entry.name.split("/")[0]),
  );
  const [folder] = folders;
  return { entries: own, ...(folders.size === 1 && folder ? { folder } : {}) };
}

/**
 * The folders of an export that are projects of their own, or null when the upload is one project.
 * Only splits when nothing would get lost: every source lies in a folder with its own document,
 * and no folder reaches into another one.
 */
async function projectFolders(entries: Entry[]): Promise<Array<{ folder: string; source: string }> | null> {
  const rename = stripCommonRoot(entries.map((entry) => entry.name));
  const sources = new Map<string, Record<string, string>>();
  for (const entry of entries) {
    const name = rename(entry.name);
    if (!name.includes("/")) return null;
    if (!isTex(name)) continue;
    const folder = name.split("/")[0] ?? "";
    const own = sources.get(folder) ?? {};
    own[name.slice(folder.length + 1)] = readSource(await entry.bytes());
    sources.set(folder, own);
  }
  const folders = new Set(entries.map((entry) => rename(entry.name).split("/")[0] ?? ""));
  if (folders.size < 2 || sources.size !== folders.size) return null;
  const result: Array<{ folder: string; source: string }> = [];
  for (const [folder, files] of sources) {
    const main = files[findMainFile(files)] ?? "";
    if (!hasDocumentClass(main) || isPartDocument(main)) return null;
    if (Object.values(files).some((text) => /\{\s*\.\.\//.test(withoutComments(text)))) return null;
    result.push({ folder, source: main });
  }
  return result.sort((a, b) => a.folder.localeCompare(b.folder));
}

/**
 * Finds the projects in what a person downloaded from Overleaf or Prism: one ZIP, or the loose
 * project files. Usually that is one; "Export all projects" in Prism holds a folder for each.
 * Nothing leaves the browser.
 */
export async function findProjects(uploads: File[]): Promise<ExportedProject[]> {
  if (!uploads.length) throw new Error(t("Es wurde keine Datei ausgewählt."));
  const archive = uploads.find((file) => /\.zip$/i.test(file.name));
  const size = archive ? archive.size : uploads.reduce((sum, file) => sum + file.size, 0);
  if (size > (archive ? MAX_ARCHIVE_BYTES : MAX_UPLOAD_BYTES))
    throw new Error(
      archive
        ? t("Der Export ist zu groß (max. 200 MB). Bei einem Archiv von OpenAI bitte entpacken und nur den Ordner „Prism“ als ZIP hochladen.")
        : t("Der Export ist zu groß (max. 50 MB)."),
    );
  let entries: Entry[];
  let fallback: string;
  if (archive) {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(await bytesOf(archive));
    } catch {
      throw new Error(t("Die ZIP-Datei konnte nicht gelesen werden. Bitte den Export erneut herunterladen."));
    }
    entries = Object.values(zip.files)
      .filter((entry) => !entry.dir)
      .map((entry) => ({ name: entry.name, bytes: () => entry.async("uint8array") }));
    fallback = archive.name.replace(/\.zip$/i, "");
  } else {
    entries = uploads.map((file) => ({
      name: file.webkitRelativePath || file.name,
      bytes: () => bytesOf(file),
    }));
    const first = uploads.find((file) => isTex(file.name)) ?? uploads[0];
    fallback = (first?.name ?? "").replace(/\.[^.]+$/, "");
  }
  const { entries: found, folder: only } = await prismFolder(
    entries.filter((entry) => !unsafe(entry.name) && !NOISE.test(entry.name)),
  );
  if (only) fallback = only;
  const usable = found.filter((entry) => !PRISM_EXTRAS.test(entry.name));
  const exportErrors = entries.some((entry) => /(^|\/)export-errors\.json$/i.test(entry.name));
  const read = async (own: Entry[], title: string): Promise<ImportedProject> => ({
    ...(await collect(own, title)),
    ...(exportErrors ? { exportErrors } : {}),
  });
  const folders = await projectFolders(usable);
  if (!folders) return [{ title: fallback, folder: "", load: () => read(usable, fallback) }];
  const rename = stripCommonRoot(usable.map((entry) => entry.name));
  return folders.map(({ folder, source }) => ({
    title: readTitle(source) || folder,
    folder,
    load: () =>
      read(
        usable.filter((entry) => rename(entry.name).startsWith(`${folder}/`)),
        folder,
      ),
  }));
}

/** Reads an upload that holds one project. */
export async function readExport(uploads: File[]): Promise<ImportedProject> {
  const [first, ...more] = await findProjects(uploads);
  if (!first) throw new Error(t("Im Export wurden keine LaTeX-Dateien (.tex) gefunden."));
  if (more.length) throw new Error(t("Der Export enthält mehrere Projekte. Bitte eines auswählen."));
  return first.load();
}

/** Plain sentence about what was left out, or "" when everything came along. */
export function skippedNotice(skipped: string[]): string {
  if (!skipped.length) return "";
  const shown = skipped.slice(0, 3).join(", ");
  const rest = skipped.length > 3 ? t(" und {0} weitere", skipped.length - 3) : "";
  return t("Nicht übernommen (Format wird noch nicht unterstützt): {0}{1}.", shown, rest);
}

/** Everything the person should know about an import, or "" when it is complete. */
export function importNotice(project: ImportedProject): string {
  return [
    skippedNotice(project.skipped),
    project.exportErrors
      ? t("Prism konnte beim Export nicht alles mitgeben (siehe export-errors.json in der ZIP-Datei).")
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

// Hand-over from the move page to the workspace within one visit. Kept in memory, not in the
// browser's storage, so figures of any size arrive.
let pending: ImportedProject | null = null;
export const setPendingImport = (project: ImportedProject): void => {
  pending = project;
};
export const peekPendingImport = (): ImportedProject | null => pending;
export const clearPendingImport = (): void => {
  pending = null;
};
