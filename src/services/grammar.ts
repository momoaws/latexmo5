import { language as interfaceLanguage, t } from "@/lib/i18n";
import { lineRules, rulesOff } from "./check-rules";
import { findByRules, type GrammarRemark } from "./grammar-rules";
import type { EnglishAnswer, EnglishRemark, EnglishRequest } from "./grammar.worker";
import type { LintIssue } from "./latex-lint";
import { proseOf, type Prose } from "./prose";
import { documentLanguage, passageLanguage, type SpellLanguage } from "./spell-text";

/** Checks English paragraphs; null where that is not possible at the moment. */
export type EnglishEngine = (texts: string[], british: boolean) => Promise<EnglishRemark[][] | null>;

let worker: Worker | null = null;
let count = 0;
let failedAt = 0;
const waiting = new Map<number, (found: EnglishRemark[][] | null) => void>();

/** Harper weighs about 8 MB, so it is only fetched for English text and never on saved data. */
export const browserEnglish: EnglishEngine = (texts, british) => {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (connection?.saveData || Date.now() - failedAt < 60_000) return Promise.resolve(null);
  return new Promise((done) => {
    if (!worker) {
      const made = new Worker(new URL("./grammar.worker.ts", import.meta.url), { type: "module" });
      worker = made;
      made.addEventListener("message", (event: MessageEvent<EnglishAnswer>) => {
        if (event.data.error) failedAt = Date.now();
        waiting.get(event.data.id)?.(event.data.found ?? null);
        waiting.delete(event.data.id);
      });
      made.addEventListener("error", () => {
        failedAt = Date.now();
        made.terminate();
        worker = null;
        for (const open of waiting.values()) open(null);
        waiting.clear();
      });
    }
    const id = ++count;
    waiting.set(id, done);
    worker.postMessage({ id, texts, british } satisfies EnglishRequest);
  });
};

/** What was found in a paragraph is remembered, so typing only checks the one being written. */
const MAX_REMEMBERED = 4000;
const remembered = new Map<string, GrammarRemark[]>();
const english = new Map<string, EnglishRemark[]>();
const spokenIn = new Map<string, SpellLanguage | "unsure">();
function remember<T>(store: Map<string, T>, key: string, value: T): T {
  if (store.size >= MAX_REMEMBERED) store.clear();
  store.set(key, value);
  return value;
}

/** Below this many words a paragraph says too little about its language, or is no sentence. */
const MIN_WORDS = 4;

function languageOf(prose: Prose, spoken: SpellLanguage | "other"): SpellLanguage | null {
  if (prose.language) return prose.language === "other" ? null : prose.language;
  const known = spokenIn.get(prose.text);
  const read = known ?? remember(spokenIn, prose.text, passageLanguage(prose.text) ?? "unsure");
  if (read !== "unsure") return read;
  return spoken === "other" ? null : spoken;
}

/** Puts a remark back to its place in the source; null when it speaks about a substitute. */
function placed(prose: Prose, source: string, remark: GrammarRemark): Omit<LintIssue, "severity"> | null {
  const { from: start, to: end, rule, message } = remark;
  if (end <= start || prose.holes.slice(start, end).some(Boolean)) return null;
  const from = prose.starts[start] ?? 0;
  const to = prose.ends[end - 1] ?? from;
  const written = source.slice(from, to);
  // Only where the source reads like the print can the passage be replaced as a whole.
  const plain = written.replace(/\s+/g, " ") === prose.text.slice(start, end);
  if (remark.insert === undefined || !plain) return { rule, from, to, message };
  // Line breaks of the source stay when the correction has as many gaps.
  const gaps = written.match(/\s+/g) ?? [];
  const parts = remark.insert.split(" ");
  const insert = parts.length === gaps.length + 1 ? parts.reduce((all, part, i) => all + (gaps[i - 1] ?? " ") + part) : remark.insert;
  return { rule, from, to, message, fix: { label: insert.trim() ? t("Durch „{0}“ ersetzen", remark.insert.trim()) : t("Entfernen"), insert } };
}

const STYLE = /^(filler|colloquial|redundant|long-sentence|same-start|in-year)$/;

/** The remarks on grammar and style of one .tex file. Runs in this browser: no text leaves it. */
export async function findGrammar(
  source: string,
  main: string,
  engine: EnglishEngine = browserEnglish,
): Promise<LintIssue[]> {
  const off = rulesOff(main);
  const quiet = lineRules(source);
  const spoken = documentLanguage(main, source.slice(0, 20_000));
  const british = /\b(british|ukenglish|UKenglish|australian)\b/.test(main.slice(0, 5000));
  const tongue = interfaceLanguage();
  const parts = proseOf(source)
    .filter((prose) => (prose.text.match(/\p{L}{2,}/gu)?.length ?? 0) >= MIN_WORDS)
    .map((prose) => ({ prose, language: languageOf(prose, spoken) }));

  const issues: LintIssue[] = [];
  const add = (prose: Prose, remark: GrammarRemark, severity: LintIssue["severity"]) => {
    if (off.has(remark.rule)) return;
    const issue = placed(prose, source, remark);
    if (issue && !quiet(issue.rule, issue.from, issue.to)) issues.push({ ...issue, severity });
  };
  for (const { prose, language } of parts) {
    if (!language) continue;
    // The messages are remembered in the language of the interface.
    const key = `${tongue}${language}${prose.text}`;
    const found = remembered.get(key) ?? remember(remembered, key, findByRules(prose.text, language));
    for (const remark of found) add(prose, remark, STYLE.test(remark.rule) ? "info" : "warning");
  }

  if (!off.has("english")) {
    const texts = parts.filter((part) => part.language === "en").map((part) => part.prose);
    const keyOf = (prose: Prose) => `${british}${prose.text}`;
    const missing = [...new Set(texts.filter((prose) => !english.has(keyOf(prose))).map((prose) => prose.text))];
    if (missing.length) {
      const found = await engine(missing, british);
      found?.forEach((list, index) => remember(english, `${british}${missing[index]}`, list));
    }
    for (const prose of texts)
      for (const remark of english.get(keyOf(prose)) ?? [])
        add(prose, { ...remark, rule: `en-${remark.rule}` }, "warning");
  }
  return issues.sort((a, b) => a.from - b.from);
}
