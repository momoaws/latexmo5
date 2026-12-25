import { t } from "@/lib/i18n";
import { parseBib, type BibEntry } from "./bibliography";
import {
  bibFiles,
  editEntries,
  mainBib,
  mergeDuplicates,
  normalizeDoi,
  renderEntry,
  setFields,
  WorkIndex,
} from "./bib-edit";

// Zotero and Mendeley collections that keep the project's bibliography up to date.
//
// Which collections belong to a project is noted as comment lines in its .bib file, and each
// synced entry carries a `studiosync` field with its origin and version. BibTeX ignores both.
// They travel with the project (cloud, ZIP, co-authors); keys and tokens never leave the browser.

export type LibraryService = "zotero" | "mendeley";
/** `library` is "users/123", "groups/456" (Zotero) or the profile ID (Mendeley); no collection = all of it. */
export type LibraryLink = {
  service: LibraryService;
  library: string;
  collection: string;
  name: string;
};
export type LibraryCollection = LibraryLink & { depth: number; count?: number };
export type LibraryItem = {
  service: LibraryService;
  library: string;
  id: string;
  version: string;
  entry: BibEntry;
  /** The attached PDF: the Zotero attachment key, or true when Mendeley holds a file. */
  pdf?: string | true;
  /** Page of the item in the visitor's library. */
  page?: string;
};

export const SERVICE_LABEL: Record<LibraryService, string> = {
  zotero: "Zotero",
  mendeley: "Mendeley",
};
export const linkId = (link: Pick<LibraryLink, "service" | "library" | "collection">) =>
  `${link.service} ${link.library} ${link.collection || "*"}`;
const itemId = (item: Pick<LibraryItem, "service" | "library" | "id">) =>
  `${item.service} ${item.library} ${item.id}`;

// Notes in the .bib file ------------------------------------------------------------------------

const LINK_LINE = /^% studio-sync: (zotero|mendeley) (\S+) (\S+)(?: (.*))?$/;
const SKIP_LINE = /^% studio-sync-skip: (\S+ \S+ \S+)$/;
const lines = (bib: string) => bib.split(/\r?\n/);

export function readLinks(bib: string): LibraryLink[] {
  return lines(bib).flatMap((line) => {
    const match = LINK_LINE.exec(line.trim());
    if (!match) return [];
    const [, service, library = "", collection = "", name = ""] = match;
    return [
      {
        service: service as LibraryService,
        library,
        collection: collection === "*" ? "" : collection,
        name: name || t("Sammlung"),
      },
    ];
  });
}

export function addLink(bib: string, link: LibraryLink): string {
  if (readLinks(bib).some((existing) => linkId(existing) === linkId(link))) return bib;
  // "@" would start an entry for BibTeX, even inside a comment.
  const name = link.name.replace(/[@{}\s]+/g, " ").trim();
  return `% studio-sync: ${linkId(link)} ${name}\n${bib}`;
}

export function removeLink(bib: string, link: LibraryLink): string {
  return lines(bib)
    .filter((line) => {
      const [existing] = readLinks(line);
      return !existing || linkId(existing) !== linkId(link);
    })
    .join("\n");
}

/** Origin ("zotero users/1 KEY") and version of a synced entry. */
export function syncOrigin(entry: BibEntry): { id: string; version: string } | null {
  const match = /^(\S+ \S+ \S+) (\S+)$/.exec(entry.fields["studiosync"] ?? "");
  return match ? { id: match[1] ?? "", version: match[2] ?? "" } : null;
}

/** Takes entries out of the file and remembers the synced ones, so the next sync leaves them out. */
export function dropEntries(bib: string, keys: Set<string>): string {
  const skipped: string[] = [];
  const text = editEntries(bib, (entry, raw) => {
    if (!keys.has(entry.key)) return raw;
    const origin = syncOrigin(entry);
    if (origin) skipped.push(`% studio-sync-skip: ${origin.id}`);
    return null;
  });
  return skipped.length ? `${skipped.join("\n")}\n${text}` : text;
}

/**
 * Merges entries like mergeDuplicates and remembers those from a linked library that disappear, so
 * the next sync does not bring them back.
 */
export function mergeEntries(
  files: Record<string, string>,
  group: BibEntry[],
  chosen: Parameters<typeof mergeDuplicates>[2] = {},
): { files: Record<string, string>; key: string } {
  const merged = mergeDuplicates(files, group, chosen);
  const name = mainBib(merged.files);
  const left = new Set(
    bibFiles(merged.files).flatMap((file) =>
      parseBib(merged.files[file] ?? "").flatMap((entry) => syncOrigin(entry)?.id ?? []),
    ),
  );
  const gone = group.flatMap((entry) => syncOrigin(entry)?.id ?? []).filter((id) => !left.has(id));
  if (!gone.length || merged.files[name] === undefined) return merged;
  const marks = [...new Set(gone)].map((id) => `% studio-sync-skip: ${id}\n`).join("");
  return { ...merged, files: { ...merged.files, [name]: marks + merged.files[name] } };
}

// Merging ---------------------------------------------------------------------------------------

export type SyncResult = {
  text: string;
  added: string[];
  updated: string[];
  /** Entries that were already there and are now tied to their library item. */
  linked: string[];
  /** Entries whose item left every linked collection. They stay until the user removes them. */
  gone: string[];
};

/** Fields that only bloat the file, or belong to the other program. */
const UNWANTED = new Set(["abstract", "file", "keywords", "annote", "annotation", "studiosync"]);
const wanted = (entry: BibEntry): Record<string, string> =>
  Object.fromEntries(
    Object.entries(entry.fields).filter(([name, value]) => value && !UNWANTED.has(name)),
  );

const freeKey = (wish: string, taken: Set<string>): string => {
  const base = wish.replace(/[^\w:.+/-]/g, "") || "quelle";
  if (!taken.has(base)) return base;
  for (let i = 0; ; i++) {
    const key = `${base}${i < 26 ? String.fromCharCode(97 + i) : i}`;
    if (!taken.has(key)) return key;
  }
};

/**
 * Brings the items of all linked collections into one .bib text. Known items change only when
 * their version did; then the library wins for every field it has, while keys and fields the
 * user added stay. Works already listed (same DOI, arXiv number or title) are never added twice.
 * `others` holds entries of further .bib files. Nothing is ever deleted.
 * `covered` names the libraries ("zotero users/1") whose linked collections were all read; only
 * there can a missing item be told apart from one that could not be asked for.
 */
export function syncEntries(
  bib: string,
  items: LibraryItem[],
  others: BibEntry[] = [],
  covered: Set<string> = new Set(items.map((item) => `${item.service} ${item.library}`)),
): SyncResult {
  const result: SyncResult = { text: bib, added: [], updated: [], linked: [], gone: [] };
  const skipped = new Set(lines(bib).flatMap((line) => SKIP_LINE.exec(line.trim())?.[1] ?? []));
  const unique = new Map(items.map((item) => [itemId(item), item]));
  const local = parseBib(bib);
  const byOrigin = new Map<string, BibEntry>();
  for (const entry of local) {
    const origin = syncOrigin(entry);
    if (origin) byOrigin.set(origin.id, entry);
  }
  const taken = new Set([...local, ...others].map((entry) => entry.key));
  const edits = new Map<string, (raw: string) => string>();
  const fresh: BibEntry[] = [];
  const mine = new WorkIndex(local);
  const all = new WorkIndex([...local, ...others]);
  for (const [id, item] of unique) {
    if (skipped.has(id)) continue;
    const mark = { studiosync: `${id} ${item.version}` };
    const remote = wanted(item.entry);
    const known = byOrigin.get(id);
    if (known) {
      if (syncOrigin(known)?.version === item.version) continue;
      edits.set(known.key, (raw) =>
        setFields(raw, { ...remote, ...mark }).replace(/^@\w+/, `@${item.entry.type}`),
      );
      result.updated.push(known.key);
      continue;
    }
    const twin = mine.find(item.entry, (entry) => !edits.has(entry.key) && !syncOrigin(entry));
    if (twin) {
      const gaps = Object.fromEntries(
        Object.entries(remote).filter(([name]) => !twin.fields[name]),
      );
      // One year is enough: "date" beside "year" would only contradict it.
      if (twin.fields["year"] || twin.fields["date"]) {
        delete gaps["year"];
        delete gaps["date"];
      }
      edits.set(twin.key, (raw) => setFields(raw, { ...gaps, ...mark }));
      result.linked.push(twin.key);
      continue;
    }
    if (all.find(item.entry)) continue;
    const key = freeKey(item.entry.key, taken);
    taken.add(key);
    const entry = { key, type: item.entry.type, fields: { ...remote, ...mark } };
    fresh.push(entry);
    all.add(entry);
    result.added.push(key);
  }
  for (const [id, entry] of byOrigin)
    if (!unique.has(id) && covered.has(id.split(" ").slice(0, 2).join(" ")))
      result.gone.push(entry.key);
  let text = edits.size
    ? editEntries(bib, (entry, raw) => edits.get(entry.key)?.(raw) ?? raw)
    : bib;
  if (fresh.length)
    text = `${text.trimEnd()}${text.trim() ? "\n\n" : ""}${fresh.map(renderEntry).join("\n\n")}\n`;
  result.text = text;
  return result;
}

// Zotero ----------------------------------------------------------------------------------------

const ZOTERO = "https://api.zotero.org";
export class LibraryAuthError extends Error {}

async function askZotero(path: string, apiKey: string, since?: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${ZOTERO}/${path}`, {
      headers: {
        "Zotero-API-Key": apiKey,
        "Zotero-API-Version": "3",
        ...(since ? { "If-Modified-Since-Version": since } : {}),
      },
    });
  } catch {
    throw new Error(t("Zotero ist gerade nicht erreichbar. Bitte erneut versuchen."));
  }
  if (response.status === 401 || response.status === 403)
    throw new LibraryAuthError(
      t(
        "Zotero lehnt den Schlüssel ab. Bitte einen Schlüssel mit Lesezugriff auf die Bibliothek verwenden.",
      ),
    );
  if (response.status === 429 || response.status === 503)
    throw new Error(t("Zotero ist gerade ausgelastet. Der nächste Abgleich versucht es erneut."));
  if (!response.ok && response.status !== 304)
    throw new Error(t("Zotero ist gerade nicht erreichbar. Bitte erneut versuchen."));
  return response;
}

async function zoteroPages<T>(path: string, apiKey: string): Promise<T[]> {
  const all: T[] = [];
  for (let start = 0; ; start += 100) {
    const response = await askZotero(
      `${path}${path.includes("?") ? "&" : "?"}limit=100&start=${start}`,
      apiKey,
    );
    const page = (await response.json()) as T[];
    all.push(...page);
    if (page.length < 100) return all;
  }
}

/** The account a Zotero key belongs to. */
export async function zoteroAccount(apiKey: string): Promise<{ userId: string; name: string }> {
  const data = (await (await askZotero("keys/current", apiKey)).json()) as {
    userID?: number;
    username?: string;
  };
  if (!data.userID) throw new LibraryAuthError(t("Zotero kennt diesen Schlüssel nicht."));
  return { userId: String(data.userID), name: data.username ?? "" };
}

type RawFolder = { id: string; parent: string; name: string; count?: number };

/** Folders in reading order, each below its parent. */
function tree(
  link: Pick<LibraryLink, "service" | "library">,
  folders: RawFolder[],
): LibraryCollection[] {
  const known = new Set(folders.map((folder) => folder.id));
  const walk = (parent: string, depth: number): LibraryCollection[] =>
    folders
      .filter((folder) => (known.has(folder.parent) ? folder.parent : "") === parent)
      .sort((a, b) => a.name.localeCompare(b.name, "de"))
      .flatMap((folder) => [
        {
          ...link,
          collection: folder.id,
          name: folder.name,
          depth,
          ...(folder.count === undefined ? {} : { count: folder.count }),
        },
        ...walk(folder.id, depth + 1),
      ]);
  return walk("", 1);
}

/** The visitor's library and groups with their collections, each library first as a whole. */
export async function zoteroCollections(apiKey: string): Promise<LibraryCollection[]> {
  const { userId } = await zoteroAccount(apiKey);
  const groups = await zoteroPages<{ id: number; data?: { name?: string } }>(
    `users/${userId}/groups`,
    apiKey,
  );
  const result: LibraryCollection[] = [];
  for (const { library, name } of [
    { library: `users/${userId}`, name: t("Meine Bibliothek") },
    ...groups.map((group) => ({
      library: `groups/${group.id}`,
      name: group.data?.name ?? t("Gruppe"),
    })),
  ]) {
    const folders = await zoteroPages<{
      key: string;
      data: { name: string; parentCollection?: string | false };
      meta?: { numItems?: number };
    }>(`${library}/collections`, apiKey);
    result.push({ service: "zotero", library, collection: "", name, depth: 0 });
    result.push(
      ...tree(
        { service: "zotero", library },
        folders.map((folder) => ({
          id: folder.key,
          parent: folder.data.parentCollection || "",
          name: folder.data.name,
          ...(folder.meta?.numItems === undefined ? {} : { count: folder.meta.numItems }),
        })),
      ),
    );
  }
  return result;
}

type ZoteroItem = {
  key: string;
  version: number;
  bibtex?: string;
  data?: { itemType?: string; citationKey?: string; extra?: string };
  links?: {
    alternate?: { href?: string };
    attachment?: { href?: string; attachmentType?: string };
  };
};

export function readZoteroItem(library: string, item: ZoteroItem): LibraryItem | null {
  const entry = parseBib(item.bibtex ?? "")[0];
  const kind = item.data?.itemType;
  if (!entry || kind === "attachment" || kind === "note" || kind === "annotation") return null;
  // A key fixed in Zotero (own field, or Better BibTeX in "Extra") beats the generated one.
  const pinned =
    item.data?.citationKey || /^citation key:\s*(\S+)/im.exec(item.data?.extra ?? "")?.[1];
  const attachment = item.links?.attachment;
  const pdf =
    attachment?.attachmentType === "application/pdf"
      ? /\/items\/([A-Z0-9]+)/.exec(attachment.href ?? "")?.[1]
      : undefined;
  return {
    service: "zotero",
    library,
    id: item.key,
    version: String(item.version),
    entry: pinned ? { ...entry, key: pinned } : entry,
    ...(pdf ? { pdf } : {}),
    ...(item.links?.alternate?.href ? { page: item.links.alternate.href } : {}),
  };
}

/** All items of a collection, or null when nothing in the library changed since `since`. */
export async function zoteroItems(
  link: LibraryLink,
  apiKey: string,
  since?: string,
): Promise<{ items: LibraryItem[]; version: string } | null> {
  const place = link.collection ? `${link.library}/collections/${link.collection}` : link.library;
  const page = (start: number, version?: string) =>
    askZotero(`${place}/items/top?include=data,bibtex&limit=100&start=${start}`, apiKey, version);
  const read = async (response: Response) =>
    ((await response.json()) as ZoteroItem[]).flatMap(
      (item) => readZoteroItem(link.library, item) ?? [],
    );
  const first = await page(0, since);
  if (first.status === 304) return null;
  const items = await read(first);
  const total = Number(first.headers.get("Total-Results")) || 0;
  // Zotero asks for at most four requests at a time.
  for (let start = 100; start < total; start += 300)
    for (const more of await Promise.all(
      [start, start + 100, start + 200].filter((at) => at < total).map((at) => page(at).then(read)),
    ))
      items.push(...more);
  return { items, version: first.headers.get("Last-Modified-Version") ?? "" };
}

/** A short-lived address of a PDF kept in Zotero's storage. */
export async function zoteroPdfUrl(
  library: string,
  attachment: string,
  apiKey: string,
): Promise<string> {
  const response = await askZotero(`${library}/items/${attachment}/file/view/url`, apiKey);
  const url = (await response.text()).trim();
  if (!/^https:\/\//.test(url)) throw new Error(t("Dieses PDF liegt nicht im Zotero-Speicher."));
  return url;
}

// Mendeley --------------------------------------------------------------------------------------

const MENDELEY = "https://api.mendeley.com";
export const MENDELEY_CHANNEL = "latex-studio-mendeley";
export const mendeleyRedirect = () => `${window.location.origin}/mendeley.html`;

/** Sign-in page of Mendeley (OAuth implicit grant: a client ID, no secret, valid for an hour). */
export const mendeleyLoginUrl = (clientId: string, state: string): string =>
  `${MENDELEY}/oauth/authorize?${new URLSearchParams({
    client_id: clientId,
    redirect_uri: mendeleyRedirect(),
    response_type: "token",
    scope: "all",
    state,
  })}`;

/** Reads what Mendeley appended to the return address; null when it is not our sign-in. */
export function readMendeleyReturn(hash: string, state: string, now = Date.now()) {
  const values = new URLSearchParams(hash.replace(/^#/, ""));
  const token = values.get("access_token");
  if (!token || values.get("state") !== state) return null;
  return { token, expires: now + (Number(values.get("expires_in")) || 3600) * 1000 };
}

async function mendeleyPages<T>(path: string, kind: string, token: string): Promise<T[]> {
  const all: T[] = [];
  let url: string | undefined = `${MENDELEY}/${path}`;
  while (url) {
    let response: Response;
    try {
      response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: `application/vnd.mendeley-${kind}.1+json`,
        },
      });
    } catch {
      throw new Error(t("Mendeley ist gerade nicht erreichbar. Bitte erneut versuchen."));
    }
    if (response.status === 401 || response.status === 403)
      throw new LibraryAuthError(
        t("Die Mendeley-Anmeldung ist abgelaufen. Bitte erneut anmelden."),
      );
    if (!response.ok)
      throw new Error(t("Mendeley ist gerade nicht erreichbar. Bitte erneut versuchen."));
    const body = (await response.json()) as T | T[];
    all.push(...(Array.isArray(body) ? body : [body]));
    const next: string | undefined = /<([^>]+)>;\s*rel="next"/.exec(
      response.headers.get("Link") ?? "",
    )?.[1];
    // Without the hint to the next page a full page would pass for the whole collection.
    if (!next && Array.isArray(body) && body.length >= 500)
      throw new Error(
        t(
          "Mehr als 500 Einträge auf einmal gibt Mendeley nicht her. Bitte kleinere Ordner wählen.",
        ),
      );
    // The token only ever goes to Mendeley itself.
    url = next?.startsWith(`${MENDELEY}/`) ? next : undefined;
  }
  return all;
}

/** The account a Mendeley sign-in belongs to. */
export async function mendeleyAccount(token: string): Promise<string> {
  const [profile] = await mendeleyPages<{ id?: string }>("profiles/me", "profile", token);
  if (!profile?.id) throw new LibraryAuthError(t("Mendeley hat die Anmeldung nicht bestätigt."));
  return profile.id;
}

export async function mendeleyCollections(
  library: string,
  token: string,
): Promise<LibraryCollection[]> {
  const folders = await mendeleyPages<{ id: string; name: string; parent_id?: string }>(
    "folders?limit=500",
    "folder",
    token,
  );
  return [
    { service: "mendeley", library, collection: "", name: t("Meine Bibliothek"), depth: 0 },
    ...tree(
      { service: "mendeley", library },
      folders.map((folder) => ({
        id: folder.id,
        parent: folder.parent_id ?? "",
        name: folder.name,
      })),
    ),
  ];
}

type Person = { first_name?: string; last_name?: string };
export type MendeleyDocument = {
  id: string;
  title?: string;
  type?: string;
  authors?: Person[];
  editors?: Person[];
  year?: number;
  source?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  publisher?: string;
  city?: string;
  edition?: string;
  institution?: string;
  series?: string;
  chapter?: string;
  websites?: string[];
  accessed?: string;
  citation_key?: string;
  identifiers?: Record<string, string>;
  last_modified?: string;
  file_attached?: boolean;
};

const MENDELEY_TYPES: Record<string, string> = {
  journal: "article",
  magazine_article: "article",
  newspaper_article: "article",
  book: "book",
  book_section: "incollection",
  encyclopedia_article: "incollection",
  conference_proceedings: "inproceedings",
  thesis: "phdthesis",
  report: "techreport",
};

const escapeLatex = (value: string) => value.replace(/(?<!\\)([&%#_$])/g, "\\$1");

/** Mendeley has no BibTeX output, so the entry is built from the document's fields. */
export function readMendeleyDocument(
  library: string,
  document: MendeleyDocument,
): LibraryItem | null {
  if (!document.title?.trim()) return null;
  const type = MENDELEY_TYPES[document.type ?? ""] ?? "misc";
  const people = (list: Person[] | undefined) =>
    (list ?? [])
      .map(({ first_name: first, last_name: last }) =>
        last && first ? `${last}, ${first}` : last ? `{${last}}` : (first ?? ""),
      )
      .filter(Boolean)
      .join(" and ");
  const ids = document.identifiers ?? {};
  const source =
    type === "article"
      ? "journal"
      : type === "incollection" || type === "inproceedings"
        ? "booktitle"
        : "howpublished";
  const fields: Record<string, string> = {
    author: people(document.authors),
    editor: people(document.editors),
    title: document.title,
    [source]: document.source ?? "",
    year: document.year ? String(document.year) : "",
    volume: document.volume ?? "",
    number: document.issue ?? "",
    pages: document.pages ?? "",
    publisher: document.publisher ?? "",
    address: document.city ?? "",
    edition: document.edition ?? "",
    [type === "phdthesis" ? "school" : "institution"]: document.institution ?? "",
    series: document.series ?? "",
    chapter: document.chapter ?? "",
  };
  const escaped = Object.fromEntries(
    Object.entries(fields).map(([name, value]) => [name, escapeLatex(value.trim())]),
  );
  const exact: Record<string, string> = {
    doi: normalizeDoi(ids["doi"]),
    eprint: (ids["arxiv"] ?? "").replace(/^arxiv:/i, ""),
    archiveprefix: ids["arxiv"] ? "arXiv" : "",
    isbn: ids["isbn"] ?? "",
    issn: ids["issn"] ?? "",
    url: document.websites?.[0] ?? "",
    urldate: document.accessed?.slice(0, 10) ?? "",
  };
  const author = document.authors?.[0]?.last_name ?? document.editors?.[0]?.last_name ?? "quelle";
  const generated = `${author}${document.year ?? ""}`
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toLowerCase();
  return {
    service: "mendeley",
    library,
    id: document.id,
    version: (document.last_modified ?? "0").replace(/\s/g, ""),
    entry: {
      key: document.citation_key?.trim() || generated || "quelle",
      type,
      fields: Object.fromEntries(
        Object.entries({ ...escaped, ...exact }).filter(([, value]) => value),
      ),
    },
    ...(document.file_attached ? { pdf: true as const } : {}),
  };
}

export async function mendeleyItems(link: LibraryLink, token: string): Promise<LibraryItem[]> {
  const folder = link.collection ? `&folder_id=${encodeURIComponent(link.collection)}` : "";
  const documents = await mendeleyPages<MendeleyDocument>(
    `documents?view=all&limit=500${folder}`,
    "document",
    token,
  );
  return documents.flatMap((document) => readMendeleyDocument(link.library, document) ?? []);
}

/** The attached PDF in Mendeley's own reader (the visitor is signed in there). */
export async function mendeleyPdfUrl(documentId: string, token: string): Promise<string> {
  const files = await mendeleyPages<{ id: string; mime_type?: string }>(
    `files?document_id=${encodeURIComponent(documentId)}`,
    "file",
    token,
  );
  const file = files.find((item) => item.mime_type === "application/pdf") ?? files[0];
  if (!file) throw new Error(t("Zu dieser Quelle liegt in Mendeley keine Datei."));
  return `https://www.mendeley.com/reference-manager/reader/${documentId}/${file.id}`;
}

// Keys kept in this browser ---------------------------------------------------------------------

export const ZOTERO_STORAGE_KEY = "latex-studio-zotero";
export const MENDELEY_STORAGE_KEY = "latex-studio-mendeley";
export type LibraryAccess = {
  zoteroKey: string;
  zoteroUser: string;
  mendeleyUser: string;
  mendeleyClient: string;
  mendeleyToken: string;
  mendeleyExpires: number;
};

const stored = (key: string): Record<string, unknown> => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};
const text = (value: unknown) => (typeof value === "string" ? value : "");

export function loadAccess(): LibraryAccess {
  const zotero = stored(ZOTERO_STORAGE_KEY);
  const mendeley = stored(MENDELEY_STORAGE_KEY);
  return {
    zoteroKey: text(zotero["apiKey"]),
    zoteroUser: text(zotero["userId"]),
    mendeleyUser: text(mendeley["user"]),
    mendeleyClient:
      text(mendeley["client"]) || text(import.meta.env["VITE_MENDELEY_CLIENT_ID"] as unknown),
    mendeleyToken: text(mendeley["token"]),
    mendeleyExpires: Number(mendeley["expires"]) || 0,
  };
}

export function saveAccess(access: LibraryAccess): void {
  try {
    if (access.zoteroKey)
      localStorage.setItem(
        ZOTERO_STORAGE_KEY,
        JSON.stringify({ apiKey: access.zoteroKey, userId: access.zoteroUser }),
      );
    else localStorage.removeItem(ZOTERO_STORAGE_KEY);
    localStorage.setItem(
      MENDELEY_STORAGE_KEY,
      JSON.stringify({
        client: access.mendeleyClient,
        user: access.mendeleyUser,
        token: access.mendeleyToken,
        expires: access.mendeleyExpires,
      }),
    );
  } catch {
    /* The connection still works for this visit. */
  }
}
