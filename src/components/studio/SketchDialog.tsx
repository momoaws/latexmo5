import { t } from "@/lib/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, LoaderCircle, Plus, Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { compileProject } from "@/services/compiler";
import type { ImageInput } from "@/services/gemini";
import {
  SKETCH_KINDS,
  SKETCH_SYSTEM,
  cleanLatex,
  type SketchKind,
} from "@/services/inline-actions";

const MAX_EDGE = 1600;

/** Shrinks a photo to what the models read well and puts it on white, so thin pencil lines stay visible. */
async function prepareImage(file: File): Promise<{ url: string; input: ImageInput }> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type))
    throw new Error(t("Bitte ein Bild als PNG, JPG oder WebP wählen."));
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(t("Das Bild konnte nicht gelesen werden."));
  });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error(t("Das Bild konnte nicht gelesen werden."));
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const url = canvas.toDataURL("image/jpeg", 0.9);
  return { url, input: { mimeType: "image/jpeg", data: url.split(",")[1] ?? "" } };
}

/** Turns a photo of a formula, diagram or table into LaTeX the visitor checks before it goes in. */
export function SketchDialog(p: {
  open: boolean;
  onClose: () => void;
  ready: boolean;
  company: string;
  onSettings: () => void;
  onAsk: (request: {
    system: string;
    prompt: string;
    image: ImageInput;
    signal: AbortSignal;
    onToken: (text: string) => void;
  }) => Promise<string>;
  onInsert: (latex: string) => void;
}) {
  const [image, setImage] = useState<{ url: string; input: ImageInput } | null>(null);
  const [kind, setKind] = useState<SketchKind>("auto");
  const [note, setNote] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);

  const take = (file: File | undefined) => {
    if (!file) return;
    setError("");
    prepareImage(file)
      .then((next) => {
        abort.current?.abort();
        setImage(next);
        setCode("");
      })
      .catch((e) =>
        setError(e instanceof Error ? e.message : t("Das Bild konnte nicht gelesen werden.")),
      );
  };
  const takeRef = useRef(take);
  takeRef.current = take;

  useEffect(() => {
    if (!p.open) {
      abort.current?.abort();
      setImage(null);
      setCode("");
      setNote("");
      setError("");
      return;
    }
    const paste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (!file) return;
      e.preventDefault();
      takeRef.current(file);
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [p.open]);

  const convert = async () => {
    if (!image) return;
    if (!p.ready) {
      p.onClose();
      p.onSettings();
      return;
    }
    const controller = new AbortController();
    abort.current?.abort();
    abort.current = controller;
    setBusy(true);
    setError("");
    setCode("");
    try {
      const task = SKETCH_KINDS.find((item) => item.id === kind)?.task ?? "";
      const answer = await p.onAsk({
        system: SKETCH_SYSTEM,
        prompt: `${task}${note.trim() ? `\nHinweis: ${note.trim()}` : ""}`,
        image: image.input,
        signal: controller.signal,
        onToken: (text) => !controller.signal.aborted && setCode(cleanLatex(text)),
      });
      if (!controller.signal.aborted) setCode(cleanLatex(answer));
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : t("KI-Anfrage fehlgeschlagen."));
    } finally {
      if (abort.current === controller) setBusy(false);
    }
  };

  const drawn = /\\begin\{tikzpicture\}|\\tikz\b/.test(code);
  const preview = useMemo(
    () =>
      busy || !code.trim() || drawn
        ? ""
        : compileProject({
            "main.tex": `\\documentclass{article}\n\\begin{document}\n${code}\n\\end{document}`,
          }).body,
    [busy, code, drawn],
  );

  return (
    <Dialog open={p.open} onOpenChange={(open) => !open && p.onClose()}>
      <DialogContent className="studio-dialog sketch-dialog">
        <DialogHeader>
          <DialogTitle>{t("Bild in LaTeX umwandeln")}</DialogTitle>
          <DialogDescription>
            {t(
              "Foto oder Screenshot einer Formel, eines Diagramms oder einer Tabelle. Das Bild geht dafür an {0}.",
              p.company,
            )}
          </DialogDescription>
        </DialogHeader>
        <button
          className="sketch-drop"
          onClick={() => picker.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            take(e.dataTransfer.files[0]);
          }}
        >
          {image ? (
            <img src={image.url} alt={t("Gewähltes Bild")} />
          ) : (
            <span>
              <ImagePlus size={18} />
              {t("Bild wählen, hierher ziehen oder einfügen")}
            </span>
          )}
        </button>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          aria-label={t("Bild für LaTeX wählen")}
          ref={picker}
          onChange={(e) => {
            take(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <div className="sketch-kinds" role="group" aria-label={t("Was zeigt das Bild?")}>
          {SKETCH_KINDS.map((item) => (
            <button key={item.id} aria-pressed={kind === item.id} onClick={() => setKind(item.id)}>
              {t(item.label)}
            </button>
          ))}
        </div>
        <input
          className="field"
          aria-label={t("Hinweis zum Bild")}
          placeholder={t("Hinweis (optional), z. B. „x ist ein Vektor“")}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        {code && (
          <textarea
            className="field sketch-code"
            aria-label={t("Erzeugter LaTeX-Code")}
            spellCheck={false}
            value={code}
            readOnly={busy}
            onChange={(e) => setCode(e.target.value)}
          />
        )}
        {preview && (
          <div className="sketch-preview" dangerouslySetInnerHTML={{ __html: preview }} />
        )}
        {drawn && !busy && (
          <p className="sketch-note">{t("TikZ-Grafiken zeichnet erst das echte PDF.")}</p>
        )}
        {error && <p className="error-text">{error}</p>}
        <div className="dialog-actions">
          <button
            className="secondary-button"
            disabled={!image || busy}
            onClick={() => void convert()}
          >
            {busy ? <LoaderCircle className="animate-spin" size={13} /> : <Sparkles size={13} />}
            {busy ? t("Liest das Bild …") : code ? t("Neu umwandeln") : t("Umwandeln")}
          </button>
          <button
            className="primary-button"
            disabled={!code.trim() || busy}
            onClick={() => {
              p.onInsert(code);
              p.onClose();
            }}
          >
            <Plus size={13} />
            {t("Am Cursor einfügen")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
