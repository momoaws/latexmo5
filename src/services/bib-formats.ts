import { locateBib, parseBib, type BibEntry } from "./bibliography";
import { renderEntry } from "./bib-edit";

// Bibliographies of other programs: BibTeX as JabRef and EndNote write it, RIS (EndNote, Citavi,
// Zotero, most publishers) and EndNote's own tagged format (.enw).

const escapeLatex = (value: string) => value.replace(/(?<!\\)([&%#_$])/g, "\\$1");
const RAW = new Set(["doi", "url", "eprint", "issn", "isbn", "file"]);

// BibTeX ------------------------------------------------------------------------------------------

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");

/** The end of a value that may be put together with "#", and its parts. */
function readValue(
  text: string,
  start: number,
): { parts: Array<{ text: string; name: boolean }>; end: number } {
  const parts: Array<{ text: string; name: boolean }> = [];
  let i = start;
  for (;;) {
    while (/\s/.test(text[i] ?? "")) i++;
    const open = text[i];
    if (open === "{" || open === '"') {
      const from = ++i;
      let depth = 0;
      for (; i < text.length; i++) {
        if (text[i] === "\\") i++;
        else if (open === '"' && text[i] === '"' && depth === 0) break;
        else if (text[i] === "{") depth++;
        else if (text[i] === "}" && depth-- === 0) break;
      }
      parts.push({ text: text.slice(from, i), name: false });
      i++;
    } else {
      const bare = /^[^\s,#{}"]+/.exec(text.slice(i, i + 200))?.[0] ?? "";
      if (!bare) break;
      parts.push({ text: bare, name: !/^\d+$/.test(bare) });
      i += bare.length;
    }
    const joined = /^\s*#/.exec(text.slice(i, i + 50));
    if (!joined) break;
    i += joined[0].length;
  }
  return { parts, end: i };
}

/**
 * Writes the abbreviations of @string out. JabRef files often shorten journals that way, and the
 * definitions stay behind when only entries move to another file.
 */
export function expandStrings(bib: string): string {
  const known = new Map<string, string>();
  const resolve = (parts: Array<{ text: string; name: boolean }>) =>
    parts.map((part) => (part.name ? (known.get(part.text.toLowerCase()) ?? part.text) : part.text)).join("");
  for (const match of bib.matchAll(/@string\s*[{(]\s*([^\s={}(),]+)\s*=/gi))
    known.set(
      (match[1] ?? "").toLowerCase(),
      resolve(readValue(bib, match.index + match[0].length).parts),
    );
  let result = bib;
  for (const entry of locateBib(bib).reverse()) {
    const raw = bib.slice(entry.start, entry.end);
    let text = raw;
    const field = /([,\n]\s*)([a-zA-Z_][\w+.:-]*)(\s*=\s*)/g;
    const edits: Array<{ from: number; to: number; value: string }> = [];
    field.lastIndex = raw.indexOf(",");
    for (let match = field.exec(raw); match; match = field.exec(raw)) {
      const from = match.index + match[0].length;
      const { parts, end } = readValue(raw, from);
      const single = parts.length === 1 ? parts[0] : undefined;
      const month = single?.name && MONTHS.includes(single.text.toLowerCase());
      if (parts.length > 1 || (single?.name && !month && known.has(single.text.toLowerCase())))
        edits.push({ from, to: end, value: `{${resolve(parts)}}` });
      field.lastIndex = Math.max(end, from);
    }
    for (const edit of edits.reverse())
      text = text.slice(0, edit.from) + edit.value + text.slice(edit.to);
    if (text !== raw) result = result.slice(0, entry.start) + text + result.slice(entry.end);
  }
  return result;
}

/** Notes the programs keep for themselves: paths on one computer, times and window settings. */
const HOUSEKEEPING =
  /^(owner|timestamp|creationdate|modificationdate|date-added|date-modified|bdsk-.*|__markedentry|printed|qualityassured|mendeley-.*|rating|local-url)$/;
/** What EndNote writes into "type" for every article; BibTeX would print it. */
const ENDNOTE_TYPE =
  /^(journal article|book|book section|conference (paper|proceedings)|edited book|electronic (article|book)|web page|generic|newspaper article|magazine article|statute|dataset)$/i;

const NAMES: Record<string, string> = {
  "journal-title": "journal",
  journalabbr: "shortjournal",
  "alternate-journal": "shortjournal",
  "electronic-resource-number": "doi",
  "electronic resource number": "doi",
  issue: "number",
  "access-date": "urldate",
  "date-accessed": "urldate",
  lastchecked: "urldate",
  "accession-number": "accessionnumber",
};

/** An entry of JabRef, EndNote or BibDesk as this project keeps it. Nothing readers need is lost. */
export function tidyEntry(entry: BibEntry): BibEntry {
  const fields: Record<string, string> = {};
  for (const [raw, value] of Object.entries(entry.fields)) {
    const name = NAMES[raw] ?? raw;
    if (!value.trim() || HOUSEKEEPING.test(name)) continue;
    // "number" and "issue" may both be there; then each keeps its name.
    if (name !== raw && entry.fields[name]?.trim()) {
      fields[raw] = value;
      continue;
    }
    // A path on someone's computer leads nowhere here and tells their name.
    if (name === "file" && /(^|:)([A-Za-z]\\?:|[\\/~]|file:)/.test(value.replace(/^:/, ""))) continue;
    if (name === "type" && ENDNOTE_TYPE.test(value)) continue;
    fields[name] = value;
  }
  if (fields["author"]) fields["author"] = tidyNames(fields["author"]);
  if (fields["editor"]) fields["editor"] = tidyNames(fields["editor"]);
  if (fields["pages"]) fields["pages"] = tidyPages(fields["pages"]);
  if (fields["doi"]) fields["doi"] = fields["doi"].replace(/^\s*(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, "");
  return { ...entry, fields };
}

/** EndNote divides names by line breaks or ";" when the output style was changed. */
const tidyNames = (names: string): string =>
  /\sand\s/i.test(names) || !names.includes(";")
    ? names
    : names
        .split(/\s*;\s*/)
        .filter(Boolean)
        .join(" and ");
const tidyPages = (pages: string): string =>
  pages.replace(/^\s*([A-Za-z]?\d+)\s*(?:-|–|—)\s*([A-Za-z]?\d+)\s*$/, "$1--$2");

// RIS and ENW ---------------------------------------------------------------------------------------

type Tagged = Array<[tag: string, value: string]>;

const RIS_TYPES: Record<string, string> = {
  JOUR: "article",
  EJOUR: "article",
  MGZN: "article",
  NEWS: "article",
  JFULL: "article",
  BOOK: "book",
  EBOOK: "book",
  EDBOOK: "book",
  CHAP: "incollection",
  ECHAP: "incollection",
  CONF: "inproceedings",
  CPAPER: "inproceedings",
  THES: "phdthesis",
  RPRT: "techreport",
  UNPB: "unpublished",
};
const ENW_TYPES: Record<string, string> = {
  "journal article": "article",
  "electronic article": "article",
  "magazine article": "article",
  "newspaper article": "article",
  book: "book",
  "edited book": "book",
  "electronic book": "book",
  "book section": "incollection",
  "conference paper": "inproceedings",
  "conference proceedings": "inproceedings",
  thesis: "phdthesis",
  report: "techreport",
};
/** ENW tags under the RIS names that mean the same. */
const ENW_TAGS: Record<string, string> = {
  "%A": "AU",
  "%E": "ED",
  "%T": "TI",
  "%D": "PY",
  "%J": "JO",
  "%B": "T2",
  "%V": "VL",
  "%N": "IS",
  "%P": "PAGES",
  "%I": "PB",
  "%C": "CY",
  "%R": "DO",
  "%U": "UR",
  "%X": "AB",
  "%K": "KW",
  "%@": "SN",
  "%F": "ID",
  "%7": "ET",
  "%Z": "N1",
  "%G": "LA",
};

const latex = (name: string, value: string) =>
  RAW.has(name) ? value.replace(/[{}]/g, "") : escapeLatex(value.replace(/[{}\\]/g, ""));

function fromTags(type: string, tags: Tagged): BibEntry | null {
  const all = (...names: string[]) =>
    tags.filter(([tag]) => names.includes(tag)).map(([, value]) => value.trim()).filter(Boolean);
  const first = (...names: string[]) => {
    for (const name of names) {
      const value = all(name)[0];
      if (value) return value;
    }
    return "";
  };
  const title = first("TI", "T1", "CT");
  if (!title) return null;
  const names = (list: string[]) =>
    list
      .flatMap((item) => item.split(/\s*;\s*/))
      // "Müller, Hans, Jr." is "Müller, Jr., Hans" in BibTeX; an organisation ends with a comma.
      .map((name) => {
        const parts = name.split(/\s*,\s*/).filter(Boolean);
        if (/,\s*$/.test(name) && parts.length === 1) return `{${latex("author", parts[0] ?? "")}}`;
        const ordered = parts.length === 3 ? [parts[0], parts[2], parts[1]] : parts;
        return latex("author", ordered.join(", "));
      })
      .filter(Boolean)
      .join(" and ");
  const venue = first("JF", "JO", "T2", "JA", "J2", "BT");
  const date = first("PY", "Y1", "DA");
  const year = /\d{4}/.exec(date)?.[0] ?? "";
  const from = first("SP");
  const to = first("EP");
  const pages = first("PAGES") || (from && to && !from.includes("-") ? `${from}-${to}` : from);
  const serial = first("SN");
  const digits = serial.replace(/[^\dXx]/g, "");
  const fields: Record<string, string> = {};
  const set = (name: string, value: string) => {
    if (value && !fields[name]) fields[name] = latex(name, value);
  };
  const authors = names(all("AU", "A1"));
  if (authors) fields["author"] = authors;
  const editors = names(all("ED", ...(type === "book" || type === "incollection" ? ["A2"] : [])));
  if (editors) fields["editor"] = editors;
  set("title", title);
  if (type === "article") set("journal", venue);
  else if (type === "incollection" || type === "inproceedings") set("booktitle", venue);
  else if (type === "book") set("series", first("T2", "T3"));
  set("year", year);
  set("volume", first("VL"));
  set("number", first("IS", "CP"));
  if (pages) set("pages", tidyPages(pages));
  set(type === "phdthesis" ? "school" : type === "techreport" ? "institution" : "publisher", first("PB"));
  set("address", first("CY", "PP"));
  set("edition", first("ET"));
  set("doi", first("DO").replace(/^\s*(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, ""));
  set("url", first("UR", "L2"));
  if (serial) set(digits.length > 8 ? "isbn" : "issn", serial);
  set("keywords", all("KW").flatMap((item) => item.split(/\s*[\n;]\s*/)).join(", "));
  set("abstract", first("AB", "N2"));
  set("language", first("LA"));
  const surname = (all("AU", "A1")[0] ?? all("ED")[0] ?? "quelle").split(",")[0]?.trim().split(/\s+/).pop();
  const key =
    `${surname ?? ""}${year}`
      .replace(/ß/g, "ss")
      .normalize("NFD")
      .replace(/[^a-zA-Z0-9]/g, "")
      .toLowerCase() || "quelle";
  return { key, type, fields };
}

function readRis(text: string): BibEntry[] {
  const entries: BibEntry[] = [];
  let type = "";
  let tags: Tagged = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Z][A-Z0-9])\s{1,2}-(?:\s(.*))?$/.exec(line);
    if (!match) {
      // A long abstract may go on in the next line.
      const last = tags.at(-1);
      if (last && line.trim()) last[1] += ` ${line.trim()}`;
      continue;
    }
    const [, tag = "", value = ""] = match;
    if (tag === "TY") {
      type = RIS_TYPES[value.trim()] ?? "misc";
      tags = [];
    } else if (tag === "ER") {
      const entry = type ? fromTags(type, tags) : null;
      if (entry) entries.push(entry);
      type = "";
      tags = [];
    } else tags.push([tag, value]);
  }
  return entries;
}

function readEnw(text: string): BibEntry[] {
  return text
    .split(/^(?=%0 )/m)
    .flatMap((block) => {
      const tags: Tagged = [];
      let type = "";
      for (const line of block.split(/\r?\n/)) {
        const match = /^(%[0-9A-Z@!#$&()*+<>?[\]^~=]) (.*)$/.exec(line);
        const [, tag = "", value = ""] = match ?? [];
        const last = tags.at(-1);
        if (!match) {
          if (last && line.trim()) last[1] += `\n${line.trim()}`;
        } else if (tag === "%0") type = ENW_TYPES[value.trim().toLowerCase()] ?? "misc";
        else tags.push([ENW_TAGS[tag] ?? "", value]);
      }
      const entry = type ? fromTags(type, tags) : null;
      return entry ? [entry] : [];
    });
}

/** Entries of any supported file as BibTeX, ready to be merged into the project. */
export function toBib(text: string): string {
  const source = text.replace(/^\uFEFF/, "");
  const tagged = /^\s*TY\s{1,2}-/m.test(source)
    ? readRis(source)
    : /^%0 /m.test(source)
      ? readEnw(source)
      : null;
  const entries = tagged ? unique(tagged) : parseBib(expandStrings(source)).map(tidyEntry);
  return entries.map(renderEntry).join("\n\n");
}

/** Other formats bring no keys along, so two papers of one author and year get letters. */
function unique(entries: BibEntry[]): BibEntry[] {
  const taken = new Set<string>();
  return entries.map((entry) => {
    let key = entry.key;
    for (let n = 1; taken.has(key); n++)
      key = `${entry.key}${n < 26 ? String.fromCharCode(97 + n) : `_${n}`}`;
    taken.add(key);
    return { ...entry, key };
  });
}

// Export ----------------------------------------------------------------------------------------------

const ACCENTS: Record<string, string> = {
  '"': "\u0308",
  "'": "\u0301",
  "`": "\u0300",
  "^": "\u0302",
  "~": "\u0303",
  "=": "\u0304",
  ".": "\u0307",
  c: "\u0327",
  v: "\u030c",
  u: "\u0306",
  H: "\u030b",
  r: "\u030a",
  k: "\u0328",
};
const LETTERS: Record<string, string> = {
  ss: "ß", o: "ø", O: "Ø", l: "ł", L: "Ł", ae: "æ", AE: "Æ", oe: "œ", OE: "Œ", aa: "å", AA: "Å", i: "ı",
};

/** LaTeX of a bibliography field as plain characters. */
export function plainField(value: string): string {
  return value
    .replace(
      /\{?\\(?:(["'`^~=.])\s*|([cvuHrk])(?![a-zA-Z])\s*)\{?\\?([a-zA-Z])\}?\}?/g,
      (_, sign: string | undefined, letter: string | undefined, base: string) =>
        `${base}${ACCENTS[sign ?? letter ?? ""] ?? ""}`.normalize("NFC"),
    )
    .replace(/\\(ss|ae|AE|oe|OE|aa|AA|o|O|l|L|i)(?![a-zA-Z])(?:\{\}|\s)?/g, (_, name: string) => LETTERS[name] ?? "")
    .replace(/\\([&%#_$])/g, "$1")
    .replace(/\\[a-zA-Z]+\*?\s*/g, "")
    .replace(/(?<!-)---(?!-)/g, "—")
    .replace(/(?<!-)--(?!-)/g, "–")
    .replace(/~/g, " ")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const TO_RIS: Record<string, string> = {
  article: "JOUR",
  book: "BOOK",
  collection: "BOOK",
  proceedings: "CONF",
  inbook: "CHAP",
  incollection: "CHAP",
  inproceedings: "CPAPER",
  conference: "CPAPER",
  phdthesis: "THES",
  mastersthesis: "THES",
  thesis: "THES",
  techreport: "RPRT",
  report: "RPRT",
  unpublished: "UNPB",
  online: "ELEC",
  electronic: "ELEC",
};

/** RIS, which EndNote, Citavi, Zotero and Mendeley read. */
export function toRis(entries: BibEntry[]): string {
  return entries
    .map((entry) => {
      const f = entry.fields;
      const lines: string[] = [`TY  - ${TO_RIS[entry.type] ?? "GEN"}`];
      const add = (tag: string, value: string | undefined) => {
        const text = plainField(value ?? "");
        if (text) lines.push(`${tag}  - ${text}`);
      };
      const names = (tag: string, value: string | undefined) =>
        (value ?? "")
          .split(/\s+and\s+/i)
          .filter((name) => name.trim() && !/^others$/i.test(name.trim()))
          .forEach((name) => {
            const group = /^\s*\{.*\}\s*$/.test(name);
            const text = plainField(name);
            if (group) lines.push(`${tag}  - ${text},`);
            else if (text.includes(",") || !text.includes(" ")) lines.push(`${tag}  - ${text}`);
            else {
              const words = text.split(" ");
              const last = words.pop() ?? "";
              lines.push(`${tag}  - ${last}, ${words.join(" ")}`);
            }
          });
      names("AU", f["author"]);
      names("ED", f["editor"]);
      add("TI", f["title"]);
      add("T2", f["journal"] ?? f["journaltitle"] ?? f["booktitle"] ?? f["series"]);
      add("PY", /\d{4}/.exec(f["year"] ?? f["date"] ?? "")?.[0]);
      add("VL", f["volume"]);
      add("IS", f["number"] ?? f["issue"]);
      const [from, to] = plainField(f["pages"] ?? "").split(/\s*[–—-]+\s*/);
      add("SP", from);
      add("EP", to);
      add("PB", f["publisher"] ?? f["school"] ?? f["institution"]);
      add("CY", f["address"] ?? f["location"]);
      add("ET", f["edition"]);
      if (f["doi"]) lines.push(`DO  - ${f["doi"].replace(/\\_/g, "_")}`);
      if (f["url"]) lines.push(`UR  - ${f["url"].replace(/\\([_%&#])/g, "$1")}`);
      add("SN", f["isbn"] ?? f["issn"]);
      (f["keywords"] ?? "").split(/\s*[,;]\s*/).forEach((word) => add("KW", word));
      add("AB", f["abstract"]);
      lines.push(`ID  - ${entry.key}`, "ER  - ");
      return lines.join("\r\n");
    })
    .join("\r\n\r\n")
    .concat("\r\n");
}

/** The project's entries for JabRef and other BibTeX programs, without this app's own notes. */
export const toCleanBib = (entries: BibEntry[]): string =>
  `${entries
    .map((entry) =>
      renderEntry({
        ...entry,
        fields: Object.fromEntries(
          Object.entries(entry.fields).filter(([name]) => name !== "studiosync"),
        ),
      }),
    )
    .join("\n\n")}\n`;
