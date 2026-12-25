import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { FileText, FileUp, LoaderCircle, Plus, Quote, ScanSearch, Search, Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { t } from "@/lib/i18n";
import { readableError } from "@/lib/readable-error";
import { dataUrlToBlob, isImageDataUrl } from "@/services/assets";
import { parseBib } from "@/services/bibliography";
import { bibFiles } from "@/services/bib-edit";
import type { LiteratureResult } from "@/services/citations";
import { lookupDoi } from "@/services/cite-guard";
import {
  SOURCE_FOLDER,
  entryOf,
  loosePdfs,
  pagesOf,
  printedDoi,
  searchSources,
  sourcePdfs,
  type SourcePage,
  type SourceText,
} from "@/services/source-pdfs";
import { PdfPages } from "./PdfPages";
import "./science.css";

const short = (name: string) => name.slice(SOURCE_FOLDER.length);
type Read = { data: string; pages: SourcePage[] | "failed" };

/** The papers of the project: upload, search in all of them, cite with the page. */
export function SourcePdfs(p: {
  files: Record<string, string>;
  onUpload: (files: File[], folder: string) => void;
  onMove: (from: string, to: string) => void;
  onOpen: (name: string, page: number) => void;
  onCite: (key: string, page: string) => void;
  /** Ties a PDF to an entry of the bibliography. */
  onLink: (name: string, key: string) => void;
  onAddSource: (item: LiteratureResult) => string;
  /** Opens the check whether the sources say what the text claims. */
  onCheckClaims: () => void;
  forAi: boolean;
  onForAi: (on: boolean) => void;
}) {
  const names = useMemo(() => sourcePdfs(p.files), [p.files]);
  const loose = useMemo(() => loosePdfs(p.files), [p.files]);
  const entries = useMemo(
    () => bibFiles(p.files).flatMap((name) => parseBib(p.files[name] ?? "")),
    [p.files],
  );
  const [read, setRead] = useState<Record<string, Read>>({});
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState("");
  const [note, setNote] = useState("");
  const wanted = useDeferredValue(query);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let stale = false;
    for (const name of names) {
      const data = p.files[name] ?? "";
      if (read[name]?.data === data) continue;
      const keep = (pages: Read["pages"]) =>
        !stale && setRead((all) => ({ ...all, [name]: { data, pages } }));
      pagesOf(name, data).then(keep, () => keep("failed"));
    }
    return () => {
      stale = true;
    };
    // `read` only says what is there already; every PDF is read once anyway.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [names, p.files]);

  const sources = useMemo(
    () =>
      names.flatMap((name): SourceText[] => {
        const pages = read[name]?.pages;
        if (!pages || pages === "failed") return [];
        const entry = entryOf(name, pages, entries);
        return [{ name, pages, ...(entry ? { entry } : {}) }];
      }),
    [names, read, entries],
  );
  const hits = useMemo(() => searchSources(sources, wanted, 15), [sources, wanted]);
  const waiting = names.filter((name) => !read[name]).length;

  const addByDoi = async (name: string, doi: string) => {
    setAdding(name);
    setNote("");
    try {
      const record = await lookupDoi(doi);
      if (!record) setNote(t("Crossref kennt die DOI {0} nicht.", doi));
      else {
        const key = p.onAddSource(record);
        if (key) p.onLink(name, key);
      }
    } catch (error) {
      setNote(readableError(error, t("Crossref ist gerade nicht erreichbar.")));
    } finally {
      setAdding("");
    }
  };

  return (
    <div className="library-panel source-pdfs">
      <div className="sidebar-section-label">{t("QUELLEN-PDFS · {0}", names.length)}</div>
      <p className="literature-hint">
        {t(
          "Lade Paper als PDF hoch und durchsuche alle auf einmal. Gelesen werden sie in deinem Browser. Sie gehören zum Projekt, Mitarbeitende und ein verbundenes Git-Repository bekommen sie also auch.",
        )}
      </p>
      <button className="secondary-button full-width" onClick={() => input.current?.click()}>
        <FileUp size={13} />
        {t("PDFs hochladen")}
      </button>
      <input
        ref={input}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        className="hidden"
        aria-label={t("Quellen-PDFs auswählen")}
        onChange={(event) => {
          const list = [...(event.target.files ?? [])];
          event.target.value = "";
          if (list.length) p.onUpload(list, SOURCE_FOLDER);
        }}
      />
      {loose.map((name) => (
        <button
          key={name}
          className="text-button"
          title={t("Verschiebt die Datei in den Ordner {0}", SOURCE_FOLDER)}
          onClick={() => p.onMove(name, `${SOURCE_FOLDER}${name.split("/").pop()}`)}
        >
          <Plus size={12} />
          {t("{0} als Quelle verwenden", name.split("/").pop())}
        </button>
      ))}
      {names.length > 0 && (
        <>
          <label className="consent-label">
            <input
              type="checkbox"
              checked={p.forAi}
              onChange={(event) => p.onForAi(event.target.checked)}
            />
            <Sparkles size={11} />
            {t("Passende Textstellen mit Seitenzahl an die KI geben")}
          </label>
          <button className="secondary-button full-width" onClick={p.onCheckClaims}>
            <ScanSearch size={13} />
            {t("Belege prüfen")}
          </button>
          <div className="literature-search">
            <input
              aria-label={t("In allen Quellen-PDFs suchen")}
              placeholder={t("Begriffe, in der Sprache der Paper …")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Search size={14} />
          </div>
        </>
      )}
      {waiting > 0 && (
        <p className="literature-hint" role="status">
          <LoaderCircle size={11} className="animate-spin" />{" "}
          {waiting === 1 ? t("Liest 1 PDF …") : t("Liest {0} PDFs …", waiting)}
        </p>
      )}
      {note && <p className="error-text">{note}</p>}
      {wanted.trim().length > 2 && !hits.length && !waiting && (
        <p className="literature-hint">{t("Nichts gefunden.")}</p>
      )}
      {hits.map((hit) => (
        <div className="library-entry source-hit" key={`${hit.name}-${hit.page}-${hit.text.slice(0, 40)}`}>
          <strong>
            {hit.key || short(hit.name)}, {t("S. {0}", hit.cited)}
          </strong>
          <p>{hit.text}</p>
          <div>
            <button className="text-button" onClick={() => p.onOpen(hit.name, hit.page)}>
              <FileText size={11} />
              {t("Seite öffnen")}
            </button>
            {hit.key && (
              <button className="text-button" onClick={() => p.onCite(hit.key, hit.cited)}>
                <Quote size={11} />
                {t("Mit Seite zitieren")}
              </button>
            )}
          </div>
        </div>
      ))}
      {!wanted.trim() &&
        names.map((name) => {
          const pages = read[name]?.pages;
          const source = sources.find((item) => item.name === name);
          const doi = source && !source.entry ? printedDoi(source.pages) : "";
          const silent = source !== undefined && !source.pages.some((page) => page.text);
          return (
            <div className="library-entry" key={name}>
              <strong>{short(name)}</strong>
              {pages === "failed" && <span>{t("Diese PDF-Datei lässt sich nicht lesen.")}</span>}
              {silent && (
                <span>{t("Enthält keinen Text, vermutlich ein Scan. Suche und KI finden darin nichts.")}</span>
              )}
              <select
                className="field"
                aria-label={t("Eintrag zu {0}", short(name))}
                value={source?.entry?.key ?? ""}
                onChange={(event) => event.target.value && p.onLink(name, event.target.value)}
              >
                <option value="">{t("Kein Eintrag zugeordnet")}</option>
                {entries.map((entry, index) => (
                  <option key={`${entry.key}-${index}`} value={entry.key}>
                    {entry.key}
                  </option>
                ))}
              </select>
              <div>
                <button className="text-button" onClick={() => p.onOpen(name, 1)}>
                  <FileText size={11} />
                  {source ? t("Öffnen ({0} S.)", source.pages.length) : t("Öffnen")}
                </button>
                {doi && (
                  <button
                    className="text-button"
                    disabled={adding !== ""}
                    title={t("Sendet die DOI {0} an Crossref", doi)}
                    onClick={() => void addByDoi(name, doi)}
                  >
                    {adding === name ? (
                      <LoaderCircle size={11} className="animate-spin" />
                    ) : (
                      <Plus size={11} />
                    )}
                    {t("Eintrag über die DOI anlegen")}
                  </button>
                )}
              </div>
            </div>
          );
        })}
    </div>
  );
}

const ignore = () => undefined;

/** One paper, opened at a page. */
export function SourceViewer(p: {
  files: Record<string, string>;
  at: { name: string; page: number };
  onClose: () => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [scale, setScale] = useState(1);
  const [ready, setReady] = useState(false);
  const data = p.files[p.at.name];
  useEffect(() => {
    let stale = false;
    if (isImageDataUrl(data))
      void new Response(dataUrlToBlob(data)).arrayBuffer().then((buffer) => {
        if (!stale) setBytes(new Uint8Array(buffer));
      });
    return () => {
      stale = true;
    };
  }, [data]);
  // Pages have their final height only once the width is known.
  useEffect(() => {
    if (!ready) return;
    const sheet = scroller.current?.querySelectorAll<HTMLElement>(".pdf-page")[p.at.page - 1];
    const box = scroller.current;
    if (sheet && box)
      box.scrollTop += sheet.getBoundingClientRect().top - box.getBoundingClientRect().top;
  }, [ready, scale, p.at.page]);
  return (
    <Dialog open onOpenChange={(open) => !open && p.onClose()}>
      <DialogContent className="studio-dialog source-viewer">
        <DialogHeader>
          <DialogTitle>{p.at.name.split("/").pop()}</DialogTitle>
          <DialogDescription>{t("Seite {0} der Datei", p.at.page)}</DialogDescription>
        </DialogHeader>
        <div className="image-viewer-stage" ref={scroller}>
          {bytes ? (
            <PdfPages
              data={bytes}
              scale={scale}
              scroller={scroller}
              focus={null}
              onLoad={(_, width) => {
                const room = (scroller.current?.clientWidth ?? 0) - 32;
                if (room > 0 && width > 0) setScale(Math.min(room / width, 2));
                setReady(true);
              }}
              onPick={ignore}
            />
          ) : (
            <p className="field-hint">{t("Diese PDF-Datei lässt sich nicht lesen.")}</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
