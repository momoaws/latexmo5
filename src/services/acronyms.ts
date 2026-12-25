import { readGroup, readOptional, skipSpace } from "./tex-groups";

/**
 * Abbreviations and glossary entries of the packages glossaries, acronym and acro. The preview
 * writes them as LaTeX does: in full the first time, short from then on.
 */
export type Entry = {
  key: string;
  /** Empty for a glossary entry, which is a word with an explanation. */
  short: string;
  long: string;
  name: string;
  description: string;
  plural: string;
};
export type Acronyms = Map<string, Entry>;

const DEFINES =
  /\\(newacronym|acrodef|acro|DeclareAcronym|newglossaryentry|longnewglossaryentry|newabbreviation)(?![a-zA-Z])/g;

/** One value of a list such as "short=KI, long={Künstliche Intelligenz}". */
function option(list: string, name: string): string {
  const found = new RegExp(`(?:^|[,\\s])${name}\\s*=\\s*`).exec(list);
  if (!found) return "";
  const from = found.index + found[0].length;
  return (readGroup(list, from)?.content ?? /^[^,]*/.exec(list.slice(from))?.[0] ?? "").trim();
}

export function readAcronyms(source: string): Acronyms {
  const entries: Acronyms = new Map();
  for (const match of source.matchAll(DEFINES)) {
    let i = match.index + match[0].length;
    const optional = () => {
      const found = readOptional(source, skipSpace(source, i));
      if (found) i = found.end;
      return found?.content;
    };
    const group = () => {
      const found = readGroup(source, skipSpace(source, i));
      if (found) i = found.end;
      return found?.content.trim() ?? "";
    };
    const command = match[1] ?? "";
    const entry: Entry = { key: "", short: "", long: "", name: "", description: "", plural: "" };
    if (command === "newacronym" || command === "newabbreviation") {
      optional();
      entry.key = group();
      entry.short = group();
      entry.long = group();
    } else if (command === "acro" || command === "acrodef") {
      entry.key = group();
      entry.short = optional() ?? entry.key;
      entry.long = group();
    } else {
      entry.key = group();
      const list = group();
      entry.short = option(list, "short");
      entry.long = option(list, "long");
      entry.name = option(list, "text") || option(list, "name");
      entry.description =
        command === "longnewglossaryentry" ? group() : option(list, "description");
      entry.plural = option(list, "plural");
    }
    if (entry.key && (entry.short || entry.name)) entries.set(entry.key, entry);
  }
  return entries;
}

/** \gls, \Glspl, \acrshort, \ac, \acsp … and what each of them prints. */
const USES =
  /^(gls|acr|ac|glsentry|glsxtr)(short|long|full|text|name|desc|s|l|f)?(pl|p)?$/;

export type Use = { form: "first" | "short" | "long" | "full" | "description"; plural: boolean; capital: boolean };

export function acronymUse(command: string): Use | null {
  const found = USES.exec(command.replace(/^(GLS|Gls|Acr|Ac)/, (start) => start.toLowerCase()));
  if (!found) return null;
  const [, family, part = "", plural] = found;
  if ((family === "acr" || family === "glsentry" || family === "glsxtr") && !part) return null;
  if (family === "ac" && part.length > 1) return null;
  const form =
    part === "desc"
      ? "description"
      : part.startsWith("l")
        ? "long"
        : part.startsWith("f")
          ? "full"
          : part
            ? "short"
            : "first";
  return { form, plural: Boolean(plural), capital: /^[AG]/.test(command) };
}

/** The LaTeX text such a command stands for. */
export function acronymText(entry: Entry, use: Use, used: boolean): string {
  const s = (text: string) => (use.plural ? `${text}s` : text);
  let text: string;
  if (use.form === "description") text = entry.description;
  else if (!entry.short) text = use.plural ? entry.plural || `${entry.name}s` : entry.name;
  else if (use.form === "long") text = s(entry.long);
  else if (use.form === "full" || (use.form === "first" && !used))
    text = `${s(entry.long)} (${s(entry.short)})`;
  else text = s(entry.short);
  return use.capital ? text.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()) : text;
}
