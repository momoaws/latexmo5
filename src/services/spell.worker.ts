import type { Hunspell } from "hunspell-wasm";
import { EXTRA_WORDS, isCorrect, suggestionsFor, type Dictionary } from "./spell-rules";
import type { SpellLanguage } from "./spell-text";

/** Asks for unknown words of a list, or for corrections of one word. */
export type SpellRequest = { id: number; language: SpellLanguage } & (
  | { kind: "check"; words: Array<{ word: string; after: string }> }
  | { kind: "suggest"; word: string }
);
export type SpellAnswer = { id: number; result?: string[]; wrong?: boolean[]; error?: string };

/** The dictionaries lie in files of their own and are only fetched for the language in use. */
const SOURCES: Record<SpellLanguage, () => Promise<Array<{ aff: string; dic: string }>>> = {
  de: async () => [
    {
      aff: (await import("../../node_modules/dictionary-de/index.aff?raw")).default,
      dic: (await import("../../node_modules/dictionary-de/index.dic?raw")).default,
    },
  ],
  en: async () => [
    {
      aff: (await import("../../node_modules/dictionary-en/index.aff?raw")).default,
      dic: (await import("../../node_modules/dictionary-en/index.dic?raw")).default,
    },
    {
      aff: (await import("../../node_modules/dictionary-en-gb/index.aff?raw")).default,
      dic: (await import("../../node_modules/dictionary-en-gb/index.dic?raw")).default,
    },
  ],
};

const loaded = new Map<SpellLanguage, Promise<Dictionary>>();

function dictionary(language: SpellLanguage): Promise<Dictionary> {
  let ready = loaded.get(language);
  if (!ready) {
    ready = (async () => {
      const [{ createHunspellFromStrings }, sources] = await Promise.all([
        import("hunspell-wasm"),
        SOURCES[language](),
      ]);
      const engines: Hunspell[] = [];
      for (const { aff, dic } of sources) engines.push(await createHunspellFromStrings(aff, dic));
      for (const word of EXTRA_WORDS[language]) engines[0]?.addWord(word);
      return {
        has: (word) => engines.some((engine) => engine.testSpelling(word)),
        suggest: (word) => [...new Set(engines.flatMap((engine) => engine.getSpellingSuggestions(word)))],
      };
    })();
    ready.catch(() => loaded.delete(language)); // a lost connection is tried again next time
    loaded.set(language, ready);
  }
  return ready;
}

self.addEventListener("message", (event: MessageEvent<SpellRequest>) => {
  const request = event.data;
  void (async () => {
    let answer: SpellAnswer;
    try {
      const words = await dictionary(request.language);
      answer =
        request.kind === "check"
          ? {
              id: request.id,
              wrong: request.words.map(({ word, after }) => !isCorrect(words, request.language, word, after)),
            }
          : { id: request.id, result: suggestionsFor(words, request.word) };
    } catch (error) {
      answer = { id: request.id, error: error instanceof Error ? error.message : String(error) };
    }
    self.postMessage(answer);
  })();
});
