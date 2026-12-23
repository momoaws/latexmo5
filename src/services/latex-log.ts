import { t } from "@/lib/i18n";
import type { Diagnostic } from "./compiler";

/** The name the LaTeX service gives the main file. */
export const MAIN_JOB = "__main_document__";

/** One problem from a real LaTeX run. */
export type LatexProblem = Omit<Diagnostic, "line"> & {
  /** Missing when TeX does not say where, or when it points into a package. */
  line?: number;
  /** The line as it was typeset, to find it again after edits. */
  quote: string;
  /** TeX's own words. */
  raw: string;
};

const MAX_PROBLEMS = 50;
const PRINT_WIDTH = 79;

/** Plain German for the errors people meet most; everything else keeps TeX's own words. */
const EXPLAIN: Array<[RegExp, (match: RegExpExecArray, command: string) => string]> = [
  [
    /^Undefined control sequence/,
    (_, command) =>
      command
        ? t("Unbekannter Befehl {0}: Tippfehler oder fehlendes Paket.", command)
        : t("Unbekannter Befehl: Tippfehler oder fehlendes Paket."),
  ],
  [/^Missing \$ inserted/, () => t("Mathe-Zeichen außerhalb einer Formel: Hier fehlt ein $.")],
  [/^Missing ([{}]) inserted/, (m) => t("Hier fehlt eine geschweifte Klammer {0}.", m[1])],
  [/^Extra \}, or forgotten/, () => t("Eine schließende Klammer } zu viel, oder ein $ fehlt.")],
  [/^Too many \}'s/, () => t("Eine schließende Klammer } zu viel.")],
  [/^Extra alignment tab/, () => t("Mehr Spalten (&) in der Zeile, als die Tabelle hat.")],
  [/^Misplaced alignment tab/, () => t("Ein & außerhalb einer Tabelle. Als Zeichen: \\&.")],
  [/^Double (super|sub)script/, () => t("Zwei Hoch- oder Tiefstellungen hintereinander.")],
  [/^Runaway argument|^Paragraph ended before/, () => t("Eine Klammer { wurde nicht geschlossen.")],
  [/^File ended while scanning/, () => t("Bis zum Dateiende fehlt eine schließende Klammer }.")],
  [
    /^Illegal parameter number|^You can't use `macro parameter/,
    () => t("Ein # im Text. Als Zeichen: \\#."),
  ],
  [
    /^LaTeX Error: File [`']([^']+)' not found/,
    (m) => t("Die Datei „{0}“ fehlt im Projekt oder das Paket gibt es nicht.", m[1]),
  ],
  [
    /^LaTeX Error: Environment (\S+) undefined/,
    (m) => t("Unbekannte Umgebung „{0}“: Tippfehler oder fehlendes Paket.", m[1]),
  ],
  [
    /^LaTeX Error: \\begin\{([^}]+)\} on input line (\d+) ended by \\end\{([^}]+)\}/,
    (m) => t("\\begin{{0}} aus Zeile {1} wird mit \\end{{2}} geschlossen.", m[1], m[2], m[3]),
  ],
  [
    /^LaTeX Error: \\begin\{document\} ended by \\end\{([^}]+)\}/,
    (m) => t("Zu \\end{{0}} fehlt das passende \\begin{{1}}.", m[1], m[1]),
  ],
  [/^LaTeX Error: Missing \\begin\{document\}/, () => t("Text steht vor \\begin{document}.")],
  [
    /^LaTeX Error: Can be used only in preamble/,
    () => t("Das darf nur vor \\begin{document} stehen."),
  ],
  [
    /^LaTeX Error: There's no line here to end/,
    () => t("Ein \\\\ steht dort, wo keine Zeile endet."),
  ],
  [
    /^LaTeX Error: Option clash for package ([^.\s]+)/,
    (m) => t("Das Paket „{0}“ wird zweimal mit verschiedenen Optionen geladen.", m[1]),
  ],
  [/Unicode character (.+?) \(U\+/, (m) => t("Das Zeichen „{0}“ kennt LaTeX hier nicht.", m[1])],
  [
    /^(?:LaTeX|Package natbib) Warning: Citation [`']([^']+)'/,
    (m) => t("Die Quelle „{0}“ steht nicht in der Literaturdatei.", m[1]),
  ],
  [/^LaTeX Warning: Reference [`']([^']+)'/, (m) => t("Zu \\ref{{0}} gibt es kein \\label.", m[1])],
];

/** TeX breaks its log at 79 bytes, also in the middle of names. */
function unwrap(log: string): string[] {
  const encoder = new TextEncoder();
  const lines: string[] = [];
  let joining = false;
  for (const line of log.replace(/\r\n/g, "\n").split("\n")) {
    if (joining && !/^(\s{2,}|!|l\.\d)/.test(line)) lines[lines.length - 1] += line;
    else lines.push(line);
    joining = encoder.encode(line).length === PRINT_WIDTH && !/^l\.\d/.test(line);
  }
  return lines;
}

/** Reads a TeX log into problems at lines of the project's own files. */
export function parseLatexLog(
  log: string,
  files: Record<string, string>,
  main: string,
): LatexProblem[] {
  const sources = new Map<string, string[]>();
  for (const [name, text] of Object.entries(files))
    if (/\.\w+$/.test(name) && !text.startsWith("data:")) sources.set(name, text.split("\n"));
  const lineText = (file: string, line: number) => sources.get(file)?.[line - 1];
  const own = (path: string): string | undefined => {
    const clean = path
      .replace(/^"|"$/g, "")
      .replace(/\/\.\//g, "/")
      .replace(/^\.\//, "");
    if (clean.split("/").pop() === `${MAIN_JOB}.tex`) return main;
    return [...sources.keys()]
      .filter((name) => clean === name || clean.endsWith(`/${name}`) || `${clean}.tex` === name)
      .sort((a, b) => b.length - a.length)[0];
  };
  /** The line that asks for a file TeX could not find; TeX itself reports a later line. */
  const requested = (missing: string): { file: string; line: number } | undefined => {
    const base = missing.replace(/\.(sty|cls|tex)$/, "");
    for (const [file, lines] of sources) {
      const index = lines.findIndex((line) => {
        const code = line.replace(/(^|[^\\])%.*$/, "$1");
        return [
          ...code.matchAll(
            /\\(?:usepackage|RequirePackage|documentclass|input|include|includegraphics)\*?(?:\[[^\]]*\])?\{([^}]*)\}/g,
          ),
        ].some((m) =>
          (m[1] ?? "").split(",").some((part) => [missing, base].includes(part.trim())),
        );
      });
      if (index >= 0) return { file, line: index + 1 };
    }
    return undefined;
  };

  const problems: LatexProblem[] = [];
  const add = (
    severity: "error" | "warning",
    raw: string,
    file: string | undefined,
    line: number | undefined,
    command = "",
  ) => {
    let message = raw;
    for (const [pattern, explain] of EXPLAIN) {
      const match = pattern.exec(raw);
      if (!match) continue;
      message = explain(match, command);
      break;
    }
    const missing = /^LaTeX Error: File [`']([^']+)' not found/.exec(raw)?.[1];
    const place = missing ? requested(missing) : undefined;
    const at = place ?? { file, line };
    const known = at.file !== undefined && at.line !== undefined;
    const quote = known ? lineText(at.file as string, at.line as number)?.trim() : undefined;
    const problem: LatexProblem = {
      severity,
      message,
      raw,
      file: at.file ?? main,
      quote: quote ?? "",
      ...(quote !== undefined && at.line !== undefined ? { line: at.line } : {}),
    };
    if (
      !problems.some(
        (p) => p.file === problem.file && p.line === problem.line && p.raw === problem.raw,
      )
    )
      problems.push(problem);
  };

  const lines = unwrap(log);
  // TeX notes every file it opens with "(" and closes with ")".
  const stack: Array<string | null> = [];
  const current = () => stack.filter((entry) => entry !== null).pop();
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    if (/^(Over|Under)full \\/.test(line)) {
      // The text it quotes may hold any brackets.
      while (index + 1 < lines.length && lines[index + 1]?.trim()) index++;
      continue;
    }
    const inline = /^((?:\.{0,2}\/)?[^\s:()]+\.\w+):(\d+): (.+)$/.exec(line);
    if (line.startsWith("!") || inline) {
      const raw = (inline ? (inline[3] ?? "") : line.slice(1)).trim();
      const block: string[] = [];
      let where: RegExpExecArray | null = null;
      while (index + 1 < lines.length && block.length < 25) {
        const next = lines[index + 1] ?? "";
        if (next.startsWith("!")) break;
        index++;
        block.push(next);
        where = /^l\.(\d+) ?(.*)$/.exec(next);
        if (where) {
          // The rest of the source line follows on the next one, indented.
          if (/^\s{3,}/.test(lines[index + 1] ?? "")) index++;
          break;
        }
      }
      if (/==> Fatal error|^Emergency stop/.test(raw) && problems.length) continue;
      // An error inside a package counts for the project file that was being read, without a line.
      const inlineFile = inline ? own(inline[1] ?? "") : undefined;
      const inPackage = inline !== null && inlineFile === undefined;
      const number = inPackage
        ? undefined
        : where
          ? Number(where[1])
          : inline
            ? Number(inline[2])
            : undefined;
      const shown = (where?.[2] ?? "").replace(/^\.\.\./, "").trim();
      const fits = (file: string) =>
        number !== undefined && (lineText(file, number)?.includes(shown) ?? false);
      let file = inlineFile ?? own(current() ?? "");
      // Brackets in the log can mislead; the quoted source text settles which file it is.
      if (!inline && shown.length > 1 && !(file && fits(file)))
        file = [main, ...sources.keys()].find(fits) ?? file;
      const context = block.find((entry) => /^(l\.\d+|<|\\)/.test(entry)) ?? "";
      const command = /(\\[A-Za-z@]+|\\.)\s*$/.exec(context)?.[1] ?? "";
      add("error", raw, file, number, command);
      continue;
    }
    const warning =
      /^(?:LaTeX|Package natbib) Warning: (Citation|Reference) .* on input line (\d+)/.exec(line);
    if (warning) {
      add("warning", line, own(current() ?? ""), Number(warning[2]));
      continue;
    }
    for (const token of line.matchAll(/\(("[^"]*"|[^\s()]*)|\)/g))
      if (token[0] === ")") stack.pop();
      else stack.push(/[./]/.test(token[1] ?? "") ? (token[1] ?? "") : null);
  }
  return problems.slice(0, MAX_PROBLEMS);
}

/** A missing source is for the author to add: an AI asked to "fix" it might invent one. */
export function canRepair(problem: LatexProblem): boolean {
  return !/Warning: Citation /.test(problem.raw);
}

/** The request behind "Von KI beheben lassen": the errors, each with the lines around it. */
export function repairPrompt(problems: LatexProblem[], files: Record<string, string>): string {
  const list = problems.map((problem) => {
    const place = problem.line ? t("{0}, Zeile {1}", problem.file, problem.line) : problem.file;
    const lines = (files[problem.file] ?? "").split("\n");
    const from = Math.max(0, (problem.line ?? 1) - 4);
    const excerpt = problem.line
      ? `\n\`\`\`latex\n${lines.slice(from, problem.line + 3).join("\n")}\n\`\`\``
      : "";
    return `- ${place}: ${problem.raw}${excerpt}`;
  });
  return t(
    "Behebe {0} aus dem echten LaTeX-Lauf. Ändere nur, was dafür nötig ist, und lass den übrigen Text unverändert.\n\n{1}",
    problems.length === 1 ? t("diesen Fehler") : t("diese Fehler"),
    list.join("\n\n"),
  );
}
