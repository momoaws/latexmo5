import { describe, expect, it, vi } from "vitest";
import {
  MAX_REPAIRS,
  checkPdf,
  checkSummary,
  improved,
  objection,
  repairable,
  type RunResult,
} from "../services/pdf-check";
import type { LatexProblem } from "../services/latex-log";

type Files = Record<string, string>;
const problem = (raw: string, line = 1): LatexProblem => ({
  severity: "error",
  message: raw,
  raw,
  file: "main.tex",
  line,
  quote: "",
});
const result = (...raws: string[]): RunResult => ({
  failed: false,
  message: "",
  log: "log",
  problems: raws.map((raw) => problem(raw)),
});
const edit = (original: string, replacement: string, file = "main.tex") =>
  `\`\`\`diff-json\n${JSON.stringify({ file, title: "t", original, replacement, reason: "r" })}\n\`\`\``;

/** A stand-in for LaTeX: every "\\badN" in the main file is one error. */
const typeset = async (files: Files) =>
  result(...[...(files["main.tex"] ?? "").matchAll(/\\bad\d/g)].map((m) => `Undefined ${m[0]}`));

const check = (
  files: Files,
  answers: Array<string | Error>,
  options: { typeset?: (files: Files) => Promise<RunResult>; signal?: AbortSignal } = {},
) => {
  const prompts: string[] = [];
  const ask = vi.fn(async (prompt: string) => {
    prompts.push(prompt);
    const answer = answers[prompts.length - 1] ?? "Keine Idee.";
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return checkPdf({
    files,
    typeset: options.typeset ?? typeset,
    ask,
    signal: options.signal ?? new AbortController().signal,
  }).then((value) => ({ ...value, prompts }));
};

describe("KI korrigiert bis zum fertigen PDF", () => {
  it("asks no AI when LaTeX has nothing to complain about", async () => {
    const files = { "main.tex": "gut" };
    const done = await check(files, []);
    expect(done).toMatchObject({ outcome: "clean", requests: 0 });
    expect(done.files).toBe(files);
  });

  it("repairs round after round until no error is left", async () => {
    const done = await check({ "main.tex": "\\bad1 Text \\bad2" }, [
      edit("\\bad1", "\\good"),
      edit("\\bad2", "\\good"),
    ]);
    expect(done).toMatchObject({ outcome: "clean", requests: 2 });
    expect(done.files["main.tex"]).toBe("\\good Text \\good");
    expect(done.steps).toEqual([
      { kind: "run", errors: 2 },
      { kind: "repair", errors: 1 },
      { kind: "repair", errors: 0 },
    ]);
  });

  it("drops a repair that did not help, says so to the AI and gives up after two", async () => {
    const files = { "main.tex": "\\bad1 Text" };
    const done = await check(files, [edit("\\bad1", "\\bad2 \\bad1"), edit("Text", "Texte")]);
    expect(done).toMatchObject({ outcome: "stuck", requests: 2 });
    expect(done.files).toBe(files);
    expect(done.prompts[1]).toContain("wurde verworfen");
  });

  it("never sends more than the promised number of requests", async () => {
    const text = [1, 2, 3, 4, 5, 6].map((n) => `\\bad${n}`).join(" ");
    const done = await check(
      { "main.tex": text },
      [1, 2, 3, 4, 5, 6].map((n) => edit(`\\bad${n}`, "\\good")),
    );
    expect(done).toMatchObject({ outcome: "limit", requests: MAX_REPAIRS });
    expect(done.prompts).toHaveLength(MAX_REPAIRS);
    expect(done.files["main.tex"]).toContain("\\good \\good \\good \\good \\bad5");
  });

  it("keeps what already helped when the AI or the visitor stops", async () => {
    const files = { "main.tex": "\\bad1 \\bad2" };
    const failed = await check(files, [edit("\\bad1", "ok"), new Error("Kontingent")]);
    expect(failed).toMatchObject({ outcome: "ai", note: "Kontingent" });
    expect(failed.files["main.tex"]).toBe("ok \\bad2");

    const controller = new AbortController();
    let runs = 0;
    const stopped = await check(files, [edit("\\bad1", "ok")], {
      signal: controller.signal,
      typeset: async (now) => {
        if (++runs === 2) controller.abort();
        return typeset(now);
      },
    });
    expect(stopped).toMatchObject({ outcome: "stopped" });
    expect(stopped.files).toBe(files);
  });

  it("does not claim success without a run or without a log", async () => {
    const down = { failed: true, message: "nicht erreichbar", log: "", problems: [] };
    const offline = await check({ "main.tex": "x" }, [], { typeset: async () => down });
    expect(offline).toMatchObject({ outcome: "service", requests: 0, note: "nicht erreichbar" });
    const silent = await check({ "main.tex": "x" }, [], {
      typeset: async () => ({ ...result(), log: "" }),
    });
    expect(silent.outcome).toBe("unchecked");
  });

  it("leaves a missing figure to the author without spending a request", async () => {
    const missing = problem("LaTeX Error: File `messung.png' not found.");
    const done = await check({ "main.tex": "x" }, [], {
      typeset: async () => ({ ...result(), problems: [missing] }),
    });
    expect(done).toMatchObject({ outcome: "author", requests: 0 });
    // Only the path is wrong, or a package is missing: that the AI can repair.
    expect(repairable(missing, { "bilder/Messung.png": "" })).toBe(true);
    expect(repairable(problem("LaTeX Error: File `foo.sty' not found."), {})).toBe(true);
  });

  it("refuses repairs that delete content or invent sources", async () => {
    const words =
      "Die Messung zeigt einen klaren Anstieg der Temperatur über alle zwölf Monate im Jahr 2024 hinweg";
    const before = {
      "main.tex": `\\bad1 ${words} \\cite{a}\n\\includegraphics{b}`,
      "refs.bib": "@book{a, title={A}}",
    };
    const main = before["main.tex"];
    const to = (text: string) => ({ ...before, "main.tex": text });
    expect(objection(before, to(main.replace("\\bad1", "\\good")))).toBe("");
    expect(objection(before, to(main.replace(words, "")))).toContain("Inhalt");
    expect(objection(before, to(`% ${main}`))).not.toBe("");
    expect(objection(before, to(main.replace("\\cite{a}", "")))).toContain("Beleg");
    expect(objection(before, to(main.replace("\\includegraphics{b}", "")))).toContain("Abbildung");
    expect(objection(before, to(`${main} \\cite{neu}`))).toContain("Quelle");
    expect(objection(before, { ...before, "neu.tex": "x" })).toContain("Datei");

    const done = await check(before, [edit(words, ""), edit("\\bad1", "\\good")]);
    expect(done).toMatchObject({ outcome: "clean", requests: 2 });
    expect(done.files["main.tex"]).toContain(words);
  });

  it("knows progress from a step back", () => {
    const none = { ...result("a"), failed: true };
    expect(improved(none, result("b", "c"))).toBe(true);
    expect(improved(result("a"), none)).toBe(false);
    expect(improved(result("a", "b"), result("a"))).toBe(true);
    expect(improved(result("a"), result("a"))).toBe(false);
    expect(improved(result("a", "b"), result("a", "c", "d"))).toBe(false);
    // The first error had hidden the others.
    expect(improved(result("a"), result("b", "c"))).toBe(true);
  });

  it("says plainly what is left to do", async () => {
    const done = await check({ "main.tex": "\\bad1 Text" }, []);
    const summary = checkSummary(done, 0, false);
    expect(summary).toContain("Es bleibt 1 Fehler.");
    expect(summary).not.toContain("ohne Fehler");
    // Repairs that still wait are not in the document yet, so its PDF is not right yet either.
    const fixed = await check({ "main.tex": "\\bad1" }, [edit("\\bad1", "gut")]);
    expect(checkSummary(fixed, 1, false)).toMatch(/^Mit den Korrekturen .* 1 Korrektur wartet/);
    expect(checkSummary(fixed, 1, true)).toMatch(/jetzt ohne Fehler\. 1 Korrektur ist eingesetzt/);
  });
});
