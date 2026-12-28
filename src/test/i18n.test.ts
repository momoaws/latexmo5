import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { afterEach, describe, expect, it } from "vitest";
import { language, setLanguage, t } from "../lib/i18n";
import { en } from "../lib/i18n-en";
import { PROVIDERS } from "../services/ai";
import { compileProject } from "../services/compiler";
import { answerLanguage, systemPrompt } from "../services/gemini";
import { INLINE_ACTIONS, SKETCH_KINDS } from "../services/inline-actions";
import { IMAGE_TASKS } from "../services/chat-image";
import { OPERATOR } from "../services/operator";
import { PRIVACY_CHECKED, RECIPIENTS } from "../services/privacy";
import { KINDS, briefFor } from "../services/prompt-brief";
import { blankProject, exampleDiff, inInterfaceLanguage, isStarter, starterFiles, starterProject } from "../services/starter";
import { TEMPLATES } from "../services/templates";

const files = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === "test" ? [] : files(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });

const parsed = files("src").map((path) =>
  ts.createSourceFile(
    path,
    readFileSync(path, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  ),
);
const where = (node: ts.Node) => {
  const source = node.getSourceFile();
  return `${source.fileName}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
};
function visit(run: (node: ts.Node) => void) {
  const step = (node: ts.Node) => {
    run(node);
    ts.forEachChild(node, step);
  };
  parsed.forEach(step);
}
const placeholders = (text: string) => [...new Set(text.match(/\{\d\}/g))].sort().join();

afterEach(() => {
  setLanguage("de");
  localStorage.clear();
});

describe("English interface", () => {
  it('has an English text for every t("…")', () => {
    const missing: string[] = [];
    visit((node) => {
      if (!ts.isCallExpression(node) || node.expression.getText() !== "t") return;
      const [text] = node.arguments;
      if (text && ts.isStringLiteralLike(text) && text.text && !(text.text in en))
        missing.push(`${where(node)} ${text.text}`);
    });
    expect(missing).toEqual([]);
  });

  it("keeps every placeholder", () => {
    expect(
      Object.entries(en).filter(([de, text]) => placeholders(de) !== placeholders(text)),
    ).toEqual([]);
  });

  it("translates the texts kept in lists", () => {
    const shown = [
      ...TEMPLATES.flatMap((item) => [
        item.group,
        item.name,
        item.description,
        item.title,
        item.source?.label,
      ]),
      ...Object.values(PROVIDERS).flatMap((item) => [item.note, item.access]),
      ...RECIPIENTS.flatMap((item) => [
        item.name,
        item.when,
        item.what,
        item.place.label,
        item.note,
      ]),
      ...[...INLINE_ACTIONS, ...SKETCH_KINDS].map((item) => item.label),
      ...[...KINDS, ...Object.values(IMAGE_TASKS)].flatMap((item) => [item.label, item.task]),
      PRIVACY_CHECKED,
      OPERATOR.country,
    ].filter((text): text is string => Boolean(text));
    // Names such as "Groq" or "PubMed" stay as they are.
    expect(shown.filter((text) => !(text in en) && /[ äöüß]/.test(text))).toEqual([]);
  });

  it("translates the lists that components keep above their code", () => {
    const missing: string[] = [];
    visit((node) => {
      const { fileName } = node.getSourceFile();
      if (!/(ThemeMenu|AccountDialogs|ExportPanel|umzug|bib-quality)\.tsx?$/.test(fileName)) return;
      if (
        ts.isPropertyAssignment(node) &&
        /^(name|label|text)$/.test(node.name.getText()) &&
        ts.isStringLiteral(node.initializer) &&
        !/\bcontent:/.test(node.parent.getText()) &&
        !(node.initializer.text in en)
      )
        missing.push(`${where(node)} ${node.initializer.text}`);
    });
    // Citation styles are names and read the same everywhere.
    expect(
      missing.filter((text) => !/ (APA|IEEE|DIN ISO 690|Vancouver|Harvard)/.test(text)),
    ).toEqual([]);
  });

  it("finds no German text in the interface that skips t()", () => {
    const german = /[äöüßÄÖÜ„]|\b(der|die|das|den|ein|eine|nicht|kein|und|oder|mit|bitte)\b/i;
    const attributes = /^(title|aria-label|placeholder|alt|label)$/;
    const found: string[] = [];
    visit((node) => {
      // The start page keeps both languages in copy.ts.
      if (/landing/.test(node.getSourceFile().fileName)) return;
      if (ts.isJsxText(node) && german.test(node.text)) found.push(`${where(node)} ${node.text}`);
      if (
        ts.isJsxAttribute(node) &&
        attributes.test(node.name.getText()) &&
        node.initializer &&
        ts.isStringLiteral(node.initializer) &&
        german.test(node.initializer.text)
      )
        found.push(`${where(node)} ${node.initializer.text}`);
    });
    expect(found).toEqual([]);
  });

  it("switches, remembers the choice and fills in values", () => {
    expect(t("Zeile {0}", 12)).toBe("Zeile 12");
    setLanguage("en");
    expect(language()).toBe("en");
    expect(t("Zeile {0}", 12)).toBe("Line 12");
    expect(localStorage.getItem("latex-studio-language")).toBe("en");
    expect(document.documentElement.lang).toBe("en");
  });

  it("names figures in the language of the document, whatever the interface speaks", () => {
    const body = "\\begin{document}\\begin{figure}\\caption{A}\\end{figure}\\end{document}";
    const show = (text: string) => compileProject({ "main.tex": text }).body;
    setLanguage("en");
    expect(show(`\\documentclass{article}\\usepackage[ngerman]{babel}${body}`)).toContain(
      "Abbildung 1",
    );
    setLanguage("de");
    expect(show(`\\documentclass{article}${body}`)).toContain("Figure 1");
  });

  it("starts with an English example that is recognised as untouched", () => {
    setLanguage("en");
    const example = starterProject();
    expect(example["main.tex"]).toContain("\\section{Writing Text}");
    expect(isStarter(example)).toBe(true);
    expect(isStarter(starterFiles)).toBe(true);
    expect(isStarter({ ...example, "main.tex": "x" })).toBe(false);
    const diff = exampleDiff(example["main.tex"] ?? "");
    expect(example["main.tex"]?.split(diff?.original ?? "–")).toHaveLength(2);
    expect(compileProject(example).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("turns only an untouched example or frame into the other language", () => {
    const example = starterProject();
    const blank = blankProject();
    expect(inInterfaceLanguage(example)).toBeNull();
    setLanguage("en");
    expect(inInterfaceLanguage(example)).toEqual(starterProject());
    expect(inInterfaceLanguage(blank)).toEqual(blankProject());
    expect(inInterfaceLanguage({ ...blank, "main.tex": `${blank["main.tex"]}x` })).toBeNull();
  });
});

describe("language of the AI", () => {
  const german = { "main.tex": "\\usepackage[ngerman]{babel} Die Arbeit ist gut." };

  it("answers in the language of the interface, whatever the document speaks", () => {
    const count = (text: string, part: string) => text.split(part).length - 1;
    expect(count(systemPrompt("Co-Autor", german), answerLanguage())).toBe(2);
    expect(answerLanguage()).toContain("auf Deutsch");
    setLanguage("en");
    const prompt = systemPrompt("Co-Autor", german);
    expect(count(prompt, answerLanguage())).toBe(2);
    expect(prompt.endsWith(answerLanguage())).toBe(true);
    expect(answerLanguage()).toContain("in English");
    expect(prompt).toContain("Question 1?");
    expect(prompt).not.toContain("auf Deutsch");
  });

  it("shows and sends its hints in English, and keeps the document's language", () => {
    setLanguage("en");
    const hints = (files: Record<string, string>, text = "schreib ein Fazit") =>
      briefFor({ text, files, active: "main.tex", line: 1 }).lines.join("\n");
    expect(hints(german)).toContain("Text for the document in German");
    expect(hints(german, "kürze das")).toContain("Changed text stays in the language");
    expect(hints(german)).toContain("main.tex, line 1");
    expect(hints(german)).not.toMatch(/\b(?:der|die|und|nicht|Zeile)\b/);
    expect(hints({ "main.tex": "" })).toContain("Text for the document in English");
    setLanguage("de");
    expect(hints({ "main.tex": "" })).toContain("Text für das Dokument auf Deutsch");
  });
});
