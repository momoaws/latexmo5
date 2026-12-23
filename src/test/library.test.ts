import { afterEach, describe, expect, it, vi } from "vitest";
import { parseBib } from "../services/bibliography";
import {
  addLink,
  dropEntries,
  readLinks,
  readMendeleyDocument,
  readMendeleyReturn,
  readZoteroItem,
  removeLink,
  syncEntries,
  zoteroCollections,
  zoteroItems,
  type LibraryItem,
} from "../services/library";

const LIB = "users/1";
const item = (id: string, version: string, bibtex: string): LibraryItem => ({
  service: "zotero",
  library: LIB,
  id,
  version,
  entry: parseBib(bibtex)[0]!,
});
const PAPER =
  "@article{weber2024, title={Ein Paper}, author={Weber, Anna}, year={2024}, month=jan, abstract={lang}}";

describe("Abgleich mit Sammlungen", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("notes linked collections in the .bib file without disturbing the entries", () => {
    const bib = "@article{a,\n  title = {A}\n}\n";
    const link = {
      service: "zotero" as const,
      library: LIB,
      collection: "ABCD",
      name: "Kapitel 2 @home {x}",
    };
    const linked = addLink(bib, link);
    expect(readLinks(linked)).toEqual([{ ...link, name: "Kapitel 2 home x" }]);
    expect(addLink(linked, link)).toBe(linked);
    expect(parseBib(linked)).toEqual(parseBib(bib));
    expect(removeLink(linked, link)).toBe(bib);
  });

  it("adds, leaves alone and updates entries by version, keeping keys and own fields", () => {
    const first = syncEntries("", [item("K1", "5", PAPER)]);
    expect(first.added).toEqual(["weber2024"]);
    expect(first.text).toContain("month = jan");
    expect(first.text).not.toContain("abstract");
    expect(syncEntries(first.text, [item("K1", "5", PAPER)]).text).toBe(first.text);

    const edited = first.text
      .replace("weber2024", "meinkey")
      .replace("title = {Ein Paper}", "title = {Ein Paper},\n  note = {wichtig}");
    const newer = item("K1", "6", PAPER.replace("Ein Paper", "Ein besseres Paper"));
    const second = syncEntries(edited, [newer]);
    expect(second.updated).toEqual(["meinkey"]);
    const [entry] = parseBib(second.text);
    expect(entry).toMatchObject({
      key: "meinkey",
      fields: { title: "Ein besseres Paper", note: "wichtig" },
    });
  });

  it("ties an existing entry to its item instead of doubling it", () => {
    const bib =
      "% eigene Notiz\n@article{alt,\n  title = {Ein {P}aper},\n  author = {Anna Weber},\n  year = 2024\n}";
    const result = syncEntries(bib, [item("K1", "5", PAPER.replace("month=jan", "doi={10.1/x}"))]);
    expect(result.linked).toEqual(["alt"]);
    expect(result.added).toEqual([]);
    expect(result.text.startsWith("% eigene Notiz\n@article{alt,\n  title = {Ein {P}aper}")).toBe(
      true,
    );
    expect(parseBib(result.text)[0]?.fields["doi"]).toBe("10.1/x");
  });

  it("gives different works with the same key their own keys", () => {
    const other = PAPER.replace("Ein Paper", "Etwas ganz anderes");
    const result = syncEntries("", [item("K1", "1", PAPER), item("K2", "1", other)]);
    expect(result.added).toEqual(["weber2024", "weber2024a"]);
  });

  it("reports items that left the collection only when the library was read completely", () => {
    const { text } = syncEntries("", [item("K1", "1", PAPER)]);
    expect(syncEntries(text, [], [], new Set(["zotero users/1"])).gone).toEqual(["weber2024"]);
    expect(syncEntries(text, [], [], new Set()).gone).toEqual([]);
    expect(syncEntries(text, [], [], new Set(["zotero users/1"])).text).toBe(text);
  });

  it("does not bring back synced entries the user removed", () => {
    const items = [item("K1", "1", PAPER)];
    const { text } = syncEntries("", items);
    const dropped = dropEntries(text, new Set(["weber2024"]));
    expect(parseBib(dropped)).toEqual([]);
    expect(syncEntries(dropped, items).added).toEqual([]);
  });

  it("reads Zotero collections as a tree and items with key and PDF", async () => {
    const answers: Record<string, unknown> = {
      "keys/current": { userID: 1, username: "ada" },
      "users/1/groups": [{ id: 9, data: { name: "Lehrstuhl" } }],
      "users/1/collections": [
        { key: "KIND", data: { name: "Methoden", parentCollection: "ELTERN" } },
        {
          key: "ELTERN",
          data: { name: "Masterarbeit", parentCollection: false },
          meta: { numItems: 3 },
        },
      ],
      "groups/9/collections": [],
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) =>
      Response.json(answers[new URL(String(input)).pathname.slice(1)]),
    );
    globalThis.fetch = fetchMock as typeof fetch;
    const list = await zoteroCollections("geheim");
    expect(list.map((entry) => `${entry.depth} ${entry.name}`)).toEqual([
      "0 Meine Bibliothek",
      "1 Masterarbeit",
      "2 Methoden",
      "0 Lehrstuhl",
    ]);
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("Zotero-API-Key")).toBe("geheim");

    const read = readZoteroItem(LIB, {
      key: "K1",
      version: 7,
      bibtex: PAPER,
      data: { itemType: "journalArticle", extra: "Citation Key: weberPaper" },
      links: {
        attachment: {
          href: "https://api.zotero.org/users/1/items/PDF1",
          attachmentType: "application/pdf",
        },
      },
    });
    expect(read).toMatchObject({ entry: { key: "weberPaper" }, pdf: "PDF1", version: "7" });
    expect(readZoteroItem(LIB, { key: "N", version: 1, data: { itemType: "note" } })).toBeNull();
  });

  it("asks Zotero only for changes and understands 'unchanged'", async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 304 }),
    );
    globalThis.fetch = fetchMock as typeof fetch;
    const link = { service: "zotero" as const, library: LIB, collection: "ABCD", name: "x" };
    await expect(zoteroItems(link, "k", "41")).resolves.toBeNull();
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/users/1/collections/ABCD/items/top");
    expect(
      new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("If-Modified-Since-Version"),
    ).toBe("41");
  });

  it("turns a Mendeley document into a BibTeX entry", () => {
    const read = readMendeleyDocument("p1", {
      id: "d1",
      title: "Lernen & Lehren",
      type: "journal",
      authors: [{ first_name: "Jörg", last_name: "Müller" }],
      year: 2023,
      source: "Bildung",
      pages: "1-9",
      identifiers: { doi: "10.1/m_1" },
      last_modified: "2024-01-01T00:00:00.000Z",
      file_attached: true,
    });
    expect(read).toMatchObject({
      pdf: true,
      entry: {
        key: "muller2023",
        type: "article",
        fields: {
          author: "Müller, Jörg",
          title: "Lernen \\& Lehren",
          journal: "Bildung",
          doi: "10.1/m_1",
        },
      },
    });
    expect(syncEntries("", [read!]).added).toEqual(["muller2023"]);
  });

  it("accepts a Mendeley sign-in only with the state it was started with", () => {
    const hash = "#access_token=abc&expires_in=3600&state=s1";
    expect(readMendeleyReturn(hash, "s1", 0)).toEqual({ token: "abc", expires: 3_600_000 });
    expect(readMendeleyReturn(hash, "s2", 0)).toBeNull();
  });
});
