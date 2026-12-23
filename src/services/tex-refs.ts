/** Which project files a LaTeX source pulls in, and where a path written in it leads. */

const LITERAL_ENV =
  /^\\begin\{(verbatim\*?|Verbatim|BVerbatim|LVerbatim|lstlisting|minted|alltt|filecontents\*?)\}/;

/**
 * Calls `text` for ordinary source and `comment` for each comment, in order. Verbatim blocks,
 * \verb, and addresses in \url and \href count as ordinary source, because % is a character there.
 */
function scan(source: string, text: (part: string) => void, comment: (part: string) => void): void {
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
    const literal = LITERAL_ENV.exec(rest);
    if (literal) {
      const close = source.indexOf(`\\end{${literal[1]}}`, i);
      i = close < 0 ? source.length : close + (literal[1] ?? "").length + 6;
      continue;
    }
    const verb = /^\\(?:verb|lstinline)\*?([^a-zA-Z0-9\s*{[])/.exec(rest);
    if (verb) {
      const start = i + verb[0].length;
      const close = source.indexOf(verb[1] ?? "|", start);
      const line = source.indexOf("\n", start);
      i = close < 0 || (line >= 0 && close > line) ? start : close + 1;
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
};

/** Follows the document from its main file to every file it needs. */
export function usedFiles(files: Record<string, string>, main: string): Usage {
  const used = new Set<string>([main]);
  const missing: Usage["missing"] = [];
  let uncertain = false;
  const root = folderOf(main);
  const figureFolders = Object.keys(files)
    .filter((name) => SOURCE.test(name))
    .flatMap((name) => graphicsFolders(withoutComments(files[name] ?? "")));
  const queue: Array<{ name: string; base: string }> = [{ name: main, base: root }];
  const add = (name: string, base: string) => {
    if (used.has(name)) return;
    used.add(name);
    if (SOURCE.test(name)) queue.push({ name, base });
  };
  for (let item = queue.shift(); item; item = queue.shift()) {
    const { name, base } = item;
    const source = withoutComments(files[name] ?? "");
    const own = folderOf(name);
    const folders = [...new Set([base, root, own, ""])];
    let rest = source;
    for (let found = findInclusion(rest); found; found = findInclusion(rest)) {
      rest = rest.slice(found.index + found.length);
      if (/[\\#]/.test(found.path + found.folder)) {
        uncertain = true;
        continue;
      }
      if (!found.path) continue;
      const target = resolveFile(files, `${found.folder}${found.path}`, TEX_EXTENSIONS, folders);
      if (target) add(target, found.folder ? folderOf(target) : base);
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
          const places = rule.figure
            ? [...folders, ...figureFolders.flatMap((folder) => folders.map((f) => f + folder))]
            : folders;
          const target = resolveFile(files, wanted, rule.extensions, places);
          if (target) add(target, base);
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
  return { used, missing, uncertain };
}
