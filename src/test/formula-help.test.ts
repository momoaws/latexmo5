import katex from "katex";
import { afterEach, describe, expect, it } from "vitest";
import { readSettings } from "../components/studio/editor-settings";
import { setLanguage, t } from "../lib/i18n";
import { en } from "../lib/i18n-en";
import { findFormulas, gapIn, problemIn, readMathError, usedSymbols } from "../services/formula-help";
import { FORMULAS } from "../services/formula-list";

const said = (code: string) => problemIn(code)?.text ?? null;

afterEach(() => setLanguage("de"));

describe("equation helper", () => {
  it("says what a formula lacks", () => {
    expect(said("a = \\frac{1}{2}")).toBeNull();
    expect(said("\\{ x \\}")).toBeNull();
    expect(said("{}^{14}C")).toBeNull();
    expect(said("  \n ")).toMatch(/noch leer/);
    expect(said("\\sqrt{a")).toMatch(/fehlt eine schließende/);
    expect(problemIn("\\sqrt{\\frac{a")?.values).toEqual([2]);
    expect(said("a}")).toMatch(/zu viel/);
    expect(said("\\begin{pmatrix} a")).toMatch(/fehlt das Ende/);
    expect(said("a \\end{pmatrix}")).toMatch(/fehlt der Anfang/);
    expect(said("\\left( a")).toMatch(/\\right/);
    expect(said("a \\right)")).toMatch(/\\left/);
    expect(said("\\leftarrow a")).toBeNull();
    // What stands in a comment is no part of the formula, but \% is no comment.
    expect(said("a % {\n + b")).toBeNull();
    expect(said("5\\% {")).toMatch(/fehlt eine/);
  });

  it("finds the next gap and starts again at the first", () => {
    const code = "\\frac{}{} + x^{}";
    expect(gapIn(code)).toBe(6);
    expect(gapIn(code, 7)).toBe(8);
    expect(gapIn(code, 9)).toBe(15);
    expect(gapIn(code, 16)).toBe(6);
    expect(gapIn("{} + a")).toBeNull();
  });

  it("explains KaTeX's errors", () => {
    const error = (code: string) => {
      try {
        katex.renderToString(code);
      } catch (found) {
        return readMathError((found as Error).message);
      }
      return null;
    };
    expect(error("\\alhpa")?.values).toEqual(["\\alhpa"]);
    expect(error("x^2^3")?.text).toMatch(/Hochstellungen/);
    expect(error("x_2_3")?.text).toMatch(/Tiefstellungen/);
    expect(error("x^")?.text).toMatch(/fehlt noch etwas/);
  });

  it("offers the symbols of the document as they are written there", () => {
    const text =
      "$n$ und \\(\\bar{x}\\) sowie 5\\$ \\begin{equation}\\label{eq:qq} s = \\sqrt{\\frac{1}{n-1} \\sum_{i=1}^{n} (x_{i} - \\bar{x})^2} \\text{wenn} \\end{equation} $\\sigma_{\\bar{x}} \\in \\R$ % $z$";
    const used = usedSymbols([text], ["R"]);
    expect(used.slice(0, 1)).toEqual(["n"]);
    expect(used).toEqual(expect.arrayContaining(["\\bar{x}", "s", "x_i", "\\sigma_{\\bar{x}}", "\\R"]));
    for (const none of ["z", "q", "w", "\\sum", "\\in", "\\sqrt"]) expect(used).not.toContain(none);
    expect(usedSymbols(["$x_{\\mu \\nu}$"])[0]).toBe("x_{\\mu \\nu}");
    expect(usedSymbols(["Kein Mathe"])).toEqual([]);
  });

  it("finds formulas by their name in both languages", () => {
    expect(findFormulas("mittelwert", t)[0]?.label).toBe("Mittelwert");
    expect(findFormulas("schrodinger", t)[0]?.label).toBe("Schrödingergleichung");
    setLanguage("en");
    expect(findFormulas("mean", t)[0]?.label).toBe("Mittelwert");
    expect(findFormulas("bayes", t)).toHaveLength(1);
    expect(findFormulas("  ", t)).toEqual([]);
    expect(findFormulas("xyzzy", t)).toEqual([]);
  });

  it("has only formulas that can be drawn and have an English name", () => {
    for (const { label, latex } of FORMULAS) {
      expect(() => katex.renderToString(latex), label).not.toThrow();
      expect(problemIn(latex), label).toBeNull();
      expect(label in en, label).toBe(true);
    }
  });

  it("translates every remark", () => {
    const remarks = ["", "{", "{{", "}", "\\begin{a}", "\\end{a}", "\\left(", "\\right)", "x^{}"].map(said);
    const errors = ["Undefined control sequence: \\a", "Double superscript", "Double subscript", "Expected group", "x"].map((text) => readMathError(text).text);
    for (const text of [...remarks, ...errors]) expect((text ?? "") in en, text ?? "none").toBe(true);
  });

  it("asks nobody twice: without the preview the helper waits for its button", () => {
    expect(readSettings(null).formulaHelp).toBe("auto");
    expect(readSettings('{"mathPreview":false}').formulaHelp).toBe("ask");
    expect(readSettings('{"mathPreview":false,"formulaHelp":"auto"}').formulaHelp).toBe("auto");
    expect(readSettings('{"formulaHelp":"off"}').formulaHelp).toBe("off");
    expect(readSettings('{"formulaHelp":1}').formulaHelp).toBe("auto");
  });
});
