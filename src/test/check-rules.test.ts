import { describe, expect, it } from "vitest";
import { en } from "../lib/i18n-en";
import {
  CHECK_RULES,
  RULE_GROUPS,
  ignoreInLine,
  lineRules,
  packageRule,
  rulesOff,
  setRulesOff,
} from "../services/check-rules";
import { lintLatex } from "../services/latex-lint";
import { WORDS_FILE, addProjectWords, projectWords, removeProjectWord } from "../services/project-words";
import { buildPdfRequest } from "../services/pdf";
import { buildSubmission } from "../services/submission";

const doc = (body: string, preamble = "\\usepackage[ngerman]{babel}") =>
  `\\documentclass{article}\n${preamble}\n\\begin{document}\n${body}\n\\end{document}\n`;
const rules = (body: string, head = "", preamble?: string) =>
  lintLatex("main.tex", { "main.tex": head + doc(body, preamble) }).map((issue) => issue.rule);
const fixed = (body: string, preamble?: string) => {
  let text = doc(body, preamble);
  for (const issue of lintLatex("main.tex", { "main.tex": text }).reverse())
    if (issue.fix) text = text.slice(0, issue.from) + issue.fix.insert + text.slice(issue.to);
  return text.slice(text.indexOf("\\begin{document}\n") + 17, text.indexOf("\n\\end{document}"));
};

describe("rules of the check while typing", () => {
  it("has an English name for every rule and knows each one only once", () => {
    const labels = [...CHECK_RULES.map((rule) => rule.label), ...Object.values(RULE_GROUPS)];
    expect(labels.filter((label) => !(label in en))).toEqual([]);
    expect(new Set(CHECK_RULES.map((rule) => rule.id)).size).toBe(CHECK_RULES.length);
  });

  it("keeps the choice of the project as a comment in the main file", () => {
    const main = doc("Text");
    const off = setRulesOff(main, ["dots", "dash"]);
    expect(off).toBe(`% !TEX checks-off = dash, dots\n${main}`);
    expect([...rulesOff(off)]).toEqual(["dash", "dots"]);
    expect(setRulesOff(off, ["dots"])).toBe(`% !TEX checks-off = dots\n${main}`);
    expect(setRulesOff(off, [])).toBe(main);
    expect(setRulesOff(main, [])).toBe(main);
  });

  it("follows the main file in every other file too", () => {
    const files = { "main.tex": doc("\\input{teil}"), "teil.tex": "Und so weiter ... hier." };
    expect(lintLatex("teil.tex", files).map((issue) => issue.rule)).toEqual(["dots"]);
    files["main.tex"] = setRulesOff(files["main.tex"], ["dots"]);
    expect(lintLatex("teil.tex", files)).toEqual([]);
  });

  it("is quiet in one line, on request only about one rule", () => {
    const line = "Ein  Wort und so weiter ... da";
    expect(rules(line)).toEqual(["spaces", "dots"]);
    expect(rules(`${line} % check-off: dots`)).toEqual(["spaces"]);
    expect(rules(`${line} % check-off: dots, spaces`)).toEqual([]);
    expect(rules(`${line} % check-off`)).toEqual([]);
    expect(rules(`% check-off: dots\n${line}\n${line}`)).toEqual(["spaces", "spaces", "dots"]);
    expect(rules(`${line} % chktex 11`)).toEqual(["spaces"]);
    expect(rules(`${line} % chktex-file 39\n\n${line}`)).toEqual(["dots", "dots"]);
    expect(rules(`${line} 5\\% check-off`)).toEqual(["spaces", "dots"]);
  });

  it("writes such a comment itself", () => {
    const put = (line: string, rule: string) => {
      const { at, insert } = ignoreInLine(line, rule);
      return line.slice(0, at) + insert + line.slice(at);
    };
    const once = put("Text ... da", "dots");
    expect(once).toBe("Text ... da % check-off: dots");
    expect(put(once, "spaces")).toBe("Text ... da % check-off: dots, spaces");
    expect(put("Text % Notiz", "dots")).toBe("Text % Notiz check-off: dots");
    for (const line of [put(once, "spaces"), put("Text % Notiz", "dots")])
      expect(lineRules(line)("dots", 0, 3), line).toBe(true);
  });

  it("sorts the remarks of the language package", () => {
    expect(packageRule("Unclosed \\textbf — '{' opened here is never closed")).toBe("brace");
    expect(packageRule("Missing \\end{figure}")).toBe("environment");
    expect(packageRule("The align environment requires \\usepackage{amsmath}")).toBe("package");
    expect(packageRule("$$...$$ is obsolete in LaTeX; use \\[...\\]")).toBe("obsolete");
    expect(packageRule("\\alpha can only be used in math mode")).toBe("math-mode");
  });
});

describe("new remarks on characters", () => {
  it("corrects dashes, spaces, commands and abbreviations", () => {
    expect(fixed("Das Haus - es war alt - steht auf den Seiten 12-15 noch .")).toBe(
      "Das Haus -- es war alt -- steht auf den Seiten 12--15 noch.",
    );
    expect(fixed("Ein Wort \\footnote{Dazu mehr.} und \\LaTeX ist gut, z.B. hier, d. h. dort")).toBe(
      "Ein Wort\\footnote{Dazu mehr.} und \\LaTeX{} ist gut, z.\\,B. hier, d.\\,h. dort",
    );
    expect(fixed("Es gilt $sin(x) + log_2 n$ und $3 x 4$.")).toBe("Es gilt $\\sin(x) + \\log_2 n$ und $3 \\times 4$.");
  });

  it("leaves dates, numbers, names, tables and correct formulas alone", () => {
    for (const body of [
      "Am 2026-12-24, Telefon 030-1234, ISBN 978-3-16-148410-0, COVID-19 und 3-2",
      "$\\sin x + \\max_{i} a$ und $x_{min}$ und $\\mathrm{sin}$ und $2x$ und $cost$",
      "\\begin{tabular}{ll}\na - b & c , d \\\\\n\\end{tabular}",
      "Die Datei \\verb|a.tex| ist da, \\LaTeX{} und \\LaTeX, auch \\TeX.",
      "% z.B. ein Kommentar - mit Strich\nText",
    ])
      expect(rules(body), body).toEqual([]);
    expect(rules("Qui ? Moi !", "", "\\usepackage[french]{babel}")).toEqual([]);
  });
});

describe("dictionary of the project", () => {
  it("adds words in order and leaves notes where they are", () => {
    const files = { [WORDS_FILE]: "# Namen\nMüller\nZeta # griechisch\n" };
    expect(projectWords(files)).toEqual(["Müller", "Zeta"]);
    const next = addProjectWords(files, ["Nginx", "Müller", "Äther"]);
    expect(next[WORDS_FILE]).toBe("# Namen\nÄther\nMüller\nNginx\nZeta # griechisch\n");
    expect(removeProjectWord(next, "Zeta")[WORDS_FILE]).toBe("# Namen\nÄther\nMüller\nNginx\n");
    expect(addProjectWords(files, ["Zeta"])).toBe(files);
    expect(addProjectWords({}, ["Wort"])).toEqual({ [WORDS_FILE]: "Wort\n" });
  });

  it("goes neither to the LaTeX service nor into what is handed in", () => {
    const files = { "main.tex": doc("\\input{\\jobname x}"), [WORDS_FILE]: "Wort\n" };
    expect(JSON.stringify(buildPdfRequest(files))).not.toContain(WORDS_FILE);
    expect(Object.keys(buildSubmission(files, "abgabe").files)).not.toContain(WORDS_FILE);
  });
});
