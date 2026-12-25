import { locale, t } from "@/lib/i18n";
import { useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  FileText,
  FileDown,
  FileUp,
  LoaderCircle,
  Network,
  RefreshCw,
  Search,
  Unplug,
} from "lucide-react";
import { arxivId, bibFiles, citedKeys, normalizeDoi, yearOf } from "@/services/bib-edit";
import { parseBib, type BibEntry } from "@/services/bibliography";
import { toBib, toCleanBib, toRis } from "@/services/bib-formats";
import { deliverFile } from "@/services/project";
import "./science.css";
import { lookupOpenAlex, type BibMerge, type OpenRecord } from "@/services/citations";
import {
  SERVICE_LABEL,
  linkId,
  mendeleyRedirect,
  syncOrigin,
  type LibraryService,
} from "@/services/library";
import type { LibrarySync } from "./useLibrarySync";

export type BibImport = Pick<BibMerge, "added" | "skipped" | "completed" | "renamed">;

/** What an import did, in one or two sentences. */
function importNote({ added, skipped, completed, renamed }: BibImport): string {
  if (!added && !skipped) return t("In dieser Datei stehen keine Literatureinträge.");
  return [
    t(
      "{0} Einträge übernommen{1}.",
      added,
      skipped ? t(", {0} waren schon da", skipped) : "",
    ),
    completed ? t("Bei {0} davon kamen fehlende Angaben dazu.", completed) : "",
    renamed.length
      ? t(
          "Neuer Schlüssel, weil der alte vergeben war: {0}.",
          renamed.map((item) => `${item.from} → ${item.to}`).join(", "),
        )
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

const clean = (latex: string) => latex.replace(/[{}]/g, "").replace(/\\([&%#_$])/g, "$1");

/** Linked Zotero/Mendeley collections and the project's sources with their PDFs. */
export function LibraryPanel(p: {
  sync: LibrarySync;
  files: Record<string, string>;
  onImportBib: (bibtex: string) => BibImport;
  onRelated: (entry: BibEntry) => void;
}) {
  const { sync } = p;
  const [service, setService] = useState<LibraryService>("zotero");
  const [key, setKey] = useState("");
  const [client, setClient] = useState(sync.access.mendeleyClient);
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState("");
  const [open, setOpen] = useState<Map<string, OpenRecord>>(new Map());
  const [searching, setSearching] = useState(false);
  const bibInput = useRef<HTMLInputElement>(null);
  const label = SERVICE_LABEL[service];
  const connected = service === "zotero" ? Boolean(sync.access.zoteroKey) : sync.mendeleyReady;
  const linked = new Set(sync.links.map(linkId));
  const collections = sync.collections.filter((item) => item.service === service);
  const foreign = sync.links.filter((link) => !sync.isMine(link));

  const entries = useMemo(
    () => bibFiles(p.files).flatMap((name) => parseBib(p.files[name] ?? "")),
    [p.files],
  );
  const cited = useMemo(() => citedKeys(p.files), [p.files]);

  const run = async (action: () => Promise<void>) => {
    setWorking(true);
    setNote("");
    try {
      await action();
    } catch (e) {
      setNote(e instanceof Error ? e.message : t("Verbindung fehlgeschlagen."));
    } finally {
      setWorking(false);
    }
  };

  const save = (text: string, ending: string, type: string) =>
    void run(() =>
      deliverFile(new Blob([text], { type: `${type};charset=utf-8` }), `${t("literatur")}.${ending}`),
    );

  const findPdfs = async () => {
    setSearching(true);
    setNote("");
    try {
      const found = await lookupOpenAlex(entries.map((entry) => entry.fields["doi"] ?? ""));
      setOpen(found);
      const pdfs = [...found.values()].filter((record) => record.pdf).length;
      setNote(
        pdfs
          ? t("{0} frei zugängliche PDFs gefunden.", pdfs)
          : t("Keine frei zugänglichen PDFs gefunden."),
      );
    } catch (e) {
      setNote(e instanceof Error ? e.message : t("OpenAlex ist gerade nicht erreichbar."));
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="library-panel">
      <div className="sidebar-section-label">{t("SAMMLUNGEN ABGLEICHEN")}</div>
      <div className="auth-tabs" role="tablist" aria-label={t("Literaturverwaltung")}>
        {(["zotero", "mendeley"] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={service === id}
            className={service === id ? "active" : ""}
            onClick={() => {
              setService(id);
              setNote("");
            }}
          >
            {SERVICE_LABEL[id]}
          </button>
        ))}
      </div>
      {connected ? (
        <>
          {collections.length > 0 ? (
            <div className="library-collections">
              {collections.map((item) => (
                <label key={linkId(item)} style={{ paddingLeft: item.depth * 12 }}>
                  <input
                    type="checkbox"
                    checked={linked.has(linkId(item))}
                    onChange={() => sync.toggle(item)}
                  />
                  <span>{item.name}</span>
                  {item.count !== undefined && <small>{item.count}</small>}
                </label>
              ))}
            </div>
          ) : (
            <button
              className="secondary-button full-width"
              disabled={working}
              onClick={() => void run(() => sync.loadCollections(service))}
            >
              {working ? <LoaderCircle size={13} className="animate-spin" /> : <Search size={13} />}
              {t("Sammlungen auswählen")}
            </button>
          )}
          <button className="text-button" onClick={() => sync.disconnect(service)}>
            <Unplug size={12} />
            {t("{0} trennen", label)}
          </button>
        </>
      ) : service === "zotero" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => sync.connectZotero(key.trim()).then(() => setKey("")));
          }}
        >
          <input
            className="field"
            type="password"
            autoComplete="off"
            aria-label={t("Zotero-Schlüssel")}
            placeholder={t("Zotero-Schlüssel (Lesezugriff)")}
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <button className="primary-button full-width" disabled={working || !key.trim()}>
            {working && <LoaderCircle size={13} className="animate-spin" />}
            {t("Mit Zotero verbinden")}
          </button>
          <p className="literature-hint">
            {t("Den Schlüssel erstellst du unter")}{" "}
            <a href="https://www.zotero.org/settings/keys/new" target="_blank" rel="noreferrer">
              {t("zotero.org → Schlüssel")}
            </a>
            {t(". Lesezugriff genügt, für PDFs auch auf Dateien. Er bleibt in diesem Browser.")}
          </p>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => sync.connectMendeley(client.trim()));
          }}
        >
          <input
            className="field"
            autoComplete="off"
            inputMode="numeric"
            aria-label={t("Mendeley-App-ID")}
            placeholder={t("Mendeley-App-ID")}
            value={client}
            onChange={(e) => setClient(e.target.value)}
          />
          <button className="primary-button full-width" disabled={working || !client.trim()}>
            {working && <LoaderCircle size={13} className="animate-spin" />}
            {t("Bei Mendeley anmelden")}
          </button>
          <p className="literature-hint">
            {t("Die App-ID gibt es kostenlos unter")}{" "}
            <a href="https://dev.mendeley.com/myapps.html" target="_blank" rel="noreferrer">
              dev.mendeley.com
            </a>
            {t(", mit der Weiterleitung")} <code>{mendeleyRedirect()}</code>
            {t(". Eine Anmeldung gilt eine Stunde.")}
          </p>
        </form>
      )}
      {sync.links.length > 0 && (
        <button
          className="secondary-button full-width"
          disabled={sync.busy || foreign.length === sync.links.length}
          onClick={() => void sync.sync(true)}
        >
          <RefreshCw size={12} className={sync.busy ? "animate-spin" : ""} />
          {sync.busy ? t("Abgleich läuft …") : t("Jetzt abgleichen")}
        </button>
      )}
      {sync.error && <p className="error-text">{sync.error}</p>}
      {note && (
        <p className="literature-hint" role="status">
          {note}
        </p>
      )}
      {sync.links.length > 0 && (
        <p className="literature-hint">
          {t(
            "{0}Die Auswahl steht als Kommentar in der .bib-Datei und gilt für dieses Projekt; Mitarbeitende sehen den Namen der Sammlung.",
            sync.syncedAt
              ? t(
                  "Zuletzt um {0} abgeglichen, danach alle 5 Minuten. ",
                  new Date(sync.syncedAt).toLocaleTimeString(locale(), {
                    hour: "2-digit",
                    minute: "2-digit",
                  }),
                )
              : "",
          )}
        </p>
      )}
      {foreign.length > 0 && (
        <p className="literature-hint">
          {t(
            "Nicht über dein Konto abgeglichen: {0}.",
            foreign.map((link) => link.name).join(", "),
          )}
        </p>
      )}
      {sync.gone.length > 0 && (
        <p className="literature-hint">
          {t("Nicht mehr in der Sammlung, hier aber noch vorhanden: {0}.", sync.gone.join(", "))}
        </p>
      )}
      <button className="text-button" onClick={() => bibInput.current?.click()}>
        <FileUp size={12} />
        {t("Literaturdatei einlesen (.bib, RIS, EndNote)")}
      </button>
      <input
        ref={bibInput}
        type="file"
        accept=".bib,.ris,.enw,.txt,text/x-bibtex"
        className="hidden"
        aria-label={t("Literaturdatei auswählen")}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          void file.text().then((text) => setNote(importNote(p.onImportBib(toBib(text)))));
        }}
      />
      {entries.length > 0 && (
        <div className="library-export">
          <button
            className="text-button"
            title={t("Für JabRef, Zotero, Mendeley und andere LaTeX-Projekte")}
            onClick={() => save(toCleanBib(entries), "bib", "application/x-bibtex")}
          >
            <FileDown size={12} />
            {t("Als BibTeX")}
          </button>
          <button
            className="text-button"
            title={t("Für EndNote, Citavi, Zotero und Mendeley")}
            onClick={() => save(toRis(entries), "ris", "application/x-research-info-systems")}
          >
            <FileDown size={12} />
            {t("Als RIS")}
          </button>
        </div>
      )}

      <div className="sidebar-section-label">{t("QUELLEN IM PROJEKT · {0}", entries.length)}</div>
      {entries.some((entry) => entry.fields["doi"]) && (
        <button className="text-button" disabled={searching} onClick={() => void findPdfs()}>
          {searching ? <LoaderCircle size={12} className="animate-spin" /> : <Search size={12} />}
          {t("Freie PDFs suchen (sendet die DOIs an OpenAlex)")}
        </button>
      )}
      {entries.map((entry, i) => {
        const item = sync.items.get(syncOrigin(entry)?.id ?? "");
        const doi = normalizeDoi(entry.fields["doi"]);
        const arxiv = arxivId(entry);
        const address = entry.fields["url"] ?? "";
        const pdf =
          open.get(doi.toLowerCase())?.pdf ||
          (arxiv
            ? `https://arxiv.org/pdf/${arxiv}`
            : /^https?:\/\/\S+\.pdf$/i.test(address)
              ? address
              : "");
        return (
          <div className="library-entry" key={`${entry.key}-${i}`}>
            <strong>{clean(entry.fields["title"] ?? entry.key)}</strong>
            <span>
              {[
                clean(entry.fields["author"]?.split(/\s+and\s+/i)[0]?.split(",")[0] ?? ""),
                yearOf(entry),
                cited.all || cited.keys.has(entry.key) ? "" : t("nicht zitiert"),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <div>
              {item?.pdf ? (
                <button className="text-button" onClick={() => void sync.openPdf(item)}>
                  <FileText size={11} />
                  {t("PDF in {0}", SERVICE_LABEL[item.service])}
                </button>
              ) : (
                pdf && (
                  <a href={pdf} target="_blank" rel="noreferrer">
                    <FileText size={11} />
                    PDF
                  </a>
                )
              )}
              {doi && (
                <a href={`https://doi.org/${doi}`} target="_blank" rel="noreferrer">
                  {t("DOI")}
                  <ArrowUpRight size={11} />
                </a>
              )}
              <button
                className="text-button"
                title={t("Wer zitiert diese Quelle, und was ist ihr ähnlich? (OpenAlex)")}
                onClick={() => p.onRelated(entry)}
              >
                <Network size={11} />
                {t("Verwandtes")}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
