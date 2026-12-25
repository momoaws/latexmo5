import { t } from "@/lib/i18n";
import { findCitations } from "./bib-edit";
import { locateBib } from "./bibliography";
import { onlyCommands } from "./tex-refs";

type Files = Record<string, string>;
/** What can be renamed in the whole project: a \label or the key of a source. */
export type SymbolKind = "label" | "cite";
export type SymbolName = { kind: SymbolKind; name: string };
/** One place that names it; `defines` where it gets its name. */
export type SymbolUse = SymbolName & {
  from: number;
  to: number;
  defines: boolean;
  /** The command of a reference, such as "eqref". */
  command?: string;
};

const isTex = (file: string) => /\.(tex|ltx)$/i.test(file);
const isBib = (file: string) => /\.bib$/i.test(file);

/**
 * \ref and everything built like it, also commands of the document such as \figref. Not among them:
 * \href, and the notes of elsarticle, which have names of their own.
 */
const REF =
  /\\(?!(?:href|hyperref|bibref|fnref|corref|tnoteref)(?![a-zA-Z]))([a-zA-Z]*ref(?:range)?)\*?(?:\s*\[[^\]]*\])?((?:\s*\{[^{}]*\})+)/gi;
const HYPERREF = /\\hyperref\s*\[([^\]]*)\]/g;
const LABEL = /\\label\s*(?:\[[^\]]*\])?\s*\{([^{}]*)\}/g;
/** label=... among the options of a listing or box. Slides use it for \hyperlink, not for \ref. */
const OPTIONS =
  /\\(?:begin\s*\{(?!frame\})[^{}]*\}|lstinputlisting|inputminted|captionsetup)((?:\s*\{[^{}]*\})?\s*\[(?:[^[\]{}]|\{[^{}]*\})*\])/g;
const BIBITEM = /\\bibitem\s*(?:\[(?:[^[\]{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\])?\s*\{([^{}]*)\}/g;
/** Fields of an entry that name other entries. */
const LINK_FIELDS = ["crossref", "xref", "xdata", "related", "entryset"];

/** The items of a comma list that starts at `start`, each with its place. */
function items(list: string, start: number): Array<{ name: string; from: number; to: number }> {
  return [...list.matchAll(/[^,\s][^,]*/g)].map((match) => {
    const name = match[0].trim();
    return { name, from: start + match.index, to: start + match.index + name.length };
  });
}

function usesInTex(source: string): SymbolUse[] {
  const text = onlyCommands(source);
  const uses: SymbolUse[] = [];
  const add = (kind: SymbolKind, defines: boolean, list: ReturnType<typeof items>, command = "") =>
    list.forEach((item) => uses.push({ kind, defines, ...item, ...(command ? { command } : {}) }));
  /** A name that is no list, such as that of \label, which may even hold a comma. */
  const whole = (name: string, start: number) => {
    const from = start + (name.length - name.trimStart().length);
    return name.trim() ? [{ name: name.trim(), from, to: from + name.trim().length }] : [];
  };
  for (const match of text.matchAll(LABEL))
    add(
      "label",
      true,
      whole(match[1] ?? "", match.index + match[0].length - 1 - (match[1] ?? "").length),
    );
  for (const match of text.matchAll(HYPERREF))
    add(
      "label",
      false,
      whole(match[1] ?? "", match.index + match[0].length - 1 - (match[1] ?? "").length),
    );
  for (const match of text.matchAll(REF)) {
    const groups = match[2] ?? "";
    const start = match.index + match[0].length - groups.length;
    // Only a range names two labels; after any other command the next braces are plain text.
    const names = [...groups.matchAll(/\{([^{}]*)\}/g)].slice(
      0,
      /range$/i.test(match[1] ?? "") ? 2 : 1,
    );
    for (const group of names)
      add("label", false, items(group[1] ?? "", start + group.index + 1), match[1]);
  }
  for (const match of text.matchAll(OPTIONS)) {
    const options = match[1] ?? "";
    const label = /[[,]\s*label\s*=\s*(\{[^{}]*\}|[^,\]{}]*)/.exec(options);
    if (!label) continue;
    const value = label[1] ?? "";
    const start =
      match.index + match[0].length - options.length + label.index + label[0].length - value.length;
    const braced = value.startsWith("{");
    add("label", true, whole(braced ? value.slice(1, -1) : value, start + (braced ? 1 : 0)));
  }
  for (const match of text.matchAll(BIBITEM))
    add(
      "cite",
      true,
      whole(match[1] ?? "", match.index + match[0].length - 1 - (match[1] ?? "").length),
    );
  for (const use of findCitations(text))
    if (use.key !== "*")
      uses.push({ kind: "cite", name: use.key, from: use.start, to: use.end, defines: false });
  return uses.sort((a, b) => a.from - b.from);
}

function usesInBib(text: string): SymbolUse[] {
  return locateBib(text).flatMap((entry) => {
    const from = text.indexOf(entry.key, text.indexOf("{", entry.start));
    const uses: SymbolUse[] = [
      { kind: "cite", name: entry.key, from, to: from + entry.key.length, defines: true },
    ];
    for (const field of LINK_FIELDS) {
      const span = entry.spans[field];
      if (!span) continue;
      const raw = text.slice(span.start, span.end);
      const value = /^[^=]*=\s*[{"]?/.exec(raw)?.[0].length ?? 0;
      for (const item of items(raw.slice(value).replace(/["}]\s*$/, ""), span.start + value))
        uses.push({ kind: "cite", defines: false, ...item });
    }
    return uses;
  });
}

export function usesIn(file: string, text: string): SymbolUse[] {
  return isTex(file) ? usesInTex(text) : isBib(file) ? usesInBib(text) : [];
}

/** The label or key the cursor stands in or right beside. */
export function symbolAt(file: string, text: string, at: number): SymbolName | null {
  const use = usesIn(file, text).find((item) => item.from <= at && item.to >= at);
  return use ? { kind: use.kind, name: use.name } : null;
}

/** Everything in the project that can be renamed, in the order of the files. */
export function projectSymbols(files: Files): SymbolName[] {
  const seen = new Set<string>();
  return Object.entries(files).flatMap(([file, text]) =>
    usesIn(file, text)
      .filter((use) => use.defines && !seen.has(`${use.kind} ${use.name}`))
      .map(({ kind, name }) => {
        seen.add(`${kind} ${name}`);
        return { kind, name };
      }),
  );
}

export type SymbolPlace = { file: string; line: number; text: string; defines: boolean };

/** Every place that names it, for people to look at before they rename. */
export function symbolPlaces(files: Files, { kind, name }: SymbolName): SymbolPlace[] {
  return Object.entries(files).flatMap(([file, text]) =>
    usesIn(file, text)
      .filter((use) => use.kind === kind && use.name === name)
      .map((use) => ({
        file,
        line: text.slice(0, use.from).split("\n").length,
        text: text
          .slice(
            text.lastIndexOf("\n", use.from - 1) + 1,
            (text.indexOf("\n", use.to) + 1 || text.length + 1) - 1,
          )
          .trim(),
        defines: use.defines,
      })),
  );
}

/** Why the new name cannot be used, or an empty text. */
export function nameProblem(files: Files, { kind, name }: SymbolName, typed: string): string {
  const next = typed.trim();
  if (!next || next === name) return "";
  if (kind === "cite" ? /[\s,{}()"#%'=~\\]/.test(next) : /[,{}[\]#%~\\^$&]/.test(next))
    return kind === "cite"
      ? t(
          "Ein Schlüssel darf keine Leerzeichen, Kommas, Klammern oder Sonderzeichen wie # und % enthalten.",
        )
      : t("Ein Label darf keine Kommas, Klammern oder Sonderzeichen wie # und % enthalten.");
  if (projectSymbols(files).some((item) => item.kind === kind && item.name === next))
    return kind === "cite"
      ? t("Den Schlüssel „{0}“ gibt es schon.", next)
      : t("Das Label „{0}“ gibt es schon.", next);
  return "";
}

/** Gives it the new name everywhere at once. Text that only looks the same stays as it is. */
export function renameSymbol(
  files: Files,
  symbol: SymbolName,
  to: string,
): { files: Files; count: number } {
  const next = { ...files };
  let count = 0;
  for (const [file, text] of Object.entries(files)) {
    let result = text;
    for (const use of usesIn(file, text).reverse())
      if (use.kind === symbol.kind && use.name === symbol.name) {
        result = result.slice(0, use.from) + to.trim() + result.slice(use.to);
        count++;
      }
    next[file] = result;
  }
  return { files: next, count };
}
