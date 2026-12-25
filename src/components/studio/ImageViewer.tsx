import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, CornerDownLeft, Download } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { t } from "@/lib/i18n";
import { dataUrlToBlob, isImageDataUrl, isPrintOnlyFigure } from "@/services/assets";
import { PdfPages } from "./PdfPages";

/** Shows a figure of the project large; the arrows lead through all of them. */
export function ImageViewer(p: {
  files: Record<string, string>;
  /** The figures in the order of the file list. */
  images: string[];
  /** The figure in view; null while the window is closed. */
  name: string | null;
  onName: (name: string | null) => void;
  onInsert: (name: string) => void;
  onDownload: (name: string) => void;
}) {
  const { name, images } = p;
  const data = name === null ? undefined : p.files[name];
  const at = name === null ? -1 : images.indexOf(name);
  const step = (by: number) => {
    const next = images[(at + by + images.length) % images.length];
    if (next !== undefined) p.onName(next);
  };
  return (
    <Dialog open={data !== undefined} onOpenChange={(open) => !open && p.onName(null)}>
      <DialogContent
        className="studio-dialog image-viewer"
        onKeyDown={(event) => {
          if (images.length < 2) return;
          if (event.key === "ArrowLeft") step(-1);
          if (event.key === "ArrowRight") step(1);
        }}
      >
        {name !== null && data !== undefined && <Figure key={name} name={name} data={data} />}
        <div className="image-viewer-bar">
          {images.length > 1 && (
            <>
              <button
                className="icon-button"
                aria-label={t("Vorheriges Bild")}
                title={t("Vorheriges Bild")}
                onClick={() => step(-1)}
              >
                <ChevronLeft size={16} />
              </button>
              <span>{t("{0} von {1}", at + 1, images.length)}</span>
              <button
                className="icon-button"
                aria-label={t("Nächstes Bild")}
                title={t("Nächstes Bild")}
                onClick={() => step(1)}
              >
                <ChevronRight size={16} />
              </button>
            </>
          )}
          <span className="status-spacer" />
          <button className="secondary-button" onClick={() => name && p.onDownload(name)}>
            <Download size={14} />
            {t("Herunterladen")}
          </button>
          <button
            className="primary-button"
            onClick={() => {
              if (!name) return;
              p.onName(null);
              p.onInsert(name);
            }}
          >
            <CornerDownLeft size={14} />
            {t("In Editor einfügen")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Figure({ name, data }: { name: string; data: string }) {
  const [size, setSize] = useState("");
  const [failed, setFailed] = useState(false);
  /** Every pixel of the image instead of the image as a whole. */
  const [full, setFull] = useState(false);
  const readable = isImageDataUrl(data);
  const pdf = readable && /\.pdf$/i.test(name);
  const drawable = readable && !isPrintOnlyFigure(name) && !failed;
  return (
    <>
      <DialogHeader>
        <DialogTitle>{name.split("/").pop()}</DialogTitle>
        <DialogDescription>{[name, size].filter(Boolean).join(" · ")}</DialogDescription>
      </DialogHeader>
      {pdf ? (
        <PdfFigure data={data} />
      ) : drawable ? (
        <div className={`image-viewer-stage ${full ? "full" : ""}`}>
          <button
            aria-label={full ? t("Einpassen") : t("Originalgröße")}
            title={full ? t("Einpassen") : t("Originalgröße")}
            onClick={() => setFull(!full)}
          >
            <img
              src={data}
              alt={name}
              onLoad={({ currentTarget: image }) =>
                setSize(t("{0} × {1} Pixel", image.naturalWidth, image.naturalHeight))
              }
              onError={() => setFailed(true)}
            />
          </button>
        </div>
      ) : (
        <p className="image-viewer-note">
          {readable && !failed
            ? t("EPS lässt sich hier nicht anzeigen, und der LaTeX-Dienst wandelt es auch nicht um. Speichere die Abbildung in deinem Zeichenprogramm als PDF und lade sie so hoch.")
            : t("Das Bild konnte nicht gelesen werden.")}
        </p>
      )}
    </>
  );
}

const ignore = () => undefined;

function PdfFigure({ data }: { data: string }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    let stale = false;
    void new Response(dataUrlToBlob(data)).arrayBuffer().then((buffer) => {
      if (!stale) setBytes(new Uint8Array(buffer));
    });
    return () => {
      stale = true;
    };
  }, [data]);
  return (
    <div className="image-viewer-stage" ref={scroller}>
      {bytes && (
        <PdfPages
          data={bytes}
          scale={scale}
          scroller={scroller}
          focus={null}
          onLoad={(_, width) => {
            // As wide as the window allows, but small drawings no more than doubled.
            const room = (scroller.current?.clientWidth ?? 0) - 32;
            if (room > 0 && width > 0) setScale(Math.min(room / width, 2));
          }}
          onPick={ignore}
        />
      )}
    </div>
  );
}
