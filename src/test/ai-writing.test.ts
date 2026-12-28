import { afterEach, describe, expect, it } from "vitest";
import { streamWithContext, tooLong } from "../services/ai";
import { buildContext, readingOrder, splitSections } from "../services/ai-context";
import { hunksBetween, hunkState, planChanges, setHunk } from "../services/changes";
import {
  addSource,
  citations,
  newSources,
  removeCitation,
  verifySource,
  type ClaimedSource,
} from "../services/cite-guard";
import { AiError, applyDiff, parseAssistant } from "../services/gemini";
import {
  INLINE_ACTIONS,
  cleanEdit,
  cleanLatex,
  keepLanguage,
  preparePreamble,
} from "../services/inline-actions";

const claim = (part: Partial<ClaimedSource>): ClaimedSource => ({
  key: "k",
  title: "",
  author: "",
  year: "",
  doi: "",
  arxiv: "",
  ...part,
});

describe("automatic context", () => {
  const filler = (word: string) =>
    Array.from({ length: 60 }, () => `${word} füllt diese Zeile.`).join("\n");
  const files = {
    "main.tex": `\\documentclass{article}\n\\begin{document}\n\\input{kap/eins}\n\\include{kap/zwei}\n% \\input{kap/alt}\n\\end{document}`,
    "kap/eins.tex": `\\section{Einleitung}\n${filler("Anfang")}\nSiehe \\ref{sec:messung}.`,
    "kap/zwei.tex": `\\section{Theorie}\n${filler("Theorie")}\n\\section{Messung}\\label{sec:messung}\n${filler("Messwert")}`,
    "kap/alt.tex": "\\section{Alt}\nverworfen",
    "references.bib": "@book{a, title={A}}",
  };

  it("follows \\input and \\include and ignores commented ones", () => {
    expect(readingOrder(files)).toEqual({
      linked: ["main.tex", "kap/eins.tex", "kap/zwei.tex"],
      loose: ["kap/alt.tex"],
    });
  });

  it("cuts files without losing a character", () => {
    const source = files["kap/zwei.tex"];
    expect(
      splitSections("x.tex", source)
        .map((s) => s.text)
        .join("\n"),
    ).toBe(source);
  });

  it("sends a small project whole", () => {
    const context = buildContext(files, { active: "main.tex", question: "", budget: 60_000 });
    expect(context.omitted).toBe(0);
    expect(context.parts.every((part) => part.whole)).toBe(true);
    expect(context.text).toContain("@book{a");
    expect(context.text).toContain("sec:messung (kap/zwei.tex)");
  });

  it("prefers the open section and what it refers to, and lists the rest in the outline", () => {
    const context = buildContext(files, {
      active: "kap/eins.tex",
      line: 5,
      question: "",
      budget: 3_700,
    });
    expect(context.text).toContain("Anfang füllt");
    expect(context.text).toContain("Messwert füllt");
    expect(context.text).not.toContain("Theorie füllt");
    expect(context.text).toMatch(/Theorie \(kap\/zwei\.tex:1\) \[nicht im Kontext\]/);
  });

  it("only reads the chosen files when the visitor picks them", () => {
    const context = buildContext(files, {
      active: "main.tex",
      question: "",
      budget: 60_000,
      pinned: ["kap/alt.tex"],
      only: true,
    });
    expect(context.text).toContain("verworfen");
    expect(context.text).not.toContain("Messwert");
    expect(context.text).not.toContain("@book");
  });
});

describe("too long requests", () => {
  const original = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = original;
  });

  it("asks again with half the context when the provider refuses the length", async () => {
    const budgets: number[] = [];
    globalThis.fetch = async () =>
      budgets.length < 3
        ? new Response("Request too large for model", { status: 413 })
        : new Response('data: {"choices":[{"delta":{"content":"ok"}}]}\n\n');
    await streamWithContext(
      {
        provider: "groq",
        apiKey: "x",
        model: "m",
        mode: "",
        messages: [],
        images: [],
        signal: new AbortController().signal,
        onToken: () => undefined,
      },
      (budget) => {
        budgets.push(budget);
        return { text: "", parts: [], omitted: 0, bibEntries: 0 };
      },
    );
    expect(budgets).toEqual([16_000, 8_000, 4_000]);
    expect(tooLong(new AiError("", 429, "Rate limit reached, try again in 10s"))).toBe(false);
  });
});

describe("changes", () => {
  const before = { "a.tex": "eins\nzwei\ndrei\nvier\nfünf\nsechs", "b.tex": "x\ny" };
  const after = {
    "a.tex": "eins\nZWEI\ndrei\nvier\nneu\nfünf\nsechs",
    "b.tex": "x",
    "c.tex": "frisch",
  };

  it("lists every place in every file and switches each on its own", () => {
    const hunks = hunksBetween(before, after);
    expect(hunks.map((h) => [h.file, h.line, h.before, h.after])).toEqual([
      ["a.tex", 2, ["zwei"], ["ZWEI"]],
      ["a.tex", 5, [], ["neu"]],
      ["b.tex", 2, ["y"], []],
      ["c.tex", 1, [], ["frisch"]],
    ]);
    expect(hunks.map((h) => hunkState(before, h))).toEqual(["open", "open", "open", "open"]);
    expect(hunks.map((h) => hunkState(after, h))).toEqual([
      "applied",
      "applied",
      "applied",
      "applied",
    ]);
    const partly = setHunk(before, hunks[1]!, true);
    expect(partly["a.tex"]).toBe("eins\nzwei\ndrei\nvier\nneu\nfünf\nsechs");
    expect(hunks.map((h) => hunkState(partly, h))).toEqual(["open", "applied", "open", "open"]);
    expect(
      hunks.reduce((files, h) => setHunk(files, h, true), before as Record<string, string>),
    ).toEqual(after);
    expect(
      hunks.reduce((files, h) => setHunk(files, h, false), after as Record<string, string>),
    ).toEqual(before);
  });

  it("adds the packages a new table needs, once", () => {
    const files = { "main.tex": "\\documentclass{article}\n\\begin{document}\nA\nB\n\\end{document}\n" };
    const table = (original: string) => ({ file: "main.tex", title: "", original, replacement: `${original}\n\\toprule`, reason: "" });
    const plan = planChanges(files, [table("A"), table("B")]);
    expect(plan.failed).toEqual([]);
    expect(plan.files["main.tex"]?.match(/\\usepackage\{booktabs\}/g)).toHaveLength(1);
    expect(plan.hunks).toHaveLength(3);
  });

  it("finds a place after typing above it and refuses one that was rewritten", () => {
    const [hunk] = hunksBetween(before, { ...before, "a.tex": after["a.tex"] });
    const typed = { ...after, "a.tex": `oben\n${after["a.tex"]}` };
    expect(setHunk(typed, hunk!, false)["a.tex"]).toContain("oben\neins\nzwei\n");
    expect(() => setHunk({ "a.tex": "ganz anders" }, hunk!, false)).toThrow("inzwischen");
  });

  it("keeps the edits that fit when one does not", () => {
    const diff = { title: "", reason: "" };
    const plan = planChanges(before, [
      { ...diff, file: "a.tex", original: "zwei", replacement: "ZWEI" },
      { ...diff, file: "a.tex", original: "fehlt", replacement: "?" },
    ]);
    expect(plan.hunks).toHaveLength(1);
    expect(plan.failed.map((d) => d.original)).toEqual(["fehlt"]);
  });
});

describe("citation guard", () => {
  it("reads all cite variants and skips comments", () => {
    const found = citations("\\parencite[S.~3]{a, b} \\textcite{c} % \\cite{d}");
    expect(found.map((c) => c.key)).toEqual(["a", "b", "c"]);
    expect("\\parencite[S.~3]{a, b}".slice(found[1]!.from, found[1]!.to)).toBe("b");
  });

  it("collects new keys and entries the model wrote itself", () => {
    const sources = newSources(
      { "references.bib": "@book{alt, title={Alt}}" },
      [
        { file: "main.tex", text: "\\cite{alt,neu,ohne}" },
        {
          file: "references.bib",
          text: "@article{selbst, title={Selbst geschrieben}, year={2020}}",
        },
      ],
      [claim({ key: "neu", title: "Neu" })],
    );
    expect(sources.map((s) => [s.key, s.title])).toEqual([
      ["selbst", "Selbst geschrieben"],
      ["neu", "Neu"],
      ["ohne", ""],
    ]);
  });

  const record = {
    title: "Attention Is All You Need",
    authors: "Ashish Vaswani, Noam Shazeer",
    year: "2017",
    journal: "",
    doi: "10.1/x",
  };
  const io = {
    doi: async (doi: string) => (doi === "10.1/x" ? record : null),
    arxiv: async () => null,
    search: async () => [record],
  };

  it("confirms, contradicts or reports sources from the registers", async () => {
    const good = claim({
      title: "Attention is all you need",
      author: "Vaswani, Ashish",
      year: "2017",
    });
    expect((await verifySource(good, io)).status).toBe("bestätigt");
    expect((await verifySource({ ...good, doi: "10.1/falsch" }, io)).status).toBe("bestätigt");
    expect((await verifySource({ ...good, author: "Müller, Eva" }, io)).status).toBe("abweichend");
    expect((await verifySource(claim({ title: "Etwas völlig Erfundenes" }), io)).status).toBe(
      "nicht gefunden",
    );
    expect((await verifySource(claim({}), io)).status).toBe("ohne Angaben");
    const down = async () => Promise.reject(new Error("weg"));
    expect((await verifySource(good, { doi: down, arxiv: down, search: down })).status).toBe(
      "nicht erreichbar",
    );
  });

  it("adds the register's data under the cited key, in place of an invented entry", () => {
    const added = addSource({ "main.tex": "" }, "vaswani", record);
    expect(added["references.bib"]).toMatch(/^@article\{vaswani,\n {2}title = \{Attention/);
    const replaced = addSource(
      { "lit.bib": "@book{x,title={X}}\n@misc{vaswani,\n title={{Falsch}}}\n" },
      "vaswani",
      record,
    );
    expect(replaced["lit.bib"]).toContain("@book{x,title={X}}\n@article{vaswani,");
    expect(replaced["lit.bib"]).not.toContain("Falsch");
  });

  it("takes a citation out and keeps the others", () => {
    expect(
      removeCitation({ "m.tex": "Gut~\\cite{a}. Auch \\citep[S. 1]{a, b}." }, "a")["m.tex"],
    ).toBe("Gut. Auch \\citep[S. 1]{b}.");
  });
});

describe("answers", () => {
  it("reads claimed sources and notices an edit that was cut off", () => {
    const parsed = parseAssistant(
      'Fertig.\n```sources-json\n[{"key":"a","title":"T","year":2020}]\n```\n```diff-json\n{"file":"main.tex","orig',
    );
    expect(parsed.sources).toEqual([claim({ key: "a", title: "T", year: "2020" })]);
    expect(parsed.text).toBe("Fertig.");
    expect(parsed.incomplete).toBe(true);
    expect(
      parseAssistant('Eins.\n\n```diff-json\n{"file":"main.tex","original":"a","replacement":"b"}\n```\n\n```diff-json\n{"file":"main.tex","original":"c","replacement":"d"}\n```\n\nZwei.').text,
    ).toBe("Eins.\n\nZwei.");
    expect(parseAssistant('Ok ```suggestions-json\n["Weiter?"]\n```')).toMatchObject({
      suggestions: ["Weiter?"],
      incomplete: false,
    });
  });

  it("reads blocks in square brackets and takes no placeholder for a source", () => {
    const parsed = parseAssistant('Fertig.\n[suggestions-json]\n["Und jetzt?"]\n[/suggestions-json]');
    expect(parsed.text).toBe("Fertig.");
    expect(parsed.suggestions).toEqual(["Und jetzt?"]);
    for (const block of [
      '`suggestions-json`\n["Und jetzt?"]\n`/suggestions-json`',
      '[{"question":"Und jetzt?"}]',
      '```suggestions-json\n["Und jetzt?"]\n```',
    ])
      expect(parseAssistant(`Fertig.\n${block}`)).toMatchObject({
        text: "Fertig.",
        suggestions: ["Und jetzt?"],
      });
    expect(parseAssistant("Siehe [1]").text).toBe("Siehe [1]");
    expect(newSources({}, [{ file: "", text: "Nutze \\cite{...} dafür." }], [])).toEqual([]);
  });

  it("puts a new section before the bibliography at the end", () => {
    const add = { file: "m.tex", title: "", original: "", replacement: "\\section{Neu}", reason: "" };
    const files = { "m.tex": "A\n\\bibliographystyle{plain}\n\\bibliography{r}\n\\end{document}\n" };
    const next = applyDiff(files, add)["m.tex"] ?? "";
    expect(next).toBe(
      "A\n\n\\section{Neu}\n\n\\bibliographystyle{plain}\n\\bibliography{r}\n\\end{document}\n",
    );
    const other = applyDiff({ "m.tex": "A\n\\bibliography{r}\nAnhang\n\\end{document}" }, add)["m.tex"];
    expect(other).toContain("Anhang\n\n\\section{Neu}");
  });

  it("forgives a wrong letter in a long quote, but not in a short one or an unclear place", () => {
    const passage = Array.from({ length: 8 }, (_, i) => `Absatz ${i} beschreibt den Ort und wurde am Vormittag notiert.`).join("\n\n");
    const edit = (original: string) => ({ file: "m.tex", title: "", original, replacement: "Kurz.", reason: "" });
    const source = `Vorher\n${passage}\nNachher`;
    const misquoted = passage.replace(/notiert\.$/, "notierten.");
    expect(applyDiff({ "m.tex": source }, edit(misquoted))["m.tex"]).toBe("Vorher\nKurz.\nNachher");
    expect(() => applyDiff({ "m.tex": source }, edit("Vorhen"))).toThrow();
    expect(() => applyDiff({ "m.tex": `${source}\n${source}` }, edit(misquoted))).toThrow();
    expect(() => applyDiff({ "m.tex": source }, edit(passage.replaceAll("Vormittag", "Abend")))).toThrow();
  });

  it("reads edits whose LaTeX backslashes were not doubled", () => {
    const edit = (replacement: string) =>
      parseAssistant(
        "```diff-json\n" +
          `{"file":"m.tex","title":"t","original":"a","replacement":"${replacement}","reason":"r"}` +
          "\n```",
      ).diffs[0]?.replacement;
    expect(edit("So \\cite{a} und \\textbf{b}.\\n\\begin{x}\\neq")).toBe("So \\cite{a} und \\textbf{b}.\n\\begin{x}\\neq");
    expect(edit("nur \\textbf{b}")).toBe("nur \\textbf{b}");
    expect(edit("richtig \\\\cite{a}\\nneu")).toBe("richtig \\cite{a}\nneu");
    expect(edit("A.\\\\n\\\\\\\\begin{t}\\\\n1 & 2 \\\\\\\\\\\\n\\\\\\\\end{t}\\\\n")).toBe("A.\n\\begin{t}\n1 & 2 \\\\\n\\end{t}\n");
    expect(edit("Zeile\nzwei")).toBe("Zeile\nzwei");
  });

  it("writes characters LaTeX knows and keeps a percent sign from becoming a comment", () => {
    expect(cleanLatex("KI\u2011Werkzeuge 5\u202fkg")).toBe("KI-Werkzeuge 5\\,kg");
    expect(cleanEdit("um 18 % schneller, 12\\,% und 3\\%", "18\\,\\%")).toBe("um 18 \\% schneller, 12\\,\\% und 3\\%");
    expect(cleanEdit("5 % Notiz", "5 % Notiz")).toBe("5 % Notiz");
  });

  it("strips the fence and the document frame from generated code", () => {
    expect(
      cleanLatex(
        "Hier:\n```latex\n\\documentclass{article}\n\\usetikzlibrary{arrows}\n\\begin{document}\nA\n\\end{document}\n```\nFertig",
      ),
    ).toBe("\\usetikzlibrary{arrows}\nA");
  });

  it("adds only the packages the project lacks", () => {
    const files = {
      "main.tex":
        "\\documentclass{article}\n\\usepackage{amsmath,graphicx}\n\\begin{document}\nA\n\\end{document}",
    };
    const pre = preparePreamble(
      files,
      "\\usetikzlibrary{positioning}\n\\begin{tikzpicture}\\node{$\\frac12$};\\end{tikzpicture}",
    );
    expect(pre.snippet.startsWith("\\begin{tikzpicture}")).toBe(true);
    expect(pre.insert).toBe("\\usepackage{tikz}\n\\usetikzlibrary{positioning}\n");
    expect(files["main.tex"].slice(pre.at).startsWith("\\begin{document}")).toBe(true);
    expect(preparePreamble(files, "$\\frac12$").insert).toBe("");
  });
});

describe("language of an edited passage", () => {
  it("is named to the model, and left open when the text does not show it", () => {
    expect(keepLanguage("The results are clear and easy to read.")).toContain("in English");
    expect(keepLanguage("Die Ergebnisse sind klar und gut lesbar.")).toContain("auf Deutsch");
    expect(keepLanguage("Deep Learning")).toContain("in genau der Sprache");
  });

  it("changes only in the actions that translate", () => {
    const translating = INLINE_ACTIONS.filter((action) => action.translates);
    expect(translating.map((action) => action.id)).toEqual(["de-en", "en-de"]);
  });
});
