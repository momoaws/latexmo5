import { t } from "@/lib/i18n";
import { StateEffect, StateField, type EditorState } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";
import { citations } from "@/services/cite-guard";

/** The keys the project's .bib files hold; everything else a \cite names gets underlined. */
export const setKnownKeys = StateEffect.define<Set<string>>();

const missing = () =>
  Decoration.mark({
    class: "cm-cite-missing",
    attributes: { title: t("Dieser Schlüssel fehlt in der .bib-Datei") },
  });

const build = (state: EditorState, known: Set<string>): DecorationSet =>
  Decoration.set(
    citations(state.doc.toString())
      .filter((item) => !known.has(item.key))
      .map((item) => missing().range(item.from, item.to)),
  );

export const citeMarks = StateField.define<{ known: Set<string> | null; marks: DecorationSet }>({
  create: () => ({ known: null, marks: Decoration.none }),
  update(value, transaction) {
    let known = value.known;
    for (const effect of transaction.effects) if (effect.is(setKnownKeys)) known = effect.value;
    if (!known || (known === value.known && !transaction.docChanged)) return value;
    return { known, marks: build(transaction.state, known) };
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.marks),
});
