import { t } from "@/lib/i18n";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { toast } from "sonner";
import { locateComment } from "@/services/comments";
import { parseLatexLog, type LatexProblem } from "@/services/latex-log";
import { findMainFile } from "@/services/migrate";
import {
  PdfError,
  compilePdf,
  hasPdfConsent,
  savePdfConsent,
  withdrawPdfConsent,
  type RealPdf,
} from "@/services/pdf";
import { areaOf, sourceAt, type SyncArea, type SyncPoint } from "@/services/synctex";
import type { SourceLocation } from "./PreviewPane";

type Files = Record<string, string>;
type Built = RealPdf & { files: Files };
/** What the last run reported: `failed` when it brought no new PDF. */
export type PdfReport = {
  failed: boolean;
  message: string;
  log: string;
  problems: LatexProblem[];
};
export type PreviewMode = "draft" | "pdf";
export type PdfFocus = SyncArea & { nonce: number };

const sameFiles = (a: Files, b: Files) => {
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => a[name] === b[name]);
};

/**
 * The real, typeset PDF of the open project: compiling, its errors and the way back to the source.
 * `read` gives the files as they are right now, `files` those of this render.
 */
export function useRealPdf(read: RefObject<() => Files>, files: Files) {
  const [mode, setMode] = useState<PreviewMode>("draft");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [built, setBuilt] = useState<Built | null>(null);
  const [report, setReport] = useState<PdfReport | null>(null);
  const [focus, setFocus] = useState<PdfFocus | null>(null);
  const running = useRef<AbortController | null>(null);
  const afterConsent = useRef<(pdf: Built) => void>(() => undefined);
  useEffect(() => () => running.current?.abort(), []);

  /** Typesets the project as it is now; `done` gets the finished PDF. */
  const compile = useCallback(
    async (done: (pdf: Built) => void = () => undefined) => {
      if (!hasPdfConsent()) {
        afterConsent.current = done;
        setAsking(true);
        return;
      }
      running.current?.abort();
      const run = new AbortController();
      running.current = run;
      const source = read.current();
      setBusy(true);
      try {
        const next = { ...(await compilePdf(source, run.signal)), files: source };
        if (run.signal.aborted) return;
        const problems = parseLatexLog(next.log, source, findMainFile(source));
        const errors = problems.some((problem) => problem.severity === "error");
        setBuilt(next);
        setReport({
          failed: false,
          message: errors
            ? t("LaTeX hat trotz Fehlern ein PDF erstellt. Es kann unvollständig sein.")
            : t("LaTeX hat das PDF ohne Fehler erstellt."),
          log: next.log,
          problems,
        });
        if (errors) toast.warning(t("PDF erstellt, aber LaTeX hat Fehler gemeldet"));
        done(next);
      } catch (error) {
        if (run.signal.aborted) return;
        const log = error instanceof PdfError ? error.log : "";
        const problems = parseLatexLog(log, source, findMainFile(source));
        setReport({
          failed: true,
          message:
            error instanceof PdfError ? error.message : t("Das PDF konnte nicht erstellt werden."),
          log,
          problems,
        });
        setMode("pdf");
        toast.error(
          problems.length
            ? t("LaTeX hat Fehler gemeldet")
            : t("Das PDF konnte nicht erstellt werden"),
        );
      } finally {
        if (running.current === run) {
          running.current = null;
          setBusy(false);
        }
      }
    },
    [read],
  );

  const current = useMemo(() => built !== null && sameFiles(built.files, files), [built, files]);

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
    show(next: PreviewMode) {
      setMode(next);
      if (next === "pdf" && !built && !report && !busy) void compile();
    },
    agree() {
      savePdfConsent();
      setAsking(false);
      void compile(afterConsent.current);
    },
    decline() {
      setAsking(false);
      if (!built) setMode("draft");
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
      running.current = null;
      setBusy(false);
      setAsking(false);
      setBuilt(null);
      setReport(null);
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
  };
}

/** Where a problem stands now, or undefined once its line was rewritten or removed. */
export function currentLine(problem: LatexProblem, text: string | undefined): number | undefined {
  if (problem.line === undefined || text === undefined) return undefined;
  const line = locateComment(text, problem.line, problem.quote);
  return problem.quote && !text.split("\n")[line - 1]?.includes(problem.quote) ? undefined : line;
}
