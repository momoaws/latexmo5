import { t } from "@/lib/i18n";
import {
  closeLintPanel,
  diagnosticCount,
  linter,
  openLintPanel,
  type Diagnostic,
} from "@codemirror/lint";
import { StateEffect, type Extension } from "@codemirror/state";
import { EditorView, type ViewUpdate } from "@codemirror/view";
import { latexLinter } from "codemirror-lang-latex";
import { ignoreInLine, lineRules, packageRule, rulesOff } from "@/services/check-rules";
import { findGrammar } from "@/services/grammar";
import { lintLatex, packageMessage } from "@/services/latex-lint";
import { documentFor, findMainFile } from "@/services/migrate";

/** Typing pauses this long before the text is read again. */
const PAUSE = 800;

/** Asks for the check once more, because the rules of the project have changed in another file. */
export const checkAgain = StateEffect.define<null>();
const OPTIONS = {
  delay: PAUSE,
  needsRefresh: (update: ViewUpdate) =>
    update.transactions.some((item) => item.effects.some((effect) => effect.is(checkAgain))),
};

type Remark = {
  rule: string;
  from: number;
  to: number;
  severity: Diagnostic["severity"];
  message: string;
  fix?: { label: string; insert: string };
};

/** A remark as the editor shows it: with its correction and the ways to be left alone by it. */
function shown(view: EditorView, { rule, fix, ...remark }: Remark, onOff: (rule: string) => void): Diagnostic {
  if (view.state.readOnly) return remark;
  return {
    ...remark,
    actions: [
      ...(fix
        ? [
            {
              name: fix.label,
              apply: (target: EditorView, from: number, to: number) => {
                if (target.state.readOnly) return;
                target.dispatch({
                  changes: { from, to, insert: fix.insert },
                  userEvent: "input.replace",
                });
              },
            },
          ]
        : []),
      {
        name: t("In dieser Zeile ignorieren"),
        markClass: "cm-quiet-action",
        apply: (target, from) => {
          if (target.state.readOnly) return;
          const line = target.state.doc.lineAt(from);
          const { at, insert } = ignoreInLine(line.text, rule);
          target.dispatch({ changes: { from: line.from + at, insert }, userEvent: "input" });
        },
      },
      {
        name: t("Im Projekt ausschalten"),
        markClass: "cm-quiet-action",
        apply: () => onOff(rule),
      },
    ],
  };
}

/** Checks the LaTeX source while it is written: nothing leaves the browser, no LaTeX runs. */
export function lintSource(
  read: () => { file: string; files: Record<string, string> },
  /** Switches a rule off for the whole project. */
  onOff: (rule: string) => void,
): Extension {
  return [
    linter(
      (view) => {
        const { file, files } = read();
        const source = view.state.doc.toString();
        const main = findMainFile(files);
        const off = rulesOff(main === file ? source : (files[main] ?? ""));
        const quiet = lineRules(source);
        // The package only sees one file, so everything that needs the project is left to lintLatex.
        const general = latexLinter({
          fileName: file,
          checkMissingDocumentEnv: documentFor(files, file) === file,
          checkMissingReferences: false,
          checkDuplicateLabels: false,
          checkCitesWithoutBibliography: false,
        })(view)
          .map((item) => ({ ...item, source: "", rule: packageRule(item.message), message: packageMessage(item.message) }))
          .filter((item) => !off.has(item.rule) && !quiet(item.rule, item.from, item.to));
        const own = lintLatex(file, { ...files, [file]: source });
        return [...general, ...own].map((item) => shown(view, item, onOff));
      },
      OPTIONS,
    ),
  ];
}

/** Checks grammar and style while the text is written; no text leaves the browser. */
export function lintGrammar(
  read: () => { file: string; files: Record<string, string> },
  onOff: (rule: string) => void,
): Extension {
  return linter(
    async (view) => {
      // Who may only read gets no advice on how to write.
      if (view.state.readOnly) return [];
      const { file, files } = read();
      const source = view.state.doc.toString();
      const main = documentFor(files, file);
      const found = await findGrammar(source, main === file ? source : (files[main] ?? ""));
      return found.map((item) => ({ ...shown(view, item, onOff), markClass: "cm-grammar" }));
    },
    OPTIONS,
  );
}

/** Tells how many remarks there are, whichever check they come from. */
export function countRemarks(onCount: (count: number) => void): Extension {
  return EditorView.updateListener.of((update) => {
    const count = diagnosticCount(update.state);
    if (count !== diagnosticCount(update.startState)) onCount(count);
  });
}


/** Opens the list of remarks below the text, or closes it. */
export function toggleRemarks(view: EditorView): void {
  if (view.dom.querySelector(".cm-panel-lint")) closeLintPanel(view);
  else openLintPanel(view);
}
