import { describe, expect, it } from "vitest";
import {
  balanced, difference, drawable, fieldMacros, fromField, kindsFor, sameFormula, splitFormula, toField, withKind,
  type Formula, type FormulaKind,
} from "../services/latex-formula";
import { readMacros } from "../services/macros";

const split = (source: string): Formula => {
  const formula = splitFormula(source);
  if (!formula) throw new Error("no formula");
  expect(formula.open + formula.body + formula.close).toBe(source);
  return formula;
};
const ALIGN = "\\begin{align}\n  a &= b \\\\\n  c &= d\n\\end{align}";

describe("editing formulas drawn", () => {
  it("takes every kind of formula apart without losing a character", () => {
    expect(split("$a^2$")).toMatchObject({ body: "a^2", kind: "inline" });
    expect(split("\\[ x \\]")).toMatchObject({ body: "x", kind: "display" });
    expect(split("$$x$$")).toMatchObject({ body: "x", kind: "display" });
    expect(split("\\begin{equation}\n  \\label{eq:a}\n  x = 1 \\tag{A}\n\\end{equation}")).toMatchObject({
      body: "x = 1",
      kind: "numbered",
      label: "eq:a",
    });
    expect(split(ALIGN)).toMatchObject({ body: "a &= b \\\\\n  c &= d", inner: "aligned", kind: "numbered-lines" });
    expect(split("\\begin{eqnarray}a\\end{eqnarray}").kind).toBeNull();
    expect(splitFormula("\\begin{equation}x")).toBeNull();
  });

  it("leaves formulas to their code that a drawing would lose something of", () => {
    expect(drawable(split(ALIGN))).toBe(true);
    expect(drawable(split(ALIGN.replace(" \\\\", " \\label{a} \\\\")))).toBe(true);
    expect(drawable(split("\\begin{align}\n a \\\\ \\intertext{und} b\n\\end{align}"))).toBe(false);
    expect(drawable(split("\\[ x % Notiz\n \\]"))).toBe(false);
    expect(drawable(split("$5\\%$"))).toBe(true);
  });

  it("writes what LaTeX knows", () => {
    expect(fromField("f^{\\prime}(x)+g^{\\doubleprime}", null)).toBe("f'(x)+g''");
    expect(fromField("\\operatorname{\\mathrm{argmax}}_{x}\\placeholder{}\\,\\differentialD x", null)).toBe("\\operatorname{argmax}_{x}\\,\\mathrm{d} x");
    const field = "\\begin{aligned}a & =\\begin{pmatrix}1\\\\ 2\\end{pmatrix}\\\\ c & =d\\end{aligned}";
    expect(fromField(field, "aligned", "    ")).toBe("a & =\\begin{pmatrix}1\\\\ 2\\end{pmatrix} \\\\\n    c & =d");
    expect(toField(split(ALIGN))).toBe("\\begin{aligned}\n  a &= b \\\\\n  c &= d\n\\end{aligned}".replace("{aligned}\n  a", "{aligned}a").replace("d\n", "d"));
  });

  it("notices what the field would change, but not blanks and optional braces", () => {
    expect(sameFormula("\\sum_{i=1}^n x_i", "\\sum_{i=1}^{n}x_{i}")).toBe(true);
    expect(sameFormula("f'(x) \\leq 1", "f^{\\prime}(x)\\le1")).toBe(true);
    expect(sameFormula("x^*_{ij} \\\\ y", "x_{ij}^{*}\\\\y")).toBe(true);
    expect(sameFormula("x_{ij}", "x_i j")).toBe(false);
    expect(sameFormula("1{,}5", "1,5")).toBe(false);
    expect(sameFormula("a\\,b", "ab")).toBe(false);
    expect(sameFormula("\\foo{x}", "x")).toBe(false);
  });

  it("refuses half a formula", () => {
    expect([balanced("\\frac{a}{b}"), balanced("\\{"), balanced("a \\\\")]).toEqual([true, true, true]);
    expect([balanced("\\frac{a"), balanced("a}"), balanced("a\\"), balanced("\\begin{cases}a"), balanced("a\n\nb")]).toEqual(
      Array(5).fill(false),
    );
  });

  it("changes the kind and keeps label and lines", () => {
    const into = (source: string, kind: FormulaKind, before = false, after = false) => withKind(split(source), kind, "", before, after);
    expect(into("$a$", "display", true, true)).toBe("\n\\[\n  a\n\\]\n");
    expect(into("\\[\n  a\n  + b\n\\]", "inline")).toBe("$a + b$");
    const labelled = "\\begin{equation}\n  \\label{eq:a}\n  x\n\\end{equation}";
    expect(into(labelled, "numbered-lines")).toBe("\\begin{align}\n  \\label{eq:a}\n  x\n\\end{align}");
    expect(kindsFor(split(labelled))).toEqual(["numbered", "numbered-lines"]);
    expect(kindsFor(split(ALIGN))).toEqual(["lines", "numbered-lines"]);
    expect(kindsFor(split("$\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}$"))).toHaveLength(5);
  });

  it("changes as few characters as possible", () => {
    expect(difference("a + b", "a - b")).toEqual({ from: 2, to: 3, insert: "-" });
    expect(difference("aa", "aaa")).toEqual({ from: 2, to: 2, insert: "a" });
    expect(difference("x", "x")).toBeNull();
  });

  it("hands the document's own commands on", () => {
    const macros = fieldMacros(readMacros("\\newcommand{\\R}{\\mathbb{R}}\\newcommand{\\norm}[1]{\\|#1\\|}\\newcommand{\\opt}[2][x]{#1#2}"));
    expect(macros["R"]).toEqual({ def: "\\mathbb{R}", args: 0, expand: false });
    expect(macros["norm"]?.args).toBe(1);
    expect(macros["opt"]).toBeUndefined();
  });
});
