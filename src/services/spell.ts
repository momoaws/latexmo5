import { t } from "@/lib/i18n";
import type { SpellAnswer, SpellRequest } from "./spell.worker";
import { sourceWords, type SourceWord, type SpellLanguage } from "./spell-text";

/** What the visitor chose; "auto" follows the document. */
export type SpellChoice = "auto" | SpellLanguage | "off";
export type Misspelling = { from: number; to: number; word: string; language: SpellLanguage };

const CHOICE_KEY = "latex-studio-spell";
const WORDS_KEY = "latex-studio-spell-words";

export function loadSpellChoice(): SpellChoice {
  try {
    const saved = localStorage.getItem(CHOICE_KEY);
    if (saved === "de" || saved === "en" || saved === "off") return saved;
  } catch {
    /* The default works without storage. */
  }
  return "auto";
}

export function saveSpellChoice(choice: SpellChoice): void {
  try {
    localStorage.setItem(CHOICE_KEY, choice);
  } catch {
    /* The choice still holds for this visit. */
  }
}

/** The visitor's own words, kept in this browser. */
export function loadOwnWords(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(WORDS_KEY) ?? "[]");
    if (Array.isArray(saved)) return saved.filter((word): word is string => typeof word === "string");
  } catch {
    /* No own words. */
  }
  return [];
}

export function saveOwnWords(words: string[]): void {
  try {
    localStorage.setItem(WORDS_KEY, JSON.stringify(words));
  } catch {
    /* The words still hold for this visit. */
  }
}

/** Finds wrong words. Runs in this browser: the text never leaves it. */
export type SpellEngine = {
  wrong: (language: SpellLanguage, words: Array<{ word: string; after: string }>) => Promise<boolean[]>;
  suggest: (language: SpellLanguage, word: string) => Promise<string[]>;
};

let worker: Worker | null = null;
let count = 0;
const waiting = new Map<number, { done: (answer: SpellAnswer) => void; fail: (error: Error) => void }>();

type Question = SpellRequest extends infer R ? (R extends SpellRequest ? Omit<R, "id"> : never) : never;

function ask(question: Question): Promise<SpellAnswer> {
  return new Promise((done, fail) => {
    if (!worker) {
      worker = new Worker(new URL("./spell.worker.ts", import.meta.url), { type: "module" });
      worker.addEventListener("message", (event: MessageEvent<SpellAnswer>) => {
        const open = waiting.get(event.data.id);
        waiting.delete(event.data.id);
        if (event.data.error) open?.fail(new Error(event.data.error));
        else open?.done(event.data);
      });
      worker.addEventListener("error", () => {
        worker?.terminate();
        worker = null;
        for (const open of waiting.values()) open.fail(new Error(t("Die Rechtschreibprüfung ist abgebrochen.")));
        waiting.clear();
      });
    }
    const id = ++count;
    waiting.set(id, { done, fail });
    worker.postMessage({ ...question, id });
  });
}

/** Answers are remembered, so typing only asks about words that are new. */
const answers = new Map<string, boolean>();

export const browserEngine: SpellEngine = {
  async wrong(language, words) {
    const key = (item: { word: string; after: string }) => `${language}:${item.word}${item.after}`;
    const unknown = [...new Map(words.map((item) => [key(item), item])).entries()].filter(
      ([name]) => !answers.has(name),
    );
    if (unknown.length) {
      const answer = await ask({ kind: "check", language, words: unknown.map(([, item]) => ({ word: item.word, after: item.after })) });
      unknown.forEach(([name], index) => answers.set(name, answer.wrong?.[index] ?? false));
    }
    return words.map((item) => answers.get(key(item)) ?? false);
  },
  suggest: async (language, word) => (await ask({ kind: "suggest", language, word })).result ?? [],
};

/** Below this many words a paragraph says too little about its language. */
const MIN_WORDS = 6;

/**
 * The misspelled words of a source. With `mixed`, a paragraph that reads as the other language (the
 * English abstract of a German thesis) is checked in that language.
 */
export async function findMisspellings(
  text: string,
  language: SpellLanguage,
  options: { mixed: boolean; own: string[]; engine?: SpellEngine },
): Promise<Misspelling[]> {
  const engine = options.engine ?? browserEngine;
  const own = new Set(options.own.map((word) => word.toLowerCase()));
  const words = sourceWords(text).filter((item) => item.language !== "other" && !own.has(item.word.toLowerCase()));
  const spoken = (item: SourceWord): SpellLanguage =>
    item.language === "de" || item.language === "en" ? item.language : language;
  const wrongIn = async (list: SourceWord[], as: SpellLanguage) => {
    if (!list.length) return new Set<SourceWord>();
    const wrong = await engine.wrong(as, list);
    return new Set(list.filter((_, index) => wrong[index]));
  };

  const result: Misspelling[] = [];
  const add = (item: SourceWord, as: SpellLanguage) =>
    result.push({ from: item.from, to: item.to, word: item.word, language: as });

  const other: SpellLanguage = language === "de" ? "en" : "de";
  const foreign = words.filter((item) => spoken(item) === other);
  for (const item of await wrongIn(foreign, other)) add(item, other);

  const main = words.filter((item) => spoken(item) === language);
  const wrong = await wrongIn(main, language);
  const paragraphs = new Map<number, SourceWord[]>();
  for (const item of main) {
    const list = paragraphs.get(item.paragraph);
    if (list) list.push(item);
    else paragraphs.set(item.paragraph, [item]);
  }
  const doubtful = options.mixed
    ? [...paragraphs.values()].filter(
        (list) => list.length >= MIN_WORDS && list.filter((item) => wrong.has(item)).length > list.length * 0.35,
      )
    : [];
  const wrongOther = await wrongIn(doubtful.flat(), other);
  const switched = new Set(
    doubtful
      .filter(
        (list) =>
          list.filter((item) => wrongOther.has(item)).length * 2 < list.filter((item) => wrong.has(item)).length,
      )
      .flat(),
  );
  for (const item of wrong) if (!switched.has(item)) add(item, language);
  for (const item of wrongOther) if (switched.has(item)) add(item, other);
  return result.sort((a, b) => a.from - b.from);
}
