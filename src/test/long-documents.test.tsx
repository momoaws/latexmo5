import { act, render, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Html, PaperBody } from "@/components/studio/PaperHtml";
import { useSettled } from "@/hooks/use-settled";
import { compileProject } from "@/services/compiler";
import { TEMPLATES } from "@/services/templates";

const doc = (body: string) => ({
  "main.tex": `\\documentclass{report}\n\\usepackage{amsmath}\n\\begin{document}\n${body}\n\\end{document}`,
});
const paragraphs = Array.from({ length: 12 }, (_, i) =>
  i % 4 === 0
    ? `\\section{Teil ${i}}\\label{s${i}}`
    : i % 4 === 1
      ? `\\begin{equation}\n x_{${i}} = \\frac{a}{b}\n\\end{equation}`
      : `Absatz ${i} mit $y$ und Verweis \\ref{s0}.`,
);
const project = (list: string[]) => doc(["\\tableofcontents", ...list].join("\n\n"));
const whole = (html: string) => {
  const element = document.createElement("div");
  element.innerHTML = html;
  return element.innerHTML;
};

describe("Lange Dokumente", () => {
  it("gibt den Text in Stücken aus, die zusammen das Ganze ergeben", () => {
    for (const template of TEMPLATES) {
      const { body, blocks } = compileProject(template.files);
      expect(blocks.join("")).toBe(body);
      expect(body).not.toContain("\u0001");
    }
  });

  it("setzt Inhalts- und Literaturverzeichnis nur an die erste Stelle", () => {
    const files = {
      ...doc(
        "\\tableofcontents\n\n\\section{A}\n\nText \\cite{k}\n\n\\begin{center}\n\\tableofcontents\n\\end{center}\n\n\\bibliography{r}\n\n\\bibliography{r}\n\nEnde",
      ),
      "r.bib": "@article{k, author = {A, B}, title = {T}, year = {2020}}",
    };
    const { body } = compileProject(files);
    expect(body.match(/paper-toc/g)).toHaveLength(1);
    expect(body.match(/paper-bibliography/g)).toHaveLength(1);
    expect(body.indexOf("paper-bibliography")).toBeLessThan(body.indexOf("Ende"));
  });

  it("lässt beim Tippen alle anderen Absätze stehen", () => {
    const before = compileProject(project(paragraphs));
    const { container, rerender } = render(<PaperBody className="x" blocks={before.blocks} />);
    const old = [...container.firstElementChild!.children];
    // A new line in the third paragraph also moves the line numbers of everything after it.
    const after = compileProject(
      project(paragraphs.map((text, i) => (i === 3 ? `Neu\n${text}` : text))),
    );
    rerender(<PaperBody className="x" blocks={after.blocks} />);
    const now = [...container.firstElementChild!.children];
    expect(now.filter((element) => !old.includes(element))).toHaveLength(1);
    expect(container.firstElementChild!.innerHTML).toBe(whole(after.body));
  });

  it("zeigt nach beliebigen Änderungen dasselbe wie eine neu gebaute Vorschau", () => {
    let seed = 5;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    let list = [...paragraphs];
    const { container, rerender } = render(<PaperBody className="x" blocks={[]} />);
    for (let round = 0; round < 150; round++) {
      const at = random(list.length + 1);
      const kind = random(5);
      if (kind === 0) list.splice(at, 0, paragraphs[random(paragraphs.length)]!);
      else if (kind === 1) list.splice(at, 1 + random(3));
      else if (kind === 2) list.splice(at, 0, `Neu ${round}\nzweite Zeile`);
      else if (kind === 3) list = [...list.slice(at), ...list.slice(0, at)];
      else list = list.map((text, i) => (i === at ? `${text} mehr` : text));
      const { body, blocks } = compileProject(project(list));
      rerender(<PaperBody className="x" blocks={blocks} />);
      expect(container.firstElementChild!.innerHTML).toBe(whole(body));
    }
  });

  it("schreibt unverändertes HTML nicht neu", () => {
    const { container, rerender } = render(<Html html="<b>a</b>" />);
    const element = container.querySelector("b");
    rerender(<Html html={["<b>a", "</b>"].join("")} />);
    expect(container.querySelector("b")).toBe(element);
    rerender(<Html html="<b>b</b>" />);
    expect(container.textContent).toBe("b");
  });

  it("wartet eine Pause ab, aber nicht bei einer anderen Datei", () => {
    vi.useFakeTimers();
    try {
      const { result, rerender } = renderHook(({ value, file }) => useSettled(value, 600, file), {
        initialProps: { value: "a", file: "1" },
      });
      rerender({ value: "ab", file: "1" });
      act(() => void vi.advanceTimersByTime(500));
      rerender({ value: "abc", file: "1" });
      act(() => void vi.advanceTimersByTime(500));
      expect(result.current).toBe("a");
      act(() => void vi.advanceTimersByTime(100));
      expect(result.current).toBe("abc");
      rerender({ value: "x", file: "2" });
      expect(result.current).toBe("x");
    } finally {
      vi.useRealTimers();
    }
  });
});
