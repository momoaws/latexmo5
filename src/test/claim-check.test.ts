import { afterEach, describe, expect, it, vi } from "vitest";
import {
  certainPage,
  checkClaims,
  citedClaims,
  claimPrompt,
  evidenceFor,
  findQuote,
  foreignTasks,
  otherPage,
  pageDiff,
  passagesFor,
  planBatches,
  readVerdicts,
  requestsNeeded,
  type Task,
} from "../services/claim-check";
import { findAbstracts, joinAbstract } from "../services/related";
import { parseBib } from "../services/bibliography";
import type { SourceText } from "../services/source-pdfs";

const wrap = (body: string) =>
  `\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}`;
const claims = (body: string) => citedClaims({ "main.tex": wrap(body) });
const texts = (body: string) => claims(body).map((claim) => `${claim.key}: ${claim.text}`);

describe("sentences with a citation", () => {
  it("cuts sentences without falling for abbreviations", () => {
    expect(
      texts(
        "Erster Satz. Schlaf hilft, z. B. Kindern, vgl. Abb. 3 von Dr. Lang \\cite{a}. Am 3. Januar kam Müller et al. \\cite{b} dazu. Ende.",
      ),
    ).toEqual([
      "a: Schlaf hilft, z. B. Kindern, vgl. Abb. 3 von Dr. Lang \\cite{a}.",
      "b: Am 3. Januar kam Müller et al. \\cite{b} dazu.",
    ]);
  });

  it("gives a citation or footnote behind the full stop to the sentence before", () => {
    expect(
      texts(
        "Schlaf hilft beim Lernen. \\cite{a} Danach kommt mehr.\n\nWenig Schlaf schadet dem Herz.\\footnote{Vgl. \\cite[S.~4]{b}. Siehe dort.} Weiter hier. \\textcite{c} zeigt das Gegenteil.",
      ),
    ).toEqual([
      "a: Schlaf hilft beim Lernen. \\cite{a}",
      "b: Wenig Schlaf schadet dem Herz.\\footnote{Vgl. \\cite[S.~4]{b}. Siehe dort.}",
      "c: \\textcite{c} zeigt das Gegenteil.",
    ]);
  });

  it("copes with a long footnote or citation at the end of a paragraph", () => {
    // It once tried every way to split the footnote, which froze the page for good.
    const note = `\\footnote{${"Eine lange Anmerkung. ".repeat(40)}}`;
    const files = {
      "main.tex": `Das zeigt eine Studie \\cite{a}.${note}\n\n\\begin{center}x\\end{center}`,
    };
    const start = performance.now();
    expect(citedClaims(files).map((claim) => claim.key)).toEqual(["a"]);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it("checks every source of a sentence, and leaves out what claims nothing", () => {
    const found = claims(
      "\\section{Eins}\n% \\cite{x}\n\\nocite{y}\n\\begin{itemize}\n\\item Das zeigen\nzwei Studien \\cite{a, b}\n\\item Nichts\n\\end{itemize}\n\\section{Zwei}\nDavor war es anders. Das gilt auch hier \\cite[S. 12--14]{c}, siehe \\cite[Kap.~3]{c}.",
    );
    expect(found.map((claim) => [claim.key, claim.section, claim.line])).toEqual([
      ["a", "Eins", 7],
      ["b", "Eins", 7],
      ["c", "Zwei", 12],
    ]);
    expect(found[2]).toMatchObject({ page: "12–14", before: "Davor war es anders." });
    expect(claims("Das steht in Kapitel drei \\cite[Kap.~3]{c}.")[0]?.page).toBe("");
  });
});

const filler = (page: number) =>
  Array.from(
    { length: 12 },
    (_, i) => `Participants of group ${"abcdefghijkl"[i]} were asked about their daily habits on page ${page}.`,
  ).join(" ");
const entry = parseBib("@article{lang, title={Sleep and memory}, pages={120--130}}")[0]!;
const paper: SourceText = {
  name: "quellen/lang.pdf",
  entry,
  pages: Array.from({ length: 9 }, (_, index) => ({
    page: index + 1,
    label: "",
    text: `${120 + index} ${filler(index + 1)}${
      index === 5 ? " Sleep deprivation reduced recall by 23.5 % (p < 0.01) in older adults." : ""
    }`,
  })),
};
const files = {
  "main.tex": wrap(
    "Schlafmangel senkt die Erinnerung um 23,5\\,\\% \\cite{lang}. Alle Menschen vergessen dann alles \\cite[S.~121]{lang}.",
  ),
  "references.bib": "@article{lang, title={Sleep and memory}, pages={120--130}}",
};
const tasks = (): Task[] => {
  const list = citedClaims(files);
  const evidence = evidenceFor(files, ["lang"], [paper]);
  return list.map((claim) => ({ claim, evidence: evidence.get("lang")! }));
};

describe("passages for a claim", () => {
  it("finds the number and the cited page, although the languages differ", () => {
    const [first, second] = tasks();
    expect(passagesFor(first!.claim, first!.evidence, 1_500)[0]?.text).toContain("23.5 %");
    expect(passagesFor(second!.claim, second!.evidence, 1_500)[0]?.page).toBe(2);
    expect(foreignTasks(tasks())).toHaveLength(2);
  });

  it("brings other passages when it searches on", () => {
    const [first] = tasks();
    const seen = passagesFor(first!.claim, first!.evidence, 2_500);
    const next = passagesFor(first!.claim, first!.evidence, 2_500, [], seen);
    expect(next.length).toBeGreaterThan(0);
    expect(next.filter((item) => seen.some((old) => old.text === item.text && old.page === item.page))).toEqual([]);
  });

  it("takes the abstract when there is no paper, and nothing when it is too short", () => {
    const bib = `@article{a, title={A}, abstract={${"Sleep helps people. ".repeat(12)}}}\n@article{b, title={B}, abstract={Kurz}}`;
    const found = evidenceFor({ "r.bib": bib }, ["a", "b", "c"], [], { c: "x".repeat(10) });
    expect([...found].map(([key, item]) => [key, item.kind])).toEqual([["a", "abstract"]]);
  });

  it("shares passages between claims about one source and keeps to the budget", () => {
    const [batch, ...rest] = planBatches(tasks(), 60_000);
    expect(rest).toEqual([]);
    expect(claimPrompt(batch!).split("Sleep deprivation reduced").length).toBe(2);
    const many = Array.from({ length: 13 }, (_, i) => ({
      ...tasks()[0]!,
      claim: { ...tasks()[0]!.claim, id: String(i) },
    }));
    for (const item of planBatches(many, 16_000)) {
      expect(item.items.length).toBeLessThanOrEqual(6);
      expect(claimPrompt(item).length).toBeLessThan(13_000);
    }
  });
});

describe("answers", () => {
  const batch = () => planBatches(tasks(), 60_000)[0]!;
  const answer = (...results: object[]) => JSON.stringify({ results });

  it("shows a quotation as the source has it, with the printed page", () => {
    const [result] = readVerdicts(
      answer({ id: 1, verdict: "supported", quote: "sleep depri­vation reduced  recall by 23.5% … in older adults", reason: "Passt." }),
      batch(),
    );
    expect(result).toMatchObject({
      verdict: "supported",
      quote: "Sleep deprivation reduced recall by 23.5 % … in older adults.",
      page: 6,
      cited: "125",
    });
    expect(pageDiff(result!, false)?.replacement).toContain("\\cite[S.~125]{lang}");
  });

  it("does not believe a quotation that is not in the source", () => {
    const [first, second] = readVerdicts(
      answer(
        { id: 1, verdict: "supported", quote: "Sleep is the best medicine for everyone", reason: "Passt." },
        { id: 2, verdict: "contradicted", quote: "", reason: "Nein." },
      ),
      batch(),
    );
    expect(first?.verdict).toBe("unproven");
    expect(second?.verdict).toBe("unproven");
    expect(findQuote([paper], "in older")).toBeNull();
  });

  it("offers a rewritten sentence only with the same citations and known numbers", () => {
    const quote = "Sleep deprivation reduced recall by 23.5 %";
    const fix = (text: string) =>
      readVerdicts(answer({ id: 2, verdict: "partly", quote, reason: "Zu stark.", fix: text }), batch())[0];
    const good = "Ältere erinnern sich dann um 23,5\\,\\% schlechter \\cite[S.~121]{lang}.";
    expect(fix(good)?.fix).toBe(good);
    expect(fix(good.replace("23,5", "32"))?.fix).toBe("");
    expect(fix(good.replace("\\cite[S.~121]{lang}", ""))?.fix).toBe("");
    expect(otherPage(fix(good)!)).toBe(true);
    expect(pageDiff(fix(good)!, false)?.replacement).toContain("\\cite[S.~125]{lang}");
  });

  it("names a page only when the page shows it", () => {
    const page = (number: number, text: string) => ({ page: number, label: "", text });
    expect(certainPage(page(3, "Ohne Zahl"), entry)).toBe("");
    expect(certainPage(page(3, "3 Text davor und danach"), entry)).toBe("");
    expect(certainPage(page(3, "Titel der Arbeit 3 Text und 7 weitere"))).toBe("3");
    expect(certainPage(page(3, "Wir fragten 40 Personen, 3 davon zweimal, im Jahr 2020"))).toBe("");
  });
});

describe("the whole check", () => {
  it("asks for search words first, goes on after a bad answer and stops on an error", async () => {
    const list = tasks();
    const ask = vi
      .fn<(system: string, prompt: string) => Promise<string>>()
      .mockResolvedValueOnce('{"words":[{"id":1,"terms":["deprivation"]}]}')
      .mockResolvedValueOnce('{"results":[{"id":2,"verdict":"not_found","quote":"","reason":"Nichts."}]}');
    const signal = new AbortController().signal;
    const run = await checkClaims({ tasks: list, budget: 60_000, ask, signal, onProgress: () => undefined });
    expect(run).toMatchObject({ done: 2, total: requestsNeeded(list, 60_000), unanswered: 1 });
    expect(run.results.map((item) => item.verdict)).toEqual(["not_found"]);
    const broken = await checkClaims({ tasks: list, budget: 60_000, ask: async () => "Gern!", signal, onProgress: () => undefined });
    expect(broken).toMatchObject({ done: 2, unanswered: 2, results: [] });
    await expect(
      checkClaims({ tasks: list, budget: 60_000, ask: () => Promise.reject(new Error("429")), signal, onProgress: () => undefined }),
    ).rejects.toThrow("429");
  });
});

describe("abstracts from OpenAlex", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("puts the words in order and refuses the abstract of another paper", async () => {
    const index = { sleep: [1], Good: [0], helps: [2, 3] };
    expect(joinAbstract(index)).toBe("Good sleep helps helps");
    const fetched = vi.fn(async (_url: string) =>
      Response.json({
        results: [
          { doi: "https://doi.org/10.1/A", title: "Sleep and memory", abstract_inverted_index: index },
          { doi: "https://doi.org/10.1/b", title: "Something about fish", abstract_inverted_index: index },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetched);
    const found = await findAbstracts(
      parseBib("@article{a, title={Sleep and Memory}, doi={10.1/a}}\n@article{b, title={Quantum gravity}, doi={10.1/b}}"),
    );
    expect(Object.keys(found)).toEqual(["a"]);
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});
