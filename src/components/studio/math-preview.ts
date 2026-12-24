import { showTooltip, type EditorView, type Tooltip } from "@codemirror/view";
import { StateField, type EditorState, type Extension } from "@codemirror/state";
import katex from "katex";
import { scanLatexModes } from "codemirror-lang-latex";
import { expandMacros, readMacros, type Macros } from "@/services/macros";
import { mathColors, readPalette } from "@/services/latex-colors";

/** A formula longer than this is not worked out on every movement of the cursor. */
const LONGEST = 4000;

/** The formula around a position as KaTeX reads it, or null. */
export function formulaAt(
  text: string,
  at: number,
): { from: number; code: string; display: boolean } | null {
  // An empty line ends every formula, so only the text around the cursor has to be looked at.
  const start = Math.max(0, text.lastIndexOf("\n\n", at - 1));
  const gap = text.indexOf("\n\n", at);
  const part = text.slice(start, gap < 0 ? text.length : gap);
  const range = scanLatexModes(part).mathRanges.find(
    ([from, to]) => from + start < at && at < to + start,
  );
  if (!range || range[1] - range[0] > LONGEST) return null;
  const source = part
    .slice(range[0], range[1])
    .replace(/(^|[^\\])%.*$/gm, "$1")
    .replace(/\\label\{[^}]*\}/g, "");
  const from = range[0] + start;
  const environment = /^\\begin\{([a-zA-Z]+)\*?\}([\s\S]*)\\end\{[a-zA-Z]+\*?\}$/.exec(
    source.trim(),
  );
  if (environment) {
    const [, name = "", body = ""] = environment;
    if (/^(equation|displaymath|math|multline)$/.test(name))
      return {
        from,
        code: name === "multline" ? `\\begin{gathered}${body}\\end{gathered}` : body,
        display: true,
      };
    if (name === "gather")
      return { from, code: `\\begin{gathered}${body}\\end{gathered}`, display: true };
    if (/^(align|flalign|alignat|eqnarray)$/.test(name))
      return {
        from,
        code: `\\begin{aligned}${name === "alignat" ? body.replace(/^\s*\{\d+\}/, "") : body}\\end{aligned}`,
        display: true,
      };
    return { from, code: source, display: true };
  }
  const plain = /^(\$\$|\$|\\\(|\\\[)([\s\S]*?)(?:\$\$|\$|\\\)|\\\])$/.exec(source.trim());
  return plain?.[2]?.trim()
    ? { from, code: plain[2], display: plain[1] === "$$" || plain[1] === "\\[" }
    : null;
}

/** The commands of the preamble read last; every formula of a document asks for the same ones. */
let known: { preamble: string; macros: Macros; colors: Map<string, string> } | null = null;

/** Draws a formula as the document's own commands and colours want it. False when it has errors. */
export function drawFormula(
  dom: HTMLElement,
  formula: { code: string; display: boolean },
  preamble: string,
): boolean {
  if (known?.preamble !== preamble)
    known = { preamble, macros: readMacros(preamble), colors: readPalette(preamble).names };
  try {
    const code = expandMacros(formula.code, known.macros).text.replace(
      /\\(?:nonumber|notag|ensuremath)(?![a-zA-Z])/g,
      "",
    );
    katex.render(mathColors(code, known.colors), dom, {
      displayMode: formula.display,
      throwOnError: true,
      trust: false,
    });
    return true;
  } catch {
    return false;
  }
}

type Shown = Tooltip & { code: string };

function tooltip(state: EditorState, preamble: () => string, last?: Shown | null): Shown | null {
  const { main } = state.selection;
  if (!main.empty) return null;
  const found = formulaAt(state.doc.toString(), main.head);
  if (!found) return null;
  // The same formula keeps its preview, so moving the cursor does not make it flicker.
  if (last?.code === found.code && last.pos === found.from) return last;
  return {
    code: found.code,
    pos: found.from,
    above: true,
    create: (_view: EditorView) => {
      const dom = document.createElement("div");
      dom.className = "cm-math-preview";
      if (!drawFormula(dom, found, preamble())) dom.hidden = true; // half typed: the normal case here
      return { dom };
    },
  };
}

/** Shows the formula the cursor is in, typeset, right above it. */
export const mathPreview = (preamble: () => string): Extension =>
  StateField.define<Shown | null>({
    create: (state) => tooltip(state, preamble),
    update: (value, transaction) =>
      transaction.docChanged || transaction.selection
        ? tooltip(transaction.state, preamble, value)
        : value,
    provide: (field) => showTooltip.from(field),
  });
