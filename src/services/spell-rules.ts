import type { SpellLanguage } from "./spell-text";

/** What a dictionary must be able to answer. */
export type Dictionary = { has: (word: string) => boolean; suggest: (word: string) => string[] };

/** Terms of theses that the dictionaries lack; compounds with them are recognised too. */
export const EXTRA_WORDS: Record<SpellLanguage, string[]> = {
  de: [
    "Analyse", "Leitfaden", "Studierende", "Studierenden", "Preprint", "Framework", "Dataset",
    "Transformer", "Deep", "Learning", "Machine", "Benchmark", "Chatbot", "Prompt", "Embedding",
    "Workflow", "Paper", "Peer", "Review", "Tokenisierung", "Vorverarbeitung", "Overfitting",
    "Signifikanzniveau", "reproduzierbar", "Reproduzierbarkeit", "Generalisierbarkeit",
    "Operationalisierung", "operationalisiert", "Triangulation", "Validität", "Reliabilität",
    "z.B", "d.h", "u.a", "bzw", "vgl", "ca", "etc", "ggf", "usw", "Abb", "Tab", "Kap", "Abs", "Hrsg",
    "Aufl", "Nr", "bspw", "sog", "evtl", "inkl", "Prof", "Dr", "Bachelor", "Master", "of", "Science", "Sc", "Bd", "Jg", "Mio", "Mrd", "ff",
  ],
  en: [
    "dataset", "datasets", "preprint", "preprints", "benchmarking", "overfitting", "pretrained",
    "hyperparameter", "hyperparameters", "tokenization", "backpropagation", "workflow", "workflows",
    "metadata", "scalability", "reproducibility", "generalizability", "et", "al", "etc", "vs",
    "Fig", "Tab", "Eq", "Sec", "Ref", "cf",
  ],
};

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/**
 * Whether a word is right. On top of the dictionary: parts joined by hyphens, a part that is
 * completed later ("Vor- und Nachteile"), and German compounds the dictionary does not build.
 */
export function isCorrect(dictionary: Dictionary, language: SpellLanguage, word: string, after: string): boolean {
  const known = (item: string) => dictionary.has(item);
  if (known(word)) return true;
  if (after && known(`${word}${after}`)) return true;
  if (language === "de" && after === "-" && (isStem(known, word) || compound(known, word, true))) return true;
  if (word.includes("-"))
    return word.split("-").every((part, index, parts) => {
      if (part.length < 2 || part === part.toUpperCase()) return true;
      const cased = language === "de" ? [part, capital(part)] : [part];
      return cased.some(
        (item) =>
          known(item) || (language === "de" && (compound(known, item) || (index < parts.length - 1 && isStem(known, item)))),
      );
    });
  return language === "de" && compound(known, word);
}

/** The first part of a compound, with the letter that joins it: "Regressions", "Straßen". */
function isStem(known: (word: string) => boolean, part: string): boolean {
  const noun = capital(part);
  return known(noun) || (/(s|n|e)$/.test(noun) && noun.length > 4 && known(noun.slice(0, -1)));
}

/** "Regressionsanalyse": two known nouns of at least four letters each. */
function compound(known: (word: string) => boolean, word: string, stem = false): boolean {
  if (word.length < 9 || !/^\p{Lu}\p{Ll}+$/u.test(word)) return false;
  for (let at = 4; at <= word.length - 4; at++) {
    const rest = capital(word.slice(at));
    if ((known(rest) || (stem && isStem(known, rest))) && isStem(known, word.slice(0, at))) return true;
  }
  return false;
}

export function suggestionsFor(dictionary: Dictionary, word: string): string[] {
  return dictionary
    .suggest(word)
    .filter((item) => !item.startsWith("-") && !item.endsWith("-"))
    .slice(0, 6);
}
