import { describe, expect, it } from "vitest";
import { en } from "../lib/i18n-en";
import { systemPrompt } from "../services/gemini";
import {
  BRIEF_ROOM,
  KINDS,
  briefFor,
  inlineTask,
  kindOf,
  withBrief,
} from "../services/prompt-brief";

const files = {
  "main.tex": `\\documentclass{article}
\\usepackage[ngerman]{babel}
\\begin{document}
\\section{Einleitung}
Lernen braucht Zeit.
Das zeigt die Praxis.

\\section{Methode}
Wir messen zweimal.
\\end{document}`,
};

describe("prompt brief", () => {
  it.each([
    ["mach eine section mit titel 1", "write"],
    ["schreib mir ein abstract", "write"],
    ["Write a conclusion", "write"],
    ["kürze das", "shorten"],
    ["Kannst du den Absatz kürzen?", "shorten"],
    ["Wie kürze ich einen Absatz?", "explain"],
    ["Korrigiere bitte Rechtschreibung und Grammatik in der Einleitung", "proofread"],
    ["prüfe die Rechtschreibung", "proofread"],
    ["korrigiere meinen Text", "proofread"],
    ["fix typos please", "proofread"],
    ["Korrigiere Grammatik und verbessere den Stil", "revise"],
    ["korrigiere die Tabelle", "visual"],
    ["besser machen", "revise"],
    ["mach das besser", "revise"],
    ["Formuliere das um", "revise"],
    ["make this better", "revise"],
    ["Prüfe meine Argumentation in der Einleitung.", "review"],
    ["Was fehlt in meiner Einleitung?", "review"],
    ["Was bedeutet Signifikanz?", "explain"],
    ["what is a p value", "explain"],
    ["Prüfe alle Zitationen im Kontext und benenne fehlende Quellen.", "sources"],
    ["tabelle mit 3 spalten", "visual"],
    ["warum geht das nicht", "fix"],
    ["übersetze ins englische", "translate"],
    ["ja mach das", "continue"],
    ["weiter", "continue"],
    ["ja bitte", "continue"],
    ["Hallo", "open"],
  ])("understands “%s” as %s", (text, id) => {
    expect(kindOf(text).id).toBe(id);
  });

  it("looks for the wish around a pasted passage, not inside it", () => {
    const passage = "Die Tabelle zeigt einen error in der Quelle. ".repeat(20);
    expect(kindOf(`Bitte prüfe diese Auswahl:\n${passage}`).id).toBe("review");
    expect(kindOf(`${passage}\nkürze das`).id).not.toBe("review");
  });

  it("names the passage at the cursor and the language of the document", () => {
    const brief = briefFor({ text: "mach das besser", files, active: "main.tex", line: 6 });
    expect(brief.place).toBe("Einleitung");
    expect(brief.lines.join("\n")).toContain(
      "Zeile 6, Abschnitt „Einleitung“, Absatz ab „Lernen braucht Zeit.",
    );
    expect(brief.lines.join("\n")).toContain("bleibt in der Sprache");
    expect(brief.lines.join("\n")).not.toContain("auf Deutsch");
    const written = briefFor({ text: "schreib ein Fazit", files, active: "main.tex", line: 6 });
    expect(written.lines.join("\n")).toContain("auf Deutsch");
    const without = briefFor({ text: "mach das besser", files, active: "main.tex" });
    expect(without.lines.join("\n")).not.toContain("Lernen");
    expect(
      briefFor({ text: "Prüfe diese Auswahl:\nText", files, active: "main.tex", line: 6 }).place,
    ).toBe("");
  });

  it("repeats a wanted length", () => {
    const lines = (text: string) => briefFor({ text, files, active: "main.tex" }).lines.join("\n");
    expect(lines("Fasse das in drei Sätzen zusammen")).toContain("Länge ein: drei Sätzen.");
    expect(lines("Schreib 200-300 Wörter dazu")).toContain("200-300 Wörter");
    expect(lines("Schreib etwas zu Zeile 12")).not.toContain("Länge ein");
  });

  it("keeps the visitor's words first and stays within its room", () => {
    const long = { "main.tex": `\\section{${"T".repeat(300)}}\n${"x".repeat(900)}` };
    for (const text of [
      "hm",
      "kürze auf 200 Wörter",
      "tabelle auf 200 Wörter",
      "prüfe",
      "quelle",
    ]) {
      const sent = withBrief(text, briefFor({ text, files: long, active: "main.tex", line: 2 }));
      expect(sent.startsWith(`${text}\n\n<auftrag>`)).toBe(true);
      expect(sent.length - text.length).toBeLessThanOrEqual(BRIEF_ROOM);
    }
  });

  it("adds only what fits a passage that is replaced directly", () => {
    expect(inlineTask("kürze", files)).toContain("Kernaussage");
    expect(inlineTask("prüfe das", files)).toBe(
      "prüfe das\nText für das Dokument auf Deutsch, sofern nicht anders verlangt.",
    );
  });

  it("keeps the language of the marked passage, not that of the document", () => {
    const english = "The results are clear and they support the hypothesis.";
    const task = inlineTask("akademischer", files, english);
    expect(task).toContain("write the result in English");
    expect(task).not.toContain("auf Deutsch");
    expect(inlineTask("übersetze ins Deutsche", files, english)).not.toContain("in English");
  });

  it("has an English label for every kind", () => {
    expect(KINDS.filter((kind) => !(kind.label in en)).map((kind) => kind.label)).toEqual([]);
  });

  it("starts every system prompt with the same rules, whatever the question brings along", () => {
    const a = systemPrompt("Co-Autor", {}, "erstes Kapitel");
    const b = systemPrompt("LaTeX / TikZ", {}, "zweites Kapitel");
    const shared = a.slice(0, a.indexOf("# Modus"));
    expect(shared.length).toBeGreaterThan(2_000);
    expect(b.startsWith(shared)).toBe(true);
    expect(shared).toContain("diff-json");
    expect(shared).toContain("\\cite{}");
  });
});
