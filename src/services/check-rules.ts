/**
 * The rules of the check while typing and how they are switched off. What counts for the project
 * stands as a comment at the top of the main file ("% !TEX checks-off = dots, dash"), what counts
 * for one line in a comment on it ("% check-off: dots"). So both travel with the project to
 * everybody who works on it. The comments of ChkTeX ("% chktex 8") are understood as well.
 */
export type RuleGroup = "latex" | "typography" | "grammar" | "style";
export type CheckRule = {
  id: string;
  group: RuleGroup;
  label: string;
  /** Number of the warning of ChkTeX that looks for the same. */
  chktex?: number;
};

export const RULE_GROUPS: Record<RuleGroup, string> = {
  latex: "LaTeX-Fehler",
  typography: "Satz und Zeichen",
  grammar: "Grammatik und Zeichensetzung",
  style: "Stil",
};

/** Labels stay German and go through t() where they are shown. */
export const CHECK_RULES: CheckRule[] = [
  { id: "environment", group: "latex", label: "\\begin und \\end passen nicht zusammen", chktex: 15 },
  { id: "brace", group: "latex", label: "Geschweifte Klammer nicht geschlossen", chktex: 17 },
  { id: "package", group: "latex", label: "Fehlendes Paket" },
  { id: "math-mode", group: "latex", label: "Formelbefehl außerhalb einer Formel" },
  { id: "stray", group: "latex", label: "Sonderzeichen & # _ ^ im Text" },
  { id: "percent", group: "latex", label: "Prozentzeichen verschluckt den Rest der Zeile" },
  { id: "label-double", group: "latex", label: "Label doppelt vergeben" },
  { id: "label-missing", group: "latex", label: "Verweis ohne passendes Label" },
  { id: "label-order", group: "latex", label: "\\label vor \\caption" },
  { id: "float-label", group: "latex", label: "Abbildung oder Tabelle ohne \\label" },
  { id: "obsolete", group: "latex", label: "Veraltete Befehle und Umgebungen" },
  { id: "other", group: "latex", label: "Weitere Hinweise zum Aufbau" },
  { id: "quotes", group: "typography", label: "Gerade Anführungszeichen", chktex: 18 },
  { id: "spaces", group: "typography", label: "Mehrere Leerzeichen hintereinander", chktex: 39 },
  { id: "dots", group: "typography", label: "Drei einzelne Punkte statt \\dots", chktex: 11 },
  { id: "dash", group: "typography", label: "Bindestrich statt Gedankenstrich oder Bis-Strich", chktex: 8 },
  { id: "tie", group: "typography", label: "Nummer kann allein in die nächste Zeile rutschen", chktex: 2 },
  { id: "punctuation-space", group: "typography", label: "Leerzeichen vor einem Satzzeichen", chktex: 26 },
  { id: "footnote-space", group: "typography", label: "Leerzeichen vor einer Fußnote", chktex: 42 },
  { id: "command-space", group: "typography", label: "Befehl verschluckt das Leerzeichen danach", chktex: 1 },
  { id: "math-function", group: "typography", label: "Funktionsnamen wie sin oder log in Formeln kursiv", chktex: 35 },
  { id: "math-times", group: "typography", label: "Buchstabe x als Malzeichen", chktex: 29 },
  { id: "abbreviation", group: "typography", label: "Abkürzungen wie z.B. ohne schmalen Abstand" },
  { id: "das-dass", group: "grammar", label: "das und dass verwechselt" },
  { id: "comma", group: "grammar", label: "Komma vor Nebensätzen fehlt" },
  { id: "case", group: "grammar", label: "Falscher Fall nach Präpositionen wie wegen oder mit" },
  { id: "comparison", group: "grammar", label: "wie statt als nach Vergleichen" },
  { id: "confused", group: "grammar", label: "Verwechselte Wörter wie seid und seit" },
  { id: "agreement", group: "grammar", label: "Einzahl und Mehrzahl passen nicht zusammen" },
  { id: "expression", group: "grammar", label: "Falsche feste Wendungen" },
  { id: "pair", group: "grammar", label: "weder ohne noch, sowohl ohne als auch" },
  { id: "date", group: "grammar", label: "Punkt nach der Tageszahl fehlt" },
  { id: "repeated", group: "grammar", label: "Wort steht doppelt" },
  { id: "missing-space", group: "grammar", label: "Leerzeichen nach einem Satzzeichen fehlt" },
  { id: "double-dot", group: "grammar", label: "Zwei Punkte am Satzende" },
  { id: "sentence-start", group: "grammar", label: "Satz beginnt klein" },
  { id: "english", group: "grammar", label: "Englische Grammatik (Harper)" },
  { id: "long-sentence", group: "style", label: "Sehr lange Sätze" },
  { id: "same-start", group: "style", label: "Drei Sätze beginnen gleich" },
  { id: "filler", group: "style", label: "Füllwörter" },
  { id: "colloquial", group: "style", label: "Umgangssprache" },
  { id: "redundant", group: "style", label: "Doppelt Gesagtes" },
  { id: "in-year", group: "style", label: "„in 2020“ statt „im Jahr 2020“" },
];

const BY_NUMBER = new Map(CHECK_RULES.flatMap((rule) => (rule.chktex ? [[rule.chktex, rule.id] as const] : [])));

const PROJECT = /^[ \t]*%[ \t]*!T[Ee]X[ \t]+checks-off[ \t]*=[ \t]*(.*?)[ \t]*$/im;
/** Such comments only count at the top of a file. */
const headOf = (text: string) => text.slice(0, 2000).split("\n", 12).join("\n");
const names = (list: string) => list.split(/[\s,;]+/).filter((name) => /^[\w-]+$/.test(name));

/** Rules nobody wants to see in this project; `main` is the text of the main file. */
export function rulesOff(main: string): Set<string> {
  return new Set(names(PROJECT.exec(headOf(main))?.[1] ?? ""));
}

/** The main file with this choice of rules; without any the comment disappears. */
export function setRulesOff(main: string, off: Iterable<string>): string {
  const list = [...new Set(off)].sort();
  const line = list.length ? `% !TEX checks-off = ${list.join(", ")}` : "";
  const found = PROJECT.exec(headOf(main));
  if (!found) return line ? `${line}\n${main}` : main;
  const rest = main.slice(found.index + found[0].length);
  return main.slice(0, found.index) + (line ? line + rest : rest.replace(/^\n/, ""));
}

/** The first % that starts a comment, or -1. */
function commentAt(line: string): number {
  const sign = /(?<!\\)((?:\\\\)*)%/.exec(line);
  return sign ? sign.index + (sign[1]?.length ?? 0) : -1;
}

const LINE = /check-off\b[ \t]*(:[ \t]*([\w-]+(?:[ \t]*,[ \t]*[\w-]+)*))?/i;
/** Stands for every rule. */
const ALL = "*";

/** Tells whether a rule is switched off for a passage by a comment in the file. */
export function lineRules(source: string): (rule: string, from: number, to: number) => boolean {
  if (!/check-off|chktex/i.test(source)) return () => false;
  const lines = source.split("\n");
  const starts: number[] = [];
  const off = new Map<number, Set<string>>();
  const file = new Set<string>();
  let at = 0;
  lines.forEach((line, index) => {
    starts.push(at);
    at += line.length + 1;
    const start = commentAt(line);
    if (start < 0) return;
    const comment = line.slice(start);
    const rules = new Set<string>();
    const own = LINE.exec(comment);
    if (own) (own[2] ? names(own[2]) : [ALL]).forEach((name) => rules.add(name));
    for (const match of comment.matchAll(/chktex(-file)?[ \t]+(-?\d+)/gi)) {
      const rule = match[2] === "-1" ? ALL : BY_NUMBER.get(Number(match[2]));
      if (rule) (match[1] ? file : rules).add(rule);
    }
    if (!rules.size) return;
    // A comment with a line of its own speaks of the next one.
    const target = line.slice(0, start).trim() ? index : index + 1;
    off.set(target, new Set([...(off.get(target) ?? []), ...rules]));
  });
  const lineOf = (position: number) => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if ((starts[middle] ?? 0) <= position) low = middle;
      else high = middle - 1;
    }
    return low;
  };
  return (rule, from, to) => {
    if (file.has(rule) || file.has(ALL)) return true;
    const last = lineOf(Math.max(from, to - 1));
    for (let line = lineOf(from); line <= last; line++) {
      const rules = off.get(line);
      if (rules?.has(rule) || rules?.has(ALL)) return true;
    }
    return false;
  };
}

/** What to change in a line so that a rule no longer speaks there; `at` counts from its start. */
export function ignoreInLine(line: string, rule: string): { at: number; insert: string } {
  const start = commentAt(line);
  if (start < 0) {
    // The space before the sign keeps the words of two lines apart.
    return { at: line.length, insert: `${/\s$/.test(line) ? "" : " "}% check-off: ${rule}` };
  }
  const own = LINE.exec(line.slice(start));
  if (own?.[2]) return { at: start + own.index + own[0].length, insert: `, ${rule}` };
  return { at: line.length, insert: ` check-off: ${rule}` };
}

/** Which rule a remark of the LaTeX language package belongs to; it only speaks English. */
export function packageRule(message: string): string {
  if (/environment — |^Missing \\end|^Mismatched|without matching/.test(message)) return "environment";
  if (/^Unclosed/.test(message)) return "brace";
  if (/requires \\usepackage/.test(message)) return "package";
  if (/math mode/.test(message)) return "math-mode";
  if (/obsolete/.test(message)) return "obsolete";
  return "other";
}
