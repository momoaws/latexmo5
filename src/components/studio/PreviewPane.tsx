import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FileDown,
  RotateCw,
  ScanLine,
  Check,
  RefreshCw,
  Minus,
  Plus,
  TriangleAlert,
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  X,
  Sparkles,
  Square,
} from "lucide-react";
import type { CompiledDocument } from "@/services/compiler";
import { canRepair, type LatexProblem } from "@/services/latex-log";
import type { SyncPoint } from "@/services/synctex";
import { CHECK_COST } from "./PdfCheck";
import { PDF_SERVICE, hasPdfConsent } from "@/services/pdf";
import { PdfPages } from "./PdfPages";
import type { PdfFocus, PdfReport, PreviewMode } from "./useRealPdf";

const PAGE_WIDTH = 794;
const PAGE_HEIGHT = 1123;
export type SourceLocation = { file: string; line: number };

/** The real PDF as this pane shows it. */
export type PdfView = {
  mode: PreviewMode;
  onMode: (mode: PreviewMode) => void;
  /** Takes back the consent to send the project to the outside service. */
  onWithdraw: () => void;
  data: Uint8Array | null;
  /** Whether clicks can lead back to the source. */
  synced: boolean;
  current: boolean;
  busy: boolean;
  report: PdfReport | null;
  focus: PdfFocus | null;
  onPick: (at: SyncPoint) => void;
  onJump: (problem: LatexProblem) => void;
  onFix: (problems: LatexProblem[]) => void;
  /** Lets the AI repair and typeset again until no error is left. */
  onFixAll: () => void;
  /** The AI is still at work. */
  fixing: boolean;
  onStop: () => void;
};

export function PreviewPane({
  document,
  onCompile,
  onCheck,
  dirty,
  onJump,
  focus,
  onPdf,
  pdf,
}: {
  onPdf: () => void;
  pdf: PdfView;
  document: CompiledDocument;
  onCompile: () => void;
  onCheck: () => void;
  dirty: boolean;
  onJump: (location: SourceLocation) => void;
  focus: (SourceLocation & { nonce: number }) | null;
}) {
  const container = useRef<HTMLDivElement>(null);
  const article = useRef<HTMLElement>(null);
  const [fit, setFit] = useState(0.65);
  const [zoom, setZoom] = useState<"fit" | number>("fit");
  const [height, setHeight] = useState(PAGE_HEIGHT);
  const [page, setPage] = useState(1);
  const [logOpen, setLogOpen] = useState(false);
  const scale = zoom === "fit" ? fit : zoom / 100;
  const real = pdf.mode === "pdf";
  const [pdfSize, setPdfSize] = useState({ pages: 1, width: PAGE_WIDTH });
  const pageWidth = real ? pdfSize.width : PAGE_WIDTH;
  const pages = real ? pdfSize.pages : Math.max(1, Math.ceil((height - 2) / PAGE_HEIGHT));
  const problems = pdf.report?.problems ?? [];
  const found = real ? problems : document.diagnostics;
  const errors =
    found.filter((d) => d.severity === "error").length ||
    // A run can fail without an error TeX could name.
    (real && pdf.report?.failed ? 1 : 0);
  const warnings = found.filter((d) => d.severity === "warning").length;

  // A failed run opens its errors, a good one closes them.
  useEffect(() => {
    if (real)
      setLogOpen(
        Boolean(
          pdf.report?.failed || pdf.report?.problems.some((item) => item.severity === "error"),
        ),
      );
  }, [real, pdf.report]);

  useEffect(() => {
    const el = container.current;
    const paper = article.current;
    if (!el) return;
    const resize = () => setFit(Math.min(1, Math.max(0.1, (el.clientWidth - 32) / pageWidth)));
    const measure = () => paper && setHeight(Math.max(PAGE_HEIGHT, paper.offsetHeight));
    const observer = new ResizeObserver(() => {
      resize();
      measure();
    });
    observer.observe(el);
    if (paper) observer.observe(paper);
    resize();
    measure();
    return () => observer.disconnect();
  }, [pageWidth, real]);

  // Editor → preview: scroll to the block that was written on (or just before) that source line.
  useEffect(() => {
    const paper = article.current;
    if (!focus || !paper) return;
    let best: HTMLElement | null = null;
    let bestLine = -1;
    paper.querySelectorAll<HTMLElement>("[data-line]").forEach((el) => {
      const line = Number(el.dataset["line"]);
      if (el.dataset["file"] === focus.file && line <= focus.line && line > bestLine) {
        best = el;
        bestLine = line;
      }
    });
    const target = best as HTMLElement | null;
    if (!target) return;
    target.scrollIntoView({ block: "center", behavior: "smooth" });
    target.classList.add("sync-flash");
    const timer = window.setTimeout(() => target.classList.remove("sync-flash"), 1600);
    return () => {
      window.clearTimeout(timer);
      target.classList.remove("sync-flash");
    };
  }, [focus]);

  const step = (delta: number) =>
    setZoom(Math.min(200, Math.max(30, Math.round((scale * 100 + delta) / 10) * 10)));
  const sheetTops = () =>
    [...(container.current?.querySelectorAll<HTMLElement>(".pdf-page") ?? [])].map(
      (sheet) => sheet.offsetTop,
    );
  const goToPage = (next: number) =>
    container.current?.scrollTo({
      top: real ? (sheetTops()[next - 1] ?? 0) - 12 : (next - 1) * PAGE_HEIGHT * scale,
      behavior: "smooth",
    });
  const pageAt = (top: number) =>
    real
      ? Math.max(1, sheetTops().filter((sheet) => sheet <= top + 80).length)
      : Math.min(pages, Math.floor((top + 40) / (PAGE_HEIGHT * scale)) + 1);

  return (
    <section className="preview-pane" aria-label="Dokumentvorschau">
      <div className="preview-toolbar">
        <div className="mode-switch" role="group" aria-label="Art der Vorschau">
          <button
            aria-pressed={!real}
            title="Schnelle Browser-Vorschau, aktualisiert sich beim Tippen"
            onClick={() => pdf.onMode("draft")}
          >
            Entwurf
          </button>
          <button
            aria-pressed={real}
            title="Das echte, von LaTeX gesetzte PDF"
            onClick={() => pdf.onMode("pdf")}
          >
            PDF
          </button>
        </div>
        <button
          className="compile-button"
          title="Kompilieren (⌘S · Strg+S)"
          disabled={real && pdf.busy}
          onClick={onCompile}
        >
          <RefreshCw size={13} className={real && pdf.busy ? "animate-spin" : ""} />
          {real && pdf.busy ? "LaTeX läuft …" : "Kompilieren"}
        </button>
        <button
          className={`log-badge ${errors ? "error" : warnings ? "warning" : "ok"}`}
          aria-label={`Protokoll: ${errors} Fehler, ${warnings} Warnungen`}
          aria-expanded={logOpen}
          onClick={() => setLogOpen(!logOpen)}
        >
          {errors ? (
            <CircleAlert size={12} />
          ) : warnings ? (
            <TriangleAlert size={12} />
          ) : (
            <CircleCheck size={12} />
          )}
          {errors > 0 && <span>{errors}</span>}
          {warnings > 0 && <span className="warning-count">{warnings}</span>}
        </button>
        <div className="preview-tools">
          <span className="page-count">
            Seite {String(page).padStart(2, "0")} <span>von {String(pages).padStart(2, "0")}</span>
          </span>
          <div className="zoom-controls" role="group" aria-label="Zoom">
            <button aria-label="Verkleinern" onClick={() => step(-10)}>
              <Minus size={12} />
            </button>
            <button aria-label="Zoom auf 100 %" title="100 %" onClick={() => setZoom(100)}>
              {Math.round(scale * 100)} %
            </button>
            <button aria-label="Vergrößern" onClick={() => step(10)}>
              <Plus size={12} />
            </button>
            <button className={zoom === "fit" ? "active" : ""} onClick={() => setZoom("fit")}>
              Anpassen
            </button>
          </div>
          <button
            className="download-button"
            title={`Echtes PDF erstellen und herunterladen (über den externen Dienst ${PDF_SERVICE.name})`}
            disabled={pdf.busy}
            onClick={onPdf}
          >
            {pdf.busy ? (
              <LoaderCircle size={13} className="animate-spin" />
            ) : (
              <FileDown size={13} />
            )}
            <span>{pdf.busy ? "PDF wird erstellt …" : "PDF herunterladen"}</span>
          </button>
        </div>
      </div>
      {logOpen && (
        <div className="log-drawer" role="region" aria-label="Protokoll">
          <div className="log-heading">
            <strong>Protokoll</strong>
            <span>
              {errors} Fehler · {warnings} Warnungen
            </span>
            {real && problems.some((item) => item.severity === "error") && (
              <FixButton
                fixing={pdf.fixing}
                onStop={pdf.onStop}
                onFix={pdf.onFixAll}
                label="KI korrigiert, bis das PDF stimmt"
                title={CHECK_COST}
              />
            )}
            <button aria-label="Protokoll schließen" onClick={() => setLogOpen(false)}>
              <X size={13} />
            </button>
          </div>
          {real ? (
            pdf.report ? (
              <>
                <p className="log-message">
                  {pdf.report.message}
                  {pdf.report.failed && pdf.data && " Unten steht das letzte gelungene PDF."}
                </p>
                <ul>
                  {problems.map((item, index) => (
                    <li key={index} className="log-problem">
                      <button className={item.severity} onClick={() => pdf.onJump(item)}>
                        {item.severity === "error" ? (
                          <CircleAlert size={12} />
                        ) : (
                          <TriangleAlert size={12} />
                        )}
                        <span>
                          {item.message}
                          {item.raw !== item.message && <small>{item.raw}</small>}
                        </span>
                        <code>
                          {item.file}
                          {item.line !== undefined && `:${item.line}`}
                        </code>
                      </button>
                      {!pdf.fixing && canRepair(item) && (
                        <FixButton
                          fixing={false}
                          onStop={pdf.onStop}
                          onFix={() => pdf.onFix([item])}
                          label="Von KI beheben lassen"
                        />
                      )}
                    </li>
                  ))}
                </ul>
                {pdf.report.log && (
                  <details className="pdf-log">
                    <summary>Vollständiges LaTeX-Protokoll</summary>
                    <pre>{pdf.report.log.slice(-20_000)}</pre>
                  </details>
                )}
              </>
            ) : (
              <p className="log-empty">
                <CircleCheck size={13} />
                Noch kein PDF erstellt.
              </p>
            )
          ) : document.diagnostics.length ? (
            <ul>
              {document.diagnostics.map((item, index) => (
                <li key={index}>
                  <button
                    className={item.severity}
                    onClick={() => onJump({ file: item.file, line: item.line })}
                  >
                    {item.severity === "error" ? (
                      <CircleAlert size={12} />
                    ) : (
                      <TriangleAlert size={12} />
                    )}
                    <span>{item.message}</span>
                    <code>
                      {item.file}:{item.line}
                    </code>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="log-empty">
              <CircleCheck size={13} />
              Keine Fehler oder Warnungen gefunden.
            </p>
          )}
        </div>
      )}
      {real && (
        <p className="pdf-notice">
          <span>
            Externer Dienst: Bei jedem Kompilieren gehen alle Projektdateien an{" "}
            <strong>{PDF_SERVICE.name}</strong>.
          </span>
          <Link to="/datenschutz">Mehr dazu</Link>
          {hasPdfConsent() && (
            <button onClick={pdf.onWithdraw}>Zustimmung zurückziehen</button>
          )}
        </p>
      )}
      <div
        className="preview-scroll"
        ref={container}
        onScroll={(e) => setPage(pageAt(e.currentTarget.scrollTop))}
      >
        {real &&
          (pdf.data ? (
            <PdfPages
              data={pdf.data}
              scale={scale}
              scroller={container}
              focus={pdf.focus}
              onLoad={(count, width) => setPdfSize({ pages: count, width })}
              onPick={pdf.onPick}
            />
          ) : (
            <div className="pdf-empty">
              {pdf.busy ? (
                <>
                  <LoaderCircle size={18} className="animate-spin" />
                  LaTeX setzt dein PDF. Das kann bis zu einer Minute dauern.
                </>
              ) : (
                <>
                  Noch kein PDF.
                  <button className="compile-button" onClick={onCompile}>
                    PDF erstellen
                  </button>
                </>
              )}
            </div>
          ))}
        {!real && (
          <div
            className="paper-wrapper"
            style={{ height: height * scale, width: PAGE_WIDTH * scale }}
          >
            <article
              ref={article}
              className="academic-paper"
              style={{ transform: `scale(${scale})` }}
              onClick={(e) => {
                const target = e.target as HTMLElement;
                const link = target.closest<HTMLElement>("a[data-target]");
                if (link) {
                  article.current
                    ?.querySelector(`#${CSS.escape(link.dataset["target"] ?? "")}`)
                    ?.scrollIntoView({ block: "center", behavior: "smooth" });
                  return;
                }
                if (target.closest("a[href]") || window.getSelection()?.toString()) return;
                const block = target.closest<HTMLElement>("[data-line]");
                if (block?.dataset["file"])
                  onJump({ file: block.dataset["file"], line: Number(block.dataset["line"]) });
              }}
            >
              {/* A title page of its own already says what \maketitle would. */}
              {(document.title || !document.body.includes("paper-titlepage")) && (
                <h1
                  dangerouslySetInnerHTML={{ __html: document.title || "Unbenanntes Dokument" }}
                />
              )}
              <div
                className="paper-authors"
                dangerouslySetInnerHTML={{ __html: document.author }}
              />
              <div className="paper-date" dangerouslySetInnerHTML={{ __html: document.date }} />
              {document.abstract && (
                <div className="paper-abstract">
                  <h4>Zusammenfassung</h4>
                  <p dangerouslySetInnerHTML={{ __html: document.abstract }} />
                </div>
              )}
              <div className="paper-body" dangerouslySetInnerHTML={{ __html: document.body }} />
              {Array.from({ length: pages - 1 }, (_, index) => (
                <div
                  key={index}
                  className="page-break"
                  style={{ top: (index + 1) * PAGE_HEIGHT }}
                  aria-hidden="true"
                >
                  <span>Seite {index + 2}</span>
                </div>
              ))}
            </article>
          </div>
        )}
      </div>
      <div className="preview-floating">
        <button aria-label="Vorschau neu laden" onClick={onCompile}>
          <RotateCw size={15} />
        </button>
        <span />
        <button onClick={onCheck}>
          <ScanLine size={14} />
          Layout prüfen
        </button>
        <span />
        <button
          aria-label="Vorherige Seite"
          disabled={page <= 1}
          onClick={() => goToPage(page - 1)}
        >
          <ChevronLeft size={15} />
        </button>
        <button
          aria-label="Nächste Seite"
          disabled={page >= pages}
          onClick={() => goToPage(page + 1)}
        >
          <ChevronRight size={15} />
        </button>
      </div>
      <div className="preview-footer">
        <span>
          <Check size={11} />
          {real
            ? !pdf.data
              ? "Noch kein PDF"
              : pdf.current
                ? "PDF aktuell"
                : "Text seit diesem PDF geändert"
            : dirty
              ? "Änderungen noch nicht kompiliert"
              : "Vorschau aktuell"}
        </span>
        <span>
          {real
            ? `Echtes PDF${pdf.synced ? " · Klick springt zur Quellzeile" : ""}`
            : "Browser-Vorschau · A4 · Klick springt zur Quellzeile"}
        </span>
      </div>
    </section>
  );
}

function FixButton(p: {
  fixing: boolean;
  onFix: () => void;
  onStop: () => void;
  label: string;
  title?: string;
}) {
  return p.fixing ? (
    <button className="fix-button" onClick={p.onStop}>
      <Square size={10} />
      KI arbeitet … stoppen
    </button>
  ) : (
    <button className="fix-button" title={p.title} onClick={p.onFix}>
      <Sparkles size={11} />
      {p.label}
    </button>
  );
}
