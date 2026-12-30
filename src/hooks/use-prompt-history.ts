import { useRef, type KeyboardEvent } from "react";

type Field = HTMLTextAreaElement | HTMLInputElement;

/** Earlier prompts, oldest first: without empty ones, and one sent several times in a row only once. */
export const promptHistory = (prompts: string[]): string[] =>
  prompts.filter((text, i) => text.trim() && text !== prompts[i - 1]);

/**
 * Arrow up brings back earlier prompts, arrow down goes forward again and ends at the text that was
 * being written. In a field with several lines the arrows keep moving the cursor: only from the very
 * start of the text does arrow up reach for the history. After that both arrows step on until the
 * visitor edits the prompt or moves the cursor in it.
 */
export function usePromptHistory(
  value: string,
  setValue: (text: string) => void,
  prompts: () => string[],
) {
  const visit = useRef<{ list: string[]; at: number; draft: string } | null>(null);
  return (event: KeyboardEvent<Field>): void => {
    const up = event.key === "ArrowUp";
    if (!up && event.key !== "ArrowDown") return;
    if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    // An open list of characters (Japanese, Chinese …) uses the arrows itself.
    if (event.nativeEvent.isComposing) return;
    const field = event.currentTarget;
    const { selectionStart: from, selectionEnd: to } = field;
    let now = visit.current;
    if (now && (now.list[now.at] !== value || from !== value.length || to !== value.length))
      now = null;
    if (!now) {
      const free = field instanceof HTMLInputElement || (from === 0 && to === 0);
      if (!up || !free) return;
      const list = promptHistory(prompts());
      now = { list, at: list.length, draft: value };
    }
    const at = now.at + (up ? -1 : 1);
    if (at < 0) {
      // The oldest one stays; without this the cursor would jump and end the visit.
      if (now.list.length) event.preventDefault();
      return;
    }
    event.preventDefault();
    const text = now.list[at] ?? now.draft;
    visit.current = at < now.list.length ? { ...now, at } : null;
    setValue(text);
    // React writes the text after this handler; the cursor then belongs at its end.
    requestAnimationFrame(() => {
      if (field.value !== text) return;
      field.setSelectionRange(text.length, text.length);
      field.scrollTop = field.scrollHeight;
    });
  };
}
