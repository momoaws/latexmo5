import { describe, expect, it } from "vitest";
import {
  addBeside, canAlign, figureAt, movePart, removeFigure, setAlign, setCaption, setColumns, setPath, setShare, shareOf,
  type Change, type Figure,
} from "../services/latex-figure";
import { parseVisual } from "../services/visual-parse";
import { readCaption } from "../components/studio/visual-panel";

const apply = (text: string, changes: Change[]) =>
  [...changes].sort((a, b) => b.from - a.from || b.to - a.to).reduce((now, { from, to, insert }) => now.slice(0, from) + insert + now.slice(to), text);
/** The picture with this name, as the page finds it. */
function find(text: string, name = "a.png"): Figure {
  const at = text.lastIndexOf("\\includegraphics", text.indexOf(`{${name}}`));
  const figure = figureAt(text, parseVisual(text), at);
  if (!figure) throw new Error("not found");
  return figure;
}
const FIGURE = `\\begin{figure}[htbp]
  \\centering
  \\includegraphics[width=0.8\\textwidth]{a.png}
  \\caption{Ein \\textbf{Bild}}
  \\label{fig:a}
\\end{figure}`;
const WRAP = `\\begin{wrapfigure}[12]{R}{0.4\\textwidth}
  \\centering
  \\includegraphics[width=\\linewidth]{a.png}
  \\caption{Bild}
\\end{wrapfigure}`;
const PAIR = `\\begin{figure}[htbp]
  \\centering
  \\begin{subfigure}[b]{0.48\\textwidth}
    \\centering
    \\includegraphics[width=\\textwidth]{a.png}
    \\caption{Eins}
    \\label{fig:eins}
  \\end{subfigure}
  \\hfill
  \\begin{subfigure}[b]{0.3\\textwidth}
    \\includegraphics[width=\\textwidth]{b.png}
    \\caption{}
  \\end{subfigure}
  \\caption{Beide}
  \\label{fig:beide}
\\end{figure}`;

describe("pictures in the visual editor", () => {
  it("reads size and place", () => {
    expect(find(FIGURE)).toMatchObject({ share: 0.8, align: "center", alone: true });
    expect(find(WRAP)).toMatchObject({ share: 0.4, align: "wrap-right" });
    expect(find(PAIR)).toMatchObject({ share: 0.48, part: { index: 0 } });
    expect(find("x \\includegraphics{a.png} y")).toMatchObject({ share: null, alone: false, holder: null });
    expect([shareOf("\\linewidth"), shareOf(".5\\textwidth"), shareOf("2em")]).toEqual([1, 0.5, null]);
    expect(shareOf("5cm")).toBeCloseTo(0.41, 2);
  });

  it("changes only the width and drops what would distort", () => {
    expect(apply(FIGURE, setShare(FIGURE, find(FIGURE), 0.5))).toBe(FIGURE.replace("0.8", "0.5"));
    const odd = "\\includegraphics[scale=2, angle=90,height=3cm,trim={0 1 2 3},clip]{a.png}";
    expect(apply(odd, setShare(odd, find(odd), 1))).toBe("\\includegraphics[width=\\textwidth,angle=90,trim={0 1 2 3},clip]{a.png}");
    expect(apply(WRAP, setShare(WRAP, find(WRAP), 0.3))).toBe(WRAP.replace("0.4", "0.3"));
    expect(apply(PAIR, setShare(PAIR, find(PAIR, "b.png"), 0.4))).toBe(PAIR.replace("0.3\\", "0.4\\"));
  });

  it("aligns a figure and lets the text run around it and back", () => {
    expect(apply(FIGURE, setAlign(FIGURE, find(FIGURE), "right"))).toBe(FIGURE.replace("\\centering", "\\raggedleft"));
    const wrapped = apply(FIGURE, setAlign(FIGURE, find(FIGURE), "wrap-left"));
    expect(wrapped).toBe(
      FIGURE.replace("\\begin{figure}[htbp]", "\\begin{wrapfigure}{l}{0.5\\textwidth}")
        .replace("0.8\\textwidth", "\\linewidth")
        .replace("\\end{figure}", "\\end{wrapfigure}"),
    );
    expect(apply(wrapped, setAlign(wrapped, find(wrapped), "center"))).toBe(FIGURE.replace("0.8", "0.5"));
    expect(apply(WRAP, setAlign(WRAP, find(WRAP), "wrap-left"))).toBe(WRAP.replace("{R}", "{L}"));
    expect(canAlign(find(PAIR), "wrap-left")).toBe(false);
  });

  it("aligns a bare picture with an environment and makes it a figure with a caption", () => {
    const bare = "Text\n\n\\includegraphics{a.png}\n\nText";
    const centered = apply(bare, setAlign(bare, find(bare), "center"));
    expect(centered).toContain("\\begin{center}\n  \\includegraphics{a.png}\n\\end{center}");
    expect(apply(centered, setAlign(centered, find(centered), "right"))).toContain("\\begin{flushright}");
    const figure = apply(centered, setCaption(centered, find(centered), "Neu"));
    expect(figure).toBe(
      "Text\n\n\\begin{figure}[htbp]\n  \\centering\n  \\includegraphics{a.png}\n  \\caption{Neu}\n  \\label{fig:a}\n\\end{figure}\n\nText",
    );
    expect(apply(FIGURE, setCaption(FIGURE, find(FIGURE), "Kurz"))).toBe(FIGURE.replace("Ein \\textbf{Bild}", "Kurz"));
    expect(apply(FIGURE, setPath(find(FIGURE), "bilder/b.png"))).toBe(FIGURE.replace("a.png", "bilder/b.png"));
  });

  it("puts pictures side by side, in rows and in another order", () => {
    const two = apply(FIGURE, addBeside(FIGURE, find(FIGURE), "b.png"));
    expect(two.match(/\\begin\{subfigure\}\[b\]\{0\.48\\textwidth\}/g)).toHaveLength(2);
    expect(two).toContain("\\caption{Ein \\textbf{Bild}}\n  \\label{fig:a}\n\\end{figure}");
    expect(new Set(two.match(/\\label\{[^}]*\}/g)).size).toBe(3);
    const three = apply(two, addBeside(two, find(two, "b.png"), "c.png"));
    const four = apply(three, addBeside(three, find(three), "d.png"));
    const group = find(four).part?.group;
    expect(group?.parts.map((part) => part.image.path)).toEqual(["a.png", "d.png", "b.png", "c.png"]);
    expect(group?.breaks).toEqual([2]);
    const row = group ? apply(four, setColumns(four, group, 4)) : "";
    expect(find(row).part?.group.breaks).toEqual([]);
    expect(find(row).share).toBe(0.24);
    const moved = group ? apply(four, movePart(four, group, 0, 1)) : "";
    expect(find(moved).part?.index).toBe(1);
  });

  it("removes one picture or the whole figure", () => {
    const less = apply(PAIR, removeFigure(PAIR, find(PAIR)));
    expect(less).toContain("\\centering\n  \\begin{subfigure}[b]{0.3");
    expect(less).not.toContain("Eins");
    expect(less).toContain("\\caption{Beide}");
    expect(apply(`A\n${FIGURE}\nB`, removeFigure(`A\n${FIGURE}\nB`, find(`A\n${FIGURE}\nB`)))).toBe("A\nB");
  });

  it("reads other ways to put pictures side by side, and leaves alone what holds more", () => {
    const float = "\\begin{figure}\n\\subfloat[Eins]{\\includegraphics[width=.4\\textwidth]{a.png}}\\quad\n\\subfloat[Zwei\\label{x}]{\\includegraphics{b.png}}\n\\end{figure}";
    const figure = find(float);
    expect(figure.part?.group.parts).toHaveLength(2);
    expect(float.slice(figure.caption?.from, figure.caption?.to)).toBe("Eins");
    expect(find(float, "b.png").caption).toBeNull();
    const mixed = PAIR.replace("\\caption{Eins}", "Text dazu \\caption{Eins}");
    expect(find(mixed).part).toBeNull();
    expect(parseVisual(mixed).nodes.filter((node) => node.kind === "image")).toHaveLength(2);
  });

  it("writes captions as text and refuses open braces", () => {
    expect(readCaption("5 % & \\textbf{a}")).toBe("5 \\% \\& \\textbf{a}");
    expect(readCaption("5 \\% ")).toBe("5 \\%");
    expect([readCaption("\\textbf{a"), readCaption("a}"), readCaption("a\\")]).toEqual([null, null, null]);
  });
});
