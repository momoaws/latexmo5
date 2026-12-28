import { t } from "@/lib/i18n";
import type { SpellLanguage } from "./spell-text";

/** A remark on a sentence; the places count in the text it was found in. */
export type GrammarRemark = {
  rule: string;
  from: number;
  to: number;
  message: string;
  /** What can stand there instead, only where that is certain. */
  insert?: string;
};

/** Words a sentence of a German text rarely ends with, although a dot follows them. */
const SHORT =
  /^(bzw|usw|etc|vgl|ggf|evtl|bspw|insb|inkl|exkl|sog|resp|entspr|engl|dt|franz|lat|griech|allg|bes|urspr|zzgl|abzgl|max|min|ca|ff|al|vs|approx|incl|resp|cf|eds?|hrsg|aufl|jh|jhd|mio|mrd|std|sek|tel|sect?|figs?|abb|tab|kap|abs|nr|art|dept|univ|eq|eqs|vol|no|pp?|ph|dr|prof|dipl|ing|st|jr|sr|inc|ltd|co|corp|e\.g|i\.e|z\.B|d\.h)$/i;

type Sentence = { text: string; from: number };

/** Sentences of a paragraph; the last one may still be without its full stop. */
export function sentences(text: string): Sentence[] {
  const found: Sentence[] = [];
  let from = 0;
  for (const match of text.matchAll(/[.!?…]["“”»)\]]*(?=\s+["„“»(]?[\p{Lu}\d])/gu)) {
    const word = /([\p{L}.]+)$/u.exec(text.slice(from, match.index))?.[1] ?? "";
    // "Dr. Meier", "A. Müller", "am 5. Januar".
    if (text[match.index] === "." && (word.length === 1 || SHORT.test(word) || /\d$/.test(text.slice(0, match.index))))
      continue;
    const to = match.index + match[0].length;
    found.push({ text: text.slice(from, to), from });
    from = to + (/^\s+/.exec(text.slice(to))?.[0].length ?? 0);
  }
  if (text.slice(from).trim()) found.push({ text: text.slice(from), from });
  return found;
}

const finished = (sentence: string) => /[.!?]["“”»)\]]*\s*$/.test(sentence);

type Finder = (text: string, report: (remark: GrammarRemark) => void) => void;

/** Looks for a pattern; `answer` says what is wrong with a match, or nothing. */
function pattern(
  rule: string,
  expression: RegExp,
  answer: (match: RegExpMatchArray, text: string) => { message: string; insert?: string; at?: [number, number] } | null,
): Finder {
  return (text, report) => {
    for (const match of text.matchAll(expression)) {
      const start = match.index ?? 0;
      const found = answer(match, text);
      if (!found) continue;
      const { at = [0, match[0].length], ...rest } = found;
      report({ rule, from: start + at[0], to: start + at[1], ...rest });
    }
  };
}

const like = (sample: string, word: string) =>
  /^\p{Lu}/u.test(sample) ? word.charAt(0).toUpperCase() + word.slice(1) : word;

/** What may follow "im Folgenden" and its like when they stand alone and not before a noun. */
const ALONE =
  "(?=\\s*[,.;:]|\\s+(?:ist|sind|wird|werden|wurde|wurden|kann|können|soll|sollen|hat|haben|zeigt|zeigen|als|auf|aus|nur|kurz|näher|zu)(?!\\p{L}))";

/** Fixed expressions: what is written, and what is right. */
const EXPRESSIONS: Array<[string, (parts: string[]) => string]> = [
  ["einzigste([nrsm]?)", ([, end]) => `einzige${end}`],
  ["in keinster Weise", () => "in keiner Weise"],
  ["(best)möglichst(e[nrsm]?)", ([, , end]) => `bestmöglich${end}`],
  ["(optimal|maximal|minimal)st(e[nrsm]?)", ([, word, end]) => `${word}${end}`],
  ["des öfteren", () => "des Öfteren"],
  [`des weiteren${ALONE}`, () => "des Weiteren"],
  [`im (wesentlichen|allgemeinen|einzelnen|folgenden|besonderen|übrigen)${ALONE}`, ([, word]) => `im ${like("X", word ?? "")}`],
  ["(der|die|das|den|dem|des) (selbe[nrsm]?)", ([, first, second]) => `${first}${second}`],
  ["diesen Jahres", () => "dieses Jahres"],
  ["meines Erachtens nach", () => "meines Erachtens"],
  ["nichts ?desto trotz|nichts desto ?trotz", () => "nichtsdestotrotz"],
  ["in wie ?fern|inwie fern", () => "inwiefern"],
  ["unter anderen(?=\\s*[,.;])", () => "unter anderem"],
  ["zu mindestens", () => "mindestens"],
];

/** Clauses that need a comma before their first word, and words that may stand before it without. */
const NO_COMMA_BEFORE =
  /^(so|ohne|als|anstatt|statt|außer|und|oder|sowie|bzw|beziehungsweise|nur|auch|bis|aber|denn|sondern|wie|nicht|insbesondere|zumal|vor allem|allein|selbst|gerade|weder|noch|etwa|kaum|eben|genau|vielleicht|wohl|besonders|teils|teilweise|zum teil|schon|bereits|doch|hauptsächlich|vermutlich|wahrscheinlich|möglicherweise|vorausgesetzt|angenommen|gesetzt|umso mehr|erst|immer|zwar|mal|dadurch|einerseits|andererseits|entweder|sowohl|auf|für|über|einfach|lediglich|ausschließlich|vorwiegend|vornehmlich|meist|oft|häufig|sogar|also|jedoch|allerdings|geschweige|kommt|hinzu)$/i;

const MONTHS =
  "Januar|Jänner|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember";
const PRONOUN = "er|sie|es|wir|ich|man|sich";
const COMPARED =
  "größer|kleiner|höher|niedriger|besser|schlechter|weniger|schneller|langsamer|stärker|schwächer|länger|kürzer|älter|jünger|häufiger|seltener|genauer|geringer|leichter|schwerer|teurer|günstiger|effizienter|einfacher|komplexer|wichtiger|deutlicher|mehr";

/** The same pattern, also at the start of a sentence; nothing else in it may change its case. */
const eitherCase = (expression: string) => {
  const first = (part: string) => `[${like("X", part.charAt(0))}${part.charAt(0)}]${part.slice(1)}`;
  const group = /^\(([^()]*)\)/.exec(expression);
  return group
    ? `(${(group[1] ?? "").split("|").map(first).join("|")})${expression.slice(group[0].length)}`
    : /^[^(]*\|/.test(expression)
      ? expression.split("|").map(first).join("|")
      : first(expression);
};
const expressionAnswer = (right: (parts: string[]) => string) => (match: RegExpMatchArray) => {
  const insert = like(match[0], right(match.map((part) => part ?? "")));
  return { message: t("Richtig ist „{0}“.", insert), insert };
};

const GERMAN: Finder[] = [
  // das or dass -----------------------------------------------------------------------------
  pattern(
    "das-dass",
    new RegExp(
      `(?<=(?<!\\p{L})(?:zeig(?:en|t|te|ten)|bedeutet|bedeuten|glaub(?:en|t|te|ten)|mein(?:en|t|te|ten)|sag(?:en|t|te|ten)|hoff(?:en|t|te|ten)|vermut(?:en|et|ete)|angenommen|festgestellt|gezeigt|ergab|ergibt|ergeben|beweist|belegt|belegen|betont|betonen|fest|davon aus|dazu|dafür|dadurch|darauf|daran|darin|damit|heißt|folgt|erklärt|behauptet|argumentiert|argumentieren|berichten|berichtet|deutlich|klar|wichtig|möglich|sicher|bekannt)\\s*,\\s)das(?=\\s+(?:der|die|den|dem|das|ein|eine|einer|er|wir|ich|man|sich|diese[rs]?|kein|keine|alle|viele|jede[rs]?)(?!\\p{L}))`,
      "giu",
    ),
    (match) => ({ message: t("Hier leitet das Wort einen Nebensatz ein: „dass“ mit zwei s."), insert: like(match[0], "dass") }),
  ),
  pattern("das-dass", new RegExp(`(?<!\\p{L})(ohne|anstatt|so) das(?=\\s+(?:${PRONOUN}|die|der)(?!\\p{L}))`, "gu"), (match) =>
    match[1] === "so" && /^\s+(die|der)/.test(match.input?.slice((match.index ?? 0) + match[0].length) ?? "")
      ? null
      : { message: t("Hier leitet das Wort einen Nebensatz ein: „dass“ mit zwei s."), insert: `${match[1]} dass` },
  ),
  pattern("das-dass", /(?<!\p{L})dass(?=\s+(?:ist|sind|war|heißt|wird|wurde|hat|kann)\s)/giu, (match) => ({
    message: t("Hier ist „das“ gemeint, mit einem s."),
    insert: like(match[0], "das"),
  })),
  // Commas ----------------------------------------------------------------------------------
  pattern("comma", /(?<=(\p{L}+))\s+(dass|weil|obwohl|sodass|wobei|wohingegen|sondern)(?!\p{L})/gu, (match, text) => {
    const before = text.slice(0, match.index);
    const two = /(\p{L}+)\s+(\p{L}+)$/u.exec(before);
    const word = two?.[2] ?? match[1] ?? "";
    if (match[2] !== "sondern" && (NO_COMMA_BEFORE.test(word) || (two && NO_COMMA_BEFORE.test(`${two[1]} ${two[2]}`)))) return null;
    if (word.length < 2 || !/\p{L}{2,}\s+\p{L}+$/u.test(before)) return null;
    return { message: t("Vor „{0}“ steht ein Komma.", match[2] ?? ""), insert: `, ${match[2]}` };
  }),
  pattern("comma", /(?<!\p{L})je\s+\p{Ll}+er\s[^,.;:]{3,80}?\s(desto|umso)\s/giu, (match) => {
    const at = match[0].lastIndexOf(match[1] ?? "") - 1;
    return { message: t("Vor „{0}“ steht ein Komma.", match[1] ?? ""), insert: `, ${match[1]}`, at: [at, at + 1 + (match[1]?.length ?? 0)] };
  }),
  pattern(
    "comma",
    /(?<=(\p{L}{2,}))\s+um(?=\s(?:die|den|das|eine|einen|ein|diese[ns]?|den|dabei|so|sie|ihn|es)\s(?:[\p{L}-]+\s){0,6}zu\s\p{Ll}+e?n\s*(?:[.,;:]|$))/gu,
    (match, text) => {
      const start = Math.max(text.lastIndexOf(".", match.index), text.lastIndexOf(",", match.index)) + 1;
      if (/^(und|oder|nur|auch|sondern|aber|als|nicht|rund)$/.test(match[1] ?? "")) return null;
      if (/(?<!\p{L})(geht|ging|handelt|bitte[tn]?|bemüh|kümmer|sorg|kämpf|streit|wett)/u.test(text.slice(start, match.index))) return null;
      return { message: t("Vor „{0}“ steht ein Komma.", "um … zu"), insert: ", um" };
    },
  ),
  // Cases and comparisons -------------------------------------------------------------------
  pattern("case", /(?<!\p{L})(wegen|aufgrund|anhand|mithilfe|infolge|innerhalb|außerhalb|anstelle|hinsichtlich|bezüglich|angesichts)\s+(dem|einem|diesem|unserem|ihrem|seinem)(?!\p{L})/giu, (match) => ({
    message: t("Nach „{0}“ steht der Genitiv: „{1}“ statt „{2}“.", match[1] ?? "", (match[2] ?? "").replace(/em$/, "es"), match[2] ?? ""),
  })),
  pattern("case", /(?<!\p{L})(mit|von|bei|zu|aus)\s+(das|die)(?=\s+\p{Lu})/gu, (match) => ({
    message: t("Nach „{0}“ steht der Dativ, „{1}“ passt hier nicht.", match[1] ?? "", match[2] ?? ""),
    ...(match[2] === "das" ? { insert: `${match[1]} dem` } : {}),
  })),
  pattern("case", /(?<!\p{L})(für|durch|gegen)\s+(dem|einem|diesem)(?=\s+\p{Lu})/gu, (match) => ({
    message: t("Nach „{0}“ steht der Akkusativ, „{1}“ passt hier nicht.", match[1] ?? "", match[2] ?? ""),
  })),
  pattern("comparison", new RegExp(`(?<!(?:nicht|immer|genauso|ebenso)\\s)(?<!\\p{L})(${COMPARED})\\s+wie(?!\\p{L}| folgt| oben| bisher| vorher| zuvor| früher| üblich| möglich| nötig)`, "gu"), (match) => ({
    message: t("Nach „{0}“ steht „als“, nicht „wie“.", match[1] ?? ""),
    insert: `${match[1]} als`,
  })),
  // Confused words --------------------------------------------------------------------------
  pattern("confused", /(?<!(?:ihr|Ihr)\s)(?<!\p{L})seid(?=\s+(?:\d{4}|dem|der|den|einem|einer|einigen|langem|kurzem|Beginn|Anfang|Mitte|Ende|Jahren|mehreren|vielen|über|etwa)(?!\p{L}))/giu, (match) => ({
    message: t("Zeitangaben stehen mit „seit“, „seid“ gehört zu „sein“."),
    insert: like(match[0], "seit"),
  })),
  pattern("confused", /(?<!\p{L})mann(?!\p{L})/gu, () => ({ message: t("Gemeint ist „man“."), insert: "man" })),
  pattern("confused", /(?<!\p{L})wir\s+(hat|ist|wird|muss|soll|habt|seid)(?!\p{L})/giu, (match) => ({
    message: t("„{0}“ und „{1}“ passen nicht zusammen.", "wir", match[1] ?? ""),
  })),
  // The subject stands first and belongs to a verb that cannot have it as its object.
  pattern("agreement", /^Die\s+(\p{Lu}\p{Ll}+(?:nisse|ungen|heiten|keiten|ionen|itäten|schaften|daten)|Daten)\s+(ist|war|wurde)(?=\s)/gu, (match) => {
    const right = { ist: "sind", war: "waren", wurde: "wurden" }[match[2] ?? ""] ?? "";
    return { message: t("„{0}“ und „{1}“ passen nicht zusammen.", match[1] ?? "", match[2] ?? ""), insert: `Die ${match[1]} ${right}` };
  }),
  ...EXPRESSIONS.map(([expression, right]) =>
    // Upper case counts except in the first letter, because it is what some of these are about.
    pattern("expression", new RegExp(`(?<!\\p{L})(?:${eitherCase(expression)})(?!\\p{L})`, "gu"), expressionAnswer(right)),
  ),
  // Dates -----------------------------------------------------------------------------------
  pattern("date", new RegExp(`(?<=(?<!\\p{L})(?:am|vom|zum|bis|dem|den|der)\\s)(\\d{1,2})\\s+(${MONTHS})(?!\\p{L})`, "gu"), (match) => ({
    message: t("Nach der Zahl des Tages steht ein Punkt."),
    insert: `${match[1]}. ${match[2]}`,
  })),
  pattern("in-year", /(?<!\p{L})[Ii]n ((?:19|20)\d\d)(?![\d.,]*\s+\p{Lu}|\d|[-–/])/gu, (match) => ({
    message: t("Im Deutschen heißt es „im Jahr {0}“ oder nur „{0}“.", match[1] ?? ""),
    insert: like(match[0], `im Jahr ${match[1]}`),
  })),
  // Style -----------------------------------------------------------------------------------
  pattern("filler", /(?<!\p{L})(irgendwie|quasi|sozusagen|eigentlich|gewissermaßen|natürlich|selbstverständlich|halt|einfach mal)(?!\p{L})/gu, (match, text) =>
    // "natürliche Sprache" and "natürlich vorkommend" mean something.
    match[1] === "natürlich" && /^\s+\p{Ll}+(end|t)e?[nrsm]?(?!\p{L})/u.test(text.slice((match.index ?? 0) + match[0].length))
      ? null
      : { message: t("Füllwort: Der Satz sagt ohne „{0}“ meist dasselbe.", match[1] ?? "") },
  ),
  pattern("colloquial", /(?<!\p{L})(krieg(?:t|en|te|ten)|super|mega|total|ein bisschen|jede Menge|Sinn macht|macht (?:keinen |wenig )?Sinn|rausfinden|herumprobieren|nen|nochmal)(?!\p{L})/gu, (match) => ({
    message: t("„{0}“ klingt umgangssprachlich.", match[1] ?? ""),
  })),
  pattern("redundant", /(?<!\p{L})(bereits schon|schon bereits|wieder erneut|erneut wieder|nochmals wiederhol\p{Ll}+|vielleicht eventuell|eventuell vielleicht|möglicherweise vielleicht|kann möglicherweise|zusätzlich noch|einzig und allein|vorprogrammiert|aufoktroyier\p{Ll}+|LCD-Display|HIV-Virus|PIN-Nummer|ISBN-Nummer)(?!\p{L})/gu, (match) => ({
    message: t("„{0}“ sagt dasselbe doppelt.", match[1] ?? ""),
  })),
];

const PAIRS: Array<[RegExp, RegExp, string, string]> = [
  [/(?<!\p{L})weder(?!\p{L})/iu, /(?<!\p{L})noch(?!\p{L})/iu, "weder", "noch"],
  [/(?<!\p{L})sowohl(?!\p{L})/iu, /(?<!\p{L})(als|wie)(?!\p{L})/iu, "sowohl", "als auch"],
  [/(?<!\p{L})entweder(?!\p{L})/iu, /(?<!\p{L})oder(?!\p{L})/iu, "entweder", "oder"],
];

/** Repeating these is good German: "Menschen, die die Studie …". */
const MAY_REPEAT: Record<SpellLanguage, RegExp> = {
  de: /^(die|der|das|den|dem|des|sie|ihr|ihnen|denen|deren|sich|was|wir|ab|zu|an|bla|x)$/i,
  en: /^(that|had|her|is|do|very|x|bla|blah)$/i,
};
const LONG: Record<SpellLanguage, number> = { de: 45, en: 45 };
/** A sentence may well begin like the one before with one of these. */
const COMMON_START =
  /^(der|die|das|ein|eine|the|a|an|in|im|this|dies|diese|dieser|x|autor|abbildung|tabelle|figure|table|\p{L})$/iu;

/** What rules can tell about a text for certain or nearly so, without any dictionary or network. */
export function findByRules(text: string, language: SpellLanguage): GrammarRemark[] {
  const found: GrammarRemark[] = [];
  const report = (remark: GrammarRemark) => found.push(remark);
  for (const match of text.matchAll(/(?<![\p{L}\p{N}-])(\p{L}{2,})\s+(\1)(?![\p{L}\p{N}_-])/giu)) {
    const [whole, first = "", second = ""] = match;
    if (MAY_REPEAT[language].test(first) || (first !== second && !/^\p{Lu}\p{Ll}/u.test(first))) continue;
    if (first !== second && first.toLowerCase() !== second) continue;
    report({
      rule: "repeated",
      from: match.index,
      to: match.index + whole.length,
      message: t("„{0}“ steht zweimal hintereinander.", first),
      insert: first,
    });
  }
  for (const match of text.matchAll(/(?<=\p{Ll}{3})([.!?,;])(?=\p{Lu}\p{Ll}{2})|(?<=\p{Ll}{3})([,;])(?=\p{Ll}{2})/gu)) {
    // An address, a list of values or the name of a file.
    const token = `${/\S*$/.exec(text.slice(0, match.index))?.[0] ?? ""}${/^\S*/.exec(text.slice(match.index))?.[0] ?? ""}`;
    if (/[@{}/_=<>]|[.,;]\p{L}[^\s]*[.,;]\p{L}/u.test(token)) continue;
    report({
      rule: "missing-space",
      from: match.index,
      to: match.index + 1,
      message: t("Nach dem Satzzeichen fehlt ein Leerzeichen."),
      insert: `${match[0]} `,
    });
  }
  for (const match of text.matchAll(/(?<=\p{L})(\.\.)(?=\s|$)/gu))
    report({ rule: "double-dot", from: match.index, to: match.index + 2, message: t("Hier stehen zwei Punkte."), insert: "." });
  for (const match of text.matchAll(/(?<=(?<![\p{L}.])(\p{Ll}{5,})[.!?]\s)(\p{Ll}{3,})(?![\p{L}-])/gu)) {
    if (SHORT.test(match[1] ?? "") || /^(von|van|der|del)$/.test(match[2] ?? "")) continue;
    report({
      rule: "sentence-start",
      from: match.index,
      to: match.index + match[0].length,
      message: t("Ein neuer Satz beginnt mit einem Großbuchstaben."),
      insert: like("X", match[0]),
    });
  }

  const list = sentences(text);
  let starts: string[] = [];
  for (const { text: sentence, from } of list) {
    const at = (remark: GrammarRemark) => report({ ...remark, from: from + remark.from, to: from + remark.to });
    if (language === "de") for (const finder of GERMAN) finder(sentence, at);
    const words = sentence.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];
    const first = words[0] ?? "";
    if (words.length > LONG[language] && finished(sentence))
      at({
        rule: "long-sentence",
        from: 0,
        to: /^\S+(\s+\S+)?/.exec(sentence)?.[0].length ?? 1,
        message: t("Dieser Satz hat {0} Wörter. Zwei kürzere lesen sich leichter.", words.length),
      });
    if (language === "de" && finished(sentence))
      for (const [one, other, name, missing] of PAIRS) {
        const match = one.exec(sentence);
        if (match && !other.test(sentence.slice(match.index + match[0].length)))
          at({
            rule: "pair",
            from: match.index,
            to: match.index + match[0].length,
            message: t("Zu „{0}“ fehlt in diesem Satz „{1}“.", name, missing),
          });
      }
    starts = first && starts[0] === first ? [...starts, first] : [first];
    if (starts.length === 3 && !COMMON_START.test(first))
      at({
        rule: "same-start",
        from: 0,
        to: first.length,
        message: t("Drei Sätze hintereinander beginnen mit „{0}“.", first),
      });
  }
  return found.sort((a, b) => a.from - b.from);
}
