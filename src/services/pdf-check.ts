import { isImageFile } from "./assets";
import { planChanges } from "./changes";
import { bibKeys } from "./citations";
import { citedKeys, projectBib } from "./cite-guard";
import { parseAssistant } from "./gemini";
import { canRepair, repairPrompt, type LatexProblem } from "./latex-log";

type Files = Record<string, string>;

/** Most requests one check sends to the visitor's AI provider; each one costs their quota. */
export const MAX_REPAIRS = 4;
/** After this many attempts in a row that did not help, more of them rarely do. */
const MAX_MISSES = 2;
/** One mistake often causes many reports, so each request names only the first ones. */
const ERRORS_PER_REQUEST = 8;
/** Words and commands a repair may drop; more means it deletes content to get rid of an error. */
const MAX_LOST_WORDS = 12;

/** What one LaTeX run says, whether or not it brought a PDF. */
export type RunResult = {
  failed: boolean;
  message: string;
  log: string;
  problems: LatexProblem[];
};
/**
 * How a check ended: `clean` no errors left · `unchecked` a PDF without a log to read · `author`
 * only errors left that need the author · `stuck` repairs stopped helping · `limit` all requests
 * used · `stopped` by the visitor · `service` no LaTeX run · `ai` no answer from the AI.
 */
export type CheckOutcome =
  "clean" | "unchecked" | "author" | "stuck" | "limit" | "stopped" | "service" | "ai";
export type CheckStep =
  | { kind: "run"; errors: number }
  /** `errors` is what LaTeX still reported with the repair in place. */
  | { kind: "repair"; errors: number }
  | { kind: "discarded"; reason: string };
export type CheckResult<R extends RunResult> = {
  outcome: CheckOutcome;
  /** The best state reached; the same object that was handed in when nothing helped. */
  files: Files;
  /** The run on `files`; null when LaTeX never ran to an end. */
  run: R | null;
  /** The run on the files as they were handed in. */
  first: R | null;
  steps: CheckStep[];
  requests: number;
  /** Why the service or the AI did not answer, or what the AI says it cannot repair. */
  note: string;
};
export type CheckProgress = { phase: "latex" | "ai"; request: number; steps: CheckStep[] };

export const errorsOf = (run: RunResult): LatexProblem[] =>
  run.problems.filter((problem) => problem.severity === "error");

const baseName = (path: string) =>
  (path.split("/").pop() ?? path).replace(/\.\w+$/, "").toLowerCase();

/**
 * Whether the AI can do something about an error. A figure or chapter that is not in the project
 * can only come from the author, unless a file of that name shows that just the path is wrong.
 */
export function repairable(problem: LatexProblem, files: Files): boolean {
  if (!canRepair(problem)) return false;
  const missing = /File [`']([^']+)' not found/.exec(problem.raw)?.[1];
  if (!missing || /\.(sty|cls|def|ldf|fd|clo|cfg)$/i.test(missing)) return true;
  return Object.keys(files).some((name) => baseName(name) === baseName(missing));
}

const uncommented = (text: string) => text.replace(/(^|[^\\])%.*$/gm, "$1");
const sources = (files: Files) =>
  Object.entries(files)
    .filter(([name]) => /\.(tex|bib)$/i.test(name))
    .map(([, text]) => uncommented(text))
    .join("\n");

function tally(list: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of list) counts.set(item, (counts.get(item) ?? 0) + 1);
  return counts;
}
/** How many entries of `before` are missing in `after`, counted with repetitions. */
function lost(before: string[], after: string[]): number {
  const left = tally(after);
  let count = 0;
  for (const [item, times] of tally(before)) count += Math.max(0, times - (left.get(item) ?? 0));
  return count;
}

/**
 * Why a repair must not go in, or an empty string. An error also disappears when the passage
 * around it is deleted or a source is made up, and neither is a repair.
 */
export function objection(before: Files, after: Files): string {
  const old = sources(before);
  const next = sources(after);
  if (Object.keys(after).some((name) => before[name] === undefined))
    return "Er hätte eine neue Datei angelegt.";
  const cited = new Set(citedKeys(next));
  if (citedKeys(old).some((key) => !cited.has(key))) return "Er hätte einen Beleg entfernt.";
  const known = bibKeys(projectBib(before));
  const former = new Set(citedKeys(old));
  if (
    [...bibKeys(projectBib(after))].some((key) => !known.has(key)) ||
    [...cited].some((key) => !former.has(key) && !known.has(key))
  )
    return "Er hätte eine ungeprüfte Quelle eingefügt.";
  const figures = (text: string) => text.match(/\\includegraphics/g) ?? [];
  if (figures(next).length < figures(old).length) return "Er hätte eine Abbildung entfernt.";
  const words = (text: string) => text.match(/\\[a-zA-Z]+|[\p{L}\p{N}]{2,}/gu) ?? [];
  if (lost(words(old), words(next)) > MAX_LOST_WORDS) return "Er hätte Inhalt gelöscht.";
  return "";
}

/** Whether the second run is a real step forward from the first. */
export function improved(before: RunResult, after: RunResult): boolean {
  if (before.failed !== after.failed) return before.failed;
  const names = (run: RunResult) =>
    errorsOf(run).map((problem) => `${problem.file}\n${problem.message}`);
  const old = names(before);
  const now = names(after);
  const gone = lost(old, now);
  // A serious error hides those behind it: with all known ones gone, new ones are progress.
  if (gone === old.length) return true;
  return before.failed ? gone > 0 : now.length < old.length;
}

const isAbort = (error: unknown) => error instanceof Error && error.name === "AbortError";

/**
 * Typesets, lets the AI repair what LaTeX reports and typesets again, until the PDF is right or
 * more attempts are pointless. Works on a copy: the project itself is not touched, and a repair
 * only counts when the next run proves that it helped.
 */
export async function checkPdf<R extends RunResult>(options: {
  files: Files;
  typeset: (files: Files, signal: AbortSignal) => Promise<R>;
  ask: (prompt: string, files: Files, about: string[], signal: AbortSignal) => Promise<string>;
  signal: AbortSignal;
  onProgress?: (progress: CheckProgress) => void;
}): Promise<CheckResult<R>> {
  const { signal } = options;
  let files = options.files;
  let first: R | null = null;
  let run: R | null = null;
  let steps: CheckStep[] = [];
  let requests = 0;
  let misses = 0;
  let hint = "";
  let note = "";
  const end = (outcome: CheckOutcome): CheckResult<R> => ({
    outcome,
    files,
    run,
    first,
    steps,
    requests,
    note,
  });
  const tell = (phase: CheckProgress["phase"]) =>
    options.onProgress?.({ phase, request: requests, steps });
  const discard = (reason: string) => {
    steps = [...steps, { kind: "discarded", reason }];
    hint = `Dein letzter Versuch wurde verworfen. ${reason} Wähle einen anderen Weg.`;
    misses++;
  };
  /** No PDF and no error to work on: the service itself did not do its job. */
  const noRun = (result: R) => result.failed && errorsOf(result).length === 0;

  try {
    tell("latex");
    const start = await options.typeset(files, signal);
    if (signal.aborted) return end("stopped");
    if (noRun(start)) {
      first = run = start;
      note = start.message;
      return end("service");
    }
    first = run = start;
    steps = [{ kind: "run", errors: errorsOf(start).length }];
    for (;;) {
      const errors = errorsOf(run);
      if (!errors.length) return end(run.log ? "clean" : "unchecked");
      const open = errors.filter((problem) => repairable(problem, files));
      if (!open.length) return end("author");
      if (misses >= MAX_MISSES) return end("stuck");
      if (requests >= MAX_REPAIRS) return end("limit");

      requests++;
      tell("ai");
      const batch = open.slice(0, ERRORS_PER_REQUEST);
      const images = Object.keys(files).filter(isImageFile);
      const prompt = [
        repairPrompt(batch, files),
        "Lösche oder kommentiere keinen Inhalt aus, um einen Fehler loszuwerden: Text, Formeln, Abbildungen und Belege bleiben erhalten. Lege keine Dateien an und erfinde keine Quellen.",
        images.length ? `Bilder im Projekt: ${images.join(", ").slice(0, 2_000)}` : "",
        hint,
      ]
        .filter(Boolean)
        .join("\n\n");
      let answer: string;
      try {
        answer = await options.ask(
          prompt,
          files,
          [...new Set(batch.map((problem) => problem.file))],
          signal,
        );
      } catch (error) {
        if (signal.aborted || isAbort(error)) return end("stopped");
        note = error instanceof Error ? error.message : "";
        return end("ai");
      }
      if (signal.aborted) return end("stopped");

      const { diffs, text } = parseAssistant(answer);
      const plan = planChanges(files, diffs);
      if (!plan.hunks.length) {
        if (!diffs.length) note = text.slice(0, 400);
        discard(
          diffs.length
            ? "Die genannte Stelle steht so nicht in der Datei."
            : "Er enthielt keine Änderung.",
        );
        continue;
      }
      const reason = objection(options.files, plan.files);
      if (reason) {
        discard(reason);
        continue;
      }
      tell("latex");
      const next = await options.typeset(plan.files, signal);
      if (signal.aborted) return end("stopped");
      if (noRun(next)) {
        note = next.message;
        return end("service");
      }
      if (!improved(run, next)) {
        discard(
          `Danach meldete LaTeX: ${errorsOf(next)
            .slice(0, 2)
            .map((problem) => problem.raw)
            .join(" · ")}`,
        );
        continue;
      }
      files = plan.files;
      run = next;
      steps = [...steps, { kind: "repair", errors: errorsOf(next).length }];
      misses = 0;
      hint = "";
      note = "";
    }
  } catch (error) {
    if (signal.aborted || isAbort(error)) return end("stopped");
    note = error instanceof Error ? error.message : "";
    return end("service");
  }
}

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** The result in one or two sentences for the chat. `placed`: the repairs are in the document. */
export function checkSummary(
  result: CheckResult<RunResult>,
  changes: number,
  placed: boolean,
): string {
  const left = result.run ? errorsOf(result.run) : [];
  const waiting = changes > 0 && !placed;
  const remaining = left.length
    ? ` ${waiting ? "Mit den Korrekturen bleibt" : "Es bleibt"}${left.length === 1 ? " 1" : `en ${left.length}`} Fehler.`
    : "";
  const warnings = result.run?.problems.filter((item) => item.severity === "warning").length ?? 0;
  const open: Record<CheckOutcome, string> = {
    clean: waiting
      ? "Mit den Korrekturen erstellt LaTeX das PDF ohne Fehler."
      : changes
        ? "LaTeX erstellt das PDF jetzt ohne Fehler."
        : "LaTeX erstellt das PDF ohne Fehler, es war nichts zu korrigieren.",
    unchecked:
      "Das PDF ist da, aber LaTeX hat kein Protokoll mitgeliefert. Ob es Fehler gab, lässt sich deshalb nicht sagen.",
    author: `${left.length === 1 ? "Ein Fehler braucht" : `${left.length} Fehler brauchen`} dich: ${[...new Set(left.map((item) => item.message))].slice(0, 3).join(" ")}`,
    stuck: `Weitere Versuche haben nicht geholfen, deshalb habe ich aufgehört.${remaining}`,
    limit: `Nach ${result.requests} KI-Anfragen ist Schluss, damit dein Kontingent nicht aufgebraucht wird.${remaining}`,
    stopped: `Du hast die Prüfung gestoppt.${remaining}`,
    service: `Die Prüfung mit LaTeX war nicht möglich. ${result.note}`.trim(),
    ai: `Die KI hat nicht geantwortet. ${result.note}${remaining}`.trim(),
  };
  return [
    open[result.outcome],
    result.outcome === "stuck" && result.note ? `Die KI schreibt dazu: ${result.note}` : "",
    changes
      ? placed
        ? `${count(changes, "Korrektur ist", "Korrekturen sind")} eingesetzt.`
        : `${count(changes, "Korrektur wartet", "Korrekturen warten")} darauf, dass du sie übernimmst.`
      : "",
    result.outcome === "clean" && warnings
      ? `${count(warnings, "Hinweis bleibt", "Hinweise bleiben")} im Protokoll, etwa zu fehlenden Quellen oder Verweisen.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}
