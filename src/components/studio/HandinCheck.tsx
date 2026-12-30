import { useEffect, useMemo, useState } from "react";
import { Check, ExternalLink, FileSearch, LoaderCircle, Package, ShieldAlert } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { t } from "@/lib/i18n";
import { readableError } from "@/lib/readable-error";
import type { ProposedDiff } from "@/services/gemini";
import {
  HANDIN_AREAS,
  checkHandin,
  detectSchool,
  judgePdf,
  loadHandin,
  saveHandin,
  type HandinItem,
  type HandinSettings,
} from "@/services/handin-check";
import { SCHOOLS, schoolOf } from "@/services/handin-schools";
import { PDF_SERVICE, type RealPdf } from "@/services/pdf";
import { readFacts, type PdfFacts } from "@/services/pdf-facts";
import { parseLatexLog } from "@/services/latex-log";
import { findMainFile } from "@/services/migrate";
import "./science.css";

type Files = Record<string, string>;
type Built = RealPdf & { files: Files; draft: boolean; lines: boolean };

/** What an examination office looks at, before it does. Stays mounted so a jump loses nothing. */
export function HandinCheck(p: {
  /** Under which the choices of this project are kept. */
  project: string;
  open: boolean;
  onOpen: (open: boolean) => void;
  files: Files;
  readOnly: boolean;
  /** The real PDF, null while there is none that matches the text. */
  pdf: Built | null;
  setting: boolean;
  onTypeset: () => void;
  onJump: (file: string, line: number) => void;
  onApply: (diff: ProposedDiff) => boolean;
  onPackage: () => void;
}) {
  const [saved, setSaved] = useState<{ project: string; settings: HandinSettings }>(() => ({
    project: p.project,
    settings: loadHandin(p.project),
  }));
  // A project gets its id only after it opened; its own choices count from then on.
  const settings = saved.project === p.project ? saved.settings : loadHandin(p.project);
  const change = (next: Partial<HandinSettings>) => {
    const all = { ...settings, ...next };
    saveHandin(p.project, all);
    setSaved({ project: p.project, settings: all });
  };
  const [facts, setFacts] = useState<{ of: Built; facts: PdfFacts | null; error: string } | null>(
    null,
  );
  const { open, files, pdf } = p;
  const detected = useMemo(() => (open ? detectSchool(files) : "allgemein"), [open, files]);
  const school = schoolOf(settings.school || detected);
  const sources = useMemo(
    () => (open ? checkHandin(files, school.id) : []),
    [open, files, school.id],
  );
  useEffect(() => {
    if (!open || !pdf || facts?.of === pdf) return;
    const run = new AbortController();
    readFacts(pdf.data, run.signal).then(
      (read) => !run.signal.aborted && setFacts({ of: pdf, facts: read, error: "" }),
      (reason: unknown) =>
        !run.signal.aborted &&
        setFacts({
          of: pdf,
          facts: null,
          error: readableError(reason, t("Das PDF ließ sich nicht lesen.")),
        }),
    );
    return () => run.abort();
  }, [open, pdf, facts]);
  const read = pdf && facts?.of === pdf ? facts : null;
  const { min, max } = settings;
  const judged = useMemo(() => {
    if (!read?.facts) return [];
    const errors = parseLatexLog(read.of.log, read.of.files, findMainFile(files)).filter(
      (problem) => problem.severity === "error",
    ).length;
    return judgePdf(read.facts, { min, max }, { errors, draft: read.of.draft, lines: read.of.lines });
  }, [read, files, min, max]);

  const items = [...sources, ...judged];
  const wrong = items.filter((item) => item.state === "fehlt").length;
  const unsure = items.filter((item) => item.state === "pruefen").length;
  const fine = items.filter((item) => item.state === "ok");
  const jump = (item: HandinItem) => {
    if (!item.file) return;
    p.onOpen(false);
    p.onJump(item.file, item.line ?? 1);
  };
  const row = (item: HandinItem, index: number) => (
    <div
      className={`check-item ${item.state === "fehlt" ? "fehler" : item.state}`}
      key={`${item.text}|${item.file}|${item.line}|${index}`}
    >
      <p>
        {item.state === "ok" ? (
          <Check size={12} aria-label={t("In Ordnung")} />
        ) : item.state === "fehlt" ? (
          <ShieldAlert size={12} aria-label={t("Fehler")} />
        ) : (
          <FileSearch size={12} aria-label={t("Hinweis")} />
        )}
        <span>{item.text}</span>
      </p>
      {(item.file || item.fix) && item.state !== "ok" && (
        <div className="check-actions">
          {item.file && (
            <button className="text-button" onClick={() => jump(item)}>
              {t("{0}, Zeile {1}", item.file, item.line ?? 1)}
            </button>
          )}
          <span className="status-spacer" />
          {item.fix && !p.readOnly && (
            <button className="text-button" onClick={() => item.fix && p.onApply(item.fix.diff)}>
              {item.fix.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
  const limit = (name: "min" | "max", label: string) => (
    <input
      className="field"
      type="number"
      min={1}
      max={9999}
      inputMode="numeric"
      aria-label={label}
      value={settings[name] || ""}
      onChange={(event) => {
        const value = Math.floor(Number(event.target.value));
        change({ [name]: value > 0 && value < 10_000 ? value : 0 });
      }}
    />
  );

  return (
    <Sheet open={p.open} onOpenChange={p.onOpen}>
      <SheetContent className="document-check flex w-full flex-col gap-3 sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{t("Abgabe-Check")}</SheetTitle>
          <SheetDescription>
            {t("Prüft Titelblatt, Erklärung, Aufbau und das fertige PDF vor der Abgabe, ohne KI.")}
          </SheetDescription>
        </SheetHeader>
        <div className="handin-form">
          <label>
            {t("Hochschule")}
            <select
              className="field"
              value={school.id}
              onChange={(event) => change({ school: event.target.value })}
            >
              {SCHOOLS.map((item) => (
                <option key={item.id} value={item.id}>
                  {t(item.name)}
                </option>
              ))}
            </select>
          </label>
          {school.source ? (
            <p className="field-hint">
              {t("Nach der")}{" "}
              <a href={school.source} target="_blank" rel="noreferrer">
                {t("veröffentlichten Vorgabe")} <ExternalLink size={10} />
              </a>
              {t(
                ", gelesen am {0}. Der Check ist inoffiziell, es gelten Prüfungsordnung und Betreuung.",
                school.checked,
              )}
            </p>
          ) : (
            <p className="field-hint">
              {t(
                "Geprüft wird, was an deutschen Hochschulen üblich ist. Es gelten Prüfungsordnung und Betreuung.",
              )}
            </p>
          )}
          <div className="handin-pages">
            {t("Seiten im Haupttext:")} {limit("min", t("Mindestens so viele Seiten"))} {t("bis")}{" "}
            {limit("max", t("Höchstens so viele Seiten"))}
          </div>
        </div>
        <div className="check-list">
          <p className="handin-sum" role="status">
            {wrong
              ? wrong === 1
                ? t("1 Punkt ist vor der Abgabe zu beheben.")
                : t("{0} Punkte sind vor der Abgabe zu beheben.", wrong)
              : read?.facts
                ? t("Der Check findet nichts, was du beheben musst.")
                : t("In den Quellen ist nichts zu beheben. Das fertige PDF fehlt noch.")}{" "}
            {unsure > 0 && (unsure === 1 ? t("1 Hinweis.") : t("{0} Hinweise.", unsure))}
          </p>
          {HANDIN_AREAS.map((area) => {
            const own = items.filter((item) => item.area === area.id && item.state !== "ok");
            const waiting = area.id === "pdf" && !read;
            if (!own.length && !waiting && !read?.error) return null;
            if (!own.length && area.id !== "pdf") return null;
            return (
              <section key={area.id} aria-label={t(area.label)}>
                <h4>
                  {t(area.label)} {own.length > 0 && <span>{own.length}</span>}
                </h4>
                {own.map(row)}
                {area.id === "pdf" && read?.error && <p className="error-text">{read.error}</p>}
                {waiting &&
                  (p.setting || pdf ? (
                    <p className="check-clean" role="status">
                      <LoaderCircle size={13} className="animate-spin" />
                      {pdf ? t("Das PDF wird gelesen …") : t("Das PDF wird gesetzt …")}
                    </p>
                  ) : (
                    <>
                      <p className="field-hint">
                        {t(
                          "Seitenzahl, Papierformat, Schriften und Verweise stehen erst im fertigen PDF fest. Dafür gehen alle Projektdateien an den externen Dienst {0}.",
                          PDF_SERVICE.name,
                        )}
                      </p>
                      <button className="primary-button full-width" onClick={p.onTypeset}>
                        {t("PDF setzen und prüfen")}
                      </button>
                    </>
                  ))}
              </section>
            );
          })}
          <section className="handin-own" aria-label={t("Das kannst nur du prüfen")}>
            <h4>{t("Das kannst nur du prüfen")}</h4>
            {school.own.map((text) => {
              const id = `${school.id}|${text}`;
              const done = settings.done.includes(id);
              return (
                <label key={id}>
                  <input
                    type="checkbox"
                    checked={done}
                    onChange={() =>
                      change({
                        done: done
                          ? settings.done.filter((item) => item !== id)
                          : [...settings.done, id],
                      })
                    }
                  />
                  <span>{t(text)}</span>
                </label>
              );
            })}
          </section>
          {fine.length > 0 && (
            <details className="handin-done">
              <summary>{t("In Ordnung: {0}", fine.length)}</summary>
              {fine.map(row)}
            </details>
          )}
        </div>
        <button className="secondary-button full-width" onClick={p.onPackage}>
          <Package size={13} />
          {t("PDF oder Abgabe-ZIP herunterladen")}
        </button>
      </SheetContent>
    </Sheet>
  );
}
