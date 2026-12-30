import { t } from "@/lib/i18n";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { toast } from "sonner";
import { locateComment } from "@/services/comments";
import { parseLatexLog, type LatexProblem } from "@/services/latex-log";
import { NORMAL_RUN, type CompileOptions } from "@/services/compile-settings";
import { newCacheSecret, problemsToSource, type Knitr } from "@/services/own-pdf";
import { mainOr } from "@/services/migrate";
import {
  PdfError,
  compilePdf,
  hasPdfConsent,
  savePdfConsent,
  withdrawPdfConsent,
  type PdfRun as RunOptions,
  type RealPdf,
} from "@/services/pdf";
import {
  areaOf,
  followPage,
  followSource,
  sourceAt,
  type SourcePart,
  type SyncArea,
  type SyncPoint,
} from "@/services/synctex";
import { carryLine, type LinkedPlace } from "@/services/place-link";
import type { PagePlace, PageRead } from "./page-link";
import type { RunResult } from "@/services/pdf-check";
import type { SourceLocation } from "./PreviewPane";

type Files = Record<string, string>;
type Built = RealPdf & { files: Files; draft: boolean; lines: boolean };
/** The last PDF and the last report of one document. */
type Shelf = { built: Built | null; report: PdfReport | null };
const NOTHING: Shelf = { built: null, report: null };
/** What the last run reported: `failed` when it brought no new PDF. */
export type PdfReport = RunResult;
/** `main` is the document that was typeset. */
export type PdfRun = PdfReport & { built: Built | null; main: string };
export type PreviewMode = "draft" | "pdf";
export type PdfFocus = SyncArea & { nonce: number };

const sameFiles = (a: Files, b: Files) => {
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => a[name] === b[name]);
};

/** The errors of a run at the lines people wrote. */
function problemsIn(log: string, files: Files, main: string, knitr?: Knitr | null): LatexProblem[] {
  if (!knitr) return parseLatexLog(log, files, main);
  const problems = parseLatexLog(log, { ...files, [main]: knitr.tex }, main);
  return problemsToSource(problems, main, files[main] ?? "", knitr);
}

/** One LaTeX run on the given files. Only stopping it throws; everything else is reported. */
export async function typeset(
  files: Files,
  signal: AbortSignal,
  options: RunOptions = NORMAL_RUN,
): Promise<PdfRun> {
  const main = mainOr(files, options.main);
  try {
    const built = { ...(await compilePdf(files, signal, { ...options, main })), files, draft: options.draft, lines: options.lines };
    const problems = problemsIn(built.log, files, main, built.knitr);
    return {
      built,
      main,
      failed: false,
      message: problems.some((problem) => problem.severity === "error")
        ? t("LaTeX hat trotz Fehlern ein PDF erstellt. Es kann unvollständig sein.")
        : t("LaTeX hat das PDF ohne Fehler erstellt."),
      log: built.log,
      problems,
    };
  } catch (error) {
    if (signal.aborted) throw error;
    const log = error instanceof PdfError ? error.log : "";
    return {
      built: null,
      main,
      failed: true,
      message:
        error instanceof PdfError ? error.message : t("Das PDF konnte nicht erstellt werden."),
      log,
      problems: problemsIn(log, files, main, error instanceof PdfError ? error.knitr : null),
    };
  }
}

/**
 * The real, typeset PDF of the open project: compiling, its errors and the way back to the source.
 * `read` gives the files as they are right now, `files` those of this render. `main` is the document
 * on show; each document of a project keeps its own PDF.
 */
export function useRealPdf(
  read: RefObject<() => Files>,
  files: Files,
  options: CompileOptions,
  main?: string,
) {
  const document = useRef(main);
  document.current = main;
  const chosen = useRef(options);
  chosen.current = options;
  const [mode, setMode] = useState<PreviewMode>("draft");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [shelf, setShelf] = useState<Record<string, Shelf>>({});
  const { built, report } = shelf[mainOr(files, main)] ?? NOTHING;
  const [focus, setFocus] = useState<PdfFocus | null>(null);
  // A place marked in one document means nothing in another.
  useEffect(() => setFocus(null), [main]);
  const running = useRef<AbortController | null>(null);
  const cache = useRef(newCacheSecret());
  const afterConsent = useRef<() => void>(() => undefined);
  const afterRefusal = useRef<() => void>(() => undefined);
  useEffect(() => () => running.current?.abort(), []);

  /** Goes on once the visitor has agreed that files leave the browser; asks the first time. */
  const withConsent = useCallback((then: () => void, refused: () => void = () => undefined) => {
    if (hasPdfConsent()) {
      then();
      return;
    }
    afterConsent.current = then;
    afterRefusal.current = refused;
    setAsking(true);
  }, []);

  /** Puts a finished run on show. */
  const accept = useCallback(({ built: next, main: of, ...result }: PdfRun) => {
    if (!next) setMode("pdf");
    setShelf((all) => ({ ...all, [of]: { built: next ?? all[of]?.built ?? null, report: result } }));
  }, []);

  /**
   * Typesets the project as it is now and shows the result, so what people see is what they get as
   * a file. `done` gets the finished PDF. `full` leaves no picture out.
   */
  const compile = useCallback(
    (done: (pdf: Built) => void = () => undefined, full = false) =>
      withConsent(() => {
        running.current?.abort();
        const run = new AbortController();
        running.current = run;
        setMode("pdf");
        setBusy(true);
        const { draft, halt, lines } = chosen.current;
        void typeset(read.current(), run.signal, {
          draft: draft && !full,
          halt,
          lines,
          cache: cache.current,
          ...(document.current === undefined ? {} : { main: document.current }),
        })
          .then((result) => {
            if (run.signal.aborted) return;
            accept(result);
            const errors = result.problems.some((problem) => problem.severity === "error");
            if (!result.built)
              toast.error(
                result.problems.length
                  ? t("LaTeX hat Fehler gemeldet")
                  : t("Das PDF konnte nicht erstellt werden"),
              );
            else {
              if (errors) toast.warning(t("PDF erstellt, aber LaTeX hat Fehler gemeldet"));
              const { shrunk = [] } = result.built;
              if (shrunk.length)
                toast.info(
                  t(
                    "Das Projekt ist größer, als der LaTeX-Dienst annimmt. Im PDF haben diese Bilder deshalb weniger Pixel: {0}. Im Projekt bleiben sie unverändert.",
                    shrunk.join(", "),
                  ),
                  { duration: 12_000 },
                );
              done(result.built);
            }
          })
          .catch(() => undefined)
          .finally(() => {
            if (running.current !== run) return;
            running.current = null;
            setBusy(false);
          });
      }),
    [read, withConsent, accept],
  );

  const current = useMemo(
    () => built !== null && built.lines === options.lines && sameFiles(built.files, files),
    [built, files, options.lines],
  );

  return {
    mode,
    busy,
    asking,
    built,
    report,
    focus,
    /** Whether the shown PDF still matches the text. */
    current,
    compile,
    withConsent,
    accept,
    show(next: PreviewMode) {
      setMode(next);
      // A PDF of an older text would again differ from the file one downloads.
      if (next === "pdf" && !busy && (built ? !current : !report)) compile();
    },
    agree() {
      savePdfConsent();
      setAsking(false);
      afterConsent.current();
    },
    decline() {
      setAsking(false);
      afterRefusal.current();
      if (!built) setMode("draft");
    },
    /** Typesets without the intermediate files of earlier runs, in case they went wrong. */
    fresh() {
      cache.current = newCacheSecret();
      compile();
    },
    /** Typesets with or without line numbers, before the new choice has reached `options`. */
    withLines(lines: boolean) {
      chosen.current = { ...chosen.current, lines };
      compile();
    },
    /** Ends a running compilation; the last PDF stays. */
    stop() {
      running.current?.abort();
      running.current = null;
      setBusy(false);
    },
    /** Takes the consent back: nothing goes out until the visitor agrees again. */
    withdraw() {
      withdrawPdfConsent();
      running.current?.abort();
      running.current = null;
      setBusy(false);
      setMode("draft");
    },
    /** Another project was opened: nothing of the old one may stay. */
    reset: useCallback(() => {
      running.current?.abort();
      cache.current = newCacheSecret();
      running.current = null;
      setBusy(false);
      setAsking(false);
      setShelf({});
      setFocus(null);
      setMode("draft");
    }, []),
    /** PDF → source; the line is looked up again when the text has changed since the run. */
    locate(at: SyncPoint): SourceLocation | null {
      const found = built?.sync ? sourceAt(built.sync, at) : null;
      if (!found || !built) return null;
      const quote = built.files[found.file]?.split("\n")[found.line - 1]?.trim() ?? "";
      return {
        file: found.file,
        line: locateComment(read.current()[found.file] ?? "", found.line, quote),
      };
    },
    /** Source → PDF. */
    reveal(file: string, line: number): boolean {
      if (!built?.sync) return false;
      const quote = read.current()[file]?.split("\n")[line - 1]?.trim() ?? "";
      const area = areaOf(built.sync, file, locateComment(built.files[file] ?? "", line, quote));
      if (area) setFocus({ ...area, nonce: Date.now() });
      return area !== null;
    },
    /** Source → PDF, for following while somebody writes or scrolls. */
    follow(place: LinkedPlace): PagePlace | null {
      const old = built?.files[place.file];
      if (!built?.sync || old === undefined) return null;
      const line = carryLine(read.current()[place.file] ?? "", old, place.line);
      const found = followSource(built.sync, { ...place, line });
      if (!found) return null;
      const { at, ...area } = found;
      return { area, line: at, at: place.at, kind: place.kind };
    },
    /** PDF → source, for following what somebody reads. */
    reading({ page, y }: PageRead): SourcePart | null {
      const found = built?.sync ? followPage(built.sync, page, y) : null;
      const now = found && read.current()[found.file];
      if (!built || !found || typeof now !== "string") return null;
      return { ...found, line: carryLine(built.files[found.file] ?? "", now, found.line) };
    },
  };
}

/** Where a problem stands now, or undefined once its line was rewritten or removed. */
export function currentLine(problem: LatexProblem, text: string | undefined): number | undefined {
  if (problem.line === undefined || text === undefined) return undefined;
  const line = locateComment(text, problem.line, problem.quote);
  return problem.quote && !text.split("\n")[line - 1]?.includes(problem.quote) ? undefined : line;
}
