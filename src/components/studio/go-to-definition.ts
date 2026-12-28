import { StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet } from "@codemirror/view";
import { linkAt, linksIn, targetOf, type Link, type Target } from "@/services/definition";
import { findMainFile } from "@/services/migrate";

type Sources = () => { file: string; files: Record<string, string> };
export type Goto = (link: Link, target: Target | null) => void;

/** The key that turns a click into a jump: on a Mac Ctrl+click opens the context menu. */
const isMac = () => /Mac|iP(?:hone|ad)/.test(navigator.platform);
const withKey = (event: MouseEvent | KeyboardEvent) => (isMac() ? event.metaKey : event.ctrlKey);

const setLink = StateEffect.define<{ from: number; to: number } | null>();
const linkMark = Decoration.mark({ class: "cm-goto-link" });
const linkField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, transaction) {
    let next = transaction.docChanged ? Decoration.none : value;
    for (const effect of transaction.effects)
      if (effect.is(setLink))
        next = effect.value
          ? Decoration.set([linkMark.range(effect.value.from, effect.value.to)])
          : Decoration.none;
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/** Jumps from the place `at` to what it names. False when nothing there leads anywhere. */
export function goToDefinition(view: EditorView, sources: Sources, go: Goto, at?: number): boolean {
  const { file, files } = sources();
  const now = { ...files, [file]: view.state.doc.toString() };
  const link = linkAt(now, findMainFile(now), file, at ?? view.state.selection.main.head);
  if (!link) return false;
  const target = targetOf(now, link);
  // \textbf and \begin{center} come with LaTeX; the click then does what it always did.
  if (!target && (link.kind === "macro" || link.kind === "environment")) return false;
  go(link, target);
  return true;
}

/** Ctrl/⌘ + click on a reference, citation, file name or own command jumps to where it is defined. */
export function definitionLinks(sources: Sources, go: Goto): Extension {
  return [
    linkField,
    ViewPlugin.define(
      (view) => {
        let read: { doc: unknown; files: unknown; links: Link[] } | null = null;
        let shown = "";
        /** Read once per text and only while the key is held, never while typing. */
        const linkUnder = (at: number) => {
          const { file, files } = sources();
          const now = { ...files, [file]: view.state.doc.toString() };
          const main = findMainFile(now);
          if (read?.doc !== view.state.doc || read.files !== files)
            read = { doc: view.state.doc, files, links: linksIn(now, main, file) };
          const link = linkAt(now, main, file, at, read.links);
          if (!link || link.kind === "file" || link.kind === "label" || link.kind === "cite") return link;
          return targetOf(now, link) ? link : null;
        };
        const show = (link: { from: number; to: number } | null) => {
          const next = link && link.to > link.from ? `${link.from}-${link.to}` : "";
          if (next === shown) return;
          shown = next;
          view.dispatch({ effects: setLink.of(next ? link : null) });
        };
        const release = (event: KeyboardEvent) => {
          if (!withKey(event)) show(null);
        };
        const leave = () => show(null);
        window.addEventListener("keyup", release);
        window.addEventListener("blur", leave);
        return {
          show,
          linkUnder,
          update(update: { docChanged: boolean }) {
            if (update.docChanged) shown = "";
          },
          destroy() {
            window.removeEventListener("keyup", release);
            window.removeEventListener("blur", leave);
          },
        };
      },
      {
        eventHandlers: {
          mousemove(event, view) {
            if (!withKey(event)) return this.show(null);
            const at = view.posAtCoords({ x: event.clientX, y: event.clientY });
            this.show(at === null ? null : this.linkUnder(at));
          },
          mouseleave() {
            this.show(null);
          },
          mousedown(event, view) {
            if (event.button !== 0 || !withKey(event) || event.shiftKey || event.altKey) return false;
            const at = view.posAtCoords({ x: event.clientX, y: event.clientY });
            if (at === null || !goToDefinition(view, sources, go, at)) return false;
            this.show(null);
            event.preventDefault();
            return true;
          },
        },
      },
    ),
  ];
}
