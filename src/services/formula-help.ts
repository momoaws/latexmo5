import { FORMULAS, type KnownFormula } from "./formula-list";

/** What is wrong with a formula or still missing in it. `at` is the place of a gap in the code. */
export type Problem = { text: string; values?: Array<string | number>; at?: number };

/** The code with its comments blanked out, so that every place stays where it is. */
const withoutComments = (code: string) =>
  code.replace(/(^|[^\\])((?:\\\\)*)(%.*)/g, (_, before: string, breaks: string, note: string) => before + breaks + " ".repeat(note.length));

/** The first empty pair of braces that waits for content at or behind `from`, or before it. */
export function gapIn(code: string, from = 0): number | null {
  // {} alone, as in {}^{14}C, is there on purpose; behind a command, a script or a group it is a gap.
  const gaps = [...withoutComments(code).matchAll(/(?<=[\^_}\]]|\\[a-zA-Z]+)\{[ \t]*\}/g)].map((found) => found.index + 1);
  return gaps.find((at) => at >= from) ?? gaps[0] ?? null;
}

/** Says in plain words what a formula lacks. The texts are German and go through t() where shown. */
export function problemIn(source: string): Problem | null {
  const code = withoutComments(source);
  if (!code.trim()) return { text: "Die Formel ist noch leer. Wähle einen Baustein oder suche eine Formel." };
  const open: number[] = [];
  for (const { 0: sign, index } of code.matchAll(/\\[^]|[{}]/g)) {
    if (sign === "{") open.push(index);
    else if (sign === "}" && open.pop() === undefined) return { text: "Eine schließende Klammer } ist zu viel." };
  }
  if (open.length === 1) return { text: "Es fehlt eine schließende Klammer }." };
  if (open.length) return { text: "Es fehlen {0} schließende Klammern }.", values: [open.length] };
  const environments: string[] = [];
  for (const [, kind, name = ""] of code.matchAll(/\\(begin|end)\{([^{}]*)\}/g)) {
    if (kind === "begin") environments.push(name);
    else if (environments.pop() !== name) return { text: "Zu {0} fehlt der Anfang.", values: [`\\end{${name}}`] };
  }
  if (environments.length) return { text: "Zu {0} fehlt das Ende.", values: [`\\begin{${environments.at(-1) ?? ""}}`] };
  const count = (name: string) => [...code.matchAll(new RegExp(`\\\\${name}(?![a-zA-Z])`, "g"))].length;
  const lefts = count("left");
  const rights = count("right");
  if (lefts !== rights)
    return lefts > rights ? { text: "Zu \\left fehlt ein \\right." } : { text: "Zu \\right fehlt ein \\left." };
  const gap = gapIn(source);
  return gap === null ? null : { text: "Eine Lücke ist noch leer.", at: gap };
}

/** What KaTeX found wrong, in plain words. */
export function readMathError(message: string): Problem {
  const unknown = /Undefined control sequence: (\\[a-zA-Z@]+|\\.)/.exec(message)?.[1];
  if (unknown) return { text: "Die Vorschau kennt {0} nicht. Vielleicht ist es ein Tippfehler.", values: [unknown] };
  if (/Double superscript/.test(message)) return { text: "Zwei Hochstellungen hintereinander: Fasse sie mit { } zusammen." };
  if (/Double subscript/.test(message)) return { text: "Zwei Tiefstellungen hintereinander: Fasse sie mit { } zusammen." };
  if (/Expected group/.test(message)) return { text: "Hier fehlt noch etwas, etwa nach ^, _ oder einem Befehl." };
  return { text: "Die Vorschau kann diese Formel noch nicht zeigen." };
}

const GREEK =
  "alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|varpi|rho|varrho|sigma|varsigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Upsilon|Phi|Psi|Omega|ell|hbar|nabla";
const DRESSED = "bar|hat|tilde|vec|dot|ddot|overline|widehat|widetilde|mathbf|mathbb|mathcal|mathfrak|mathscr|boldsymbol|bm";
const GROUP = String.raw`\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}`;
const FORMULA =
  /\\begin\{(equation|align|gather|multline|flalign|alignat|eqnarray|displaymath|math)(\*?)\}([^]*?)\\end\{\1\2\}|\$\$([^]*?)\$\$|\\\[([^]*?)\\\]|\\\(([^]*?)\\\)|(?<!\\)\$((?:\\[^]|[^$\\])+)\$/g;
/** What stands in a formula without being a quantity of it. */
const NO_SYMBOLS = new RegExp(
  String.raw`\\(?:begin|end|label|tag\*?|(?:eq|c|C)?ref|text[a-z]*|mathrm|operatorname\*?|hspace\*?|color|intertext)\s*${GROUP}`,
  "g",
);

/**
 * The symbols a document uses most in its formulas, as they are written there: with their accent
 * and index, but without exponents. `own` are the names of its own commands without arguments.
 */
export function usedSymbols(sources: string[], own: string[] = [], most = 10): string[] {
  const names = [GREEK, ...own.filter((name) => /^[a-zA-Z]+$/.test(name))].join("|");
  const symbol = new RegExp(
    String.raw`(\\(?:${DRESSED})\s*(?:${GROUP}|\\[a-zA-Z]+|[a-zA-Z])|\\(?:${names})(?![a-zA-Z])|\\[a-zA-Z]+|\\[^]|[a-zA-Z])(\s*_\s*(?:${GROUP}|\\[a-zA-Z]+|[a-zA-Z0-9]))?`,
    "g",
  );
  const wanted = new RegExp(String.raw`^(?:[a-zA-Z]|\\(?:${names})|\\(?:${DRESSED})[^a-zA-Z][^]*)$`);
  const counted = new Map<string, number>();
  for (const source of sources)
    for (const found of withoutComments(source).matchAll(FORMULA)) {
      const code = (found[3] ?? found[4] ?? found[5] ?? found[6] ?? found[7] ?? "").replace(NO_SYMBOLS, " ");
      for (const [, base = "", index = ""] of code.matchAll(symbol)) {
        // An index still being written belongs to no symbol yet.
        if (!wanted.test(base) || /\{\s*\}/.test(base + index)) continue;
        const plain = index.replace(/\s+/g, "").replace(/^_\{([a-zA-Z0-9])\}$/, "_$1");
        const written = base.replace(/\s+/g, " ") + (/\\[a-zA-Z]+[a-zA-Z]/.test(plain) ? index.trim() : plain);
        counted.set(written, (counted.get(written) ?? 0) + 1);
      }
    }
  return [...counted].sort((one, other) => other[1] - one[1]).slice(0, most).map(([written]) => written);
}

const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/ß/g, "ss");

/** Formulas whose name in either language contains every word; those whose name begins with it first. */
export function findFormulas(query: string, name: (label: string) => string, most = 4): KnownFormula[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const rank = (item: KnownFormula) => (plain(name(item.label)).startsWith(words[0] ?? "") ? 0 : 1);
  return FORMULAS.filter((item) => {
    const all = plain(`${item.label} ${name(item.label)} ${item.words}`);
    return words.every((word) => all.includes(word));
  })
    .sort((one, other) => rank(one) - rank(other))
    .slice(0, most);
}
