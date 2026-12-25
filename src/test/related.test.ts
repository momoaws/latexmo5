import { afterEach, describe, expect, it, vi } from "vitest";
import { parseBib } from "../services/bibliography";
import { findWork, readWork, relatedWorks } from "../services/related";

const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});
const item = {
  id: "https://openalex.org/W1",
  doi: "https://doi.org/10.1/a",
  title: "Sleep <i>and</i> Learning",
  publication_year: 2020,
  authorships: [{ author: { display_name: "Eva Lang" } }, { author: { display_name: "Otto Meier, Jr." } }],
  primary_location: { source: { display_name: "Sleep", host_organization_name: "OUP" } },
  cited_by_count: 7,
  type: "article",
  biblio: { volume: "3", issue: "2", first_page: "1", last_page: "9" },
};

describe("works around a source", () => {
  it("reads a work", () => {
    expect(readWork(item)).toMatchObject({
      id: "W1",
      title: "Sleep and Learning",
      authors: "Eva Lang, Otto Meier Jr.",
      journal: "Sleep",
      doi: "10.1/a",
      pages: "1--9",
      number: "2",
      citations: 7,
      type: "article",
    });
    expect(readWork({ doi: "https://doi.org/10.48550/arXiv.1706.03762" }).arxiv).toBe("1706.03762");
  });

  it("finds a source by DOI, then by title, and takes no other work for it", async () => {
    const asked: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      asked.push(decodeURIComponent(String(input)));
      return Response.json({ results: String(input).includes("title.search") ? [item] : [] });
    }) as typeof fetch;
    const [entry, stranger] = parseBib(
      "@article{a, title={Sleep and Learning}, doi={10.9/unknown}, year={2019}}\n@article{b, title={Volcanoes}}",
    );
    expect((await findWork(entry!))?.id).toBe("W1");
    expect(asked[0]).toContain("filter=doi:10.9/unknown");
    expect(await findWork(stranger!)).toBeNull();
  });

  it("asks for the three directions and explains a used-up limit", async () => {
    const asked: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      asked.push(String(input));
      return Response.json({ results: [item], meta: { count: 80 } });
    }) as typeof fetch;
    for (const relation of ["citing", "related", "references"] as const)
      expect(await relatedWorks("W1", relation)).toMatchObject({ total: 80 });
    expect(asked.map((url) => /filter=(\w+):W1/.exec(url)?.[1])).toEqual(["cites", "related_to", "cited_by"]);
    globalThis.fetch = vi.fn(async () => new Response("", { status: 429 })) as typeof fetch;
    await expect(relatedWorks("W1", "citing")).rejects.toThrow("Tageskontingent");
  });
});
