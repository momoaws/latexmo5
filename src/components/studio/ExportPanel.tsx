import { useMemo, useState } from "react";
import { Download, LoaderCircle, ShieldAlert } from "lucide-react";
import { buildSubmission, type SubmissionKind } from "@/services/submission";

export type ExportFormat = "projekt" | SubmissionKind | "word" | "markdown";

const FORMATS: Array<{ id: ExportFormat; name: string; badge: string; text: string }> = [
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
}) {
  const [format, setFormat] = useState<ExportFormat>("abgabe");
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
        notes: [error instanceof Error ? error.message : "Paket nicht möglich."],
      };
    }
  }, [format, p.files]);
  const chosen = FORMATS.find((item) => item.id === format);
  return (
    <>
      <div className="citation-list" role="radiogroup" aria-label="Format">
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
              {item.name}
              <span className="zip-badge">{item.badge}</span>
            </strong>
            <span>{item.text}</span>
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
            {check.count === 1 ? "1 Datei" : `${check.count} Dateien`} im Paket.
            {check.left.length > 0 &&
              ` Nicht benutzt und deshalb weggelassen: ${check.left.slice(0, 4).join(", ")}${check.left.length > 4 ? ` und ${check.left.length - 4} weitere` : ""}.`}
          </p>
        </div>
      )}
      {(format === "word" || format === "markdown") && (
        <p className="field-hint">
          Grundlage ist die Browser-Vorschau. Seitenlayout und eigene LaTeX-Makros werden nicht
          übernommen, bitte das Ergebnis durchsehen.
        </p>
      )}
      <button
        className="primary-button full-width"
        disabled={busy || check?.count === 0}
        onClick={() => {
          setBusy(true);
          void p.onExport(format).finally(() => setBusy(false));
        }}
      >
        {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />}
        {chosen?.name} herunterladen
      </button>
    </>
  );
}
