import { t } from "@/lib/i18n";
import { useEffect, useRef, useState, type RefObject } from "react";
import { openPdf, type PDFDocumentProxy, type PDFPageProxy } from "@/lib/pdfjs";
import type { SyncPoint } from "@/services/synctex";
import type { PdfFocus } from "./useRealPdf";

/** Screen pixels per PDF point at 100 %. */
export const PDF_PIXELS = 96 / 72;
/** Canvases above this many pixels fail in some browsers. */
const MAX_PIXELS = 16_000_000;
type Loaded = { doc: PDFDocumentProxy; pages: PDFPageProxy[] };

export function PdfPages(p: {
  data: Uint8Array;
  scale: number;
  scroller: RefObject<HTMLDivElement | null>;
  focus: PdfFocus | null;
  /** Page count and the size of the first page at 100 %. */
  onLoad: (pages: number, width: number, height: number) => void;
  onPick: (at: SyncPoint) => void;
  /** The sheets of this PDF are on the screen. */
  onShown?: () => void;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);
  const onLoad = useRef(p.onLoad);
  onLoad.current = p.onLoad;
  const onShown = useRef(p.onShown);
  onShown.current = p.onShown;
  useEffect(() => {
    if (loaded) onShown.current?.();
  }, [loaded]);

  // The previous PDF stays visible until the new one is ready, so the view does not jump.
  useEffect(() => {
    let stale = false;
    let opened: PDFDocumentProxy | null = null;
    setError(false);
    void (async () => {
      try {
        opened = await openPdf(p.data);
        const doc = opened;
        const pages = await Promise.all(
          Array.from({ length: doc.numPages }, (_, index) => doc.getPage(index + 1)),
        );
        if (stale) return;
        setLoaded({ doc, pages });
        const size = pages[0]?.getViewport({ scale: 1 }) ?? { width: 595, height: 842 };
        onLoad.current(pages.length, size.width * PDF_PIXELS, size.height * PDF_PIXELS);
      } catch {
        if (!stale) setError(true);
      }
    })();
    return () => {
      stale = true;
      void opened?.loadingTask.destroy();
    };
  }, [p.data]);

  if (error) return <p className="pdf-empty">{t("Das PDF ließ sich nicht anzeigen.")}</p>;
  if (!loaded) return <p className="pdf-empty">{t("PDF wird geladen …")}</p>;
  return (
    <div className="pdf-pages">
      {loaded.pages.map((page) => (
        <PdfPage
          key={page.pageNumber}
          page={page}
          scale={p.scale * PDF_PIXELS}
          scroller={p.scroller}
          focus={p.focus?.page === page.pageNumber ? p.focus : null}
          onPick={p.onPick}
        />
      ))}
    </div>
  );
}

function PdfPage(p: {
  page: PDFPageProxy;
  scale: number;
  scroller: RefObject<HTMLDivElement | null>;
  focus: PdfFocus | null;
  onPick: (at: SyncPoint) => void;
}) {
  const { page, scale, scroller, focus } = p;
  const sheet = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const { width, height } = page.getViewport({ scale });

  // Only pages close to the visible part hold a picture; a long thesis would fill the memory.
  useEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setNear(entry?.isIntersecting ?? false),
      { root: scroller.current, rootMargin: "800px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [scroller]);

  useEffect(() => {
    const holder = picture.current;
    if (!holder) return;
    if (!near) {
      holder.replaceChildren();
      return;
    }
    const sharp = Math.min(
      window.devicePixelRatio || 1,
      Math.sqrt(MAX_PIXELS / Math.max(1, width * height)),
    );
    const viewport = page.getViewport({ scale: scale * sharp });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const task = page.render({ canvas, viewport });
    task.promise.then(
      () => holder.replaceChildren(canvas),
      () => undefined, // Cancelled by the next size, or by a newer PDF.
    );
    return () => task.cancel();
  }, [near, page, scale, width, height]);

  useEffect(() => {
    const box = scroller.current;
    const el = sheet.current;
    if (!focus || !box || !el) return;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTo({ top: top + focus.y * scale - box.clientHeight / 2, behavior: "smooth" });
    // Only a new request scrolls; zooming must not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  return (
    <div
      ref={sheet}
      className="pdf-page"
      role="img"
      aria-label={t("PDF-Seite {0}", page.pageNumber)}
      style={{ width, height }}
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        p.onPick({
          page: page.pageNumber,
          x: (e.clientX - box.left) / scale,
          y: (e.clientY - box.top) / scale,
        });
      }}
    >
      <div ref={picture} />
      {focus && (
        <span
          key={focus.nonce}
          className="pdf-flash"
          style={{
            left: focus.x * scale - 3,
            top: focus.y * scale - 3,
            width: focus.width * scale + 6,
            height: focus.height * scale + 6,
          }}
        />
      )}
    </div>
  );
}
