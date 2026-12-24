import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { t } from "@/lib/i18n";
import { openPdf, type PDFDocumentProxy } from "@/lib/pdfjs";

/** The PDF page by page on the whole screen, for talks. */
export function Presentation(p: { data: Uint8Array; page: number; onClose: (page: number) => void }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(p.page);
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  const [idle, setIdle] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const now = useRef({ page, onClose: p.onClose });
  now.current = { page, onClose: p.onClose };
  const pages = doc?.numPages ?? 1;
  const close = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    now.current.onClose(now.current.page);
  }, []);

  useEffect(() => {
    let gone = false;
    let opened: PDFDocumentProxy | null = null;
    void openPdf(p.data)
      .then((next) => {
        opened = next;
        if (gone) return void next.loadingTask.destroy();
        setDoc(next);
      })
      .catch(close);
    return () => {
      gone = true;
      void opened?.loadingTask.destroy();
    };
  }, [p.data, close]);

  useEffect(() => {
    const element = frame.current;
    let entered = false;
    element?.focus();
    // Where the browser refuses the whole screen, the talk fills the window.
    void element
      ?.requestFullscreen?.()
      .then(() => (entered = true))
      .catch(() => undefined);
    const changed = () => {
      if (entered && !document.fullscreenElement) now.current.onClose(now.current.page);
    };
    const resized = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    document.addEventListener("fullscreenchange", changed);
    window.addEventListener("resize", resized);
    return () => {
      document.removeEventListener("fullscreenchange", changed);
      window.removeEventListener("resize", resized);
    };
  }, []);

  useEffect(() => {
    if (!doc) return;
    let gone = false;
    let task: { cancel: () => void } | null = null;
    void doc
      .getPage(Math.min(page, doc.numPages))
      .then(async (sheet) => {
        if (gone) return;
        const plain = sheet.getViewport({ scale: 1 });
        const fit = Math.min(size.width / plain.width, size.height / plain.height);
        const sharp = Math.min(3, window.devicePixelRatio || 1);
        const viewport = sheet.getViewport({ scale: fit * sharp });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${viewport.width / sharp}px`;
        const drawing = sheet.render({ canvas, viewport });
        task = drawing;
        await drawing.promise;
        if (!gone) stage.current?.replaceChildren(canvas);
      })
      .catch(() => undefined); // Cancelled by the next page.
    return () => {
      gone = true;
      task?.cancel();
    };
  }, [doc, page, size]);

  // The pointer and the buttons disappear while nobody moves.
  useEffect(() => {
    if (idle) return;
    const timer = window.setTimeout(() => setIdle(true), 2500);
    return () => window.clearTimeout(timer);
  }, [idle, page]);

  const go = (next: number) => setPage(Math.max(1, Math.min(pages, next)));
  return createPortal(
    <div
      ref={frame}
      className={idle ? "presentation idle" : "presentation"}
      role="dialog"
      aria-modal="true"
      aria-label={t("Präsentation")}
      tabIndex={-1}
      onMouseMove={() => setIdle(false)}
      onClick={() => go(page + 1)}
      onKeyDown={(event) => {
        event.stopPropagation();
        const { key } = event;
        if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(key)) go(page + (event.shiftKey ? -1 : 1));
        else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(key)) go(page - 1);
        else if (key === "Home") go(1);
        else if (key === "End") go(pages);
        else if (key === "Escape") close();
        else return;
        event.preventDefault();
      }}
    >
      <div ref={stage} className="presentation-stage" aria-live="polite" />
      <div className="presentation-bar" onClick={(event) => event.stopPropagation()}>
        <button aria-label={t("Vorherige Seite")} disabled={page <= 1} onClick={() => go(page - 1)}>
          <ChevronLeft size={16} />
        </button>
        <span>
          {page} / {pages}
        </span>
        <button aria-label={t("Nächste Seite")} disabled={page >= pages} onClick={() => go(page + 1)}>
          <ChevronRight size={16} />
        </button>
        <button aria-label={t("Präsentation beenden")} onClick={close}>
          <X size={16} />
        </button>
      </div>
    </div>,
    document.body,
  );
}
