import { afterEach, describe, expect, it } from "vitest";
import { insertNewlineAndIndent } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { latex } from "codemirror-lang-latex";
import { continueList, listTyping } from "../components/studio/list-typing";
import { compileProject } from "../services/compiler";
import { lintLatex } from "../services/latex-lint";
import { findTemplates } from "../services/templates";

// jsdom has no layout; the editor asks for the size of its text now and then.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;

let view: EditorView;
afterEach(() => view?.destroy());
/** Opens a text with the cursor at "|". */
function open(text: string) {
  const at = text.indexOf("|");
  view = new EditorView({
    state: EditorState.create({
      doc: text.replace("|", ""),
      selection: { anchor: at },
      extensions: [latex({ enableAutocomplete: false, enableLinting: false }), listTyping],
    }),
  });
}
const enter = () => continueList(view) || insertNewlineAndIndent(view);
const now = () => {
  const { doc, selection } = view.state;
  return `${doc.sliceString(0, selection.main.head)}|${doc.sliceString(selection.main.head)}`;
};

describe("writing lists", () => {
  it("puts the first \\item into a list that was completed", () => {
    open("\\begin{itemize|}");
    const insert = "}\n  \n\\end{itemize}";
    view.dispatch({
      changes: { from: 14, to: 15, insert },
      selection: { anchor: 18 },
      userEvent: "input.complete",
    });
    expect(now()).toBe("\\begin{itemize}\n  \\item |\n\\end{itemize}");
  });

  it("continues with the next item and ends the list in an empty one", () => {
    open("\\begin{itemize}\n  \\item Eins|\n\\end{itemize}");
    enter();
    expect(now()).toBe("\\begin{itemize}\n  \\item Eins\n  \\item |\n\\end{itemize}");
    enter();
    expect(now()).toBe("\\begin{itemize}\n  \\item Eins\n\\end{itemize}\n|");
  });

  it("leaves Enter in the middle of an item alone", () => {
    open("\\item Eins| zwei");
    expect(continueList(view)).toBe(false);
  });
});

it("does not indent plain text of the document", () => {
  open("\\begin{document}\n\\section{A}\nText|\n\\end{document}");
  enter();
  expect(now()).toBe("\\begin{document}\n\\section{A}\nText\n|\n\\end{document}");
  open("\\begin{document}\n\\begin{center}|\n\\end{center}\n\\end{document}");
  enter();
  expect(now()).toContain("\\begin{center}\n  |\n");
});

const doc = (body: string) => ({
  "main.tex": `\\documentclass{article}\n\\usepackage[ngerman]{babel}\n\\begin{document}\n${body}\n\\end{document}`,
});

it("shows and reports text before the first \\item", () => {
  const compiled = compileProject(doc("\\begin{itemize}[noitemsep]\n\\setlength\\itemsep{0pt}\nEins\n\\item Zwei\n\\end{itemize}"));
  expect(compiled.body).toContain("Eins");
  expect(compiled.diagnostics).toMatchObject([{ line: 6, severity: "error" }]);
  expect(
    compileProject(doc("\\begin{itemize}[noitemsep]\n\\setlength\\itemsep{0pt}\\itemsep0pt\n\\item Zwei\n\\end{itemize}")).diagnostics,
  ).toEqual([]);
});

it("points out characters LaTeX stops at", () => {
  const stray = (body: string) =>
    lintLatex("main.tex", doc(body)).flatMap((issue) => (issue.severity === "error" ? [issue.fix?.insert ?? "?"] : []));
  expect(stray("Müller & Söhne, Platz #1, Datei a_b und m^2.")).toEqual(["\\&", "\\#", "\\_", "?"]);
  expect(
    stray(
      "R\\&D, $a_b^2$, \\begin{tabular}{ll}a & b\\\\\\end{tabular} \\url{a_b#c&d} \\ref{sec:a_b} \\verb|a_b| \\file{a_b} \\begin{align}a&=b\\end{align}",
    ).filter((insert) => insert !== "?"),
  ).toEqual([]);
  expect(lintLatex("t.tex", { ...doc("\\input{t}"), "t.tex": "a & b \\\\\nc & d \\\\" })).toEqual([]);
});

it("finds the template for a term paper by its usual name", () => {
  expect(findTemplates("Hausarbeit").map((template) => template.id)).toContain("hausarbeit");
});
