import { t } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { Download, ListChecks, LoaderCircle, ShieldAlert } from "lucide-react";
import { PDF_SERVICE } from "@/services/pdf";
import { buildSubmission, type SubmissionKind } from "@/services/submission";

export type ExportFormat = "pdf" | "projekt" | SubmissionKind | "word" | "markdown";

const FORMATS: Array<{ id: ExportFormat; name: string; badge: string; text: string }> = [
  {
    id: "pdf",
    name: "PDF",
    badge: ".PDF",
    text: "Das fertige Dokument, von LaTeX gesetzt, zum Lesen, Drucken und Verschicken.",
  },
  {
    id: "abgabe",
    name: "Abgabe-ZIP",
    badge: ".ZIP",
    text: "Nur die Dateien, die dein Dokument braucht. Ohne Kommentare, KI-Notizen und Hilfsdateien.",
  },
  {
    id: "arxiv",
    name: "arXiv-Paket",
    badge: ".ZIP",
    text: "Wie das Abgabe-ZIP, dazu die Angaben für arXiv und eine Prüfung der Dateien.",
  },
  {
    id: "word",
    name: "Word",
    badge: ".DOCX",
    text: "Zum Weiterbearbeiten, mit Überschriften, Fußnoten, Tabellen und bearbeitbaren Formeln.",
  },
  {
    id: "markdown",
    name: "Markdown",
    badge: ".MD",
    text: "Reiner Text mit Formeln als $…$. Mit Abbildungen wird daraus ein ZIP.",
  },
  {
    id: "projekt",
    name: "Vollständiges Projekt",
    badge: ".ZIP",
    text: "Alle Dateien samt Kommentaren und KI-Notizen, als Sicherung oder für den Umzug.",
  },
];

export function ExportPanel(p: {
  files: Record<string, string>;
  onExport: (format: ExportFormat) => Promise<void>;
  onHandin: () => void;
}) {
  const [format, setFormat] = useState<ExportFormat>("pdf");
  const [busy, setBusy] = useState(false);
  const check = useMemo(() => {
    if (format !== "abgabe" && format !== "arxiv") return null;
    try {
      const { files, left, notes } = buildSubmission(p.files, format);
      return { count: Object.keys(files).length, left, notes };
    } catch (error) {
      return {
        count: 0,
        left: [],
        notes: [error instanceof Error ? error.message : t("Paket nicht möglich.")],
      };
    }
  }, [format, p.files]);
  const chosen = FORMATS.find((item) => item.id === format);
  return (
    <>
      <div className="citation-list" role="radiogroup" aria-label={t("Format")}>
        {FORMATS.map((item) => (
          <button
            key={item.id}
            role="radio"
            aria-checked={item.id === format}
            className={
              item.id === format ? "template-card export-card active" : "template-card export-card"
            }
            onClick={() => setFormat(item.id)}
          >
            <strong>
              {t(item.name)}
              <span className="zip-badge">{item.badge}</span>
            </strong>
            <span>{t(item.text)}</span>
          </button>
        ))}
      </div>
      {check && (
        <div className="layout-results export-check">
          {check.notes.map((note) => (
            <div key={note}>
              <ShieldAlert size={16} />
              {note}
            </div>
          ))}
          <p className="field-hint">
            {t("{0} im Paket.", check.count === 1 ? t("1 Datei") : t("{0} Dateien", check.count))}
            {check.left.length > 0 &&
              t(
                " Nicht benutzt und deshalb weggelassen: {0}{1}.",
                check.left.slice(0, 4).join(", "),
                check.left.length > 4 ? t(" und {0} weitere", check.left.length - 4) : "",
              )}
          </p>
        </div>
      )}
      {format === "pdf" && (
        <p className="field-hint">
          {t("Dafür gehen alle Projektdateien an den externen Dienst {0}.", PDF_SERVICE.name)}
        </p>
      )}
      {(format === "word" || format === "markdown") && (
        <p className="field-hint">
          {t(
            "Grundlage ist die Browser-Vorschau. Seitenlayout und eigene LaTeX-Makros werden nicht übernommen, bitte das Ergebnis durchsehen.",
          )}
        </p>
      )}
      {(format === "pdf" || format === "abgabe") && (
        <button className="text-button" onClick={p.onHandin}>
          <ListChecks size={12} /> {t("Vor der Abgabe an der Hochschule: Abgabe-Check öffnen")}
        </button>
      )}
      <button
        className="primary-button full-width export-submit"
        disabled={busy || check?.count === 0}
        onClick={() => {
          setBusy(true);
          void p.onExport(format).finally(() => setBusy(false));
        }}
      >
        {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />}
        {t("{0} herunterladen", t(chosen?.name ?? ""))}
      </button>
    </>
  );
}
