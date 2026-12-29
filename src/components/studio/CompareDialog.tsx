import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, FileDown, FileUp, LoaderCircle, Printer } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { language, locale, t } from "@/lib/i18n";
import { readableError } from "@/lib/readable-error";
import { compareProjects, comparisonPage, type Comparison } from "@/services/compare";
import { readExport } from "@/services/migrate";
import { deliverFile } from "@/services/project";
import { listVersions, loadVersion, restoredFiles, type VersionMeta } from "@/services/versions";
import { PaperBody } from "./PaperHtml";
import "./science.css";

type Files = Record<string, string>;
const NOW = "now";
const FILE = "file";
type Upload = { name: string; files: Files };

const MARKS = "ins, del, .compare-added, .compare-removed";
const when = (iso: string) =>
  new Date(iso).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" });

/** Two states of the project as one document, with what is gone in red and what is new in green. */
export function CompareDialog(p: {
  onClose: () => void;
  title: string;
  /** The project as it is now. */
  files: Files;
  projectId: string | null;
  /** The version to start with, when it was opened from one. */
  version: string | null;
  /** Typesets the differences with LaTeX and saves the PDF; missing while no service can. */
  onPdf?: (before: Files, after: Files) => Promise<void>;
}) {
  const [versions, setVersions] = useState<VersionMeta[]>([]);
  const [before, setBefore] = useState(p.version ?? "");
  const [after, setAfter] = useState(NOW);
  const [uploads, setUploads] = useState<{ before?: Upload; after?: Upload }>({});
  const [result, setResult] = useState<Comparison | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [onlyChanges, setOnlyChanges] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [pair, setPair] = useState<{ old: Files; next: Files } | null>(null);
  const [typesetting, setTypesetting] = useState(false);
  // What the comparison was made from; typing goes on only after the dialog is closed.
  const [now] = useState(p.files);
  const loaded = useRef(new Map<string, Files>());
  const page = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const uploadFor = useRef<"before" | "after">("before");
  const at = useRef(-1);

  useEffect(() => {
    if (!p.projectId) return;
    let stale = false;
    listVersions(p.projectId)
      .then((list) => {
        if (stale) return;
        setVersions(list);
        setBefore((chosen) => chosen || (list[0]?.id ?? ""));
      })
      .catch(
        (reason: unknown) =>
          !stale && setError(readableError(reason, t("Versionen konnten nicht geladen werden."))),
      );
    return () => {
      stale = true;
    };
  }, [p.projectId]);

  useEffect(() => {
    let stale = false;
    const read = async (side: "before" | "after", id: string): Promise<Files | null> => {
      if (id === NOW) return now;
      if (id === FILE) return uploads[side]?.files ?? null;
      if (!id) return null;
      const known = loaded.current.get(id);
      if (known) return known;
      // Versions hold no images; those of today stand in for them.
      const files = restoredFiles(now, await loadVersion(id));
      loaded.current.set(id, files);
      return files;
    };
    setResult(null);
    setPair(null);
    setError("");
    setBusy(true);
    at.current = -1;
    void (async () => {
      try {
        const [old, next] = [await read("before", before), await read("after", after)];
        // Lets the browser draw the notice before the work begins.
        await new Promise((resolve) => setTimeout(resolve, 30));
        if (stale) return;
        if (old && next) {
          setResult(compareProjects(old, next));
          setPair({ old, next });
        }
      } catch (reason) {
        if (!stale) setError(readableError(reason, t("Der Vergleich ist fehlgeschlagen.")));
      } finally {
        if (!stale) setBusy(false);
      }
    })();
    return () => {
      stale = true;
    };
  }, [before, after, uploads, now]);

  const nameOf = (side: "before" | "after", id: string): string => {
    if (id === NOW) return t("Aktueller Stand");
    if (id === FILE) return uploads[side]?.name ?? "";
    const meta = versions.find((item) => item.id === id);
    return meta ? `${t(meta.label) || t("Automatisch gesichert")}, ${when(meta.created_at)}` : "";
  };
  const note = t("Vergleich: {0} → {1}", nameOf("before", before), nameOf("after", after));
  const blocks = useMemo(
    () =>
      (result?.blocks ?? [])
        // Headings show where in the document a change stands.
        .filter((block) => !onlyChanges || block.changed || /^<h[1-5]/.test(block.html))
        .map((block) => block.html),
    [result, onlyChanges],
  );

  const pick = (side: "before" | "after", id: string) => {
    if (id === FILE) {
      uploadFor.current = side;
      input.current?.click();
      return;
    }
    (side === "before" ? setBefore : setAfter)(id);
  };
  const step = (by: number) => {
    const marks = [...(page.current?.querySelectorAll<HTMLElement>(MARKS) ?? [])].filter(
      (mark) =>
        !mark.parentElement?.closest(MARKS) &&
        // Old and new wording of one place count once.
        !(
          mark.tagName === "INS" &&
          mark.previousSibling instanceof HTMLElement &&
          mark.previousSibling.tagName === "DEL"
        ),
    );
    if (!marks.length) return;
    at.current = (Math.max(at.current, by > 0 ? -1 : 0) + by + marks.length) % marks.length;
    page.current?.querySelector(".compare-here")?.classList.remove("compare-here");
    const mark = marks[at.current];
    mark?.classList.add("compare-here");
    mark?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  // Prints the comparison alone: everything else on the page is hidden meanwhile (science.css).
  useEffect(() => {
    if (!printing) return;
    const root = document.documentElement;
    root.classList.add("print-compare");
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    const timer = window.setTimeout(() => window.print(), 100);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", done);
      root.classList.remove("print-compare");
    };
  }, [printing]);

  const side = (which: "before" | "after", label: string, value: string) => (
    <label className="form-label">
      {label}
      <select className="field" value={value} onChange={(event) => pick(which, event.target.value)}>
        {!value && <option value="">{t("Bitte wählen")}</option>}
        <option value={NOW}>{t("Aktueller Stand")}</option>
        {versions.map((meta) => (
          <option key={meta.id} value={meta.id}>
            {t(meta.label) || t("Automatisch gesichert")} · {when(meta.created_at)}
          </option>
        ))}
        {uploads[which] && <option value={FILE}>{uploads[which]?.name}</option>}
      </select>
      <button type="button" className="text-button" onClick={() => pick(which, FILE)}>
        <FileUp size={12} />
        {t("ZIP oder .tex vom Computer")}
      </button>
    </label>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && p.onClose()}>
      <DialogContent className="studio-dialog compare-dialog">
        <DialogHeader>
          <DialogTitle>{t("Stände vergleichen")}</DialogTitle>
          <DialogDescription>
            {t("Zeigt das Dokument, wie Leser es sehen. Rot ist weggefallen, grün ist neu.")}
          </DialogDescription>
        </DialogHeader>
        <div className="compare-sides">
          {side("before", t("Früherer Stand"), before)}
          {side("after", t("Späterer Stand"), after)}
        </div>
        <input
          ref={input}
          type="file"
          accept=".zip,.tex"
          multiple
          className="hidden"
          aria-label={t("Früheren Stand vom Computer wählen")}
          onChange={(event) => {
            const list = [...(event.target.files ?? [])];
            event.target.value = "";
            const which = uploadFor.current;
            if (!list.length) return;
            void readExport(list)
              .then((project) => {
                // Text files alone bring no sources or figures; those of today stand in for them.
                const alone = list.every((file) => /\.tex$/i.test(file.name));
                const rest = alone
                  ? Object.fromEntries(
                      Object.entries(now).filter(([name]) => !/\.tex$/i.test(name)),
                    )
                  : {};
                setUploads((all) => ({
                  ...all,
                  [which]: { name: list[0]?.name ?? "", files: { ...rest, ...project.files } },
                }));
                (which === "before" ? setBefore : setAfter)(FILE);
              })
              .catch((reason: unknown) =>
                setError(readableError(reason, t("Die Datei konnte nicht gelesen werden."))),
              );
          }}
        />
        {error && <p className="error-text">{error}</p>}
        {!before && !error && (
          <p className="field-hint">
            {p.projectId
              ? t("Wähle einen früheren Stand, oder lade ein älteres Projekt-ZIP.")
              : t(
                  "Gesicherte Versionen gibt es nur in Cloud-Projekten. Ohne Konto lädst du hier ein älteres Projekt-ZIP oder eine .tex-Datei.",
                )}
          </p>
        )}
        {busy && before && (
          <p className="field-hint" role="status">
            <LoaderCircle size={13} className="animate-spin" /> {t("Vergleicht …")}
          </p>
        )}
        {result && (
          <>
            <div className="compare-bar">
              <span role="status">
                {result.changes
                  ? t(
                      "{0} geänderte Stellen, {1} Wörter neu, {2} Wörter weg",
                      result.changes,
                      result.wordsAdded,
                      result.wordsRemoved,
                    )
                  : t("Die beiden Stände lesen sich gleich.")}
              </span>
              <span className="status-spacer" />
              <button
                className="icon-button"
                aria-label={t("Vorherige Änderung")}
                title={t("Vorherige Änderung")}
                disabled={!result.changes}
                onClick={() => step(-1)}
              >
                <ArrowUp size={14} />
              </button>
              <button
                className="icon-button"
                aria-label={t("Nächste Änderung")}
                title={t("Nächste Änderung")}
                disabled={!result.changes}
                onClick={() => step(1)}
              >
                <ArrowDown size={14} />
              </button>
              <label className="consent-label">
                <input
                  type="checkbox"
                  checked={onlyChanges}
                  onChange={(event) => setOnlyChanges(event.target.checked)}
                />
                {t("Nur Änderungen")}
              </label>
            </div>
            <div className="compare-page" ref={page} tabIndex={0} aria-label={t("Vergleich")}>
              <PaperBody className="paper-body" blocks={blocks} />
            </div>
            <div className="dialog-actions">
              {p.onPdf && pair && (
                <button
                  className="secondary-button"
                  disabled={typesetting}
                  onClick={() => {
                    setTypesetting(true);
                    setError("");
                    void p
                      .onPdf?.(pair.old, pair.next)
                      .catch((reason: unknown) =>
                        setError(readableError(reason, t("Das PDF konnte nicht erstellt werden."))),
                      )
                      .finally(() => setTypesetting(false));
                  }}
                >
                  {typesetting ? (
                    <LoaderCircle size={14} className="animate-spin" />
                  ) : (
                    <FileDown size={14} />
                  )}
                  {t("Mit LaTeX gesetztes PDF")}
                </button>
              )}
              <button className="secondary-button" onClick={() => setPrinting(true)}>
                <Printer size={14} />
                {t("Drucken oder als PDF sichern")}
              </button>
              <button
                className="primary-button"
                onClick={() => {
                  const html = comparisonPage(
                    { ...result, blocks: blocks.map((block) => ({ html: block, changed: true })) },
                    { title: `${p.title} · ${t("Vergleich")}`, note, language: language() },
                  );
                  const name = p.title.replace(/[^\p{L}\p{N}_-]+/gu, "-") || "projekt";
                  void deliverFile(
                    new Blob([html], { type: "text/html;charset=utf-8" }),
                    `${name}-${t("Vergleich")}.html`,
                  );
                }}
              >
                <FileDown size={14} />
                {t("Als HTML-Datei sichern")}
              </button>
            </div>
          </>
        )}
        {printing &&
          createPortal(
            <div className="compare-print">
              <p className="compare-note">{note}</p>
              <PaperBody className="paper-body" blocks={blocks} />
            </div>,
            document.body,
          )}
      </DialogContent>
    </Dialog>
  );
}
