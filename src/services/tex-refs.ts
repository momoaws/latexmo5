/** Which project files a LaTeX source pulls in, and where a path written in it leads. */

const LITERAL_ENV =
  /^\\begin\{(verbatim\*?|Verbatim|BVerbatim|LVerbatim|lstlisting|minted|alltt|filecontents\*?)\}/;

/**
 * Calls `text` for ordinary source and `comment` for each comment, in order. Verbatim blocks,
 * \verb, and addresses in \url and \href count as ordinary source, because % is a character there.
 */
function scan(
  source: string,
  text: (part: string) => void,
  comment: (part: string) => void,
  /** Verbatim blocks and \verb, where they are told apart from ordinary source. */
  literal: (part: string) => void = text,
): void {
  let from = 0;
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === "%") {
      const end = source.indexOf("\n", i);
      const stop = end < 0 ? source.length : end;
      text(source.slice(from, i));
      comment(source.slice(i, stop));
      from = i = stop;
      continue;
    }
    if (ch !== "\\") {
      i++;
      continue;
    }
    const rest = source.slice(i, i + 40);
    const environment = LITERAL_ENV.exec(rest);
    if (environment) {
      const close = source.indexOf(`\\end{${environment[1]}}`, i);
      text(source.slice(from, i));
      from = i;
      i = close < 0 ? source.length : close + (environment[1] ?? "").length + 6;
      literal(source.slice(from, i));
      from = i;
      continue;
    }
    const verb = /^\\(?:verb|lstinline)\*?([^a-zA-Z0-9\s*{[])/.exec(rest);
    if (verb) {
      const start = i + verb[0].length;
      const close = source.indexOf(verb[1] ?? "|", start);
      const line = source.indexOf("\n", start);
      text(source.slice(from, i));
      from = i;
      i = close < 0 || (line >= 0 && close > line) ? start : close + 1;
      literal(source.slice(from, i));
      from = i;
      continue;
    }
    const url = /^\\(?:url|href|path|nolinkurl)\s*\{/.exec(rest);
    if (url) {
      let depth = 1;
      i += url[0].length;
      while (i < source.length && depth > 0 && source[i] !== "\n") {
        if (source[i] === "{") depth++;
        else if (source[i] === "}") depth--;
        i++;
      }
      continue;
    }
    i += 2; // "\%" and "\\" are characters, not the start of a comment
  }
  text(source.slice(from));
}

/** The source without what TeX ignores; for reading it, not for writing it back. */
export function withoutComments(source: string): string {
  let out = "";
  scan(
    source.replace(/\r\n?/g, "\n"),
    (part) => (out += part),
    () => undefined,
  );
  return out;
}

/**
 * The source as it may be handed in: no remarks, no switched-off passages. A bare % stays where a
 * comment ended a line of text, because it also swallows the line break.
 */
export function removeComments(source: string): string {
  let out = "";
  scan(
    source.replace(/\r\n?/g, "\n"),
    (part) => (out += part),
    () => (out += /(^|\n)[ \t]*$/.test(out) ? "\ue000" : "%"),
  );
  return out
    .replace(/^[ \t]*\ue000(\n|$)/gm, "")
    .replace(/[ \t]*\\begin\{comment\}[\s\S]*?\\end\{comment\}[ \t]*\n?/g, "")
    .replace(
      /[ \t]*\\iffalse(?![a-zA-Z])((?:(?!\\(?:if|else|fi))[\s\S])*)\\fi(?![a-zA-Z])[ \t]*\n?/g,
      "",
    );
}

/** The source with every comment blanked out, so that positions in it stay the same. */
function blankComments(source: string): string {
  let out = "";
  scan(
    source,
    (part) => (out += part),
    (part) => (out += " ".repeat(part.length)),
  );
  return out;
}

/**
 * The source with comments and everything LaTeX prints as it stands blanked out, so that commands
 * found in it are real ones and their positions fit the source. The options of a listing stay,
 * because they hold its label.
 */
export function onlyCommands(source: string): string {
  let out = "";
  const blank = (part: string) => part.replace(/[^\n]/g, " ");
  scan(
    source,
    (part) => (out += part),
    (part) => (out += blank(part)),
    (part) => {
      const head = /^\\begin\{[^}]*\}(?:\[(?:[^[\]{}]|\{[^{}]*\})*\])?/.exec(part)?.[0] ?? "";
      const tail = head ? (/\\end\{[^}]*\}$/.exec(part)?.[0] ?? "") : "";
      out += head + blank(part.slice(head.length, part.length - tail.length)) + tail;
    },
  );
  return out;
}

/** "./a/../b" → "b"; one spelling for umlauts, which macOS stores differently. */
export function normalizePath(path: string): string {
  const parts: string[] = [];
  for (const part of path.trim().replace(/^"|"$/g, "").normalize("NFC").split("/")) {
    if (part === "" || part === ".") continue;
    if (part === ".." && parts.length && parts[parts.length - 1] !== "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

export const folderOf = (name: string): string => name.slice(0, name.lastIndexOf("/") + 1);

/**
 * The project file a path in LaTeX's own records means. The service runs in the folder of the main
 * file, so files beside or below it are called without that folder there.
 */
export function recordedFile(
  path: string,
  names: readonly string[],
  main: string,
): string | undefined {
  const folder = folderOf(main);
  let best: { name: string; score: number } | undefined;
  const consider = (name: string, called: string, score: number) => {
    if ((path === called || path.endsWith(`/${called}`)) && score > (best?.score ?? -1))
      best = { name, score };
  };
  for (const name of names) {
    consider(name, name, 2 * name.length);
    if (folder && name.startsWith(folder)) {
      const called = name.slice(folder.length);
      consider(name, called, 2 * called.length + 1);
    }
  }
  return best?.name;
}

/** The project file a path means: as written, then with each extension, in each folder in turn. */
export function resolveFile(
  files: Record<string, string>,
  path: string,
  extensions: readonly string[],
  folders: readonly string[],
): string | undefined {
  for (const folder of folders)
    for (const extension of ["", ...extensions]) {
      const name = normalizePath(`${folder}${path}${extension}`);
      if (files[name] !== undefined) return name;
    }
  return undefined;
}

export const TEX_EXTENSIONS = [".tex"] as const;
export const FIGURE_EXTENSIONS = [
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".eps",
  ".svg",
  ".webp",
] as const;

export type Inclusion = {
  index: number;
  length: number;
  path: string;
  /** Folder given by \import; the included file's own paths start there. */
  folder: string;
  subfile: boolean;
};

const INCLUSION =
  /\\(?:(input|include|subfile|subfileinclude)\s*\{([^{}]*)\}|input\s+([^\s{}\\%]+)|(import|subimport|includefrom|subincludefrom|inputfrom|subinputfrom)\*?\s*\{([^{}]*)\}\s*\{([^{}]*)\})/;

/** The first command in a line that splices in another source file. */
export function findInclusion(line: string): Inclusion | null {
  const match = INCLUSION.exec(line);
  if (!match) return null;
  const folder = match[5] ? `${match[5].trim().replace(/\/+$/, "")}/` : "";
  return {
    index: match.index,
    length: match[0].length,
    path: (match[2] ?? match[3] ?? match[6] ?? "").trim(),
    folder,
    subfile: (match[1] ?? "").startsWith("subfile"),
  };
}

/** The folders named in \graphicspath{{a/}{b/}}. */
export function graphicsFolders(source: string): string[] {
  const match = /\\graphicspath\s*\{((?:\s*\{[^{}]*\})+)\s*\}/.exec(source);
  return [...(match?.[1] ?? "").matchAll(/\{([^{}]*)\}/g)].map((folder) =>
    `${(folder[1] ?? "").trim().replace(/\/*$/, "")}/`.replace(/^\/$/, ""),
  );
}

type Rule = { pattern: RegExp; extensions: readonly string[]; list?: boolean; figure?: boolean };
const RULES: Rule[] = [
  {
    pattern:
      /\\(?:includegraphics|includepdf|includesvg|includestandalone)\*?\s*(?:\[[^\]]*\]\s*)*\{([^{}]*)\}/g,
    extensions: [...FIGURE_EXTENSIONS, ".tex"],
    figure: true,
  },
  { pattern: /\\bibliography\s*\{([^{}]*)\}/g, extensions: [".bib"], list: true },
  { pattern: /\\addbibresource\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)\}/g, extensions: [".bib"] },
  { pattern: /\\includeonly\s*\{([^{}]*)\}/g, extensions: [".tex"], list: true },
  { pattern: /\\bibliographystyle\s*\{([^{}]*)\}/g, extensions: [".bst"] },
  {
    pattern: /\\(?:documentclass|LoadClass)(?:WithOptions)?\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)\}/g,
    extensions: [".cls"],
  },
  {
    pattern: /\\(?:usepackage|RequirePackage)(?:WithOptions)?\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)\}/g,
    extensions: [".sty"],
    list: true,
  },
  {
    pattern:
      /\\(?:lstinputlisting|verbatiminput|VerbatimInput|InputIfFileExists|pgfplotstableread|csvautotabular|csvreader)\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)\}/g,
    extensions: [".tex"],
  },
  { pattern: /\\inputminted\s*(?:\[[^\]]*\]\s*)?\{[^{}]*\}\s*\{([^{}]*)\}/g, extensions: [] },
  { pattern: /\btable\s*(?:\[[^\]]*\]\s*)?\{([^{}\\\n]+\.[a-zA-Z]+)\}/g, extensions: [] },
];

/** Files LaTeX loads on its own, without the document naming them. */
const IMPLICIT = /\.(bbx|cbx|lbx|dbx|def|cfg|clo|ldf|fd|ist|lco)$/i;
const SOURCE = /\.(tex|cls|sty|bbl|tikz|pgf|ltx)$/i;

export type Usage = {
  used: Set<string>;
  /** Paths the document names that are not in the project, with the file that names them. */
  missing: Array<{ path: string; file: string }>;
  /** A path is put together by a macro, so what is used cannot be told for certain. */
  uncertain: boolean;
  /** For each source, the file whose folder its paths start in: the main file, or one \import names. */
  anchors: Map<string, string>;
};

const allFigureFolders = (files: Record<string, string>): string[] =>
  Object.keys(files)
    .filter((name) => SOURCE.test(name))
    .flatMap((name) => graphicsFolders(withoutComments(files[name] ?? "")));

/** The folders a path in `file` may start in. */
const places = (file: string, anchor: string, main: string): string[] => [
  ...new Set([folderOf(anchor), folderOf(main), folderOf(file), ""]),
];

const figurePlaces = (folders: string[], figureFolders: string[]): string[] => [
  ...folders,
  ...figureFolders.flatMap((folder) => folders.map((place) => place + folder)),
];

/** Follows the document from its main file to every file it needs. */
export function usedFiles(files: Record<string, string>, main: string): Usage {
  const used = new Set<string>([main]);
  const missing: Usage["missing"] = [];
  let uncertain = false;
  const figureFolders = allFigureFolders(files);
  const anchors = new Map([[main, main]]);
  const queue: Array<{ name: string; anchor: string }> = [{ name: main, anchor: main }];
  const add = (name: string, anchor: string) => {
    if (used.has(name)) return;
    used.add(name);
    if (!SOURCE.test(name)) return;
    anchors.set(name, anchor);
    queue.push({ name, anchor });
  };
  for (let item = queue.shift(); item; item = queue.shift()) {
    const { name, anchor } = item;
    const source = withoutComments(files[name] ?? "");
    const folders = places(name, anchor, main);
    let rest = source;
    for (let found = findInclusion(rest); found; found = findInclusion(rest)) {
      rest = rest.slice(found.index + found.length);
      if (/[\\#]/.test(found.path + found.folder)) {
        uncertain = true;
        continue;
      }
      if (!found.path) continue;
      const target = resolveFile(files, `${found.folder}${found.path}`, TEX_EXTENSIONS, folders);
      if (target) add(target, found.folder ? target : anchor);
      else missing.push({ path: `${found.folder}${found.path}`, file: name });
    }
    for (const rule of RULES)
      for (const match of source.matchAll(rule.pattern)) {
        const raw = match[1] ?? "";
        for (const path of rule.list ? raw.split(",") : [raw]) {
          const wanted = path.trim();
          if (!wanted) continue;
          if (/[\\#]/.test(wanted)) {
            uncertain = true;
            continue;
          }
          const places = rule.figure ? figurePlaces(folders, figureFolders) : folders;
          const target = resolveFile(files, wanted, rule.extensions, places);
          if (target) add(target, anchor);
          // Classes, packages and styles normally come with LaTeX, so only content counts as missing.
          else if (rule.figure || rule.extensions[0] === ".bib")
            missing.push({ path: wanted, file: name });
        }
      }
  }
  for (const name of Object.keys(files)) if (IMPLICIT.test(name)) used.add(name);
  // A finished bibliography belongs to the document even though nothing names it.
  const bbl = main.replace(/\.[^./]+$/, ".bbl");
  if (files[bbl] !== undefined && ![...used].some((name) => /\.bib$/i.test(name))) used.add(bbl);
  return { used, missing, uncertain, anchors };
}

/** A path written in a source that leads to a project file. */
type Reference = {
  file: string;
  /** Where the path stands in the source; with \import, both arguments. */
  from: number;
  to: number;
  path: string;
  imported: boolean;
  /** Empty when the project has no such file. */
  target: string;
  extensions: readonly string[];
  figure: boolean;
};

function allReferences(files: Record<string, string>, main: string, only?: string): Reference[] {
  const { anchors } = usedFiles(files, main);
  const figureFolders = allFigureFolders(files);
  return Object.keys(files)
    .filter((name) => SOURCE.test(name) && (only === undefined || name === only))
    .flatMap((file) => {
      const source = blankComments(files[file] ?? "");
      const folders = places(file, anchors.get(file) ?? main, main);
      const found: Reference[] = [];
      const note = (
        from: number,
        written: string,
        path: string,
        rule: Omit<Rule, "pattern">,
        imported = false,
      ) => {
        if (!path || /[\\#]/.test(path)) return;
        const figure = rule.figure ?? false;
        const target = resolveFile(
          files,
          path,
          rule.extensions,
          figure ? figurePlaces(folders, figureFolders) : folders,
        );
        found.push({
          file,
          from,
          to: from + written.length,
          path,
          imported,
          target: target ?? "",
          extensions: rule.extensions,
          figure,
        });
      };
      let start = 0;
      for (let next = findInclusion(source); next; next = findInclusion(source.slice(start))) {
        const at = start + next.index;
        start = at + next.length;
        const command = source.slice(at, start);
        if (/^\\[a-z]*(?:import|from)\b/.test(command)) {
          const open = command.indexOf("{");
          note(
            at + open,
            command.slice(open),
            next.folder + next.path,
            { extensions: TEX_EXTENSIONS },
            true,
          );
        } else {
          const offset = command.lastIndexOf(next.path);
          note(at + offset, next.path, next.path, { extensions: TEX_EXTENSIONS });
        }
      }
      for (const rule of RULES)
        for (const match of source.matchAll(rule.pattern)) {
          const raw = match[1] ?? "";
          // Every rule ends with the path and its closing brace.
          let at = match.index + match[0].length - 1 - raw.length;
          for (const part of rule.list ? raw.split(",") : [raw]) {
            const path = part.trim();
            note(at + part.indexOf(path), path, path, rule);
            at += part.length + 1;
          }
        }
      return found;
    });
}

const references = (files: Record<string, string>, main: string): Reference[] =>
  allReferences(files, main).filter((ref) => ref.target);

/**
 * The paths written in one source and the project files they lead to. A missing class or package
 * is left out, because it normally comes with LaTeX.
 */
export function pathsIn(
  files: Record<string, string>,
  main: string,
  file: string,
): Array<{ from: number; to: number; path: string; target: string | null }> {
  return allReferences(files, main, file)
    .filter((ref) => ref.target || ref.figure || /^\.(tex|bib)$/.test(ref.extensions[0] ?? ""))
    .map(({ from, to, path, target }) => ({ from, to, path, target: target || null }));
}

/** The way from a folder to a file, as LaTeX wants it: "../bilder/a.png". */
function relativePath(folder: string, name: string): string {
  const from = folder.split("/").filter(Boolean);
  const to = name.split("/");
  let shared = 0;
  while (shared < from.length && shared < to.length - 1 && from[shared] === to[shared]) shared++;
  return [...from.slice(shared).map(() => ".."), ...to.slice(shared)].join("/");
}

const extensionOf = (name: string) => /\.[^./]+$/.exec(name)?.[0] ?? "";

/** The sources that name a file, each once. */
export function filesNaming(files: Record<string, string>, main: string, name: string): string[] {
  return [
    ...new Set(references(files, main).flatMap((ref) => (ref.target === name ? [ref.file] : []))),
  ];
}

/**
 * Gives a file another name or folder and corrects every path that would no longer lead to its
 * file. A path keeps the way it was written (without extension, short through \graphicspath)
 * whenever that still works.
 */
export function moveFile(
  files: Record<string, string>,
  main: string,
  from: string,
  to: string,
): { files: Record<string, string>; changed: number } {
  const renamed = (name: string) => (name === from ? to : name);
  const next = Object.fromEntries(
    Object.entries(files).map(([name, content]) => [renamed(name), content]),
  );
  const { anchors } = usedFiles(files, main);
  const figureFolders = allFigureFolders(files);
  let changed = 0;
  // From the end of each file to its start, so earlier positions stay right.
  for (const ref of references(files, main).sort((a, b) => b.from - a.from)) {
    const target = renamed(ref.target);
    const base = renamed(anchors.get(ref.file) ?? main);
    const folders = places(renamed(ref.file), base, renamed(main));
    const where = ref.figure ? figurePlaces(folders, figureFolders) : folders;
    const leads = (path: string) => resolveFile(next, path, ref.extensions, where) === target;
    if (leads(ref.path)) continue;
    const extension = extensionOf(target);
    const short =
      ref.extensions.includes(extension) &&
      !ref.path.toLowerCase().endsWith(extensionOf(ref.target).toLowerCase());
    const written = folderOf(ref.path) + target.slice(folderOf(target).length);
    const full = relativePath(folderOf(base), target);
    const path = [written, full, target]
      .flatMap((name) => (short ? [name.slice(0, -extension.length), name] : [name]))
      .find(leads);
    if (!path) continue;
    const source = next[renamed(ref.file)] ?? "";
    const text = ref.imported
      ? `{${folderOf(path) || "./"}}{${path.slice(folderOf(path).length)}}`
      : path;
    next[renamed(ref.file)] = source.slice(0, ref.from) + text + source.slice(ref.to);
    changed++;
  }
  return { files: next, changed };
}
