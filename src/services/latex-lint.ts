import { t } from "@/lib/i18n";
import { lineRules, rulesOff } from "./check-rules";
import { documentFor } from "./migrate";
import { usesIn } from "./rename-symbol";
import { documentLanguage } from "./spell-text";
import { onlyCommands } from "./tex-refs";

/** A remark on the source while it is written. LaTeX itself is only asked for the real PDF. */
export type LintIssue = {
  /** The rule behind it (check-rules.ts), by which it can be switched off. */
  rule: string;
  from: number;
  to: number;
  severity: "error" | "warning" | "info";
  message: string;
  /** What to put in place of `from` to `to`, when that is certain. */
  fix?: { label: string; insert: string };
};

/** Stands for source that is no text; not a space, so no gap appears where something was left out. */
const HIDDEN = "\u0001";
const hide = (part: string) => part.replace(/[^\n]/g, HIDDEN);
/** Environments whose content is formulas, drawings or code. */
const NO_TEXT =
  /\\begin\s*\{((?:equation|align|alignat|flalign|gather|multline|eqnarray|math|displaymath|IEEEeqnarray|tikzpicture|pgfpicture|circuitikz|forest|algorithm|algorithmic|algorithm2e|comment|tabbing|CCSXML)\*?)\}[\s\S]*?(?:\\end\s*\{\1\}|$(?![\s\S]))/g;
const MATH =
  /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?:\\.|[^$\\]|\n(?!\s*\n))*\$/g;
/** Commands whose arguments are names, sizes or code. */
const KEYS =
  /\\(?:[a-zA-Z]*cite[a-zA-Z]*|[a-zA-Z]*ref(?:range)?|label|begin|end|input|include|subfile|includegraphics|url|href|path|bibliography[a-z]*|addbibresource|printbibliography|(?:re)?newcommand|providecommand|(?:re)?newenvironment|def|setlength|addtolength|setcounter|[vh]space|tikzset|pgfplotsset|sisetup|lstset|hypersetup|definecolor|foreach|SI|si|qty|unit|num|gls[a-z]*|Gls[a-z]*|index)\*?(?:\s*\[[^\]]*\])*(?:\{(?:[^{}]|\{[^{}]*\})*\})*/g;
const OPTIONS = /\\[a-zA-Z]+\*?\s*\[[^\]]*\]/g;

/** What a reader will see, at its place in the source. */
function prose(code: string): string {
  const begin = /\\documentclass/.test(code) ? code.search(/\\begin\s*\{document\}/) : 0;
  const head = begin < 0 ? code.length : begin;
  return (
    hide(code.slice(0, head)) +
    code
      .slice(head)
      .replace(NO_TEXT, hide)
      .replace(MATH, hide)
      .replace(KEYS, hide)
      .replace(OPTIONS, hide)
  );
}

const REFERENCE =
  /^(?:(?:auto|page|name|eq|c|C|v|V|cpage|Cpage|vpage|name[cC]|sub)?ref|[cC](?:page)?refrange)$/;
const BESIDE =
  /(?<!\p{L})(?:Abbildung(?:en)?|Abb\.|Tabellen?|Tab\.|Kapiteln?|Kap\.|Abschnitte?n?|Gleichung(?:en)?|Gl\.|Seiten?|Anhang|Listings?|Algorithm(?:us|en)?|Figures?|Figs?\.|Tables?|Sections?|Sec\.|Chapters?|Equations?|Eqs?\.|Appendix|[Pp]ages?)( )(?=\\(?:ref|eqref|pageref)\s*\{)/gu;
const FLOAT = /\\begin\s*\{((?:sideways|wrap)?(?:figure|table)\*?)\}([\s\S]*?)\\end\s*\{\1\}/g;

/** Labels of the whole project: how often each is defined, and in which other file. */
function labelsOf(files: Record<string, string>) {
  const labels = new Map<string, string[]>();
  for (const [file, text] of Object.entries(files))
    for (const use of usesIn(file, text))
      if (use.kind === "label" && use.defines)
        labels.set(use.name, [...(labels.get(use.name) ?? []), file]);
  return labels;
}

/** Environments of plain text, in which the characters & # _ ^ have no business. */
const PLAIN =
  /^(document|abstract|itemize|enumerate|description|quote|quotation|center|flushleft|flushright|titlepage|figure|table|minipage)\*?$/;

/**
 * & # _ ^ standing in plain text: outside of every group, formula and table. Inside a group a
 * command may well know what to do with them, so nothing is said there.
 */
function strayCharacters(code: string, text: string): Array<{ index: number; sign: string }> {
  const found: Array<{ index: number; sign: string }> = [];
  const open: string[] = [];
  let depth = 0;
  for (const match of code.matchAll(/\\(begin|end)\s*\{([^{}]*)\}|\\[^a-zA-Z]|[{}&#_^]|\n[ \t]*\n/g)) {
    const sign = match[0];
    if (match[1] === "begin") open.push(match[2] ?? "");
    else if (match[1] === "end") open.splice(Math.max(0, open.lastIndexOf(match[2] ?? "")));
    else if (sign === "{") depth++;
    else if (sign === "}") depth = Math.max(0, depth - 1);
    else if (sign.startsWith("\n")) depth = 0;
    else if (sign.length === 1 && !depth && text[match.index] === sign && open.every((name) => PLAIN.test(name)))
      found.push({ index: match.index, sign });
  }
  // A file of its own may be the inside of a table.
  return open.length || /\\begin\s*\{document\}/.test(code) || !/\\\\/.test(code)
    ? found.filter(({ sign }) => !/[_]/.test(sign) || !/\\usepackage[^}]*\bunderscore\b/.test(code))
    : found.filter(({ sign }) => sign !== "&");
}

/** Whether a place lies in a line of a table, where columns are lined up as the author likes. */
function inTable(code: string, at: number): boolean {
  const end = code.indexOf("\n", at);
  return /(?<!\\)&|\\\\/.test(code.slice(code.lastIndexOf("\n", at) + 1, end < 0 ? code.length : end));
}

const DISPLAY =
  /\\begin\s*\{((?:equation|align|alignat|flalign|gather|multline|eqnarray|math|displaymath)\*?)\}[\s\S]*?\\end\s*\{\1\}/g;

/** Every formula with its place; words, names and keys inside are blanked out. */
function formulas(code: string): Array<[number, string]> {
  const begin = /\\documentclass/.test(code) ? code.search(/\\begin\s*\{document\}/) : 0;
  const head = begin < 0 ? code.length : begin;
  const body = code
    .slice(head)
    .replace(/\\(?:verb|lstinline)\*?([^a-zA-Z\s{*]).*?\1/g, hide)
    .replace(/\\begin\s*\{(tikzpicture|pgfpicture|circuitikz|forest|algorithm\w*|comment)\*?\}[\s\S]*?\\end\s*\{\1\*?\}/g, hide);
  const inner = (part: string) =>
    part
      .replace(/\\(?:text\w*|math(?:rm|sf|tt|bf|it)|operatorname\*?|mbox|label|tag|intertext|ref|eqref|cite\w*|begin|end|unit|si|SI|qty|num|ce|color|textcolor)\s*(?:\[[^\]]*\])?\s*\{(?:[^{}]|\{[^{}]*\})*\}/g, hide)
      .replace(/[_^]\s*\{[^{}]*\}/g, hide);
  return [...body.matchAll(DISPLAY), ...body.matchAll(MATH)].map((match) => [head + match.index, inner(match[0])]);
}

/** Checks one .tex file; `files` holds the project with the text as it stands in the editor. */
export function lintLatex(file: string, files: Record<string, string>): LintIssue[] {
  const source = files[file] ?? "";
  const code = onlyCommands(source);
  const text = prose(code);
  const issues: LintIssue[] = [];
  const main = files[documentFor(files, file)] ?? "";
  const all = Object.entries(files)
    .filter(([name]) => /\.(tex|ltx|sty|cls)$/i.test(name))
    .map(([, content]) => content)
    .join("\n");

  // Quotation marks -----------------------------------------------------------------------------
  const spoken = documentLanguage(main || source, source);
  const csquotes = /\\usepackage\s*(?:\[[^\]]*\])?\s*\{[^}]*\bcsquotes\b/.test(all);
  const quoted = (words: string) =>
    csquotes
      ? `\\enquote{${words}}`
      : spoken === "de"
        ? `„${words}“`
        : spoken === "en"
          ? `\`\`${words}''`
          : null;
  // A quotation mark before a letter can also be babel's umlaut, so only pairs count.
  for (const match of text.matchAll(
    /(?<=^|[\s([~\u0001])"(?=[\p{L}\p{N}\\])((?:[^"\n]|\n(?!\s*\n)){1,400})(?<!\s)"(?=$|[\s.,;:!?)\]}~\u0001–-])/gmu,
  )) {
    const from = match.index;
    const to = from + match[0].length;
    const insert = quoted(source.slice(from + 1, to - 1));
    issues.push({
      rule: "quotes",
      from,
      to,
      severity: "warning",
      message: t("Gerade Anführungszeichen setzt LaTeX falsch."),
      ...(insert ? { fix: { label: t("Richtige Anführungszeichen setzen"), insert } } : {}),
    });
  }

  // Spaces and dots -----------------------------------------------------------------------------
  for (const match of text.matchAll(/(?<=[^\s&]) {2,}(?=[^\s&%])/g)) {
    const from = match.index;
    const to = from + match[0].length;
    const line = source.slice(
      source.lastIndexOf("\n", from) + 1,
      (source.indexOf("\n", to) + 1 || source.length + 1) - 1,
    );
    // Columns of a table are often lined up with spaces, and code that was left out is no gap.
    if (/(?<!\\)&|\\\\/.test(line) || source.slice(from, to).trim()) continue;
    issues.push({
      rule: "spaces",
      from,
      to,
      severity: "info",
      message: t("Mehrere Leerzeichen hintereinander. LaTeX druckt nur eines."),
      fix: { label: t("Auf eines kürzen"), insert: " " },
    });
  }
  for (const match of text.matchAll(/(?<=[\p{L}\s])(?<!\.)\.\.\.(?!\.)/gu))
    issues.push({
      rule: "dots",
      from: match.index,
      to: match.index + 3,
      severity: "info",
      message: t("Drei einzelne Punkte stehen im Druck zu eng."),
      fix: { label: t("Durch \\dots ersetzen"), insert: "\\dots{}" },
    });
  for (const match of code.matchAll(BESIDE)) {
    const from = match.index + match[0].length - 1;
    if (text[from] === HIDDEN) continue;
    issues.push({
      rule: "tie",
      from,
      to: from + 1,
      severity: "info",
      message: t("Hier kann die Zeile umbrechen, die Nummer stünde dann allein in der nächsten."),
      fix: { label: t("Mit ~ zusammenhalten"), insert: "~" },
    });
  }
  // "5 % der Fälle": everything behind the sign silently disappears.
  for (const match of source.matchAll(/(?<=\d[ ~]?)%(?=[ \t]+[\p{Ll}&(–-]|[,;.)])/gu)) {
    const before = match.index - (/[ ~]/.test(source[match.index - 1] ?? "") ? 2 : 1);
    if (!/\d/.test(text[before] ?? "") || code[match.index] !== " ") continue;
    issues.push({
      rule: "percent",
      from: match.index,
      to: match.index + 1,
      severity: "warning",
      message: t(
        "Ab hier ist die Zeile ein Kommentar und fehlt im PDF. Ein Prozentzeichen schreibt man \\%.",
      ),
      fix: { label: t("Durch \\% ersetzen"), insert: "\\%" },
    });
  }

  // Characters with a meaning of their own ------------------------------------------------------
  for (const { index, sign } of strayCharacters(code, text)) {
    const messages: Record<string, string> = {
      "&": t("Ein einzelnes & gibt es nur in Tabellen, LaTeX bricht hier mit einem Fehler ab."),
      "#": t("Ein einzelnes # versteht LaTeX nicht, es bricht hier mit einem Fehler ab."),
      _: t("Ein Unterstrich gehört in eine Formel, im Text bricht LaTeX mit einem Fehler ab."),
      "^": t("Ein ^ gehört in eine Formel, im Text bricht LaTeX mit einem Fehler ab."),
    };
    // A ^ may be meant as a power, so what to do with it is left to the author.
    issues.push({
      rule: "stray",
      from: index,
      to: index + 1,
      severity: "error",
      message: messages[sign] ?? "",
      ...(sign === "^" ? {} : { fix: { label: t("Durch {0} ersetzen", `\\${sign}`), insert: `\\${sign}` } }),
    });
  }

  // Punctuation and dashes ----------------------------------------------------------------------
  // French sets a space before ; : ! ? on purpose.
  for (const match of text.matchAll(/(?<=[\p{L}\p{N})\]}])[ \t]+(?=[,;:!?](?:\s|$)|\.(?:\s|$))/gmu)) {
    if (spoken === "other" && !/[,.]/.test(text[match.index + match[0].length] ?? "")) continue;
    // Code that was left out is no gap.
    if (source.slice(match.index, match.index + match[0].length).trim()) continue;
    if (inTable(code, match.index)) continue;
    issues.push({
      rule: "punctuation-space",
      from: match.index,
      to: match.index + match[0].length,
      severity: "info",
      message: t("Vor einem Satzzeichen steht kein Leerzeichen."),
      fix: { label: t("Leerzeichen entfernen"), insert: "" },
    });
  }
  for (const match of text.matchAll(/(?<=[\p{L})] )-(?= [\p{L}(])/gu)) {
    if (inTable(code, match.index)) continue;
    issues.push({
      rule: "dash",
      from: match.index,
      to: match.index + 1,
      severity: "info",
      message: t("Ein Gedankenstrich ist länger als ein Bindestrich. LaTeX setzt ihn mit --."),
      fix: { label: t("Durch {0} ersetzen", "--"), insert: "--" },
    });
  }
  // A range, not a date, a telephone number or part of a name.
  for (const match of text.matchAll(/(?<![\p{L}\p{N}.,/:+-])([1-9]\d{0,3})-(\d{1,4})(?![\p{L}\p{N}/:-]|[.,]\d)/gu)) {
    if (Number(match[1]) >= Number(match[2])) continue;
    const from = match.index + (match[1]?.length ?? 0);
    issues.push({
      rule: "dash",
      from,
      to: from + 1,
      severity: "info",
      message: t("Zwischen zwei Zahlen steht ein Bis-Strich. LaTeX setzt ihn mit --."),
      fix: { label: t("Durch {0} ersetzen", "--"), insert: "--" },
    });
  }
  for (const match of code.matchAll(/(?<=[\p{L}\p{N}.,;:!?)])[ \t]+(?=\\footnote(?:mark)?\s*[[{])/gu))
    if (text[match.index] !== HIDDEN)
      issues.push({
        rule: "footnote-space",
        from: match.index,
        to: match.index + match[0].length,
        severity: "info",
        message: t("Die Fußnotenziffer steht sonst mit Abstand vom Wort."),
        fix: { label: t("Leerzeichen entfernen"), insert: "" },
      });
  for (const match of text.matchAll(/(?<!\\)\\(LaTeXe?|TeX|XeLaTeX|LuaLaTeX|BibTeX|today)(?= +[\p{L}\p{N}(])/gu))
    issues.push({
      rule: "command-space",
      from: match.index,
      to: match.index + match[0].length,
      severity: "info",
      message: t("LaTeX verschluckt das Leerzeichen nach {0}.", match[0]),
      fix: { label: t("Mit {} abschließen"), insert: `${match[0]}{}` },
    });
  if (spoken === "de")
    for (const match of text.matchAll(/(?<![\p{L}\p{N}.])(z|u|d|i|o|s|v)\.([ ]?)(B|a|h|d|Ä|R|ä|o|u|ü|v|T)\.(?!\p{L}{2})/gu)) {
      const [whole, first = "", gap, second = ""] = match;
      if (!/^(z\.B|u\.a|u\.U|d\.h|i\.d|i\.A|o\.ä|o\.Ä|s\.o|s\.u|u\.v|z\.T|i\.R)$/.test(`${first}.${second}`)) continue;
      issues.push({
        rule: "abbreviation",
        from: match.index,
        to: match.index + whole.length,
        severity: "info",
        message: gap
          ? t("Hier kann die Zeile mitten in der Abkürzung umbrechen.")
          : t("In Abkürzungen steht nach dem ersten Punkt ein schmaler Abstand."),
        fix: { label: t("Schmalen Abstand setzen"), insert: `${first}.\\,${second}.` },
      });
    }

  // Formulas ------------------------------------------------------------------------------------
  for (const [start, formula] of formulas(code)) {
    for (const match of formula.matchAll(/(?<![\\a-zA-Z])(arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|log|ln|exp|max|min|lim|sup|inf|det|dim|ker|gcd)(?![a-zA-Z])/g))
      issues.push({
        rule: "math-function",
        from: start + match.index,
        to: start + match.index + match[0].length,
        severity: "info",
        message: t("Ohne \\ setzt LaTeX „{0}“ als Produkt einzelner Buchstaben.", match[0]),
        fix: { label: t("Durch {0} ersetzen", `\\${match[0]}`), insert: `\\${match[0]}` },
      });
    for (const match of formula.matchAll(/(?<=\d[ ]?)x(?=[ ]?\d)/g))
      issues.push({
        rule: "math-times",
        from: start + match.index,
        to: start + match.index + 1,
        severity: "info",
        message: t("Das Malzeichen heißt \\times, ein x ist eine Variable."),
        fix: { label: t("Durch {0} ersetzen", "\\times"), insert: formula[match.index + 1] === " " ? "\\times" : "\\times " },
      });
  }

  // Figures and tables --------------------------------------------------------------------------
  for (const match of code.matchAll(FLOAT)) {
    const content = match[2] ?? "";
    const captions = [...content.matchAll(/\\(?:caption|captionof\s*\{[a-z]+\})(?![a-zA-Z*])/g)];
    const [caption] = captions;
    if (!caption) continue;
    const head = match[0].indexOf("}") + 1;
    const label = /\\label\s*\{[^}]*\}/.exec(content);
    if (!label)
      issues.push({
        rule: "float-label",
        from: match.index,
        to: match.index + head,
        severity: "info",
        message: /table/.test(match[1] ?? "")
          ? t("Diese Tabelle hat kein \\label, der Text kann nicht auf sie verweisen.")
          : t("Diese Abbildung hat kein \\label, der Text kann nicht auf sie verweisen."),
      });
    else if (captions.length === 1 && label.index < caption.index) {
      const from = match.index + head + label.index;
      issues.push({
        rule: "label-order",
        from,
        to: from + label[0].length,
        severity: "warning",
        message: t(
          "\\label steht vor \\caption, der Verweis zeigt dann eine falsche Nummer. Setze es dahinter.",
        ),
      });
    }
  }

  // Labels and references -----------------------------------------------------------------------
  const labels = labelsOf(files);
  const elsewhere = /\\externaldocument/.test(all);
  const seen = new Set<string>();
  for (const use of usesIn(file, source)) {
    if (use.kind !== "label" || /[#\\]/.test(use.name)) continue;
    const places = labels.get(use.name) ?? [];
    if (use.defines) {
      const other = places.find((name) => name !== file);
      if (other || seen.has(use.name))
        issues.push({
          rule: "label-double",
          from: use.from,
          to: use.to,
          severity: "error",
          message: other
            ? t("Das Label „{0}“ gibt es auch in {1}.", use.name, other)
            : t("Das Label „{0}“ gibt es in dieser Datei schon.", use.name),
        });
      seen.add(use.name);
    } else if (!places.length && !elsewhere && REFERENCE.test(use.command ?? ""))
      issues.push({
        rule: "label-missing",
        from: use.from,
        to: use.to,
        severity: "warning",
        message: t("Das Label „{0}“ gibt es im Projekt nicht.", use.name),
      });
  }
  const off = rulesOff(main);
  const quiet = lineRules(source);
  return issues
    .filter((issue) => !off.has(issue.rule) && !quiet(issue.rule, issue.from, issue.to))
    .sort((a, b) => a.from - b.from);
}

const instead = (better = ""): string =>
  better
    .replace(/^the (\S+) environment( from amsmath)?$/, (_, name: string, math?: string) =>
      math ? t("die Umgebung {0} aus amsmath", name) : t("die Umgebung {0}", name),
    )
    .replace(/^the (\S+) package$/, (_, name: string) => t("das Paket {0}", name))
    .replace(" or ", ` ${t("oder")} `);

/** The remarks of the LaTeX language package, which only speaks English. */
const PACKAGE: Array<[RegExp, (...parts: string[]) => string]> = [
  [
    /^Missing document environment/,
    () => t("Der Hauptdatei fehlt \\begin{document} … \\end{document}."),
  ],
  [/^\\end\{(.*)\} without matching/, (name) => t("\\end{{0}} ohne passendes \\begin{{0}}.", name)],
  [
    /^Mismatched \\end\{(.*)\} \(expected \\end\{(.*)\}\)/,
    (name, open) => t("\\end{{0}} passt nicht, offen ist noch „{1}“.", name, open),
  ],
  [/^Missing \\end\{(.*)\}/, (name) => t("Zu \\begin{{0}} fehlt das \\end{{0}}.", name)],
  [
    /^Unclosed group — .* before paragraph break/,
    () => t("Die Klammer { ist am Ende des Absatzes noch offen."),
  ],
  [/^Unclosed group — /, () => t("Die Klammer { wird nie geschlossen.")],
  [
    /^Unclosed (\S+) — .* before paragraph break/,
    (name) => t("Die Klammer { nach {0} ist am Ende des Absatzes noch offen.", name),
  ],
  [/^Unclosed (\S+) — /, (name) => t("Die Klammer { nach {0} wird nie geschlossen.", name)],
  [
    /^The (\S+) environment requires \\usepackage\{(.*)\}/,
    (name, pack) => t("Die Umgebung {0} braucht \\usepackage{{1}}.", name, pack),
  ],
  [
    /^(\S+) requires \\usepackage\{(.*)\}/,
    (name, pack) => t("{0} braucht \\usepackage{{1}}.", name, pack),
  ],
  [
    /^(\S+) can only be used in math mode/,
    (name) => t("{0} geht nur in einer Formel, zum Beispiel zwischen $ und $.", name),
  ],
  [/^\$\$\.\.\.\$\$ is obsolete/, () => t("$$ … $$ ist veraltet. Nimm \\[ … \\].")],
  [
    /^The (\S+) environment is obsolete; use (.*)/,
    (name, better) => t("Die Umgebung {0} ist veraltet. Nimm {1}.", name, instead(better)),
  ],
  [
    /^(\S+) is obsolete; use (.*)/,
    (name, better) => t("{0} ist veraltet. Nimm {1}.", name, instead(better)),
  ],
];

export function packageMessage(message: string): string {
  for (const [pattern, text] of PACKAGE) {
    const match = pattern.exec(message);
    if (match) return text(...match.slice(1));
  }
  return message;
}
