import {
  closeLintPanel,
  diagnosticCount,
  linter,
  openLintPanel,
  type Diagnostic,
} from "@codemirror/lint";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { latexLinter } from "codemirror-lang-latex";
import { lintLatex, packageMessage } from "@/services/latex-lint";
import { findMainFile } from "@/services/migrate";

/** Typing pauses this long before the text is read again. */
const PAUSE = 800;

/** Checks the LaTeX source while it is written: nothing leaves the browser, no LaTeX runs. */
export function lintSource(
  read: () => { file: string; files: Record<string, string> },
  onCount: (count: number) => void,
): Extension {
  return [
    linter(
      (view) => {
        const { file, files } = read();
        const isMain = findMainFile(files) === file;
        // The package only sees one file, so everything that needs the project is left to lintLatex.
        const general = latexLinter({
          fileName: file,
          checkMissingDocumentEnv: isMain,
          checkMissingReferences: false,
          checkDuplicateLabels: false,
          checkCitesWithoutBibliography: false,
        })(view).map((item): Diagnostic => ({
          ...item,
          source: "",
          message: packageMessage(item.message),
        }));
        const own = lintLatex(file, { ...files, [file]: view.state.doc.toString() }).map(
          ({ fix, ...issue }): Diagnostic => ({
            ...issue,
            ...(fix && !view.state.readOnly
              ? {
                  actions: [
                    {
                      name: fix.label,
                      apply: (target, from, to) => {
                        if (target.state.readOnly) return;
                        target.dispatch({
                          changes: { from, to, insert: fix.insert },
                          userEvent: "input.replace",
                        });
                      },
                    },
                  ],
                }
              : {}),
          }),
        );
        return [...general, ...own];
      },
      { delay: PAUSE },
    ),
    EditorView.updateListener.of((update) => {
      const count = diagnosticCount(update.state);
      if (count !== diagnosticCount(update.startState)) onCount(count);
    }),
  ];
}

/** Opens the list of remarks below the text, or closes it. */
export function toggleRemarks(view: EditorView): void {
  if (view.dom.querySelector(".cm-panel-lint")) closeLintPanel(view);
  else openLintPanel(view);
}
