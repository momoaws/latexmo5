import { useMemo, useState } from "react";
import { ChevronDown, RotateCcw, Square } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { t } from "@/lib/i18n";
import {
  COMPILERS,
  chosenCompiler,
  chosenMain,
  chosenTexLive,
  setCompiler,
  setMain,
  setTexLive,
  type CompileOptions,
  type PdfCompiler,
} from "@/services/compile-settings";
import { findMainFile } from "@/services/migrate";
import { texLiveVersions, type TexLiveVersions } from "@/services/own-pdf";
import { PDF_SERVICE, pickCompiler } from "@/services/pdf";

export type CompileMenuProps = {
  files: Record<string, string>;
  /** The main file of the document on show. */
  main: string;
  readOnly: boolean;
  options: CompileOptions;
  onOptions: (options: CompileOptions) => void;
  /** Changes the text of the project. */
  onFiles: (files: Record<string, string>) => void;
  busy: boolean;
  onStop: () => void;
  /** Typesets without intermediate files of earlier runs. */
  onFresh: () => void;
};

/** Beside "compile": which program sets the document, from which file, and how carefully. */
export function CompileMenu(p: CompileMenuProps) {
  const { files, main, options } = p;
  const chosen = chosenMain(files);
  const source = files[main] ?? "";
  const candidates = useMemo(
    () =>
      Object.keys(files)
        .filter(
          (name) => /\.tex$/i.test(name) && /^[^%\n]*\\documentclass\b/m.test(files[name] ?? ""),
        )
        .sort((a, b) => a.localeCompare(b)),
    [files],
  );
  const [texLive, setTexLives] = useState<TexLiveVersions | null>(null);
  const year = chosenTexLive(source);
  const automatic = COMPILERS[pickCompiler(setCompiler(source, null))];
  return (
    <Popover
      onOpenChange={(open) => {
        if (open && PDF_SERVICE.own && !texLive)
          void texLiveVersions(PDF_SERVICE.url).then(setTexLives);
      }}
    >
      <PopoverTrigger asChild>
        <button
          className="compile-more"
          aria-label={t("Einstellungen für das PDF")}
          title={t("Einstellungen für das PDF")}
        >
          <ChevronDown size={12} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="editor-popover w-80">
        {p.busy && (
          <button className="secondary-button" onClick={p.onStop}>
            <Square size={11} />
            {t("LaTeX stoppen")}
          </button>
        )}
        <label className="setting-row">
          {t("Compiler")}
          <select
            value={chosenCompiler(source) ?? ""}
            disabled={p.readOnly}
            onChange={(event) =>
              p.onFiles({
                ...files,
                [main]: setCompiler(source, (event.target.value || null) as PdfCompiler | null),
              })
            }
          >
            <option value="">{t("Automatisch ({0})", automatic)}</option>
            {Object.entries(COMPILERS).map(([name, label]) => (
              <option key={name} value={name}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {PDF_SERVICE.own && (
          <label className="setting-row">
            {t("TeX Live")}
            <select
              value={year ?? ""}
              disabled={p.readOnly || (!texLive && !year)}
              onChange={(event) =>
                p.onFiles({ ...files, [main]: setTexLive(source, event.target.value || null) })
              }
            >
              <option value="">
                {texLive ? t("Automatisch ({0})", texLive.standard) : t("Automatisch")}
              </option>
              {[...new Set([...(texLive?.years ?? []), ...(year ? [year] : [])])].map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="setting-row">
          {t("Hauptdatei")}
          <select
            value={chosen ?? ""}
            disabled={p.readOnly || candidates.length < 2}
            onChange={(event) => p.onFiles(setMain(files, event.target.value || null))}
          >
            <option value="">{t("Automatisch ({0})", chosen ? findMainFile(setMain(files, null)) : main)}</option>
            {candidates.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {candidates.length > 1 && (
          <p>
            {chosen
              ? t("Erstellt wird immer die gewählte Hauptdatei. „Automatisch“ nimmt das Dokument, das im Editor offen ist.")
              : t("Das Projekt hat mehrere Dokumente. Erstellt wird das, das im Editor offen ist.")}
          </p>
        )}
        {PDF_SERVICE.own && (
          <p>{t("Mit fester TeX-Live-Version sieht die Arbeit auch in Jahren noch gleich aus.")}</p>
        )}
        <p>
          {t(
            "Diese Angaben stehen als Kommentar oben in der Hauptdatei und gelten für alle im Projekt.",
          )}
        </p>
        <label className="setting-check">
          <input
            type="checkbox"
            checked={options.draft}
            onChange={(event) => p.onOptions({ ...options, draft: event.target.checked })}
          />
          {t("Entwurf: Rahmen statt Bilder, dafür schneller")}
        </label>
        <label className="setting-check">
          <input
            type="checkbox"
            checked={options.halt}
            onChange={(event) => p.onOptions({ ...options, halt: event.target.checked })}
          />
          {t("Beim ersten Fehler anhalten")}
        </label>
        {PDF_SERVICE.own && !p.busy && (
          <button className="secondary-button" onClick={p.onFresh}>
            <RotateCcw size={11} />
            {t("Ohne Zwischendateien neu erstellen")}
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
