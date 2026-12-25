import { useCallback, useEffect, useRef, useState } from "react";
import { openPdf } from "@/lib/pdfjs";
import { dataUrlToBlob } from "@/services/assets";
import type { FigurePicture } from "@/services/compiler";
import { PDF_PIXELS } from "./PdfPages";

/** Pictures are drawn this much larger than printed, so they stay sharp on fine screens. */
const SHARPNESS = 2;
/** Longest edge of a picture; a poster as a figure would otherwise fill the memory. */
const MAX_EDGE = 2400;

async function draw(data: string, number: number): Promise<FigurePicture> {
  const doc = await openPdf(new Uint8Array(await dataUrlToBlob(data).arrayBuffer()));
  try {
    const page = await doc.getPage(Math.min(Math.max(1, number), doc.numPages));
    const { width, height } = page.getViewport({ scale: PDF_PIXELS });
    const sharp = Math.min(SHARPNESS, MAX_EDGE / Math.max(width, height));
    const viewport = page.getViewport({ scale: PDF_PIXELS * sharp });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    await page.render({ canvas, viewport }).promise;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("no picture");
    return { url: URL.createObjectURL(blob), width };
  } finally {
    void doc.loadingTask.destroy();
  }
}

/**
 * Pictures of the project's PDF figures for the draft and the visual editor, which can only show
 * images. A figure is drawn when somebody first asks for it; `version` goes up once it is there.
 */
export function useFigures() {
  const [version, setVersion] = useState(0);
  const drawn = useRef(new Map<string, { data: string; picture?: FigurePicture }>());
  // The first draft is made while the studio is still being drawn; its figures wait until it stands.
  const [mounted] = useState(() => {
    let resolve = () => undefined as void;
    const promise = new Promise<void>((done) => (resolve = done));
    return { promise, resolve };
  });
  /** One after the other, so a thesis full of figures does not hold up the typing. */
  const queue = useRef(mounted.promise);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    mounted.resolve();
    return () => {
      gone.current = true;
    };
  }, [mounted]);
  const figure = useCallback(
    (name: string, data: string | undefined, page = 1): FigurePicture | undefined => {
      if (!data?.startsWith("data:application/pdf")) return undefined;
      const key = `${name}\n${page}`;
      const known = drawn.current.get(key);
      if (known?.data === data) return known.picture;
      const entry: { data: string; picture?: FigurePicture } = { data };
      drawn.current.set(key, entry);
      queue.current = queue.current.then(async () => {
        // Replaced in the meantime, or the studio was closed.
        if (gone.current || drawn.current.get(key) !== entry) return;
        try {
          entry.picture = await draw(data, page);
          // The old picture may still be on the page until the next draft.
          setVersion((count) => count + 1);
        } catch {
          /* A damaged PDF keeps the note in place of the figure. */
        }
      });
      return undefined;
    },
    [],
  );
  return { figure, version };
}
