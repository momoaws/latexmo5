export type BibEntry = { key: string; type: string; fields: Record<string, string> };
/** Where an entry and its fields (name up to the end of the value) stand in the file. */
export type LocatedEntry = BibEntry & {
  start: number;
  end: number;
  spans: Record<string, { start: number; end: number }>;
};

/** Brace-aware BibTeX reader: values may be {braced}, "quoted" or bare numbers. */
export function parseBib(text: string): BibEntry[] {
  return locateBib(text).map(({ key, type, fields }) => ({ key, type, fields }));
}

/** End of the entry whose opening brace stands at `open`; the end of the text when it never closes. */
function closingBrace(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return i + 1;
  }
  return text.length;
}

/** Like parseBib, with the position of everything, for edits that leave the rest untouched. */
export function locateBib(text: string): LocatedEntry[] {
  const entries: LocatedEntry[] = [];
  const header = /@([a-zA-Z]+)\s*\{\s*([^,\s{}]+)\s*,/g;
  let match: RegExpExecArray | null;
  while ((match = header.exec(text))) {
    const type = (match[1] ?? "").toLowerCase();
    if (type === "comment" || type === "string" || type === "preamble") continue;
    const fields: Record<string, string> = {};
    const spans: LocatedEntry["spans"] = {};
    let i = header.lastIndex;
    while (i < text.length) {
      while (i < text.length && /[\s,]/.test(text[i] ?? "")) i++;
      if (text[i] === "}" || i >= text.length) {
        i++;
        break;
      }
      // JabRef and BibDesk use names such as "comment-anna" and "bdsk-url-1".
      const name = /^[a-zA-Z_][\w+.:-]*/.exec(text.slice(i, i + 80))?.[0];
      if (!name) break;
      const from = i;
      i += name.length;
      while (i < text.length && /[\s=]/.test(text[i] ?? "")) i++;
      let value = "";
      const open = text[i];
      if (open === "{") {
        let depth = 0;
        const start = i + 1;
        for (; i < text.length; i++) {
          if (text[i] === "{") depth++;
          else if (text[i] === "}" && --depth === 0) break;
        }
        value = text.slice(start, i);
        i++;
      } else if (open === '"') {
        const start = i + 1;
        i = start;
        let depth = 0;
        for (; i < text.length; i++) {
          if (text[i] === "{") depth++;
          else if (text[i] === "}") depth--;
          else if (text[i] === '"' && depth <= 0) break;
        }
        value = text.slice(start, i);
        i++;
      } else {
        const bare = /^[^,}\s]+/.exec(text.slice(i, i + 200))?.[0] ?? "";
        value = bare;
        i += Math.max(bare.length, 1);
      }
      fields[name.toLowerCase()] = value.replace(/\s+/g, " ").trim();
      spans[name.toLowerCase()] = { start: from, end: i };
    }
    const end = closingBrace(text, match.index + match[0].indexOf("{"));
    entries.push({ key: match[2] ?? "", type, fields, spans, start: match.index, end });
    header.lastIndex = Math.max(i, header.lastIndex);
  }
  return entries;
}

function formatAuthors(raw: string): string {
  const names = raw
    .split(/\s+and\s+/i)
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => {
      if (/^others$/i.test(name)) return "et al.";
      const [last, first] = name.includes(",")
        ? name.split(",").map((part) => part.trim())
        : [name.split(/\s+/).pop() ?? name, name.split(/\s+/).slice(0, -1).join(" ")];
      const initials = (first ?? "")
        .split(/[\s-]+/)
        .filter(Boolean)
        .map((part) => `${part.replace(/[{}]/g, "")[0] ?? ""}.`)
        .join(" ");
      return initials ? `${last}, ${initials}` : (last ?? name);
    });
  if (names.length > 6) return `${names.slice(0, 6).join("; ")} et al.`;
  return names.join("; ");
}

/** One reference as HTML. `render` turns LaTeX field text into safe HTML. */
export function formatBibEntry(entry: BibEntry, render: (latex: string) => string): string {
  const f = entry.fields;
  const parts: string[] = [];
  // biblatex has names of its own for some fields.
  const year = f["year"] ?? /\d{4}/.exec(f["date"] ?? "")?.[0];
  const authors = f["author"] ?? f["editor"] ?? f["organization"];
  if (authors) parts.push(`${render(formatAuthors(authors))}${year ? ` (${render(year)})` : ""}.`);
  else if (year) parts.push(`(${render(year)}).`);
  if (f["title"]) parts.push(`${render(f["title"])}.`);
  const venue = 
    f["journal"] ?? f["journaltitle"] ?? f["booktitle"] ?? f["publisher"] ?? f["howpublished"] ?? f["school"] ?? f["institution"];
  if (venue) {
    let text = `<em>${render(venue)}</em>`;
    if (f["volume"]) text += `, ${render(f["volume"])}${f["number"] ? `(${render(f["number"])})` : ""}`;
    if (f["pages"]) text += `, ${render(f["pages"])}`;
    parts.push(`${text}.`);
  }
  const doi = f["doi"]?.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
  const url = doi ? `https://doi.org/${doi}` : f["url"];
  if (url && /^https?:\/\//i.test(url)) {
    const safe = url.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    parts.push(
      `<a href="${safe}" target="_blank" rel="noreferrer noopener">${doi ? `doi:${render(doi)}` : safe}</a>`,
    );
  }
  return parts.join(" ");
}
