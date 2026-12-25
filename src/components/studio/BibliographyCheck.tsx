import { t } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { Check, Info, LoaderCircle, ShieldAlert, ShieldCheck, Trash2, Wand2 } from "lucide-react";
import { parseBib } from "@/services/bibliography";
import {
  bibFiles,
  brokenEntry,
  fieldConflicts,
  citedKeys,
  findDuplicates,
  isSafeToMerge,
  findVersions,
  updateEntry,
} from "@/services/bib-edit";
import {
  STYLES,
  documentStyle,
  inspectEntry,
  inspectUniformity,
  switchStyle,
  type StyleId,
} from "@/services/bib-quality";
import {
  checkSource,
  isRetracted,
  lookupOpenAlex,
  type OpenRecord,
  type SourceCheck,
} from "@/services/citations";
import { dropEntries, mergeEntries } from "@/services/library";
import { MergeSources } from "./MergeSources";

type Files = Record<string, string>;
const FIELD_LABELS: Record<string, string> = {
  doi: "DOI",
  year: "Jahr",
  journal: "Zeitschrift",
  volume: "Band",
  number: "Heft",
  pages: "Seiten",
  booktitle: "Tagungsband",
  publisher: "Verlag",
};

/** Everything the firewall knows about the bibliography itself: gaps, style, duplicates, registers. */
export function BibliographyCheck(p: {
  files: Files;
  onFiles: (files: Files, message: string) => void;
}) {
  const document = useMemo(() => documentStyle(p.files), [p.files]);
  const [chosen, setChosen] = useState<StyleId | null>(null);
  const style = chosen ?? document.family;
  const [checks, setChecks] = useState<Record<string, SourceCheck | "läuft">>({});
  const [checking, setChecking] = useState(false);
  const entries = useMemo(
    () => bibFiles(p.files).flatMap((name) => parseBib(p.files[name] ?? "")),
    [p.files],
  );
  const cited = useMemo(() => citedKeys(p.files), [p.files]);
  const unused = cited.all ? [] : entries.filter((entry) => !cited.keys.has(entry.key));
  const duplicates = useMemo(() => findDuplicates(entries), [entries]);
  const versions = useMemo(() => findVersions(entries), [entries]);
  // Nothing to decide: the entries only complete each other.
  const agreeing = duplicates.filter(
    (group) => isSafeToMerge(group) && !fieldConflicts(group).length,
  );
  const issues = useMemo(
    () =>
      entries.map((entry) => ({
        entry,
        list: inspectEntry(entry, style, undefined, document.lowercasesTitles),
      })),
    [entries, style, document.lowercasesTitles],
  );
  const uniformity = useMemo(() => inspectUniformity(entries), [entries]);
  const broken = bibFiles(p.files)
    .map((name) => ({ name, key: brokenEntry(p.files[name] ?? "") }))
    .find((item) => item.key);

  /** Looks every entry up, one after the other (the registers ask for polite use). */
  const checkAll = async () => {
    setChecking(true);
    setChecks({});
    let open: Map<string, OpenRecord> | null = null;
    try {
      open = await lookupOpenAlex(entries.map((entry) => entry.fields["doi"] ?? ""));
    } catch {
      /* Crossref alone still answers; OpenAlex only adds to it. */
    }
    for (const entry of entries) {
      setChecks((prev) => ({ ...prev, [entry.key]: "läuft" }));
      let result: SourceCheck;
      try {
        result = await checkSource(entry, open);
      } catch (e) {
        result = {
          status: "nicht prüfbar",
          detail: e instanceof Error ? e.message : t("Prüfung momentan nicht möglich."),
        };
      }
      setChecks((prev) => ({ ...prev, [entry.key]: result }));
    }
    setChecking(false);
  };

  const done = Object.values(checks).filter((check): check is SourceCheck => check !== "läuft");
  const retracted = done.filter(isRetracted).length;
  const doubtful = done.filter(
    (check) => check.status === "nicht gefunden" || check.status === "abweichend",
  ).length;
  const unasked = done.filter((check) => !check.notices).length;
  const fixes = issues.flatMap(({ entry, list }) =>
    list.flatMap((issue) => (issue.fix ? [{ key: entry.key, fix: issue.fix }] : [])),
  );
  const gaps = entries.flatMap((entry) => {
    const check = checks[entry.key];
    const additions = check && check !== "läuft" ? check.additions : undefined;
    // Values the user filled in since the check are not offered again.
    const open = Object.entries(additions ?? {}).filter(([name]) => !entry.fields[name]);
    return open.length ? [{ key: entry.key, fields: Object.fromEntries(open) }] : [];
  });
  const errors = issues.filter(({ list }) => list.some((issue) => issue.level === "fehler")).length;
  const apply = (
    changes: Array<{ key: string; fields: Record<string, string> }>,
    message: string,
  ) =>
    p.onFiles(
      changes.reduce((files, change) => updateEntry(files, change.key, change.fields), p.files),
      message,
    );
  const removeUnused = () => {
    const keys = new Set(unused.map((entry) => entry.key));
    const next = { ...p.files };
    for (const name of bibFiles(next)) next[name] = dropEntries(next[name] ?? "", keys);
    p.onFiles(next, t("{0} ungenutzte Einträge entfernt", keys.size));
  };

  if (broken)
    return (
      <div className="reset-section">
        <p className="error-text">
          {t(
            "Der Eintrag „{0}“ in {1} ist nicht abgeschlossen (Klammer fehlt). Danach kann die Literaturdatei geprüft werden.",
            broken.key,
            broken.name,
          )}
        </p>
      </div>
    );
  if (!entries.length)
    return <p className="field-hint">{t("Die Literaturdatei enthält noch keine Einträge.")}</p>;

  return (
    <div className="reset-section bib-check">
      <div>
        <strong>{t("Literaturdatei · {0} Einträge", entries.length)}</strong>
      </div>
      <div className="firewall-summary">
        <span className={errors ? "warning-tag" : "verified-tag"}>
          {errors ? <ShieldAlert size={12} /> : <Check size={12} />}
          {t("{0} mit fehlenden Pflichtangaben", errors)}
        </span>
        <span className={duplicates.length ? "warning-tag" : "verified-tag"}>
          {t("{0} doppelt", duplicates.length)}
        </span>
        <span className={unused.length ? "warning-tag" : "verified-tag"}>
          {t("{0} ungenutzt", unused.length)}
        </span>
        {done.length > 0 && !checking && (
          <>
            <span className={retracted ? "warning-tag" : "verified-tag"}>
              {t("{0} zurückgezogen", retracted)}
            </span>
            <span className={doubtful ? "warning-tag" : "verified-tag"}>
              {t("{0} fraglich", doubtful)}
            </span>
          </>
        )}
      </div>

      <div>
        <strong>{t("Gibt es jede Quelle, und gilt sie noch?")}</strong>
        <p>
          {t(
            "Prüft bei Crossref, OpenAlex und arXiv, ob Kennung und Titel zusammenpassen, ob eine Studie zurückgezogen wurde und welche Angaben fehlen. Dazu werden Titel, Erstautor und Kennungen an diese Dienste gesendet.",
          )}
        </p>
      </div>
      <button
        className="primary-button full-width"
        disabled={checking}
        onClick={() => void checkAll()}
      >
        {checking ? <LoaderCircle size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
        {checking
          ? t("Prüfe {0} von {1} …", Object.keys(checks).length, entries.length)
          : t("Alle Quellen prüfen")}
      </button>
      {unasked > 0 && !checking && (
        <p className="field-hint">
          {t(
            "Bei {0} {1} ließ sich nicht prüfen, ob sie zurückgezogen wurde (keine passende DOI).",
            unasked,
            unasked === 1 ? t("Quelle") : t("Quellen"),
          )}
        </p>
      )}
      {gaps.length > 0 && !checking && (
        <button
          className="secondary-button full-width"
          onClick={() => apply(gaps, t("Angaben in {0} Einträgen ergänzt", gaps.length))}
        >
          <Wand2 size={13} />
          {t("Fehlende Angaben aus Crossref ergänzen ({0})", gaps.length)}
        </button>
      )}

      <div>
        <strong>{t("Zitierstil")}</strong>
        <p>
          {document.engine
            ? document.names.length === 1
              ? t(
                  "Das Dokument nutzt „{0}“{1}.",
                  document.names[0],
                  document.family
                    ? ` (${STYLES.find((item) => item.id === document.family)?.label})`
                    : "",
                )
              : t("Das Dokument legt mehrere Stile fest.")
            : t("Das Dokument legt keinen Zitierstil fest.")}
        </p>
      </div>
      <div className="auth-tabs" role="group" aria-label={t("Zitierstil prüfen")}>
        {STYLES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={style === item.id}
            className={style === item.id ? "active" : ""}
            onClick={() => setChosen(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {style && document.engine && document.family !== style && (
        <button
          className="secondary-button full-width"
          onClick={() => {
            const next = switchStyle(p.files, style);
            if (next)
              p.onFiles(
                next,
                t("Zitierstil auf {0} umgestellt", STYLES.find((item) => item.id === style)?.label),
              );
          }}
        >
          {t("Dokument auf {0} umstellen", STYLES.find((item) => item.id === style)?.label)}
        </button>
      )}
      {[...document.problems, ...uniformity].map((text) => (
        <p className="missing-label" key={text}>
          {text}
        </p>
      ))}
      {fixes.length > 0 && (
        <button
          className="secondary-button full-width"
          onClick={() =>
            apply(
              fixes.map(({ key, fix }) => ({ key, fields: fix })),
              t(
                "Schreibweise in {0} Einträgen vereinheitlicht",
                new Set(fixes.map((item) => item.key)).size,
              ),
            )
          }
        >
          <Wand2 size={13} />
          {t("Titel, Seiten und DOIs richtig schreiben ({0})", fixes.length)}
        </button>
      )}

      {agreeing.length > 1 && (
        <button
          className="secondary-button full-width"
          onClick={() =>
            p.onFiles(
              agreeing.reduce((files, group) => mergeEntries(files, group).files, p.files),
              t("{0} doppelte Quellen zusammengeführt", agreeing.length),
            )
          }
        >
          <Wand2 size={13} />
          {t("{0} doppelte Quellen ohne Widersprüche zusammenführen", agreeing.length)}
        </button>
      )}
      {duplicates.map((group) => {
        const keys = group.map((entry) => entry.key).join("+");
        return isSafeToMerge(group) ? (
          <MergeSources key={keys} files={p.files} group={group} onFiles={p.onFiles} />
        ) : (
          <div className="citation-row" key={keys}>
            <div className="citation-key">
              <ShieldAlert size={16} className="removed" />
              <strong>{[...new Set(group.map((entry) => entry.key))].join(" = ")}</strong>
            </div>
            <span className="missing-label">
              {t(
                "Verschiedene Quellen teilen sich diesen Schlüssel. Bitte einen davon umbenennen.",
              )}
            </span>
          </div>
        );
      })}
      {versions.map((group) => (
        <MergeSources
          key={`versions-${group.map((entry) => entry.key).join("+")}`}
          files={p.files}
          group={group}
          versions
          onFiles={p.onFiles}
        />
      ))}

      {unused.length > 0 && (
        <div className="citation-row">
          <div className="citation-key">
            <Info size={16} />
            <strong>{t("Nie zitiert")}</strong>
          </div>
          <span className="citation-location">{unused.map((entry) => entry.key).join(", ")}</span>
          <button className="secondary-button" onClick={removeUnused}>
            <Trash2 size={12} />
            {unused.length === 1 ? t("Eintrag entfernen") : t("Alle {0} entfernen", unused.length)}
          </button>
        </div>
      )}

      <div className="citation-list">
        {issues.map(({ entry, list }, i) => {
          const check = checks[entry.key];
          if (!check && !list.length) return null;
          const result = check && check !== "läuft" ? check : null;
          const bad =
            (result &&
              (isRetracted(result) ||
                result.status === "nicht gefunden" ||
                result.status === "abweichend")) ||
            list.some((issue) => issue.level === "fehler");
          return (
            <div className="citation-row" key={`${entry.key}-${i}`}>
              <div className="citation-key">
                {check === "läuft" ? (
                  <LoaderCircle size={16} className="animate-spin" />
                ) : bad ? (
                  <ShieldAlert size={16} className="removed" />
                ) : result?.status === "bestätigt" ? (
                  <ShieldCheck size={16} className="added" />
                ) : (
                  <Info size={16} />
                )}
                <strong>{entry.key}</strong>
              </div>
              {result?.notices?.map((notice) => (
                <span
                  className={notice.kind === "Korrektur" ? "citation-location" : "missing-label"}
                  key={`${notice.kind}${notice.doi}`}
                >
                  {notice.kind === "Korrektur"
                    ? t("Es gibt eine Korrektur")
                    : notice.kind === "Bedenken"
                      ? t("Die Zeitschrift hat Bedenken veröffentlicht")
                      : t("Studie wurde {0}", t(notice.kind))}
                  {notice.date && ` (${notice.date.split("-").reverse().join(".")})`}
                  {notice.doi && (
                    <>
                      {" · "}
                      <a href={`https://doi.org/${notice.doi}`} target="_blank" rel="noreferrer">
                        {t("Mitteilung")}
                      </a>
                    </>
                  )}
                </span>
              ))}
              {result && (
                <span className={result.status === "bestätigt" ? "bib-label" : "missing-label"}>
                  {result.status === "bestätigt"
                    ? t("Bestätigt")
                    : result.status === "abweichend"
                      ? t("Kennung passt nicht zum Titel")
                      : result.status === "nicht gefunden"
                        ? t("Nicht gefunden")
                        : t("Nicht prüfbar")}{" "}
                  · {result.detail}
                </span>
              )}
              {list.map((issue) => (
                <span
                  className={issue.level === "fehler" ? "missing-label" : "citation-location"}
                  key={issue.text}
                >
                  {issue.text}
                </span>
              ))}
              {gaps
                .filter((gap) => gap.key === entry.key)
                .map((gap) => (
                  <span className="citation-location" key="gap">
                    {t(
                      "Crossref kennt: {0}",
                      Object.entries(gap.fields)
                        .map(([name, value]) => `${t(FIELD_LABELS[name] ?? name)} ${value}`)
                        .join(", "),
                    )}
                  </span>
                ))}
            </div>
          );
        })}
      </div>
      <p className="field-hint">
        {t(
          "Eine bestätigte Quelle existiert – ob sie deine Aussage belegt, musst du selbst prüfen. Rücknahmen stammen aus Crossref, Retraction Watch und OpenAlex.",
        )}
      </p>
    </div>
  );
}
