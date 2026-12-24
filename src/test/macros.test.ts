import { describe, expect, it } from "vitest";
import { compileProject } from "../services/compiler";
import { expandMacros } from "../services/macros";

const expand = (source: string) => expandMacros(source).text.trim();
const wrap = (preamble: string, body: string) =>
  `\\documentclass{article}\n${preamble}\n\\begin{document}\n${body}\n\\end{document}`;

describe("the document's own commands", () => {
  it("fills arguments, defaults and nested commands", () => {
    expect(expand("\\newcommand{\\RR}{\\mathbb{R}}$x\\in\\RR$")).toBe("$x\\in\\mathbb{R}$");
    expect(expand("\\newcommand\\norm[2][2]{\\|#2\\|_{#1}}\\norm{x} \\norm[1]{y}")).toBe("\\|x\\|_{2} \\|y\\|_{1}");
    expect(expand("\\def\\a#1{<#1>}\\def\\b{\\a{q}}\\b")).toBe("<q>");
    expect(expand("\\DeclareMathOperator*{\\argmin}{arg\\,min}\\argmin_x")).toBe("\\operatorname*{arg\\,min}_x");
    expect(expand("\\NewDocumentCommand{\\p}{O{1} m}{#1:#2}\\p{a}\\p[3]{b}")).toBe("1:a3:b");
  });

  it("treats blanks and names like TeX", () => {
    expect(expand("\\newcommand{\\eps}{\\varepsilon}\\eps x")).toBe("\\varepsilon x");
    expect(expand("\\newcommand{\\eg}{e.g.\\xspace}\\eg this, \\eg, that")).toBe("e.g. this, e.g., that");
    expect(expand("\\newcommand{\\n}{\\mathbb{N}}x^\\n")).toBe("x^{\\mathbb{N}}");
    expect(expand("\\newcommand{\\x}{y}\\x\n\nneu")).toBe("y\n\nneu");
  });

  it("leaves code, structure and endless definitions alone", () => {
    expect(expand("\\newcommand{\\x}{y}\\verb|\\x| \\begin{verbatim}\\x\\end{verbatim} \\x")).toBe(
      "\\verb|\\x| \\begin{verbatim}\\x\\end{verbatim} y",
    );
    expect(expand("\\renewcommand{\\section}[1]{#1}\\section{A}")).toBe("\\section{A}");
    expect(expand("\\let\\oldvec\\vec\\renewcommand{\\vec}[1]{\\oldvec{#1}}\\vec{x}")).toContain("vec{x}");
    const doubling = Array.from({ length: 39 }, (_, i) => `\\def\\${"a".repeat(i + 1)}{\\${"a".repeat(i + 2)}\\${"a".repeat(i + 2)}}`).join("");
    expect(expand(`${doubling}\\a`).length).toBeLessThan(6_000_000);
  });

  it("draws them in text and formulas and keeps the line numbers", () => {
    const doc = compileProject({
      "main.tex": wrap(
        "\\usepackage{eigene}\n\\newcommand{\\vektor}[1]{\n  \\mathbf{#1}\n}\n\\newcommand{\\wichtig}[1]{\\textbf{#1}}\n\\newcommand{\\K}{\\ensuremath{\\mathbb{K}}}",
        "Das ist \\wichtig{sehr} schön: $\\vektor{v}$ über \\K.\n\nZweiter \\firma{} Absatz.",
      ),
      "eigene.sty": "\\newcommand{\\firma}{ACME}",
    });
    expect(doc.body).toContain("<strong>sehr</strong>");
    expect(doc.body).toContain("ACME");
    expect(doc.body).not.toContain("katex-error");
    expect(doc.body).not.toContain("ensuremath");
    expect(doc.body).toMatch(/data-line="11">Zweiter/);
  });

  it("knows the document's own environments and theorems", () => {
    const doc = compileProject({
      "main.tex": wrap(
        "\\newtheorem{satz}{Satz}\n\\newenvironment{kasten}[1]{\\begin{quote}\\textbf{#1} }{\\end{quote}}",
        "\\begin{satz}\\label{s}Alles gut.\\end{satz}\n\\begin{kasten}{Merke}Text\\end{kasten}\nSiehe \\ref{s}.",
      ),
    });
    expect(doc.body).toContain('<span class="paper-theorem-head">Satz 1.</span>');
    expect(doc.body).toContain("paper-quote");
    expect(doc.body).toContain("<strong>Merke</strong>");
    expect(doc.body).toMatch(/data-target="thm-satz-1">1</);
    expect(doc.diagnostics).toEqual([]);
  });
});
