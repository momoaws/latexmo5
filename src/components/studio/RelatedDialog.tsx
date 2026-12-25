import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Check, ChevronRight, LoaderCircle, Network, Plus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { locale, t } from "@/lib/i18n";
import { readableError } from "@/lib/readable-error";
import { WorkIndex, normalizeDoi } from "@/services/bib-edit";
import { parseBib, type BibEntry } from "@/services/bibliography";
import { toBibTex, type LiteratureResult } from "@/services/citations";
import {
  findWork,
  relatedWorks,
  type RelatedPage,
  type RelatedWork,
  type Relation,
} from "@/services/related";
import "./science.css";

const RELATIONS: Array<{ id: Relation; label: string }> = [
  { id: "citing", label: "Zitiert von" },
  { id: "related", label: "Verwandte Arbeiten" },
  { id: "references", label: "Zitiert selbst" },
];

/** The papers around one source. Each of them can be the next to look around from. */
export function RelatedDialog(p: {
  entry: BibEntry;
  entries: BibEntry[];
  onAdd: (item: LiteratureResult) => void;
  onClose: () => void;
}) {
  const [path, setPath] = useState<RelatedWork[]>([]);
  const [relation, setRelation] = useState<Relation>("citing");
  const [pages, setPages] = useState<Record<string, RelatedPage>>({});
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const work = path.at(-1);
  const slot = work ? `${work.id} ${relation}` : "";
  const shown = pages[slot];

  // Starts once for the source it was opened with; the dialog is a new one for each source.
  useEffect(() => {
    const stop = new AbortController();
    findWork(p.entry, stop.signal)
      .then((found) => (found ? setPath([found]) : setMissing(true)))
      .catch((reason: unknown) => {
        if (!stop.signal.aborted) setError(readableError(reason, t("OpenAlex ist gerade nicht erreichbar.")));
      });
    return () => stop.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!work || shown) return;
    const stop = new AbortController();
    setError("");
    relatedWorks(work.id, relation, stop.signal)
      .then((page) => setPages((all) => ({ ...all, [slot]: page })))
      .catch((reason: unknown) => {
        if (!stop.signal.aborted) setError(readableError(reason, t("OpenAlex ist gerade nicht erreichbar.")));
      });
    return () => stop.abort();
  }, [work, relation, slot, shown]);

  const index = useMemo(() => new WorkIndex(p.entries), [p.entries]);
  const known = (item: RelatedWork) => {
    const doi = item.doi.toLowerCase();
    if (doi && p.entries.some((entry) => normalizeDoi(entry.fields["doi"]).toLowerCase() === doi))
      return true;
    const [entry] = parseBib(toBibTex(item, "").entry);
    return Boolean(entry && index.find(entry));
  };
  const number = (value: number) => value.toLocaleString(locale());

  return (
    <Dialog open onOpenChange={(open) => !open && p.onClose()}>
      <DialogContent className="studio-dialog related-dialog">
        <DialogHeader>
          <DialogTitle>{t("Arbeiten rund um diese Quelle")}</DialogTitle>
          <DialogDescription>
            {t("Aus OpenAlex. Gesendet werden nur DOI oder Titel der Quelle.")}
          </DialogDescription>
        </DialogHeader>
        {path.length > 1 && (
          <nav className="related-path" aria-label={t("Weg hierher")}>
            {path.slice(0, -1).map((item, place) => (
              <span key={item.id}>
                <button className="text-button" onClick={() => setPath(path.slice(0, place + 1))}>
                  {item.title}
                </button>
                <ChevronRight size={11} />
              </span>
            ))}
          </nav>
        )}
        {work && (
          <div className="related-here">
            <strong>{work.title}</strong>
            <span>
              {[work.authors.split(",")[0], work.year, work.journal].filter(Boolean).join(" · ")}
            </span>
          </div>
        )}
        {work && (
          <div className="auth-tabs" role="tablist" aria-label={t("Art der Verbindung")}>
            {RELATIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={relation === item.id}
                className={relation === item.id ? "active" : ""}
                onClick={() => setRelation(item.id)}
              >
                {t(item.label)}
              </button>
            ))}
          </div>
        )}
        {missing && (
          <p className="field-hint">
            {t("OpenAlex kennt diese Quelle nicht. Mit einer DOI im Eintrag klappt es am ehesten.")}
          </p>
        )}
        {error && <p className="error-text">{error}</p>}
        {!error && !missing && !shown && (
          <p className="field-hint" role="status">
            <LoaderCircle size={13} className="animate-spin" /> {t("Sucht bei OpenAlex …")}
          </p>
        )}
        {shown && (
          <>
            <p className="field-hint">
              {shown.total === 0
                ? t("Hierzu ist bei OpenAlex nichts verzeichnet.")
                : shown.total > shown.works.length
                  ? t("Die {0} meistzitierten von {1}", shown.works.length, number(shown.total))
                  : shown.total === 1
                    ? t("1 Arbeit")
                    : t("{0} Arbeiten", number(shown.total))}
            </p>
            <div className="related-list">
              {shown.works.map((item) => (
                <article className="literature-result" key={item.id}>
                  <h4>{item.title}</h4>
                  <p>{item.authors.split(", ").slice(0, 6).join(", ")}</p>
                  <span>
                    {[item.year, item.journal, t("{0}-mal zitiert", number(item.citations))]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <div className="related-actions">
                    {known(item) ? (
                      <span className="added">
                        <Check size={12} />
                        {t("In der .bib-Datei")}
                      </span>
                    ) : (
                      <button onClick={() => p.onAdd(item)}>
                        <Plus size={12} />
                        {t("In .bib übernehmen")}
                      </button>
                    )}
                    <button onClick={() => setPath([...path.filter((step) => step.id !== item.id), item])}>
                      <Network size={12} />
                      {t("Von hier weitersuchen")}
                    </button>
                    {item.doi && (
                      <a href={`https://doi.org/${item.doi}`} target="_blank" rel="noreferrer">
                        {t("DOI")}
                        <ArrowUpRight size={11} />
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
