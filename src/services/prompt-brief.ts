import { language, t } from "@/lib/i18n";
import { splitSections } from "./ai-context";
import { keepLanguage } from "./inline-actions";
import { findMainFile } from "./migrate";
import { documentLanguage } from "./spell-text";

/**
 * Turns whatever a visitor types into a complete request, without asking an AI for it: the words
 * decide what kind of task it is, the project supplies the place and the language. This takes no
 * noticeable time and no request from the visitor's allowance. The visitor's own words are sent
 * unchanged and always win; the chat shows what is added.
 */
export type Brief = {
  /** What the message was understood as; German, shown through `t()`. */
  label: string;
  /** Heading of the section around the cursor when it goes along, else "". */
  place: string;
  /** Instructions for the model, one per line, in the language of the interface: the chat shows them. */
  lines: string[];
};
export type BriefRequest = {
  text: string;
  files: Record<string, string>;
  active: string;
  /** Line of the cursor; without it no place is named. */
  line?: number;
};

type Kind = {
  id: string;
  label: string;
  /** Tested against lower-case words separated by single spaces, so " kürz" is a word's beginning. */
  sign: RegExp;
  task: string;
  /** Also fits a passage edited directly in the text, where only LaTeX may come back. */
  inline?: boolean;
  /** Works on text that is there already and keeps its language, even against the document's. */
  keeps?: boolean;
};

/** Most characters a brief adds; the project context gives up as much, so requests do not grow. */
export const BRIEF_ROOM = 900;

const OPEN: Kind = {
  id: "open",
  label: "Offene Anfrage",
  sign: /^/,
  task: "Erschließe aus Nachricht, Verlauf und Stelle, was am wahrscheinlichsten gemeint ist, und tu genau das. Nenne deine Annahme in einem Satz, wenn sie nicht offensichtlich ist.",
};

/** The first kind that fits is taken, so the more specific ones come first. */
export const KINDS: Kind[] = [
  {
    id: "continue",
    label: "Anschluss an die letzte Antwort",
    sign: /^ (?:ja|ok|okay|yes|gerne|genau|bitte|weiter|mach (?:das|es|weiter|so)|continue|go on|do it|noch ?mal|again|sure)(?: (?:ja|bitte|gerne|please|mach|das|es|so|weiter|genau|do|it|alles|all))* $/,
    task: "Die Nachricht bezieht sich auf deine letzte Antwort. Führe aus, was dort vorgeschlagen oder begonnen wurde, ohne es zu wiederholen.",
  },
  {
    // Whoever asks for corrections as well as a better style gets "revise".
    id: "proofread",
    label: "Rechtschreibung und Grammatik",
    sign: /^(?!.* (?:kürz|gekürzt|verkürz|shorten|übersetz|translat|kompilier|fehlermeldung|error|stil|style|verbesser|besser |überarbeit|umschreib|umformulier|formulier|schöner|akademischer|wissenschaftlicher|klarer|flüssiger|rewrite|rephrase|improve|polish|clearer))(?:.* (?:rechtschreib|orthogra|grammati|grammar|spelling|tippfehler|typos? |schreibfehler|zeichensetzung|interpunktion|punctuation|komma ?(?:fehler|setzung)|kommas )|(?!.* (?:quelle|beleg|zitat|zitier|literatur|tabelle|table |tikz|abbildung|figure |formel|gleichung|equation|code |citation|source)).* (?:korrigier|korrektur|proofread|correct (?:my|the|this) ))/,
    task: "Berichtige nur echte Fehler: Rechtschreibung, Grammatik, Zeichensetzung. Jedes richtige Wort bleibt stehen, auch wenn ein anderes schöner klänge; ein ungewöhnliches Wort lässt du stehen und nennst es nur; nichts umformulieren, nichts ergänzen, keine Aussage ändern. Lies jeden berichtigten Satz noch einmal ganz. Gibt es keinen Fehler, sage das. Fällt dir am Stil etwas auf, nenne es höchstens in einem Satz, ohne es zu ändern.",
    inline: true,
    keeps: true,
  },
  {
    id: "fix",
    label: "Fehler beheben",
    sign: / (?:fehlermeldung|kompilier|error|undefined|beheb|reparier|debug|fix )| (?:geht|funktioniert|klappt) (?:[^ ]+ )?nicht | (?:does not|doesn t|won t) (?:work|compile)/,
    task: "Finde zuerst die Ursache. Ändere nur, was zur Behebung nötig ist, und lass den übrigen Text unverändert.",
    inline: true,
    keeps: true,
  },
  {
    id: "translate",
    label: "Übersetzen",
    sign: / (?:übersetz|translat)| (?:ins|auf) (?:englische?|deutsche?) | into (?:english|german) /,
    task: "Übersetze sinngetreu in die Fachsprache des Gebiets. Zahlen, Formeln, Belege, Labels und Befehle bleiben gleich; ein Fachbegriff wird überall gleich übersetzt.",
    inline: true,
  },
  {
    id: "shorten",
    label: "Text kürzen",
    sign: / (?:kürz|gekürzt|verkürz|shorten|shorter|knapper|condense|straff)/,
    task: "Streiche Wiederholungen und Füllwörter zuerst. Jede Kernaussage, jede Zahl und jeder Beleg bleibt. Ohne Angabe zur Länge: etwa ein Drittel weniger.",
    inline: true,
    keeps: true,
  },
  {
    id: "sources",
    label: "Quellen und Belege",
    sign: / (?:quelle|beleg|zitat|zitier|zitation|literatur|citation|cite |citing|references |bibliograph|sources? )/,
    task: "Benenne, welche Aussage welchen Beleg hat oder braucht. Prüfe zuerst die Einträge der .bib-Datei. Sage offen, wo du keine sichere Quelle kennst.",
  },
  {
    id: "visual",
    label: "Tabelle, Grafik oder Formel",
    sign: / (?:tabelle|table |tikz|grafik|abbildung|figure |diagram|schaubild|plot |formel|gleichung|equation)/,
    task: "Erzeuge nur, was verlangt ist. Der Code muss ohne Nacharbeit übersetzen. Tabellen mit booktabs-Linien; Tabelle und Abbildung mit \\caption und \\label. Erkläre neue Formelzeichen. Nimm nur Zeilen, Orte und Werte auf, die in der Nachricht oder im Dokument stehen; eine kleine Tabelle ist richtig, wenn dort nur wenige stehen. Fehlende Werte bleiben sichtbar offen („--“).",
    inline: true,
  },
  {
    id: "review",
    label: "Prüfen und Rückmeldung geben",
    sign: / (?:prüf|überprüf|check|review|bewert|beurteil|kritisier|kritik|feedback|gutachten|schwäche|weakness|evaluate|assess)| was (?:fehlt|hältst|meinst)| (?:ist|sind) (?:das|die|der|mein|meine) .{0,60} (?:gut|ok|okay|richtig|korrekt|verständlich|schlüssig) /,
    task: "Nenne die höchstens fünf wichtigsten Punkte, den schwerwiegendsten zuerst. Je Punkt: genaue Stelle, Problem, Folge, konkreter Vorschlag. Kein allgemeines Lob. Ändere das Dokument nur, wenn es verlangt ist.",
  },
  {
    id: "structure",
    label: "Gliederung",
    sign: / (?:gliederung|gliedere|struktur|outline|structure|roter faden|roten faden|kapitelaufbau)/,
    task: "Gehe von der vorhandenen Gliederung und der Forschungsfrage aus. Begründe die Reihenfolge knapp und sage, was in jeden Teil gehört und was doppelt ist.",
  },
  {
    id: "revise",
    label: "Text überarbeiten",
    sign: / (?:verbesser|besser|überarbeit|umschreib|umformulier|formulier|schöner|akademischer|wissenschaftlicher|klarer|flüssiger|korrigier|korrektur|rewrite|rephrase|improve|polish|proofread|revise|better |clearer|schreib(?:e)? .{0,40} um |ersetz|änder|replace|change )/,
    task: "Überarbeite nur die gemeinte Stelle. Aussage, Zahlen, Belege und Fachbegriffe bleiben; Ton und Zeitform passen zum umgebenden Text.",
    inline: true,
    keeps: true,
  },
  {
    id: "write",
    label: "Neuen Text schreiben",
    sign: / (?:schreib|verfass|erstell|erzeug|generier|ergänz|füge?|einfüg|hinzufüg|mach|erweiter|ausbau|ausführlicher|länger|write|draft|create|generate|add|insert|make|expand|extend|section |abstract |zusammenfass|summar)/,
    task: "Baue auf dem auf, was im Dokument steht, in dessen Ton und Fachbegriffen, ohne es zu wiederholen. Schreibe konkret. Fehlt eine Angabe, die nur der Autor kennt, setze einen sichtbaren Platzhalter in eckigen Klammern.",
    inline: true,
  },
];
const EXPLAIN: Kind = {
  id: "explain",
  label: "Frage beantworten",
  sign: /^ (?:was|wie|warum|wieso|weshalb|wozu|wann|wo|wer|welche[rsnm]?|worin|what|how|why|when|where|who|which|erklär\p{L}*|explain) /u,
  task: "Beantworte die Frage im ersten Satz, danach die Begründung, bezogen auf dieses Dokument. Steht der Grund oder die Angabe nicht im Dokument, sage das und kennzeichne, was allgemeines Fachwissen ist. Ändere das Dokument nicht.",
};

const wordsOf = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;

/** A long message is mostly pasted text; what the visitor wants stands in its first or last line. */
function wish(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= 400) return trimmed;
  const lines = trimmed.split("\n");
  if (/:\s*$/.test(lines[0] ?? "")) return lines[0] ?? "";
  return `${(lines[0] ?? "").slice(0, 300)} ${lines.length > 1 ? (lines.at(-1) ?? "").slice(-200) : ""}`;
}

export function kindOf(text: string): Kind {
  const words = wordsOf(wish(text));
  const found = KINDS.find((kind) => kind.sign.test(words));
  // "How do I shorten this?" asks for advice; "What is missing?" and "Why this error?" do not.
  if (EXPLAIN.sign.test(words) && !["fix", "review", "sources"].includes(found?.id ?? ""))
    return EXPLAIN;
  return found ?? OPEN;
}

const LENGTH =
  /(?:\d+|ein(?:em|en|er)?|zwei|drei|vier|fünf|one|two|three|four|five)(?:\s*(?:-|–|bis|to)\s*\d+)?\s+(?:wörtern?|worten?|sätzen?|satz|absätzen?|absatz|zeichen|seiten?|stichpunkten?|words?|sentences?|paragraphs?|pages?|bullet points?)(?!\p{L})/iu;

/** The language the document is written in; texts for it use this one whatever the chat speaks. */
function documentRule(files: Record<string, string>): string {
  const spoken = documentLanguage(files[findMainFile(files)] ?? "", undefined, language());
  if (spoken === "en") return t("Text für das Dokument auf Englisch, sofern nicht anders verlangt.");
  if (spoken === "de") return t("Text für das Dokument auf Deutsch, sofern nicht anders verlangt.");
  return t(
    "Text für das Dokument in der Sprache, in der es geschrieben ist, sofern nicht anders verlangt.",
  );
}

/** An English abstract in a German thesis stays English, so existing text goes by its own language. */
const languageRule = (kind: Kind, files: Record<string, string>): string =>
  kind.keeps
    ? t("Geänderter Text bleibt in der Sprache, in der er jetzt dasteht, sofern nicht anders verlangt.")
    : documentRule(files);

/** The passage the cursor stands in: its section and how its paragraph begins. */
function placeOf(source: string, file: string, line: number): { title: string; start: string } {
  const title =
    splitSections(file, source).find((section) => line >= section.from && line <= section.to)
      ?.title ?? "";
  const lines = source.split("\n");
  let first = Math.min(line, lines.length) - 1;
  if (!lines[first]?.trim()) return { title, start: "" };
  const opens = (text = "") =>
    !text.trim() || /^\s*\\(?:part|chapter|(?:sub)*section|begin)\b/.test(text);
  while (first > 0 && !opens(lines[first]) && !opens(lines[first - 1])) first--;
  return {
    title,
    start: lines
      .slice(first, first + 3)
      .join(" ")
      .trim()
      .slice(0, 120),
  };
}

export function briefFor(request: BriefRequest): Brief {
  const kind = kindOf(request.text);
  const lines = [t(kind.task)];
  const length = LENGTH.exec(wish(request.text))?.[0];
  if (length) lines.push(t("Halte die verlangte Länge ein: {0}.", length));
  let place = "";
  const source = request.files[request.active];
  // A pasted passage is the place itself, and an answer to the last message has its own.
  const pasted = request.text.trim().includes("\n");
  if (request.line && source !== undefined && !pasted && kind.id !== "continue") {
    const { title, start } = placeOf(source, request.active, request.line);
    place = title.slice(0, 80);
    const spot = [
      t("{0}, Zeile {1}", request.active, request.line),
      place && t("Abschnitt „{0}“", place),
      start && t("Absatz ab „{0}“", start),
    ];
    lines.push(
      t(
        "Nennt die Nachricht keine andere Stelle, ist die am Cursor gemeint: {0}.",
        spot.filter(Boolean).join(", "),
      ),
    );
  }
  if (kind !== EXPLAIN) lines.push(languageRule(kind, request.files));
  return { label: kind.label, place, lines };
}

/** The message as the model gets it. */
export function withBrief(text: string, brief: Brief): string {
  return `${text}\n\n<auftrag>\n${brief.lines.map((line) => `- ${line}`).join("\n")}\n</auftrag>`;
}

/**
 * The same for an instruction given right at the text, where the passage is already known; it is
 * empty when something new is to be written at the cursor.
 */
export function inlineTask(
  instruction: string,
  files: Record<string, string>,
  passage = "",
): string {
  const kind = kindOf(instruction);
  const rule =
    passage.trim() && kind.id !== "translate" ? keepLanguage(passage) : documentRule(files);
  return [instruction, kind.inline ? t(kind.task) : "", rule]
    .filter(Boolean)
    .join("\n");
}
