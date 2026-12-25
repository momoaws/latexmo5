import type { BibEntry } from "./bibliography";

/** How the document names its sources: numbers in brackets, or authors with the year. */
export type CiteStyle = {
  authorYear: boolean;
  /** biblatex or natbib: they differ in commas, brackets and how many names they write. */
  biblatex: boolean;
  /** Stands between names and year. */
  comma: boolean;
  /** Up to so many authors are all named. */
  names: number;
  ampersand: boolean;
  /** \autocite puts the source into a footnote. */
  footnotes: boolean;
};

const BY_AUTHOR =
  /^(plainnat|abbrvnat|unsrtnat|apalike|apacite|agsm|dcu|kluwer|chicago\w*|apa\w*|elsarticle-harv|dinat|natdin|spbasic|ecta|aer|plainnat-de|harvard)$/;

export function citeStyle(source: string): CiteStyle {
  const biblatex = /\\usepackage\s*(?:\[([^\]]*)\])?\s*\{[^}]*\bbiblatex\b[^}]*\}/.exec(source);
  if (biblatex) {
    const options = biblatex[1] ?? "";
    const value = (name: string) =>
      new RegExp(`(?:^|[,\\s])${name}\\s*=\\s*\\{?([\\w-]+)`).exec(options)?.[1] ?? "";
    const style = value("citestyle") || value("style");
    const apa = /^apa/.test(style);
    return {
      authorYear: /^(ext-)?(authoryear|apa|chicago-authordate|bath|harvard)/.test(style),
      biblatex: true,
      comma: apa,
      names: Number(value("maxcitenames") || value("maxnames")) || (apa ? 2 : 3),
      ampersand: apa,
      footnotes: value("autocite") === "footnote",
    };
  }
  const natbib = /\\usepackage\s*(?:\[([^\]]*)\])?\s*\{[^}]*\bnatbib\b[^}]*\}/.exec(source);
  const style = /\\bibliographystyle\s*\{([^}]+)\}/.exec(source)?.[1]?.trim() ?? "";
  return {
    authorYear: BY_AUTHOR.test(style) && !/\b(numbers|super)\b/.test(natbib?.[1] ?? ""),
    biblatex: false,
    comma: true,
    names: 2,
    ampersand: false,
    footnotes: false,
  };
}

export const entryYear = (entry: BibEntry): string =>
  entry.fields["year"] ?? /\d{4}/.exec(entry.fields["date"] ?? "")?.[0] ?? "";

/** The family names as they stand in the text: "Müller und Schmidt", "Müller u. a.". */
export function authorNames(entry: BibEntry, style: CiteStyle, english: boolean, textual = false): string {
  const raw = entry.fields["author"] ?? entry.fields["editor"] ?? entry.fields["organization"] ?? "";
  // "and" inside braces belongs to the name of an institution.
  const people: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === "{") depth++;
    else if (raw[i] === "}") depth--;
    else if (!depth && /^\s+and\s/i.test(raw.slice(i, i + 40))) {
      people.push(raw.slice(start, i));
      i += (/^\s+and/i.exec(raw.slice(i, i + 40))?.[0].length ?? 1) - 1;
      start = i + 1;
    }
  }
  people.push(raw.slice(start));
  const names = people
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => {
      if (/^\{[^{}]*\}$/.test(name)) return name.slice(1, -1);
      if (name.includes(",")) return (name.split(",")[0] ?? name).trim();
      const words = name.split(/\s+/);
      // "Ludwig van Beethoven": small words belong to the family name.
      const small = words.findIndex((word, index) => index > 0 && /^\p{Ll}/u.test(word));
      return words.slice(small > 0 ? small : -1).join(" ");
    });
  if (!names.length) return entry.fields["title"] ?? entry.key;
  const german = !english && style.biblatex;
  const others = /^others$/i.test(names[names.length - 1] ?? "");
  if (others) names.pop();
  if (others || names.length > style.names) return `${names[0]} ${german ? "u.\\,a." : "et al."}`;
  if (names.length === 1) return names[0] ?? "";
  const and = style.ampersand && !textual ? "\\&" : german ? "und" : "and";
  const last = names.pop();
  return `${names.join(", ")}${names.length > 1 && !german ? "," : ""} ${and} ${last}`;
}

/** biblatex writes "S." before a bare page number. */
export const pageNote = (note: string, style: CiteStyle, english: boolean): string => {
  if (!style.biblatex || !/^\s*\d+(\s*(-+|–|,)\s*\d+)*\s*$/.test(note)) return note;
  return `${english ? (/^\s*\d+\s*$/.test(note) ? "p." : "pp.") : "S."}~${note.trim()}`;
};
