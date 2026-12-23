import { describe, expect, it } from "vitest";
import { parseBib } from "../services/bibliography";
import {
  brokenEntry,
  citedKeys,
  findCitations,
  findDuplicates,
  isSafeToMerge,
  mergeDuplicates,
  setFields,
} from "../services/bib-edit";
import {
  documentStyle,
  inspectEntry,
  inspectUniformity,
  switchStyle,
} from "../services/bib-quality";

const entry = (bib: string) => parseBib(bib)[0]!;
const texts = (bib: string, style: "apa" | "ieee" | "din" | null = null) =>
  inspectEntry(entry(bib), style, 2026).map((issue) => issue.text);

describe("Qualität der Literaturdatei", () => {
  it("finds missing fields per entry type and accepts biblatex names", () => {
    expect(texts("@article{a, title={T}, author={A, B}}")[0]).toBe("Es fehlt: Zeitschrift, Jahr");
    expect(
      texts(
        "@article{a, title={T}, author={A, B}, journaltitle={J}, date={2020-05-01}, volume={1}, eid={e7}}",
      ),
    ).toEqual([]);
    expect(texts("@inproceedings{a, title={T}, crossref={b}}")).toEqual([]);
  });

  it("flags impossible years and repairs page ranges and DOI links", () => {
    expect(texts("@misc{a, title={T}, author={A, B}, url={u}, year={2062}}")).toContain(
      "Das Jahr 2062 liegt in der Zukunft",
    );
    const fixes = inspectEntry(
      entry(
        "@article{a, title={T}, author={A, B}, journal={J}, year=2020, volume=1, pages={12-15}, doi={https://doi.org/10.1/x}}",
      ),
    ).map((issue) => issue.fix);
    expect(fixes).toEqual([{ pages: "12--15" }, { doi: "10.1/x" }]);
  });

  it("checks what a citation style needs on top", () => {
    const page = "@online{a, title={T}, author={A, B}, year=2020, url={https://x.de}}";
    expect(texts(page, "din").join()).toContain("Abrufdatum");
    expect(texts(page, "apa")).toEqual([]);
  });

  it("notices uneven author names and journal names", () => {
    const notes = inspectUniformity(
      parseBib(
        "@article{a, author={Weber, Anna}, journal={Phys. Rev.}}\n@article{b, author={Fischer, L.}, journal={Nature}}",
      ),
    );
    expect(notes).toHaveLength(2);
  });

  it("reads every citation command, options and comments correctly", () => {
    const text =
      "\\citep[vgl.][S. 3]{a, b} \\parencite{c} \\cites[1]{d}[2]{e} \\Textcite*{f} \\nocite{g}\n% \\cite{h}\n10\\% \\cite{i} \\citestyle{x} \\cite{j}{k}";
    expect(findCitations(text).map((use) => use.key)).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
      "f",
      "g",
      "i",
      "j",
    ]);
    for (const use of findCitations(text)) expect(text.slice(use.start, use.end)).toBe(use.key);
    expect(citedKeys({ "m.tex": "\\nocite{*}" }).all).toBe(true);
  });

  it("finds duplicates by DOI or title, but keeps volumes and other DOIs apart", () => {
    const bib = `@article{a, title={Deep {L}earning}, author={LeCun, Yann}, year=2015, doi={10.1/A}}
@article{b, title={Deep learning}, author={Yann LeCun}, year=2015}
@article{c, title={Deep learning}, author={Yann LeCun}, year=2015, doi={10.1/zzz}}
@book{d, title={Analysis 1}, author={Forster, O.}, year=2016}
@book{e, title={Analysis 2}, author={Forster, O.}, year=2016}`;
    expect(findDuplicates(parseBib(bib)).map((group) => group.map((item) => item.key))).toEqual([
      ["a", "b", "c"],
    ]);
    expect(isSafeToMerge(parseBib(bib).slice(0, 3))).toBe(false);
    expect(isSafeToMerge(parseBib(bib).slice(0, 2))).toBe(true);
  });

  it("keeps a chapter apart from the book whose DOI it carries", () => {
    const bib = `@book{b, title={Readings in the Anthropocene and German Studies}, author={Wilke, S.}, year=2017, doi={10.1/b}}
@incollection{c, title={Adalbert Stifter and the Gentle Anthropocene}, author={Ireton, S.}, year=2017, doi={10.1/b}}
@book{d, title={Readings in the Anthropocene}, author={Wilke, S.}, year=2017, doi={10.1/b}}`;
    expect(findDuplicates(parseBib(bib)).map((group) => group.map((item) => item.key))).toEqual([
      ["b", "d"],
    ]);
  });

  it("merges duplicates into the cited entry and rewrites citations", () => {
    const files = {
      "main.tex": "\\cite{b} und \\cite{a, b}\n% \\cite{a}",
      "references.bib":
        "@article{a,\n  title = {T},\n  author = {X, Y},\n  doi = {10.1/a}\n}\n\n@article{b,\n  title = {T},\n  author = {X, Y},\n  pages = {1--2},\n  volume = 3,\n}\n",
    };
    const [group] = findDuplicates(parseBib(files["references.bib"]));
    const merged = mergeDuplicates(files, group!);
    const kept = parseBib(merged.files["references.bib"] ?? "");
    expect(kept).toHaveLength(1);
    expect(kept[0]?.fields).toMatchObject({ doi: "10.1/a", pages: "1--2", volume: "3" });
    expect(merged.files["main.tex"]).toBe(
      `\\cite{${merged.key}} und \\cite{${merged.key}}\n% \\cite{a}`,
    );
  });

  it("changes single fields and refuses files with an unclosed entry", () => {
    const raw = "@article{a,\n  title = {T},\n  year = 2020,\n}";
    expect(setFields(raw, { year: "2021", pages: "1--2" })).toBe(
      "@article{a,\n  title = {T},\n  year = {2021},\n  pages = {1--2}\n}",
    );
    expect(brokenEntry(raw)).toBeNull();
    expect(brokenEntry("@article{a,\n  title = {T,\n}\n@article{b,\n  title = {U}\n}")).toBe("a");
  });

  it("recognises the declared style and its contradictions", () => {
    const style = documentStyle({
      "main.tex":
        "\\usepackage{natbib}\n% \\bibliographystyle{apalike}\n\\bibliographystyle{IEEEtranN}\n\\cite{a} \\citep{b} \\parencite{c}",
    });
    expect(style).toMatchObject({ engine: "bibtex", family: "ieee", names: ["IEEEtranN"] });
    expect(style.problems).toHaveLength(2);
    expect(
      documentStyle({ "main.tex": "\\usepackage[backend=biber, style=apa]{biblatex}" }).family,
    ).toBe("apa");
  });

  it("protects German nouns where the style would lowercase them", () => {
    const german = entry(
      "@book{a, title={Zur Elektrodynamik bewegter Körper}, author={E, A}, year=1905, publisher={V}}",
    );
    const [issue] = inspectEntry(german, null, 2026, true);
    expect(issue?.fix).toEqual({ title: "{Zur Elektrodynamik bewegter Körper}" });
    expect(
      inspectEntry({ ...german, fields: { ...german.fields, ...issue?.fix } }, null, 2026, true),
    ).toEqual([]);
    const english = { ...german, fields: { ...german.fields, title: "Deep Learning in Nature" } };
    expect(inspectEntry(english, null, 2026, true)).toEqual([]);
    expect(documentStyle({ "m.tex": "\\bibliographystyle{plainnat}" }).lowercasesTitles).toBe(true);
    expect(documentStyle({ "m.tex": "\\bibliographystyle{natdin}" }).lowercasesTitles).toBe(false);
  });

  it("switches the style for natbib and biblatex", () => {
    const natbib = { "main.tex": "\\usepackage[round]{natbib}\n\\bibliographystyle{plainnat}" };
    expect(switchStyle(natbib, "ieee")?.["main.tex"]).toBe(
      "\\usepackage[round,numbers]{natbib}\n\\bibliographystyle{IEEEtranN}",
    );
    expect(switchStyle(switchStyle(natbib, "ieee")!, "apa")?.["main.tex"]).toBe(
      "\\usepackage[round]{natbib}\n\\bibliographystyle{apalike}",
    );
    const biblatex = {
      "main.tex": "\\usepackage[backend=biber,style=numeric,sorting=nyt]{biblatex}",
    };
    expect(switchStyle(biblatex, "din")?.["main.tex"]).toBe(
      "\\usepackage[backend=biber,sorting=nyt,style=iso-authoryear]{biblatex}",
    );
    expect(switchStyle({ "main.tex": "" }, "apa")).toBeNull();
  });
});
