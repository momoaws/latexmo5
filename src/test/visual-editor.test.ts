import { beforeEach, describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView, runScopeHandlers } from "@codemirror/view";
import { startOfText, toggleSection, visualEditor } from "@/components/studio/visual-editor";
import { toggleFormat } from "@/components/studio/editor-actions";
import { definitionsOf, parseVisual, sectionsOf } from "@/services/visual-parse";

// jsdom has no layout; the editor asks for the size of its text now and then.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;

let view: EditorView;
/** Opens a text; "|" is the cursor, two of them a selection. */
function open(text: string, preamble = "") {
  const [before = "", middle, after] = text.split("|");
  const doc = before + (middle ?? "") + (after ?? "");
  const head = after === undefined ? before.length : before.length + (middle ?? "").length;
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      extensions: visualEditor({
        preamble: () => preamble,
        main: () => doc,
        image: () => undefined,
        pictures: () => ["a.png", "b.png"],
        cite: () => "",
        onOpenFile: () => undefined,
        packages: () => null,
        onPaste: () => undefined,
      }),
      selection: { anchor: before.length, head },
    }),
  });
}
const press = (key: string, shiftKey = false) =>
  runScopeHandlers(view, new KeyboardEvent("keydown", { key, shiftKey }), "editor");
function type(text: string) {
  const { from, to } = view.state.selection.main;
  const taken = view.state.facet(EditorView.inputHandler).some((handler) => handler(view, from, to, text, () => view.state.update({})));
  if (!taken)
    view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length }, userEvent: "input.type" });
}
const text = () => view.state.doc.toString();
const marked = () => {
  const { head } = view.state.selection.main;
  return `${text().slice(0, head)}|${text().slice(head)}`;
};

describe("visual editor", () => {
  beforeEach(() => document.body.replaceChildren());

  it("hides commands and shows what they mean", () => {
    open("|Ein \\textbf{fettes} Wort, 5\\,\\% und \\label{sec:a}\n\n\\section{Titel}\nText");
    const shown = view.contentDOM.textContent ?? "";
    expect(shown).toContain("Ein fettes Wort");
    expect(shown).toContain("%");
    expect(shown).not.toMatch(/\\textbf|\\section|\\label/);
    expect(view.contentDOM.querySelector(".cm-ve-textbf")?.textContent).toBe("fettes");
    expect(view.contentDOM.querySelector(".cm-ve-h2")?.textContent).toBe("Titel");
  });

  it("takes the format off with Backspace at its start", () => {
    open("Ein \\textbf{|fettes} Wort");
    press("Backspace");
    expect(text()).toBe("Ein fettes Wort");
  });

  it("deletes the last letter from behind a format", () => {
    open("Ein \\textbf{fettes}| Wort");
    press("Backspace");
    expect(text()).toBe("Ein \\textbf{fette} Wort");
  });

  it("continues, nests and ends lists", () => {
    open("\\begin{itemize}\n  \\item eins|\n\\end{itemize}");
    press("Enter");
    type("zwei");
    press("Tab");
    expect(text()).toBe(
      "\\begin{itemize}\n  \\item eins\n  \\begin{itemize}\n    \\item zwei\n  \\end{itemize}\n\\end{itemize}",
    );
    press("Tab", true);
    expect(text()).toBe("\\begin{itemize}\n  \\item eins\n  \\item zwei\n\\end{itemize}");
    press("Enter");
    press("Enter");
    expect(marked()).toBe("\\begin{itemize}\n  \\item eins\n  \\item zwei\n\\end{itemize}\n|");
  });

  it("keeps the other end of markup that is only half deleted", () => {
    open("Vor|her \\textbf{fe|ttes} Wort");
    view.dispatch({ ...view.state.replaceSelection(""), userEvent: "delete.selection" });
    expect(text()).toBe("Vor\\textbf{ttes} Wort");
  });

  it("writes percent and ampersand as characters, but not in formulas and commands", () => {
    open("Rund 5 |");
    for (const sign of ["%", "&", "#"]) type(sign);
    expect(text()).toBe("Rund 5 \\%\\&\\#");
    open("$a |b$");
    type("&");
    expect(text()).toBe("$a &b$");
    open("a\\|");
    type("%");
    expect(text()).toBe("a\\%");
  });

  it("starts behind the preamble", () => {
    open("|\\documentclass{article}\n\\begin{document}\nText\n\\end{document}");
    expect(text().slice(startOfText(view.state) ?? 0)).toBe("Text\n\\end{document}");
  });

  it("switches bold on and off for a part", () => {
    const place = { file: "a.tex", files: {}, onPatch: () => undefined };
    open("ein |Wort| hier");
    toggleFormat(view, place, "textbf", "Text");
    expect(text()).toBe("ein \\textbf{Wort} hier");
    toggleFormat(view, place, "textbf", "Text");
    expect(text()).toBe("ein Wort hier");
    open("\\textbf{ganz |fett| hier}");
    toggleFormat(view, place, "textbf", "Text");
    expect(text()).toBe("\\textbf{ganz }fett\\textbf{ hier}");
  });

  it("never loses or doubles a character of the source", () => {
    const odd = "\\textbf{offen \n$a \\begin{itemize} \\item x } \\end{figure} % \\section{a}\n\\begin{tabular}{l";
    const { nodes } = parseVisual(odd);
    for (const node of nodes) {
      expect(node.from).toBeGreaterThanOrEqual(0);
      expect(node.to).toBeLessThanOrEqual(odd.length);
    }
    open(`|${odd}`);
    expect(text()).toBe(odd);
  });

  it("collects definitions, not chapters", () => {
    const found = definitionsOf({
      "main.tex": "\\newcommand{\\R}{x}\n\\begin{document}\nText",
      "macros.tex": "\\newcommand{\\N}{y}",
      "kapitel.tex": "\\section{A}\n\\newcommand{\\Z}{z}",
    });
    expect(found).toContain("\\R");
    expect(found).toContain("\\N");
    expect(found).not.toContain("\\Z");
    expect(found).not.toContain("Text");
  });

  it("folds a section up to the next heading of its rank and opens it for the cursor", () => {
    const source = "\\section{Eins}\nText \\textbf{a}\n\\subsection{Innen}\n$x$\n\n\\section{Zwei}\nEnde\n\\end{document}";
    const parts = sectionsOf(parseVisual(source), source).map((part) => source.slice(part.from, part.to));
    expect(parts).toEqual(["\nText \\textbf{a}\n\\subsection{Innen}\n$x$", "\n$x$", "\nEnde\n\\end{document}"]);
    open(`${source.replace("\n\\end{document}", "")}|`);
    toggleSection(view, 0);
    const shown = () => view.contentDOM.textContent ?? "";
    expect(shown()).toContain("Eins");
    expect(shown()).not.toContain("Innen");
    expect(shown()).toContain("Zwei");
    expect(view.contentDOM.querySelectorAll(".cm-ve-fold.folded")).toHaveLength(1);
    expect(text()).toBe(source.replace("\n\\end{document}", ""));
    view.dispatch({ selection: { anchor: source.indexOf("Innen") } });
    expect(shown()).toContain("Innen");
    expect(view.contentDOM.querySelectorAll(".cm-ve-fold.folded")).toHaveLength(0);
    toggleSection(view, 0);
    expect(view.state.selection.main.head).toBe("\\section{Eins}".length);
    toggleSection(view, 0);
    expect(shown()).toContain("Innen");
  });

  it("stops a section before the end of the document", () => {
    const source = "\\begin{document}\n\\section{A}\nText\n\n\\end{document}\n";
    expect(sectionsOf(parseVisual(source), source)).toEqual([{ at: 17, from: 28, to: 33 }]);
  });

  it("sets nested environments in step by step and names them like the document", () => {
    open(
      "|Text\n\\begin{satz}[Euler]\nAussen\n\\begin{quote}\n\\begin{itemize}\n\\item Innen\n\\end{itemize}\n\\end{quote}\n\\end{satz}",
      "\\newtheorem{satz}[thm]{Satz}",
    );
    const line = (word: string) =>
      [...view.contentDOM.querySelectorAll<HTMLElement>(".cm-line")].find((item) => item.textContent?.includes(word));
    expect(line("Euler")?.textContent).toContain("Satz (Euler)");
    expect(line("Aussen")?.style.paddingLeft).toBe("2.1em");
    expect(line("Innen")?.style.paddingLeft).toBe("5.2em");
    expect(line("Innen")?.className).toContain("cm-ve-quote");
  });

  it("hides boxes and the arguments of environments around their content", () => {
    open(
      "|Text\n\\resizebox{\\textwidth}{!}{%\nBreit\n}\n\\begin{wrapfigure}[5]{r}{0.4\\textwidth}\nFigur\n\\end{wrapfigure}\n\\begin{tcolorbox}[title={Merke, gut}]\nKasten\n\\end{tcolorbox}\n\\noindent {klein}",
    );
    const shown = view.contentDOM.textContent ?? "";
    expect(shown).not.toMatch(/resizebox|textwidth|!|0\.4|wrapfigure|noindent/);
    expect(shown).toContain("Merke, gut");
    expect(shown).toContain("{klein}");
  });

  it("finds the end of an environment that holds another of the same name", () => {
    const source = "\\begin{tabular}{l}\\begin{tabular}{l}a\\end{tabular}\\end{tabular} b";
    expect(parseVisual(source).nodes[0]).toMatchObject({ kind: "table", from: 0, to: source.length - 2 });
  });
});
