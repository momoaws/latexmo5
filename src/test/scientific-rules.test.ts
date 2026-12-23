import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { compileProject, resolveInputs, parseOutline, checkLayout } from "../services/compiler";
import { starterFiles, introductionOriginal, introductionImproved } from "../services/starter";
import { missingCitations, scanCitations, toBibTex } from "../services/citations";
import { applyDiff, isApplied, parseAssistant, revertDiff, streamGemini } from "../services/gemini";
import { exportProject } from "../services/project";
const diff = {
  file: "main.tex",
  title: "Einleitung",
  original: introductionOriginal,
  replacement: introductionImproved,
  reason: "Präzisierung",
};
describe("Scientific document rules", () => {
  it("resolves the starter method chapter and renders equations", () => {
    const doc = compileProject(starterFiles);
    expect(doc.title).toContain("Produktivität von Studierenden");
    expect(doc.body).toContain("Mixed-Methods-Ansatz");
    expect(doc.body).toContain("katex");
    expect(doc.abstract).toContain("eigenständige");
  });
  it("stops recursive inputs", () => {
    expect(resolveInputs("\\input{a}", { "a.tex": "\\input{a}" })).toContain(
      "Zirkuläre Einbindung",
    );
  });
  it("finds the intentional missing citation but accepts Einstein", () => {
    const citations = scanCitations(starterFiles);
    expect(citations.find((c) => c.key === "einstein1905")?.missing).toBe(false);
    expect(citations.find((c) => c.key === "fake_hallucination2026")?.missing).toBe(true);
    expect(
      missingCitations(
        "\\cite{einstein1905,fake_hallucination2026}",
        starterFiles["references.bib"] ?? "",
      ),
    ).toEqual(["fake_hallucination2026"]);
  });
  it("checks citation keys with optional natbib arguments", () => {
    expect(
      missingCitations(
        "\\citep[see][p. 3]{einstein1905,unknown}",
        starterFiles["references.bib"] ?? "",
      ),
    ).toEqual(["unknown"]);
  });
  it("extracts file-aware outline line positions", () => {
    const outline = parseOutline(starterFiles);
    const item = outline.find((i) => i.title === "Studiendesign");
    expect(item).toMatchObject({ file: "chapters/methodik.tex", level: 2, line: 7 });
  });
  it("lists the headings of an included file where the document includes it", () => {
    expect(parseOutline(starterFiles).map((item) => item.title)).toEqual([
      "KI-gestütztes Schreiben und die Produktivität von Studierenden",
      "Einleitung",
      "Methodik",
      "Studiendesign",
      "Auswertung",
      "Ergebnisse und Diskussion",
      "Fazit",
    ]);
    const files = {
      "main.tex":
        "\\begin{document}\n\\section{A}\n% \\section{Alt}\n\\input{b}\n\\section{C}\n\\end{document}",
      "b.tex": "\\section{B}\n\\input{main}",
      "a-entwurf.tex": "\\section{Entwurf}",
    };
    expect(parseOutline(files).map(({ title, file, line }) => [title, file, line])).toEqual([
      ["A", "main.tex", 2],
      ["B", "b.tex", 1],
      ["C", "main.tex", 5],
      ["Entwurf", "a-entwurf.tex", 1],
    ]);
  });
  it("allows only exact, unambiguous proposed replacements", () => {
    const next = applyDiff(starterFiles, diff);
    expect(next["main.tex"]).toContain(introductionImproved);
    expect(next["references.bib"]).toBe(starterFiles["references.bib"]);
    expect(() => applyDiff(next, diff)).toThrow("Originalstelle");
    expect(() => applyDiff({ "main.tex": "same same" }, { ...diff, original: "same" })).toThrow(
      "nicht eindeutig",
    );
  });
  it("adds a requested section before the end of the document and takes it out again", () => {
    const files = { "main.tex": "\\begin{document}\nText\n\\end{document}\n" };
    const section = { ...diff, original: "", replacement: "\\section{1}" };
    expect(isApplied(files, section)).toBe(false);
    const next = applyDiff(files, section);
    expect(next["main.tex"]).toBe("\\begin{document}\nText\n\n\\section{1}\n\n\\end{document}\n");
    expect(isApplied(next, section)).toBe(true);
    expect(revertDiff(next, section)["main.tex"]).not.toContain("\\section{1}");
    expect(applyDiff(files, { ...section, file: "anhang.tex" })["anhang.tex"]).toBe("\\section{1}");
    expect(applyDiff(files, { ...diff, original: "\nText\n\n", replacement: "Neu" })["main.tex"]).toContain(
      "\\begin{document}\nNeu\n",
    );
  });
  it("keeps conversation natural and extracts separate structured suggestions and diffs", () => {
    const parsed = parseAssistant(
      `Eine klare Forschungsfrage hilft.\n\`\`\`diff-json\n${JSON.stringify(diff)}\n\`\`\`\n\`\`\`suggestions-json\n["Methodik prüfen", "Argumentation schärfen"]\n\`\`\``,
    );
    expect(parsed.text).toBe("Eine klare Forschungsfrage hilft.");
    expect(parsed.diffs).toEqual([diff]);
    expect(parsed.suggestions).toHaveLength(2);
    expect(parseAssistant('```diff-json\n{"file": "main.tex"}\n```').diffs).toEqual([]);
  });
  it("reads an edit a model wrote as plain JSON without the fence", () => {
    const parsed = parseAssistant(
      `Erledigt.\n${JSON.stringify({ ...diff, original: "", replacement: "\\section{1}\n\n" })}\n{ "suggestions": ["Inhalt ergänzen"] }`,
    );
    expect(parsed.text).toBe("Erledigt.");
    expect(parsed.diffs).toHaveLength(1);
    expect(parsed.diffs[0]?.replacement).toBe("\\section{1}\n\n");
    expect(parsed.suggestions).toEqual(["Inhalt ergänzen"]);
    expect(parseAssistant('Moment\n{"file": "main.tex", "repl').text).toBe("Moment");
  });
  it("detects unclosed environments for the layout check", () => {
    expect(checkLayout("\\begin{document}\n\\begin{equation}x=1\\end{document}")).not.toHaveLength(
      0,
    );
    expect(checkLayout("\\begin{equation}x=1\\end{equation}")).toEqual([]);
  });
  it("generates unique safe BibTeX keys for literature additions", () => {
    const item = {
      title: "A {test}",
      authors: "Anna Weber",
      year: "2026",
      journal: "Science",
      doi: "10.1/test",
    };
    const first = toBibTex(item, "");
    const second = toBibTex(item, first.entry);
    expect(first.key).toBe("weber2026");
    expect(second.key).toBe("weber2026_2");
    expect(first.entry).toContain("title = {A test}");
  });
  it("exports every source and review notes in a real ZIP", async () => {
    const blob = await exportProject(starterFiles, [{ role: "user", content: "Methodik prüfen" }]);
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    });
    const zip = await JSZip.loadAsync(bytes);
    expect(Object.keys(zip.files)).toContain("chapters/methodik.tex");
    expect(await zip.file("review_notes.md")?.async("string")).toContain("Methodik prüfen");
  });
  it("streams tokens across arbitrary SSE chunks without waiting for the whole answer", async () => {
    const original = globalThis.fetch;
    const seen: string[] = [];
    const payload = [
      'data: {"candidates":[{"content":{"parts":[{"text":"Hallo "}]}}]}\n\n',
      'data: {"candidates":[{"content":{"parts":[{"text":"Welt"}]}}]}\n\n',
    ];
    globalThis.fetch = async () =>
      new Response(
        new ReadableStream({
          start(c) {
            const encode = new TextEncoder();
            c.enqueue(encode.encode(payload[0]?.slice(0, 20)));
            c.enqueue(encode.encode(`${payload[0]?.slice(20)}${payload[1]}`));
            c.close();
          },
        }),
      );
    try {
      await streamGemini({
        apiKey: "test-only",
        model: "test-model",
        mode: "Co-Autor",
        messages: [{ role: "user", content: "Hi" }],
        files: {},
        image: null,
        signal: new AbortController().signal,
        onToken: (text) => seen.push(text),
      });
      expect(seen).toEqual(["Hallo ", "Hallo Welt"]);
    } finally {
      globalThis.fetch = original;
    }
  });
});
