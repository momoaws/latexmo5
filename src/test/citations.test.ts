import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkSource,
  isRetracted,
  lookupOpenAlex,
  mergeBib,
  searchPubmed,
  type LiteratureResult,
} from "../services/citations";
import type { BibEntry } from "../services/bibliography";

const arxiv = vi.hoisted(() => ({
  searchArxiv: vi.fn<(...args: never[]) => Promise<LiteratureResult[]>>(),
  lookupArxiv: vi.fn(),
}));

vi.mock("@/lib/arxiv.functions", () => arxiv);

describe("Literaturdienste", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("does not label a source as missing when arXiv cannot be reached", async () => {
    globalThis.fetch = vi.fn(async () => Response.json({ message: { items: [] } })) as typeof fetch;
    arxiv.searchArxiv.mockRejectedValue(new Error("arXiv nicht erreichbar"));
    const entry: BibEntry = {
      key: "quelle2026",
      type: "article",
      fields: { title: "Eine Quelle ohne DOI" },
    };

    await expect(checkSource(entry)).rejects.toThrow("arXiv nicht erreichbar");
  });

  it("checks a DOI against Crossref and detects a mismatched title", async () => {
    globalThis.fetch = vi.fn(async () =>
      Response.json({ message: { title: ["Ein anderer tatsächlicher Titel"] } }),
    ) as typeof fetch;
    const result = await checkSource({
      key: "fake",
      type: "article",
      fields: { title: "Ein erfundener Titel", doi: "10.1234/example" },
    });

    expect(result.status).toBe("abweichend");
  });

  it("searches PubMed and maps records into literature results", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ esearchresult: { idlist: ["123"] } }))
      .mockResolvedValueOnce(
        Response.json({
          result: {
            123: {
              title: "Ein medizinischer Titel.",
              authors: [{ name: "Ada Beispiel" }],
              pubdate: "2024 Jan",
              fulljournalname: "Fachzeitschrift",
              articleids: [{ idtype: "doi", value: "10.1234/pubmed" }],
            },
          },
        }),
      );
    globalThis.fetch = fetchMock as typeof fetch;

    await expect(searchPubmed("Forschung")).resolves.toEqual([
      {
        title: "Ein medizinischer Titel",
        authors: "Ada Beispiel",
        year: "2024",
        journal: "Fachzeitschrift",
        doi: "10.1234/pubmed",
        pmid: "123",
      },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("skips entries of an imported .bib file that are already there by key or by content", () => {
    const existing =
      "@article{weber2024,\n  title = {Schon vorhanden}\n}\n@article{a,\n  title = {X}, doi = {10.1/ABC}\n}";
    const incoming =
      "@article{weber2024,\n  title = {Ein Paper}\n}\n@article{b,\n  title = {X}, doi = {https://doi.org/10.1/abc}\n}";
    expect(mergeBib(existing, incoming)).toMatchObject({ text: existing, added: 0, skipped: 2 });
    expect(mergeBib("", incoming).added).toBe(2);
  });

  it("reports a retraction, but not for a DOI that belongs to another work", async () => {
    const work = {
      title: ["RETRACTED: Eine Studie über Darmerkrankungen"],
      DOI: "10.1/x",
      page: "637-641",
      volume: "351",
      "updated-by": [
        { DOI: "10.1/k", type: "correction", updated: { "date-parts": [[2004, 3, 6]] } },
        { DOI: "10.1/r", type: "retraction", updated: { "date-parts": [[2010, 2, 6]] } },
      ],
    };
    globalThis.fetch = vi.fn(async () => Response.json({ message: work })) as typeof fetch;
    const entry = (title: string): BibEntry => ({
      key: "w",
      type: "article",
      fields: { title, doi: "10.1/x", volume: "9" },
    });
    const result = await checkSource(entry("Eine Studie über Darmerkrankungen"));
    expect(isRetracted(result)).toBe(true);
    expect(result.notices?.[0]).toEqual({ kind: "zurückgezogen", date: "2010-02-06", doi: "10.1/r" });
    // Only gaps are filled; the user's own volume stays.
    expect(result.additions).toEqual({ pages: "637--641" });
    const other = await checkSource(entry("Quantencomputer im Alltag"));
    expect(other.status).toBe("abweichend");
    expect(isRetracted(other)).toBe(false);
  });

  it("does not take a retraction notice for the work itself", async () => {
    globalThis.fetch = vi.fn(async () =>
      Response.json({
        message: {
          items: [
            { title: ["Retraction: Eine Studie über Schlaf"], DOI: "10.1/notice", "update-to": [{}] },
            {
              title: ["Eine Studie über Schlaf"],
              DOI: "10.1/work",
              published: { "date-parts": [[2015]] },
              "updated-by": [{ DOI: "10.1/notice", type: "retraction" }],
            },
          ],
        },
      }),
    ) as typeof fetch;
    const result = await checkSource({
      key: "s",
      type: "article",
      fields: { title: "Eine Studie über Schlaf", year: "2015" },
    });
    expect(result.additions?.["doi"]).toBe("10.1/work");
    expect(isRetracted(result)).toBe(true);
  });

  it("accepts a DOI Crossref does not know when OpenAlex has it", async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) =>
      String(input).includes("openalex")
        ? Response.json({
            results: [{ doi: "https://doi.org/10.5281/zenodo.1", title: "Ein Datensatz", is_retracted: false }],
          })
        : new Response("", { status: 404 }),
    ) as typeof fetch;
    const entry: BibEntry = {
      key: "z",
      type: "misc",
      fields: { title: "Ein Datensatz", doi: "10.5281/zenodo.1" },
    };
    expect((await checkSource(entry, await lookupOpenAlex(["10.5281/zenodo.1"]))).status).toBe("bestätigt");
    expect((await checkSource(entry)).status).toBe("nicht gefunden");
    // Without OpenAlex the DOI may still be fine, so it is not called missing.
    expect((await checkSource(entry, null)).status).toBe("nicht prüfbar");
  });
});
