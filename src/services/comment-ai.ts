import { locateComment, type Thread } from "./comments";
import type { Message } from "./gemini";
import { plainMentions } from "./mentions";

/** So much text around the comment goes to the AI; enough for a chapter, small enough to be quick. */
const EXCERPT = 40_000;

/** The part of the file around the comment, cut at line breaks. */
export function excerptAround(text: string, line: number, limit = EXCERPT): string {
  if (text.length <= limit) return text;
  const lines = text.split("\n");
  let first = Math.max(0, Math.min(line, lines.length) - 1);
  let last = first;
  let size = (lines[first] ?? "").length;
  for (;;) {
    const above = first > 0 ? (lines[first - 1] ?? "").length + 1 : Infinity;
    const below = last < lines.length - 1 ? (lines[last + 1] ?? "").length + 1 : Infinity;
    if (size + Math.min(above, below) > limit) break;
    if (above <= below) {
      first--;
      size += above;
    } else {
      last++;
      size += below;
    }
  }
  return lines.slice(first, last + 1).join("\n");
}

/** What the AI gets to carry out a co-author's or reviewer's comment. */
export function commentRequest(
  thread: Thread,
  files: Record<string, string>,
): { messages: Message[]; files: Record<string, string> } {
  const text = files[thread.file] ?? "";
  const line = locateComment(text, thread.line, thread.quote);
  const talk = [thread, ...thread.replies]
    .map((item) => `${item.author_name}: ${plainMentions(item.body)}`)
    .join("\n");
  return {
    files: { [thread.file]: excerptAround(text, line) },
    messages: [
      {
        role: "user",
        content: `Arbeite diesen Kommentar in den Text ein. Er steht in ${thread.file}, Zeile ${line}${
          thread.quote ? `, an der Stelle:\n„${thread.quote}“` : "."
        }\n\nKommentar und Antworten:\n${talk}\n\nÄndere nur, was der Kommentar verlangt, und nur in ${thread.file}. Liefere jede Änderung als diff-json Block mit einer kurzen, eindeutigen Originalstelle. Erfinde keine Quellen, Zahlen oder Ergebnisse. Schreibe den Kommentar selbst nie in den Text, auch nicht als Klammer oder Notiz. Verlangt der Kommentar etwas, das nicht im Text steht und das du nicht wissen kannst, etwa einen Messwert oder eine Quelle, liefere keinen diff-json Block und sag in einem Satz, was fehlt.`,
      },
    ],
  };
}
