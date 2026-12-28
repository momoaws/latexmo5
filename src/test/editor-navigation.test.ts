import { CompletionContext, nextSnippetField, prevSnippetField } from "@codemirror/autocomplete";
import { history, undo } from "@codemirror/commands";
import { indentUnit } from "@codemirror/language";
import { EditorState, StateEffect, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  closeName,
  enterEnvironment,
  environmentTyping,
  jumpToOtherEnd,
} from "../components/studio/environment-typing";
import { insertTemplate, tabStops, tableTemplate, type Place } from "../components/studio/editor-actions";
import { readSettings } from "../components/studio/editor-settings";
import { goToDefinition } from "../components/studio/go-to-definition";
import { completionSource } from "../components/studio/latex-complete";
import { breakLine, hardWrap, reflow } from "../components/studio/line-width";
import { listTyping } from "../components/studio/list-typing";
import { linkAt, targetOf } from "../services/definition";
import { environmentsOf } from "../services/environments";
import { environmentTemplate } from "../services/snippets";

Range.prototype.getClientRects = () => [] as unknown as DOMRectList;

let view: EditorView;
afterEach(() => view?.destroy());
/** Opens a text with the cursor at "|". */
function open(text: string, ...extensions: Extension[]) {
  const at = text.indexOf("|");
  view = new EditorView({
    state: EditorState.create({
      doc: text.replace("|", ""),
      selection: { anchor: Math.max(0, at) },
      extensions: [history(), EditorState.allowMultipleSelections.of(true), ...extensions],
    }),
  });
  return view;
}
const text = () => view.state.doc.toString();
const now = () => {
  const { head } = view.state.selection.main;
  return `${text().slice(0, head)}|${text().slice(head)}`;
};
const selected = () => {
  const { from, to } = view.state.selection.main;
  return text().slice(from, to);
};
/** Replaces the last `back` characters before the cursor, as typing does. */
const type = (insert: string, back = 0) => {
  const { from, to } = view.state.selection.main;
  view.dispatch({
    changes: { from: from - back, to, insert },
    selection: { anchor: from - back + insert.length },
    userEvent: insert ? "input.type" : "delete.backward",
  });
};
const place = (files: Record<string, string> = {}): Place => ({
  file: "main.tex",
  files,
  onPatch: vi.fn(),
});

describe("\\begin and \\end", () => {
  it("change together, in both directions and as one step of undo", () => {
    open("\\begin{figure|}\nA\n\\end{figure}", environmentTyping);
    type("*");
    expect(now()).toBe("\\begin{figure*|}\nA\n\\end{figure*}");
    undo(view);
    expect(text()).toBe("\\begin{figure}\nA\n\\end{figure}");
    open("\\begin{align}\nA\n\\end{align|}", environmentTyping);
    for (let i = 0; i < 5; i++) type("", 1);
    expect(now()).toBe("\\begin{}\nA\n\\end{|}");
    for (const letter of "gather") type(letter);
    expect(now()).toBe("\\begin{gather}\nA\n\\end{gather|}");
  });

  it("finds the right partner among nested ones and leaves others alone", () => {
    open(
      "\\begin{itemize}\n\\begin{itemize|}\n\\end{itemize}\n% \\end{itemize}\n\\end{itemize}",
      environmentTyping,
    );
    type("enumerate", 7);
    expect(text()).toBe(
      "\\begin{itemize}\n\\begin{enumerate}\n\\end{enumerate}\n% \\end{itemize}\n\\end{itemize}",
    );
  });

  it("does not touch the \\end of the outer one while an inner \\begin is being typed", () => {
    open("\\begin{itemize}\n\\begin{itemize|}\n\\end{itemize}", environmentTyping);
    type("x");
    expect(text()).toContain("\\end{itemize}");
  });

  it("leaves changes of others and ordinary text alone", () => {
    open("\\begin{a|}\nA\n\\end{a}", environmentTyping);
    view.dispatch({ changes: { from: 8, insert: "b" } });
    expect(text()).toBe("\\begin{ab}\nA\n\\end{a}");
    expect(environmentsOf("a \\\\begin{x} \\verb|\\begin{y}|").pairs).toEqual([]);
  });

  it("are closed by the brace and by Enter, but only once", () => {
    open("\\begin{center|}", environmentTyping);
    expect(closeName(view, 13, 13, "}")).toBe(true);
    expect(now()).toBe("\\begin{center}\n  |\n\\end{center}");
    open("\\begin{center|}\n\\end{center}", environmentTyping);
    expect(closeName(view, 13, 13, "}")).toBe(false);
    open("  \\begin{tabular|", environmentTyping, indentUnit.of("\t"));
    expect(closeName(view, 16, 16, "}")).toBe(true);
    expect(now()).toBe("  \\begin{tabular}|\n  \\end{tabular}");
    open("\\begin{tabular}{ll}|", environmentTyping);
    expect(enterEnvironment(view)).toBe(true);
    expect(now()).toBe("\\begin{tabular}{ll}\n  |\n\\end{tabular}");
    expect(enterEnvironment(view)).toBe(false);
    open("\\begin{itemize|}", environmentTyping, listTyping);
    closeName(view, 14, 14, "}");
    expect(now()).toBe("\\begin{itemize}\n  \\item |\n\\end{itemize}");
  });

  it("are one jump apart", () => {
    open("\\begin{a}\n\\begin{b}\nTe|xt\n\\end{b}\n\\end{a}");
    jumpToOtherEnd(view);
    expect(now()).toContain("|\\begin{b}");
    jumpToOtherEnd(view);
    expect(now()).toContain("|\\end{b}");
    jumpToOtherEnd(view);
    expect(now()).toContain("|\\begin{b}");
  });
});

describe("templates with tab stops", () => {
  const options = async (files: Record<string, string> = {}) => {
    const source = completionSource(() => ({ cites: [], labels: [], place: place(files) }));
    const { head } = view.state.selection.main;
    const result = source(new CompletionContext(view.state, head, true));
    return (label: string) => {
      const option = result?.options.find((item) => item.label === label);
      if (!result || typeof option?.apply !== "function") throw new Error(`No ${label}`);
      option.apply(view, option, result.from, head);
    };
  };

  it("lead through a figure", async () => {
    open("\\begin{fig|}");
    (await options())("figure");
    expect(text()).toBe(
      "\\begin{figure}[htbp]\n  \\centering\n  \\includegraphics[width=0.8\\textwidth]{}\n  \\caption{Beschreibung der Abbildung}\n  \\label{fig:name}\n\\end{figure}",
    );
    type("a.png");
    nextSnippetField(view);
    expect(selected()).toBe("Beschreibung der Abbildung");
    type("Aufbau");
    nextSnippetField(view);
    expect(selected()).toBe("name");
    prevSnippetField(view);
    expect(selected()).toBe("Aufbau");
  });

  it("survive that the editor sets its extensions anew", () => {
    open("", tabStops);
    insertTemplate(view, place(), environmentTemplate("figure"));
    view.dispatch({ effects: StateEffect.reconfigure.of([history(), tabStops]) });
    nextSnippetField(view);
    expect(selected()).toBe("Beschreibung der Abbildung");
  });

  it("only rename an environment that is complete", async () => {
    open("\\begin{equ|}\nx\n\\end{equ}", environmentTyping);
    (await options())("align");
    expect(now()).toBe("\\begin{align}|\nx\n\\end{align}");
  });

  it("fill in the arguments of a command and leave it", async () => {
    open("\\hre|");
    (await options())("\\href");
    expect(now()).toBe("\\href{|}{}");
    type("u");
    nextSnippetField(view);
    type("t");
    nextSnippetField(view);
    expect(now()).toBe("\\href{u}{t}|");
  });

  it("go on with the outer one after a command inside it", async () => {
    open("");
    insertTemplate(view, place(), environmentTemplate("figure"));
    nextSnippetField(view);
    type("\\textbf");
    (await options())("\\textbf");
    type("A");
    nextSnippetField(view);
    expect(selected()).toBe("name");
    expect(text()).toContain("\\caption{\\textbf{A}}");
  });

  it("bring the package along in the same step of undo", () => {
    const source =
      "\\documentclass{article}\n\\begin{document}\n\n|\n\\end{document}\n";
    open(source);
    insertTemplate(view, place({ "main.tex": source }), tableTemplate(2, 2, "Cap", "Col"));
    expect(text()).toContain("\\usepackage{booktabs}\n\\begin{document}");
    expect(text()).toContain("    Col 1 & Col 2 \\\\\n");
    expect(selected()).toBe("Cap");
    nextSnippetField(view);
    nextSnippetField(view);
    expect(selected()).toBe("Col 1");
    undo(view);
    expect(text()).toBe(source.replace("|", ""));
  });
});

describe("going to a definition", () => {
  const files: Record<string, string> = {
    "main.tex":
      "\\documentclass{article}\n\\newcommand{\\vek}[1]{#1}\n\\addbibresource{refs.bib}\n\\graphicspath{{bilder/}}\n\\begin{document}\n\\input{teile/eins}\n\\includegraphics[width=1cm]{plan}\n\\input{fehlt}\n\\end{document}",
    "teile/eins.tex": "Text\n\\section{A}\\label{sec:a}\n\\ref{sec:a} \\cite{x, miller} \\vek{a} \\textbf{b} \\ref{nix}",
    "refs.bib": "@book{x, title={X}}\n\n@book{miller,\n title={Y}}",
    "bilder/plan.png": "data:image/png;base64,AA==",
  };
  const go = (file: string, words: string) => {
    const at = (files[file] ?? "").indexOf(words) + words.length - 1;
    const link = linkAt(files, "main.tex", file, at);
    return link && { ...targetOf(files, link), kind: link.kind };
  };

  it("finds files, figures, labels, sources and own commands", () => {
    expect(go("main.tex", "\\input{teile")).toEqual({ kind: "file", file: "teile/eins.tex", line: 1 });
    expect(go("main.tex", "{plan")).toEqual({ kind: "file", file: "bilder/plan.png", line: 1 });
    expect(go("main.tex", "{refs")).toEqual({ kind: "file", file: "refs.bib", line: 1 });
    expect(go("teile/eins.tex", "\\ref{sec")).toEqual({ kind: "label", file: "teile/eins.tex", line: 2 });
    expect(go("teile/eins.tex", "mill")).toEqual({ kind: "cite", file: "refs.bib", line: 3 });
    expect(go("teile/eins.tex", "\\ve")).toEqual({ kind: "macro", file: "main.tex", line: 2 });
  });

  it("says what is missing and ignores what comes with LaTeX", () => {
    expect(go("main.tex", "{fehl")).toEqual({ kind: "file" });
    expect(go("teile/eins.tex", "{ni")).toEqual({ kind: "label" });
    open(files["teile/eins.tex"] ?? "");
    const seen = vi.fn();
    const sources = () => ({ file: "teile/eins.tex", files });
    expect(goToDefinition(view, sources, seen, text().indexOf("\\textbf") + 3)).toBe(false);
    expect(goToDefinition(view, sources, seen, 1)).toBe(false);
    expect(goToDefinition(view, sources, seen, text().indexOf("miller"))).toBe(true);
    expect(seen).toHaveBeenCalledWith(expect.anything(), { file: "refs.bib", line: 3 });
  });
});

describe("line width and indentation", () => {
  it("breaks the line in the file while typing", () => {
    open("  Ein kurzer Satz geht w|", hardWrap(24));
    type("e");
    expect(now()).toBe("  Ein kurzer Satz geht\n  we|");
    undo(view);
    expect(text()).toBe("  Ein kurzer Satz geht w");
    open("% Ein kurzer Satz geht mi|", hardWrap(25));
    type("t");
    expect(now()).toBe("% Ein kurzer Satz geht\n% mit|");
  });

  it("leaves long lines, listings and whole commands alone", () => {
    const long = "Diese Zeile war schon immer viel zu lang";
    open(`${long}|`, hardWrap(20));
    type("e");
    expect(text()).toBe(`${long}e`);
    open("\\begin{verbatim}\nEin kurzer Satz geh|\n\\end{verbatim}", hardWrap(19));
    type("t");
    expect(text()).toContain("Ein kurzer Satz geht");
    expect(breakLine("Siehe \\verb|a b c d| und mehr", 14)).toEqual(["Siehe", "\\verb|a b c d|", "und mehr"]);
  });

  it("sets a paragraph anew without touching commands around it", () => {
    open("\\section{A}\nEins zwei drei\nvier| fünf\nsechs\n\n\\begin{tabular}{l}\na & b \\\\\n\\end{tabular}");
    reflow(view, 20);
    expect(text()).toBe(
      "\\section{A}\nEins zwei drei vier\nfünf sechs\n\n\\begin{tabular}{l}\na & b \\\\\n\\end{tabular}",
    );
    open("\\begin{itemize}\n  \\item Eins zwei| drei vier\n  \\item Fünf\n\\end{itemize}");
    reflow(view, 20);
    expect(text()).toBe(
      "\\begin{itemize}\n  \\item Eins zwei\n  drei vier\n  \\item Fünf\n\\end{itemize}",
    );
  });

  it("keeps only valid choices", () => {
    expect(readSettings('{"tabSize":4,"tabs":true,"lineWidth":80,"hardWrap":true}')).toMatchObject({
      tabSize: 4,
      tabs: true,
      lineWidth: 80,
      hardWrap: true,
    });
    expect(readSettings('{"tabSize":0,"lineWidth":-3,"tabs":"x"}')).toMatchObject({
      tabSize: 2,
      lineWidth: 0,
      tabs: false,
    });
  });
});
