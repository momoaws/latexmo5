import { t } from "@/lib/i18n";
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
  Presentation as Screen,
  ExternalLink,
  Link2,
  ListOrdered,
  Unlink2,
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
import type { SourcePart, SyncPoint } from "@/services/synctex";
import { checkCost } from "./PdfCheck";
import { PDF_SERVICE, hasPdfConsent } from "@/services/pdf";
import { PDF_PIXELS, PdfPages } from "./PdfPages";
import { Html, PaperBody } from "./PaperHtml";
import { DraftLines } from "./DraftLines";
import { CompileMenu, type CompileMenuProps } from "./CompileMenu";
import { Presentation } from "./Presentation";
import { ZoomMenu, type Zoom } from "./ZoomMenu";
import type { PdfFocus, PdfReport, PreviewMode } from "./useRealPdf";
import type { LinkedPlace, PlaceLink } from "@/services/place-link";
import {
  draftBlocks,
  placeInDraft,
  readSheets,
  showOnSheets,
  showSpot,
  spotInDraft,
  useReader,
  type DraftBlock,
  type PagePlace,
  type PageRead,
} from "./page-link";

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
  /** Both directions for following: a place of the text on the page, and what is being read. */
  onFollow: (place: LinkedPlace) => PagePlace | null;
  onReading: (read: PageRead) => SourcePart | null;
  onJump: (problem: LatexProblem) => void;
  onFix: (problems: LatexProblem[]) => void;
  /** Lets the AI repair and typeset again until no error is left. */
  onFixAll: () => void;
  /** The AI is still at work. */
  fixing: boolean;
  onStop: () => void;
  /** Shows the PDF in a browser tab of its own; missing where the browser cannot. */
  onDetach?: (() => void) | undefined;
};

export function PreviewPane({
  document,
  onCompile,
  onRefresh,
  onCheck,
  dirty,
  onJump,
  focus,
  onPdf,
  onLines,
  pdf,
  settings,
  talk,
  onTalk,
  link,
  linked,
  onLinked,
}: {
  link: PlaceLink;
  /** Editor and page follow each other. */
  linked: boolean;
  onLinked: (on: boolean) => void;
  onPdf: () => void;
  /** Shows a number at every printed line, in the draft and in the PDF. */
  onLines: (on: boolean) => void;
  pdf: PdfView;
  settings: CompileMenuProps;
  /** The PDF fills the screen, page by page. */
  talk: boolean;
  onTalk: (on: boolean) => void;
  document: CompiledDocument;
  /** Typesets the real PDF and shows it. */
  onCompile: () => void;
  /** Draws the draft again, without LaTeX. */
  onRefresh: () => void;
  onCheck: () => void;
  dirty: boolean;
  /** `picked`: by a click on the page itself, which then stays where it is. */
  onJump: (location: SourceLocation, picked?: boolean) => void;
  focus: (SourceLocation & { nonce: number }) | null;
}) {
  const container = useRef<HTMLDivElement>(null);
  const article = useRef<HTMLElement>(null);
  const [fit, setFit] = useState(0.65);
  const [fitHeight, setFitHeight] = useState(0.5);
  const [zoom, setZoom] = useState<Zoom>("fit");
  const [height, setHeight] = useState(PAGE_HEIGHT);
  const [page, setPage] = useState(1);
  const [logOpen, setLogOpen] = useState(false);
  const scale = zoom === "fit" ? fit : zoom === "height" ? fitHeight : zoom / 100;
  const real = pdf.mode === "pdf";
  const [pdfSize, setPdfSize] = useState({ pages: 1, width: PAGE_WIDTH, height: PAGE_HEIGHT });
  const pageWidth = real ? pdfSize.width : PAGE_WIDTH;
  const pageHeight = real ? pdfSize.height : PAGE_HEIGHT;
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
    const resize = () => {
      setFit(Math.min(1, Math.max(0.1, (el.clientWidth - 32) / pageWidth)));
      setFitHeight(Math.max(0.1, (el.clientHeight - 24) / pageHeight));
    };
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
  }, [pageWidth, pageHeight, real]);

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

  const mark = useRef<HTMLDivElement>(null);
  const blocks = useRef<{ of: CompiledDocument; list: DraftBlock[] } | null>(null);
  const draft = () => {
    if (blocks.current?.of !== document)
      blocks.current = { of: document, list: article.current ? draftBlocks(article.current) : [] };
    return blocks.current.list;
  };
  const reader = useReader(container, true, (y, at) => {
    const box = container.current;
    if (!box) return;
    if (mark.current) mark.current.hidden = true;
    const read = real ? readSheets(box, y, at, scale * PDF_PIXELS) : null;
    // The old page has gone and the new one is not there yet.
    if (real && !read) return;
    const found = real ? read && pdf.onReading(read) : placeInDraft(draft(), settings.files, y);
    link.fromPage(found && { ...found, at, kind: "scroll" });
  });
  const show = (place: LinkedPlace | null) => {
    const box = container.current;
    if (!box?.clientHeight) return;
    if (mark.current) mark.current.hidden = true;
    if (!place) return;
    if (real) {
      const target = pdf.onFollow(place);
      if (!target) return;
      reader.theirs();
      showOnSheets(box, mark.current, target, scale * PDF_PIXELS);
    } else {
      const spot = spotInDraft(draft(), settings.files, place);
      if (!spot) return;
      reader.theirs();
      showSpot(box, mark.current, spot, place);
    }
  };
  const latestShow = useRef(show);
  latestShow.current = show;
  useEffect(() => link.onPlace((place) => latestShow.current(place)), [link]);
  // Another kind of page, or the pane has just opened: it starts where the work is.
  useEffect(() => {
    blocks.current = null;
    // The browser itself scrolls to the top when the old page goes; nobody reads there.
    reader.theirs();
    latestShow.current(link.current());
  }, [link, linked, real, reader]);
  // The text or the size changed: only a page that follows moves with it.
  useEffect(() => {
    if (link.leader === "editor") latestShow.current(link.current());
  }, [link, document, scale]);
  const hadPdf = useRef(false);
  const pdfShown = () => {
    // Whoever is reading keeps the page when a new PDF arrives; the first one opens at the text.
    if (link.leader === "editor" || !hadPdf.current) latestShow.current(link.current());
    hadPdf.current = true;
  };
  useEffect(() => {
    if (!real || !pdf.data) hadPdf.current = false;
  }, [real, pdf.data]);

  const sheetTops = () =>
    [...(container.current?.querySelectorAll<HTMLElement>(".pdf-page") ?? [])].map(
      (sheet) => sheet.offsetTop,
    );
  const goToPage = (next: number) => {
    reader.mine();
    container.current?.scrollTo({
      top: real ? (sheetTops()[next - 1] ?? 0) - 12 : (next - 1) * PAGE_HEIGHT * scale,
      behavior: "smooth",
    });
  };
  const pageAt = (top: number) =>
    real
      ? Math.max(1, sheetTops().filter((sheet) => sheet <= top + 80).length)
      : Math.min(pages, Math.floor((top + 40) / (PAGE_HEIGHT * scale)) + 1);

  return (
    <section className="preview-pane" aria-label={t("Dokumentvorschau")}>
      <div className="preview-toolbar">
        <div className="mode-switch" role="group" aria-label={t("Art der Vorschau")}>
          <button
            aria-pressed={!real}
            title={t("Schnelle Browser-Vorschau, aktualisiert sich beim Tippen")}
            onClick={() => pdf.onMode("draft")}
          >{t("Entwurf")}</button>
          <button
            aria-pressed={real}
            title={t("Das echte, von LaTeX gesetzte PDF")}
            onClick={() => pdf.onMode("pdf")}
          >
            PDF
          </button>
        </div>
        <button
          className="compile-button"
          title={t("Echtes PDF erstellen und anzeigen (⌘S · Strg+S)")}
          disabled={pdf.busy}
          onClick={onCompile}
        >
          <RefreshCw size={13} className={pdf.busy ? "animate-spin" : ""} />
          {pdf.busy ? t("LaTeX läuft …") : t("Kompilieren")}
        </button>
        <CompileMenu {...settings} />
        <button
          className={`log-badge ${errors ? "error" : warnings ? "warning" : "ok"}`}
          aria-label={t("Protokoll: {0} Fehler, {1} Warnungen", errors, warnings)}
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
          <span className="page-count">{t("Seite {0}", String(page).padStart(2, "0"))}{" "}<span>{t("von {0}", String(pages).padStart(2, "0"))}</span>
          </span>
          <ZoomMenu zoom={zoom} scale={scale} onZoom={setZoom} />
          <button
            className="icon-button link-button"
            aria-pressed={linked}
            aria-label={t("Editor und PDF verbinden")}
            title={
              linked
                ? t("Editor und PDF folgen einander. Klicken, um sie zu trennen.")
                : t("Editor und PDF sind getrennt. Klicken, um sie zu verbinden.")
            }
            onClick={() => onLinked(!linked)}
          >
            {linked ? <Link2 size={14} /> : <Unlink2 size={14} />}
          </button>
          <button
            className="icon-button link-button"
            aria-pressed={settings.options.lines}
            aria-label={t("Zeilennummern anzeigen")}
            title={
              settings.options.lines
                ? t("Zeilennummern ausblenden")
                : t("Zeilennummern anzeigen")
            }
            onClick={() => onLines(!settings.options.lines)}
          >
            <ListOrdered size={14} />
          </button>
          {real && (
            <>
              <button
                className="icon-button"
                aria-label={t("Präsentieren")}
                title={t("Präsentieren")}
                disabled={!pdf.data}
                onClick={() => onTalk(true)}
              >
                <Screen size={13} />
              </button>
              {pdf.onDetach && (
                <button
                  className="icon-button detach-button"
                  aria-label={t("PDF in eigenem Tab")}
                  title={t("PDF in eigenem Tab")}
                  onClick={pdf.onDetach}
                >
                  <ExternalLink size={13} />
                </button>
              )}
            </>
          )}
          <button
            className="download-button"
            aria-label={pdf.busy ? t("PDF wird erstellt …") : t("PDF herunterladen")}
            title={t("Echtes PDF erstellen und herunterladen (über den externen Dienst {0})", PDF_SERVICE.name)}
            disabled={pdf.busy}
            onClick={onPdf}
          >
            {pdf.busy ? (
              <LoaderCircle size={13} className="animate-spin" />
            ) : (
              <FileDown size={13} />
            )}
            <span className="long-label">
              {pdf.busy ? t("PDF wird erstellt …") : t("PDF herunterladen")}
            </span>
            <span className="short-label" aria-hidden="true">
              Download
            </span>
          </button>
        </div>
      </div>
      {logOpen && (
        <div className="log-drawer" role="region" aria-label={t("Protokoll")}>
          <div className="log-heading">
            <strong>{t("Protokoll")}</strong>
            <span>{t("{0} Fehler · {1} Warnungen", errors, warnings)}</span>
            {real && problems.some((item) => item.severity === "error") && (
              <FixButton
                fixing={pdf.fixing}
                onStop={pdf.onStop}
                onFix={pdf.onFixAll}
                label={t("KI korrigiert, bis das PDF stimmt")}
                title={checkCost()}
              />
            )}
            <button aria-label={t("Protokoll schließen")} onClick={() => setLogOpen(false)}>
              <X size={13} />
            </button>
          </div>
          {real ? (
            pdf.report ? (
              <>
                <p className="log-message">
                  {pdf.report.message}
                  {pdf.report.failed && pdf.data && t(" Unten steht das letzte gelungene PDF.")}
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
                          label={t("Von KI beheben lassen")}
                        />
                      )}
                    </li>
                  ))}
                </ul>
                {pdf.report.log && (
                  <details className="pdf-log">
                    <summary>{t("Vollständiges LaTeX-Protokoll")}</summary>
                    <pre>{pdf.report.log.slice(-20_000)}</pre>
                  </details>
                )}
              </>
            ) : (
              <p className="log-empty">
                <CircleCheck size={13} />{t("Noch kein PDF erstellt.")}</p>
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
              <CircleCheck size={13} />{t("Keine Fehler oder Warnungen gefunden.")}</p>
          )}
        </div>
      )}
      {real && (
        <p className="pdf-notice">
          <span>{t("Externer Dienst: Bei jedem Kompilieren gehen alle Projektdateien an")}{" "}<strong>{PDF_SERVICE.name}</strong>.
          </span>
          <Link to="/datenschutz">{t("Mehr dazu")}</Link>
          {hasPdfConsent() && (
            <button onClick={pdf.onWithdraw}>{t("Zustimmung zurückziehen")}</button>
          )}
        </p>
      )}
      {!real && (
        <p className="pdf-notice">
          <span>
            {t("Vereinfachte Vorschau: Schrift, Abstände und Seitenumbrüche weichen vom PDF ab.")}
            {settings.options.lines && (
              <>
                {" "}
                <strong>
                  {t("Auch die Zeilennummern sind andere: Nenne Gutachtern die aus dem PDF.")}
                </strong>
              </>
            )}
          </span>
          <button onClick={() => pdf.onMode("pdf")}>{t("Echtes PDF anzeigen")}</button>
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
              onLoad={(count, width, height) => setPdfSize({ pages: count, width, height })}
              onPick={pdf.onPick}
              onShown={pdfShown}
            />
          ) : (
            <div className="pdf-empty">
              {pdf.busy ? (
                <>
                  <LoaderCircle size={18} className="animate-spin" />{t("LaTeX setzt dein PDF. Das kann bis zu einer Minute dauern.")}</>
              ) : (
                <>{t("Noch kein PDF.")}<button className="compile-button" onClick={onCompile}>{t("PDF erstellen")}</button>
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
                  onJump({ file: block.dataset["file"], line: Number(block.dataset["line"]) }, true);
              }}
            >
              {/* Without \title LaTeX prints none either: title pages, posters, letters and CVs write their own. */}
              {(document.title || !document.body) && (
                <Html as="h1" html={document.title || t("Unbenanntes Dokument")} />
              )}
              <Html className="paper-authors" html={document.author} />
              <Html className="paper-date" html={document.date} />
              {document.abstract && (
                <div className="paper-abstract">
                  <h4>{document.english ? "Abstract" : "Zusammenfassung"}</h4>
                  <Html as="p" html={document.abstract} />
                </div>
              )}
              {settings.options.lines && (
                <DraftLines paper={article} scroller={container} document={document} />
              )}
              <PaperBody className="paper-body" blocks={document.blocks} />
              {Array.from({ length: pages - 1 }, (_, index) => (
                <div
                  key={index}
                  className="page-break"
                  style={{ top: (index + 1) * PAGE_HEIGHT }}
                  aria-hidden="true"
                >
                  <span>{t("Seite {0}", index + 2)}</span>
                </div>
              ))}
            </article>
          </div>
        )}
        <div className="place-mark" ref={mark} hidden aria-hidden="true" />
      </div>
      {talk && pdf.data && (
        <Presentation
          data={pdf.data}
          page={real ? page : 1}
          onClose={(last) => {
            onTalk(false);
            if (real) goToPage(last);
          }}
        />
      )}
      <div className="preview-floating">
        <button aria-label={t("Vorschau neu laden")} onClick={real ? onCompile : onRefresh}>
          <RotateCw size={15} />
        </button>
        <span />
        <button onClick={onCheck}>
          <ScanLine size={14} />{t("Layout prüfen")}</button>
        <span />
        <button
          aria-label={t("Vorherige Seite")}
          disabled={page <= 1}
          onClick={() => goToPage(page - 1)}
        >
          <ChevronLeft size={15} />
        </button>
        <button
          aria-label={t("Nächste Seite")}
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
              ? t("Noch kein PDF")
              : pdf.current
                ? t("PDF aktuell")
                : t("Text seit diesem PDF geändert")
            : dirty
              ? t("Änderungen noch nicht kompiliert")
              : t("Vorschau aktuell")}
        </span>
        <span>
          {real
            ? t("Echtes PDF{0}", pdf.synced ? t(" · Klick springt zur Quellzeile") : "")
            : t("Browser-Vorschau · A4 · Klick springt zur Quellzeile")}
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
      <Square size={10} />{t("KI arbeitet … stoppen")}</button>
  ) : (
    <button className="fix-button" title={p.title} onClick={p.onFix}>
      <Sparkles size={11} />
      {p.label}
    </button>
  );
}
