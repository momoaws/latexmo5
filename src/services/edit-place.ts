import { findMainFile } from "./migrate";

type Edit = { file: string; original: string; replacement: string };
type Range = { from: number; to: number };

const baseName = (name: string) => (name.split("/").pop() ?? name).toLowerCase();
const squeeze = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * The passage a model quoted, as it stands in the file when only line breaks, indentation or
 * double spaces differ. Null when it is not there or stands there more than once.
 */
export function looseQuote(source: string, quote: string): string | null {
  const words = quote.trim().split(/\s+/);
  if (words.length < 2) return null;
  const pattern = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
  const matches = [...source.matchAll(new RegExp(pattern, "g"))];
  return matches.length === 1 ? (matches[0]?.[0] ?? null) : null;
}

const holds = (source: string, quote: string) =>
  source.includes(quote.trim()) || looseQuote(source, quote) !== null;

/**
 * The file an edit means. Models shorten paths and call every main file "main.tex"; without this a
 * second main.tex would appear that nobody looks at. A name that fits nothing stays: a new file.
 */
export function editFile(files: Record<string, string>, edit: Edit): string {
  const names = Object.keys(files).filter((name) => /\.(tex|bib)$/i.test(name));
  const quote = edit.original.trim();
  const own = files[edit.file];
  if (own !== undefined && (!quote || holds(own, quote))) return edit.file;
  if (quote) {
    const holders = names.filter((name) => holds(files[name] ?? "", quote));
    if (holders.length === 1 && holders[0]) return holders[0];
  }
  if (own !== undefined) return edit.file;
  const wanted = edit.file.replace(/^(?:\.?\/)+/, "");
  if (files[wanted] !== undefined) return wanted;
  const alike = names.filter(
    (name) =>
      baseName(name) === baseName(wanted) &&
      (!wanted.includes("/") || !name.includes("/") || name.toLowerCase() === wanted.toLowerCase()),
  );
  if (alike.length === 1 && alike[0]) return alike[0];
  const main = findMainFile(files);
  return baseName(wanted) === "main.tex" && files[main] !== undefined ? main : edit.file;
}

const ABSTRACT = /\\begin\{abstract\}[\s\S]*?\\end\{abstract\}/g;

/** Abstracts of a source, as environment or as \abstract{...}, without commented ones. */
function abstracts(source: string): Array<Range & { body: Range }> {
  const live = (at: number) =>
    !/(^|[^\\])%/.test(source.slice(source.lastIndexOf("\n", at - 1) + 1, at));
  const found = [...source.matchAll(ABSTRACT)].map((match) => ({
    from: match.index,
    to: match.index + match[0].length,
    body: {
      from: match.index + "\\begin{abstract}".length,
      to: match.index + match[0].length - "\\end{abstract}".length,
    },
  }));
  for (const match of source.matchAll(/\\abstract\s*\{/g)) {
    const start = match.index + match[0].length;
    let depth = 1;
    let at = start;
    for (; at < source.length && depth > 0; at++) {
      if (source[at] === "\\") at++;
      else if (source[at] === "{") depth++;
      else if (source[at] === "}") depth--;
    }
    if (depth === 0) found.push({ from: match.index, to: at, body: { from: start, to: at - 1 } });
  }
  return found.filter((item) => live(item.from)).sort((a, b) => a.from - b.from);
}

/** Language of a passage, "" when too few words tell. */
function languageOf(text: string): "de" | "en" | "" {
  const count = (pattern: RegExp) => text.match(pattern)?.length ?? 0;
  const german = count(/\b(der|die|das|und|ist|nicht|ein|eine|von|mit|für|werden|wird)\b/gi);
  const english = count(/\b(the|and|of|is|to|that|with|for|are|this|by|on)\b/gi);
  if (Math.abs(german - english) < 2) return "";
  return english > german ? "en" : "de";
}

/**
 * Where a whole abstract belongs that comes without a usable passage: in the place of the present
 * one, behind it when that one is in another language, or below the title when there is none.
 * "several" when it is unclear which one is meant; null when the edit is not about an abstract.
 */
export function abstractEdit<T extends Edit>(
  files: Record<string, string>,
  edit: T,
): T | "several" | null {
  const text = edit.replacement.trim();
  const [fresh, second] = abstracts(text);
  if (!fresh || second) return null;
  // Whatever stands around the new abstract may only be the passage it was hung on.
  const around = squeeze(`${text.slice(0, fresh.from)} ${text.slice(fresh.to)}`);
  const quote = squeeze(edit.original);
  if (around && around !== quote) return null;
  const source = files[edit.file];
  if (!around && quote && source !== undefined && holds(source, edit.original)) return null;

  const main = findMainFile(files);
  const order = [...new Set([edit.file, main, ...Object.keys(files)])];
  const present = order
    .filter((name) => /\.tex$/i.test(name) && files[name] !== undefined)
    .map((name) => ({ name, source: files[name] ?? "", list: abstracts(files[name] ?? "") }))
    .find((item) => item.list.length > 0);
  const whole = text.slice(fresh.from, fresh.to);
  const words = text.slice(fresh.body.from, fresh.body.to);
  if (present) {
    const spoken = languageOf(words);
    const same = present.list.filter((item) => {
      const other = languageOf(present.source.slice(item.body.from, item.body.to));
      return other === spoken || !other || !spoken;
    });
    if (same.length > 1) return "several";
    const target = same[0];
    const last = present.list.at(-1);
    if (!target && last) {
      const old = present.source.slice(last.from, last.to);
      return { ...edit, file: present.name, original: old, replacement: `${old}\n\n${whole}` };
    }
    if (!target) return null;
    const old = present.source.slice(target.from, target.to);
    // The document keeps the form its class asks for.
    const alike = old.startsWith("\\begin") === whole.startsWith("\\begin");
    const kept = `${present.source.slice(target.from, target.body.from)}${old.startsWith("\\begin") ? `\n${words.trim()}\n` : words.trim()}${present.source.slice(target.body.to, target.to)}`;
    return { ...edit, file: present.name, original: old, replacement: alike ? whole : kept };
  }
  if (quote) return null;
  const top = files[main] ?? "";
  const anchor =
    /^[ \t]*\\maketitle\b[^\n]*/m.exec(top)?.[0] ??
    /^[ \t]*\\begin\{document\}[^\n]*/m.exec(top)?.[0];
  if (!anchor || top.indexOf(anchor) !== top.lastIndexOf(anchor)) return null;
  return { ...edit, file: main, original: anchor, replacement: `${anchor}\n\n${whole}` };
}
