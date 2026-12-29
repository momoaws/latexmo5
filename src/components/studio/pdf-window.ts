import { useCallback, useEffect, useRef, useState } from "react";
import type { SyncPoint } from "@/services/synctex";
import type { PagePlace, PageRead } from "./page-link";
import type { PdfFocus } from "./useRealPdf";

/** What the studio tells the tab that shows the PDF. */
export type PdfWindowState = {
  title: string;
  data: Uint8Array | null;
  busy: boolean;
  current: boolean;
  errors: number;
  focus: PdfFocus | null;
};
type ToWindow =
  | { kind: "state"; state: PdfWindowState }
  | { kind: "place"; place: PagePlace | null }
  | { kind: "studio-gone" };
export type ToStudio =
  | { kind: "ready" }
  | { kind: "pick"; at: SyncPoint }
  | { kind: "read"; at: PageRead }
  /** A PDF stands on the screen; `first` when there was none before. */
  | { kind: "shown"; first: boolean }
  | { kind: "compile" }
  | { kind: "window-gone" };

/** Both tabs of one browser talk here; the PDF never leaves it. */
export const pdfChannel = (id: string) => new BroadcastChannel(`latex-studio-pdf-${id}`);
export const PDF_VIEW = "pdf";

/** The studio's end: opens the tab and keeps it up to date. */
export function usePdfWindow(
  state: PdfWindowState,
  on: {
    pick: (at: SyncPoint) => void;
    read: (at: PageRead) => void;
    shown: (first: boolean) => void;
    compile: () => void;
  },
) {
  const [id, setId] = useState<string | null>(null);
  const tab = useRef<Window | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const latest = useRef({ state, on });
  latest.current = { state, on };
  useEffect(() => {
    if (!id) return;
    const line = pdfChannel(id);
    channel.current = line;
    const send = (message: ToWindow) => line.postMessage(message);
    line.onmessage = ({ data }: MessageEvent<ToStudio>) => {
      const { state: now, on: act } = latest.current;
      if (data.kind === "ready") send({ kind: "state", state: now });
      else if (data.kind === "pick") act.pick(data.at);
      else if (data.kind === "read") act.read(data.at);
      else if (data.kind === "shown") act.shown(data.first);
      else if (data.kind === "compile") act.compile();
      else setId(null);
    };
    const leaving = () => send({ kind: "studio-gone" });
    window.addEventListener("pagehide", leaving);
    return () => {
      window.removeEventListener("pagehide", leaving);
      leaving();
      line.close();
      channel.current = null;
    };
  }, [id]);
  const { title, data, busy, current, errors, focus } = state;
  useEffect(() => {
    channel.current?.postMessage({
      kind: "state",
      state: { title, data, busy, current, errors, focus },
    } satisfies ToWindow);
  }, [title, data, busy, current, errors, focus]);
  return {
    open: id !== null,
    /** Shows a place of the text there, or takes its mark away. */
    place: useCallback((place: PagePlace | null) => {
      channel.current?.postMessage({ kind: "place", place } satisfies ToWindow);
    }, []),
    /** False when the browser blocked the new tab. */
    show: useCallback(() => {
      const next = crypto.randomUUID();
      tab.current = window.open(`/studio?ansicht=${PDF_VIEW}&pdf=${next}`, "_blank");
      if (!tab.current) return false;
      setId(next);
      return true;
    }, []),
    close: useCallback(() => {
      tab.current?.close();
      setId(null);
    }, []),
  };
}
