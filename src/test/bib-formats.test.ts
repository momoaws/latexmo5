import { describe, expect, it } from "vitest";
import { parseBib } from "../services/bibliography";
import { fieldConflicts, findVersions, mergeDuplicates } from "../services/bib-edit";
import { plainField, toBib, toRis } from "../services/bib-formats";
import { mergeBib, toBibTex } from "../services/citations";
import { mergeEntries } from "../services/library";

describe("bibliographies of other programs", () => {
  it("reads a JabRef file with abbreviations, own fields and private paths", () => {
    const jabref = `@string{nat = "Nature"}
@String{pub = {Springer}}
@Article{Meier2020,
  author       = {Meier, Anna},
  title        = {Ein Titel},
  journal      = nat # { Physics},
  publisher    = pub,
  month        = jan,
  date-added   = {2020-01-01},
  comment-anna = {lesen},
  file         = {:C\\:/Users/anna/meier.pdf:PDF},
  groups       = {Kapitel 2},
  timestamp    = {2020-02-02},
  year         = 2020,
}
@Comment{jabref-meta: databaseType:bibtex;}`;
    const [entry] = parseBib(toBib(jabref));
    expect(entry?.key).toBe("Meier2020");
    expect(entry?.fields).toEqual({
      author: "Meier, Anna",
      title: "Ein Titel",
      journal: "Nature Physics",
      publisher: "Springer",
      month: "jan",
      "comment-anna": "lesen",
      groups: "Kapitel 2",
      year: "2020",
    });
  });

  it("keeps a file that lies in the project", () => {
    expect(toBib("@misc{a, title={T}, file={:quellen/a.pdf:PDF}}")).toContain(":quellen/a.pdf:PDF");
  });

  it("reads what EndNote writes as BibTeX", () => {
    const [entry] = parseBib(
      toBib(
        "@article{RN12,\n   author = {Weber, Karl; Lang, Eva},\n   title = {Schlaf},\n   journal = {Sleep},\n   pages = {12-19},\n   DOI = {https://doi.org/10.1/x_y},\n   type = {Journal Article},\n   Alternate-Journal = {Sl.}\n}",
      ),
    );
    expect(entry?.fields).toEqual({
      author: "Weber, Karl and Lang, Eva",
      title: "Schlaf",
      journal: "Sleep",
      pages: "12--19",
      doi: "10.1/x_y",
      shortjournal: "Sl.",
    });
  });

  it("reads RIS and EndNote's tagged format", () => {
    const ris =
      "TY  - JOUR\r\nAU  - Müller, Hans\r\nAU  - World Health Organization,\r\nTI  - Salz & Pfeffer\r\nJO  - Food\r\nPY  - 2019/03//\r\nSP  - 100\r\nEP  - 110\r\nDO  - 10.1/a_b\r\nSN  - 1234-5678\r\nER  - \r\nTY  - CHAP\r\nAU  - Müller, Hans\r\nTI  - Kapitel\r\nT2  - Das Buch\r\nPY  - 2019\r\nER  - \r\n";
    const entries = parseBib(toBib(ris));
    expect(entries.map((entry) => [entry.key, entry.type])).toEqual([
      ["muller2019", "article"],
      ["muller2019b", "incollection"],
    ]);
    expect(entries[0]?.fields).toEqual({
      author: "Müller, Hans and {World Health Organization}",
      title: "Salz \\& Pfeffer",
      journal: "Food",
      year: "2019",
      pages: "100--110",
      doi: "10.1/a_b",
      issn: "1234-5678",
    });
    expect(entries[1]?.fields["booktitle"]).toBe("Das Buch");
    const [enw] = parseBib(toBib("%0 Book\n%A Lang, Eva\n%T Schlafen\n%D 2001\n%I Verlag\n%C Bonn\n"));
    expect(enw).toMatchObject({
      type: "book",
      fields: { author: "Lang, Eva", title: "Schlafen", publisher: "Verlag", address: "Bonn", year: "2001" },
    });
  });

  it("writes RIS other programs read back", () => {
    const entries = parseBib(
      '@article{a, author={M{\\"u}ller, Hans and {Die Gruppe} and Eva Lang}, title={{Salz} \\& Wasser}, journal={Food}, year=2020, pages={1--9}, doi={10.1/x}}',
    );
    const ris = toRis(entries);
    expect(ris).toContain("AU  - Müller, Hans\r\nAU  - Die Gruppe,\r\nAU  - Lang, Eva\r\n");
    expect(ris).toContain("TI  - Salz & Wasser");
    const [back] = parseBib(toBib(ris));
    expect(back?.fields).toMatchObject({ pages: "1--9", doi: "10.1/x", journal: "Food" });
    expect(plainField("Stra{\\ss}e, Dvo\\v{r}\\'ak")).toBe("Straße, Dvořák");
  });
});

describe("merging bibliographies", () => {
  it("completes known works and renames other works under a taken key", () => {
    const own = "@article{lang2020,\n  author = {Lang, Eva},\n  title = {Schlaf und Lernen},\n  year = {2020}\n}\n";
    const incoming = `@article{x, author={Lang, Eva}, title={Schlaf und Lernen}, year={2020}, volume={3}, abstract={Lang}}
@article{lang2020, author={Lang, Otto}, title={Vulkane auf Island}, year={2020}}`;
    const merged = mergeBib(own, incoming);
    expect(merged).toMatchObject({
      added: 1,
      skipped: 0,
      completed: 1,
      renamed: [{ from: "lang2020", to: "lang2020_2" }],
    });
    const [first, second] = parseBib(merged.text);
    expect(first?.fields).toMatchObject({ volume: "3" });
    expect(first?.fields["abstract"]).toBeUndefined();
    expect(second?.key).toBe("lang2020_2");
    // The same import again changes nothing.
    expect(mergeBib(merged.text, incoming)).toMatchObject({ added: 0, completed: 0, text: merged.text });
  });

  const files = {
    "main.tex": "\\cite{pre} \\cite{jour}",
    "references.bib": `@misc{pre, author={Lang, E.}, title={Schlaf und Lernen im Alter}, year={2019}, eprint={1901.00001}, archivePrefix={arXiv}, studiosync={zotero users/1 AB 7}}
@article{jour, author={Lang, Eva}, title={Schlaf und Lernen im Alter}, year={2020}, journaltitle={Sleep}, doi={10.1/s}}`,
  };

  it("offers preprint and printed version, and what they disagree on", () => {
    const [group] = findVersions(parseBib(files["references.bib"]));
    expect(group?.map((entry) => entry.key)).toEqual(["pre", "jour"]);
    expect(fieldConflicts(group!)).toEqual([
      { name: "author", values: [{ value: "Lang, Eva", key: "jour" }, { value: "Lang, E.", key: "pre" }] },
      { name: "year", values: [{ value: "2020", key: "jour" }, { value: "2019", key: "pre" }] },
    ]);
  });

  it("takes the chosen values and never writes one field under two names", () => {
    const group = parseBib(files["references.bib"]);
    const merged = mergeEntries(files, group, {
      key: "pre",
      type: "article",
      fields: { year: "2020", author: "Lang, Eva" },
    });
    const [entry, ...rest] = parseBib(merged.files["references.bib"] ?? "");
    expect(rest).toEqual([]);
    expect(entry).toMatchObject({
      key: "pre",
      type: "article",
      fields: { author: "Lang, Eva", year: "2020", journaltitle: "Sleep", doi: "10.1/s", eprint: "1901.00001" },
    });
    expect(merged.files["main.tex"]).toBe("\\cite{pre} \\cite{pre}");
    const dated = parseBib("@book{a, title={T}, author={X, Y}, date={2020-01}}\n@book{b, title={T}, author={X, Y}, year={2020}}");
    const both = mergeDuplicates({ "references.bib": "@book{a, title={T}, author={X, Y}, date={2020-01}}\n@book{b, title={T}, author={X, Y}, year={2020}}" }, dated);
    expect(both.files["references.bib"]?.match(/year|date/g)).toHaveLength(1);
  });

  it("does not let a sync bring back what was merged away", () => {
    const merged = mergeEntries(files, parseBib(files["references.bib"]), { key: "jour" });
    // The kept entry takes the link along, so nothing has to be left out.
    expect(merged.files["references.bib"]).toContain("studiosync = {zotero users/1 AB 7}");
    const linked = files["references.bib"].replace("doi={10.1/s}", "doi={10.1/s}, studiosync={zotero users/1 CD 8}");
    const both = mergeEntries({ ...files, "references.bib": linked }, parseBib(linked), { key: "jour" });
    expect(both.files["references.bib"]).toContain("% studio-sync-skip: zotero users/1 AB");
  });

  it("writes entries of found works by their kind and with safe characters", () => {
    const work = { title: "A & B", authors: "Eva Lang", year: "2020", journal: "Proc_X", doi: "10.1/a_b" };
    expect(toBibTex(work, "").entry).toContain("title = {A \\& B}");
    expect(toBibTex(work, "").entry).toContain("doi = {10.1/a_b}");
    const chapter = toBibTex({ ...work, type: "incollection", pages: "1--2", publisher: "V" }, "");
    expect(parseBib(chapter.entry)[0]).toMatchObject({
      type: "incollection",
      fields: { booktitle: "Proc\\_X", pages: "1--2", publisher: "V" },
    });
  });
});
