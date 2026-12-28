import { Dialect, LocalLinter, createBinaryModuleFromUrl } from "harper.js";
import wasm from "../../node_modules/harper.js/dist/harper_wasm_bg.wasm?url";

/** English grammar with Harper, in a thread of its own; the text never leaves the browser. */
export type EnglishRemark = { rule: string; from: number; to: number; message: string; insert?: string };
export type EnglishRequest = { id: number; texts: string[]; british: boolean };
export type EnglishAnswer = { id: number; found?: EnglishRemark[][]; error?: string };

/** The app has its own spelling check and marks these itself, or a thesis breaks them on purpose. */
const UNWANTED = /^(SpellCheck|SplitWords|RepeatedWords|LongSentences|SentenceCapitalization|Spaces|EllipsisLength|UnclosedQuotes|AvoidCurses|Dashes|UseTitleCase|OrthographicConsistency|MergeWords|OxfordComma|MissingPreposition|MissingDeterminer|ForYourInformation|Expand.*|.*Currency.*)$/;
const KINDS = /^(Agreement|BoundaryError|Eggcorn|Grammar|Malapropism|Miscellaneous|Nonstandard|Punctuation|Redundancy|Typo|Usage|WordChoice|WordOrder|Style)$/;

let ready: Promise<LocalLinter> | null = null;

function linter(): Promise<LocalLinter> {
  ready ??= (async () => {
    const made = new LocalLinter({ binary: createBinaryModuleFromUrl(new URL(wasm, self.location.href).href), dialect: Dialect.American });
    await made.setup();
    return made;
  })();
  ready.catch(() => (ready = null)); // a lost connection is tried again next time
  return ready;
}

let british: boolean | null = null;

self.addEventListener("message", (event: MessageEvent<EnglishRequest>) => {
  const request = event.data;
  void (async () => {
    let answer: EnglishAnswer;
    try {
      const engine = await linter();
      if (british !== request.british) {
        british = request.british;
        await engine.setDialect(british ? Dialect.British : Dialect.American);
      }
      const found: EnglishRemark[][] = [];
      for (const text of request.texts) {
        const list: EnglishRemark[] = [];
        // Harper counts characters, JavaScript counts halves of the rare ones.
        const places: number[] = [];
        let at = 0;
        for (const char of text) {
          places.push(at);
          at += char.length;
        }
        places.push(at);
        for (const [rule, lints] of Object.entries(await engine.organizedLints(text, { language: "plaintext" })))
          for (const lint of lints) {
            if (UNWANTED.test(rule) || !KINDS.test(lint.lint_kind())) continue;
            const span = lint.span();
            const from = places[span.start] ?? 0;
            const to = places[span.end] ?? text.length;
            const best = lint.suggestions()[0];
            const better = best?.get_replacement_text() ?? "";
            const kind = best ? Number(best.kind()) : -1;
            list.push({
              rule,
              from,
              to,
              message: lint.message(),
              // 0 replaces, 1 removes, 2 puts something behind the passage.
              ...(kind === 0 ? { insert: better } : kind === 1 ? { insert: "" } : kind === 2 ? { insert: text.slice(from, to) + better } : {}),
            });
          }
        found.push(list);
      }
      answer = { id: request.id, found };
    } catch (error) {
      answer = { id: request.id, error: error instanceof Error ? error.message : String(error) };
    }
    self.postMessage(answer);
  })();
});
