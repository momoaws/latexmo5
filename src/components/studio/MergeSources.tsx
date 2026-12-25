import { useMemo, useState } from "react";
import { Info, ShieldAlert } from "lucide-react";
import { t } from "@/lib/i18n";
import { fieldConflicts, keptEntry } from "@/services/bib-edit";
import type { BibEntry } from "@/services/bibliography";
import { mergeEntries } from "@/services/library";
import "./science.css";

type Files = Record<string, string>;
const FIELDS: Record<string, string> = {
  title: "Titel",
  author: "Autoren",
  editor: "Herausgeber",
  year: "Jahr",
  journal: "Zeitschrift",
  booktitle: "Tagungsband",
  volume: "Band",
  number: "Heft",
  pages: "Seiten",
  publisher: "Verlag",
  doi: "DOI",
};
const readable = (value: string) => value.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();

/**
 * One source that stands in the bibliography more than once. Where the entries contradict each
 * other the visitor picks the value; the fuller one is preselected.
 */
export function MergeSources(p: {
  files: Files;
  group: BibEntry[];
  /** A preprint beside its printed version: maybe both are meant. */
  versions?: boolean;
  onFiles: (files: Files, message: string) => void;
}) {
  const conflicts = useMemo(() => fieldConflicts(p.group), [p.group]);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const keys = [...new Set(p.group.map((entry) => entry.key))];

  const merge = () => {
    const fields = Object.fromEntries(
      conflicts.map(({ name, values }) => [name, chosen[name] ?? values[0]?.value ?? ""]),
    );
    // With the printed journal chosen the entry is an article, no longer a preprint note.
    const venue = conflicts.find((item) => item.name === "journal" || item.name === "booktitle");
    const origin =
      venue?.values.find((item) => item.value === fields[venue.name])?.key ??
      (p.versions ? p.group.find((entry) => entry.fields["journal"] || entry.fields["booktitle"])?.key : "");
    const type = p.group.find((entry) => entry.key === origin)?.type;
    const kept = keptEntry(p.files, p.group);
    if (!kept) return;
    const merged = mergeEntries(p.files, p.group, {
      key: kept.key,
      fields,
      ...(type ? { type } : {}),
    });
    p.onFiles(merged.files, t("Zu „{0}“ zusammengeführt, Zitate angepasst", merged.key));
  };

  return (
    <div className="citation-row">
      <div className="citation-key">
        {p.versions ? <Info size={16} /> : <ShieldAlert size={16} className="removed" />}
        <strong>{keys.join(p.versions ? " / " : " = ")}</strong>
      </div>
      <span className={p.versions ? "citation-location" : "missing-label"}>
        {p.versions
          ? t(
              "Vermutlich Preprint und gedruckte Fassung derselben Arbeit. Führe sie nur zusammen, wenn du nicht beide Fassungen meinst.",
            )
          : t("Dieselbe Quelle steht {0}-mal in der Literaturdatei.", p.group.length)}
      </span>
      {conflicts.length > 0 && (
        <details className="merge-details" open={p.versions !== true}>
          <summary>
            {conflicts.length === 1
              ? t("1 Angabe weicht ab")
              : t("{0} Angaben weichen ab", conflicts.length)}
          </summary>
          <div className="merge-choice">
            {conflicts.map(({ name, values }) => (
              <fieldset key={name}>
                <legend>{FIELDS[name] ? t(FIELDS[name]) : name}</legend>
                {values.map((item, index) => (
                  <label key={item.value}>
                    <input
                      type="radio"
                      name={`${keys.join("+")}-${name}`}
                      checked={(chosen[name] ?? values[0]?.value) === item.value}
                      onChange={() => setChosen((all) => ({ ...all, [name]: item.value }))}
                    />
                    <span>
                      {readable(item.value)}
                      {index === 0 && <small> {t("(vorgeschlagen)")}</small>}
                    </span>
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        </details>
      )}
      <button className="secondary-button" onClick={merge}>
        {t("Zusammenführen")}
      </button>
    </div>
  );
}
