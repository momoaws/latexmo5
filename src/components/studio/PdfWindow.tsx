import { useEffect, useRef, useState } from "react";
import { FileDown, LoaderCircle, Presentation as Screen, RefreshCw } from "lucide-react";
import { t } from "@/lib/i18n";
import { deliverFile } from "@/services/project";
import { PDF_PIXELS, PdfPages } from "./PdfPages";
import { Presentation } from "./Presentation";
import { ZoomMenu, type Zoom } from "./ZoomMenu";
import { readSheets, showOnSheets, useReader, type PagePlace } from "./page-link";
import { pdfChannel, type PdfWindowState, type ToStudio } from "./pdf-window";

/** The PDF in a browser tab of its own, for a second screen. The studio's tab does the work. */
export default function PdfWindow({ id }: { id: string }) {
  const [state, setState] = useState<PdfWindowState | null>(null);
  const [gone, setGone] = useState(false);
  const [sheet, setSheet] = useState({ pages: 1, width: 794, height: 1123 });
  const [room, setRoom] = useState({ width: 1, height: 1 });
  const [zoom, setZoom] = useState<Zoom>("fit");
  const [talk, setTalk] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const line = useRef<BroadcastChannel | null>(null);
  const place = useRef<(place: PagePlace | null) => void>(() => undefined);
  const tell = (message: ToStudio) => line.current?.postMessage(message);
  useEffect(() => {
    const channel = pdfChannel(id);
    line.current = channel;
    channel.onmessage = ({ data }) => {
      if (data.kind === "place") place.current(data.place);
      else if (data.kind === "state") {
        setGone(false);
        setState(data.state);
      } else setGone(true);
    };
    channel.postMessage({ kind: "ready" } satisfies ToStudio);
    // No answer means that the studio was closed or this address opened by hand.
    const timer = window.setTimeout(() => setState((now) => (now ? now : (setGone(true), now))), 3000);
    const leaving = () => channel.postMessage({ kind: "window-gone" } satisfies ToStudio);
    window.addEventListener("pagehide", leaving);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", leaving);
      channel.close();
    };
  }, [id]);
  useEffect(() => {
    if (state) document.title = `${state.title} · PDF`;
  }, [state]);
  const shown = state !== null;
  const mark = useRef<HTMLDivElement>(null);
  const had = useRef(false);
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const measure = () => setRoom({ width: box.clientWidth - 32, height: box.clientHeight - 24 });
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    measure();
    return () => observer.disconnect();
  }, [shown]);
  const scale =
    zoom === "fit"
      ? Math.min(2, Math.max(0.1, room.width / sheet.width))
      : zoom === "height"
        ? Math.max(0.1, room.height / sheet.height)
        : zoom / 100;
  const reader = useReader(scroller, shown, (y, at) => {
    if (mark.current) mark.current.hidden = true;
    const read = scroller.current && readSheets(scroller.current, y, at, scale * PDF_PIXELS);
    if (read) tell({ kind: "read", at: read });
  });
  place.current = (next) => {
    if (mark.current) mark.current.hidden = true;
    if (!next || !scroller.current) return;
    reader.theirs();
    showOnSheets(scroller.current, mark.current, next, scale * PDF_PIXELS);
  };
  if (!state)
    return (
      <div className="studio-loading-screen">
        scriptandria
        <span>
          {gone
            ? t("Das Studio ist nicht mehr geöffnet. Du kannst diesen Tab schließen.")
            : t("PDF wird geladen …")}
        </span>
      </div>
    );
  return (
    <main className="pdf-window">
      <div className="preview-toolbar">
        <strong className="pdf-window-title">{state.title}</strong>
        <button
          className="compile-button"
          disabled={state.busy || gone}
          onClick={() => tell({ kind: "compile" })}
        >
          <RefreshCw size={13} className={state.busy ? "animate-spin" : ""} />
          {state.busy ? t("LaTeX läuft …") : t("Kompilieren")}
        </button>
        <span className="pdf-window-note" role="status">
          {gone
            ? t("Das Studio ist nicht mehr geöffnet. Du kannst diesen Tab schließen.")
            : state.errors
              ? t("LaTeX hat Fehler gemeldet")
              : state.data && !state.current
                ? t("Text seit diesem PDF geändert")
                : ""}
        </span>
        <div className="preview-tools">
          <ZoomMenu zoom={zoom} scale={scale} onZoom={setZoom} />
          <button
            className="icon-button"
            aria-label={t("Präsentieren")}
            title={t("Präsentieren")}
            disabled={!state.data}
            onClick={() => setTalk(true)}
          >
            <Screen size={14} />
          </button>
          <button
            className="icon-button"
            aria-label={t("PDF herunterladen")}
            title={t("PDF herunterladen")}
            disabled={!state.data}
            onClick={() => {
              if (!state.data) return;
              const name = state.title.trim().replace(/[\\/:*?"<>|]+/g, " ").slice(0, 80) || "dokument";
              void deliverFile(new Blob([state.data.slice()], { type: "application/pdf" }), `${name}.pdf`);
            }}
          >
            <FileDown size={14} />
          </button>
        </div>
      </div>
      <div className="preview-scroll" ref={scroller}>
        {state.data ? (
          <PdfPages
            data={state.data}
            scale={scale}
            scroller={scroller}
            focus={state.focus}
            onLoad={(pages, width, height) => setSheet({ pages, width, height })}
            onPick={(at) => tell({ kind: "pick", at })}
            onShown={() => {
              tell({ kind: "shown", first: !had.current });
              had.current = true;
            }}
          />
        ) : (
          <div className="pdf-empty">
            {state.busy && <LoaderCircle size={18} className="animate-spin" />}
            {state.busy ? t("LaTeX setzt dein PDF. Das kann bis zu einer Minute dauern.") : t("Noch kein PDF.")}
          </div>
        )}
        <div className="place-mark" ref={mark} hidden aria-hidden="true" />
      </div>
      {talk && state.data && <Presentation data={state.data} page={1} onClose={() => setTalk(false)} />}
    </main>
  );
}
