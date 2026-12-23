import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Check,
  ChevronDown,
  Download,
  KeyRound,
  LoaderCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  ExternalLink,
  FilePlus2,
  BookOpen,
  Info,
  RotateCcw,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import {
  PROVIDERS,
  PROVIDER_IDS,
  FREE_START,
  fetchModels,
  firstModel,
  type ProviderId,
} from "@/services/ai";
import { readableError } from "@/lib/readable-error";
import type { AiConfig } from "@/services/workspace-storage";
import { scanCitations, verifyDoi } from "@/services/citations";
import { BibliographyCheck } from "./BibliographyCheck";
import { FreeAiGuide } from "./FreeAiGuide";
import { ExportPanel, type ExportFormat } from "./ExportPanel";
import { TEMPLATES, TEMPLATE_GROUPS, type Template } from "@/services/templates";
import type { CompiledDocument } from "@/services/compiler";
export function StudioDialogs(p: {
  dialog: string | null;
  onClose: () => void;
  files: Record<string, string>;
  document: CompiledDocument;
  ai: AiConfig;
  onConfig: (config: AiConfig) => void;
  onNewFile: (name: string) => void;
  onExport: (format: ExportFormat) => Promise<void>;
  onConference: (format: string) => void;
  onLiterature: (q: string) => void;
  onRepair: (issues: string[]) => void;
  onReset: () => void;
  onTemplate: (template: Template) => void;
  /** Takes over a repaired bibliography; the message says what changed. */
  onFiles: (files: Record<string, string>, message: string) => void;
}) {
  const [template, setTemplate] = useState<Template | null>(null);
  const [group, setGroup] = useState<Template["group"]>("Allgemein");
  const chosen = template;
  const [provider, setChoice] = useState<ProviderId>(p.ai.provider);
  const [key, setKey] = useState(p.ai.keys[provider] ?? "");
  const [model, setModel] = useState(p.ai.models[provider] ?? "");
  const current = PROVIDERS[provider];
  /** Counts look-ups, so a late answer for another key or provider is dropped. */
  const lookup = useRef(0);
  const choose = (id: ProviderId) => {
    lookup.current++;
    setLoading(false);
    setChoice(id);
    setKey(p.ai.keys[id] ?? "");
    setModel(p.ai.models[id] ?? "");
    setModels([]);
    setConsent(Boolean(p.ai.keys[id]));
    setError("");
  };
  const [models, setModels] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [verified, setVerified] = useState<Record<string, string>>({});
  const [format, setFormat] = useState("IEEE");
  const [consent, setConsent] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  useEffect(() => {
    lookup.current++;
    setLoading(false);
    if (p.dialog === "settings") {
      setChoice(p.ai.provider);
      setKey(p.ai.keys[p.ai.provider] ?? "");
      setModel(p.ai.models[p.ai.provider] ?? "");
      setModels([]);
      setConsent(Boolean(p.ai.keys[p.ai.provider]));
      setError("");
      setConfirmReset(false);
    }
  }, [p.dialog, p.ai]);
  const loadModels = async (apiKey = key.trim()) => {
    const run = ++lookup.current;
    setLoading(true);
    setError("");
    try {
      const available = await fetchModels(provider, apiKey);
      if (run !== lookup.current) return;
      setModels(available);
      if (!model) setModel(firstModel(provider, available));
      if (!available.length)
        setError("Keine unterstützten Modelle gefunden. Eigene Modell-ID eingeben.");
    } catch (e) {
      if (run === lookup.current) setError(readableError(e, "Verbindung fehlgeschlagen."));
    } finally {
      if (run === lookup.current) setLoading(false);
    }
  };
  const citations = scanCitations(p.files);
  const missing = citations.filter((c) => c.missing);
  const titles: Record<string, string> = {
    settings: "KI & Datenschutz",
    share: "Dein Paper. Dein Projekt.",
    export: "Projekt exportieren",
    newfile: "Neue Datei",
    firewall: "Zitations-Firewall",
    conference: "Konferenz-Konverter",
    layout: "Layout prüfen",
    templates: "Vorlagen",
  };
  const descriptions: Record<string, string> = {
    settings:
      "Trag den API-Schlüssel deines KI-Anbieters ein. Er bleibt in diesem Browser, und du behältst die Kontrolle über den Kontext.",
    share: "Für die Abgabe, für arXiv, für Word oder als vollständige Sicherung.",
    export: "Für die Abgabe, für arXiv, für Word oder als vollständige Sicherung.",
    newfile: "Füge deinem wissenschaftlichen Projekt eine Quelldatei hinzu.",
    firewall: "Prüft Zitate im Text und jeden Eintrag der Literaturdatei.",
    conference:
      "Lass eine neue Präambel vorschlagen und prüfe die Änderungen, bevor du sie übernimmst.",
    templates:
      "Eine Vorlage öffnet sich als neues Projekt. Hochschulvorlagen folgen veröffentlichten Vorgaben, sind aber nicht offiziell. Bitte mit deiner Betreuung abgleichen.",
    layout:
      "Statische Prüfung des Quelltexts und der Browser-Vorschau. Keine vollständige TeX-Diagnose.",
  };
  return (
    <Dialog
      open={Boolean(p.dialog)}
      onOpenChange={(open) => {
        if (!open) p.onClose();
      }}
    >
      <DialogContent
        className="studio-dialog"
        onInteractOutside={(e) => {
          // "Rückgängig" in a notification must not close the dialog it belongs to.
          if (e.target instanceof Element && e.target.closest("[data-sonner-toaster]")) e.preventDefault();
        }}
      >
        <DialogHeader>
          <div className="dialog-symbol">
            {p.dialog === "settings" ? (
              <KeyRound size={22} />
            ) : p.dialog === "firewall" ? (
              <ShieldCheck size={22} />
            ) : p.dialog === "conference" ? (
              <BookOpen size={22} />
            ) : p.dialog === "newfile" ? (
              <FilePlus2 size={22} />
            ) : (
              <Download size={22} />
            )}
          </div>
          <DialogTitle>{titles[p.dialog ?? ""] ?? "LaTeX AI Studio"}</DialogTitle>
          <DialogDescription>{descriptions[p.dialog ?? ""] ?? ""}</DialogDescription>
        </DialogHeader>
        {p.dialog === "settings" && (
          <>
            <div className="auth-tabs provider-tabs" role="tablist" aria-label="KI-Anbieter">
              {PROVIDER_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={provider === id}
                  className={provider === id ? "active" : ""}
                  onClick={() => choose(id)}
                >
                  {PROVIDERS[id].label}
                  {p.ai.keys[id] && <span className="online-dot" />}
                </button>
              ))}
            </div>
            <p className="field-hint">
              {current.note} {current.access} Die Modelle sind schnellste zuerst sortiert.{" "}
              {provider !== FREE_START && (
                <a href={current.keyUrl} target="_blank" rel="noreferrer">
                  Eigenen Schlüssel bei {current.label} erstellen
                  <ExternalLink size={11} />
                </a>
              )}
            </p>
            {provider === FREE_START ? (
              <FreeAiGuide open={!Object.values(p.ai.keys).some(Boolean)} />
            ) : (
              <button className="text-button" onClick={() => choose(FREE_START)}>
                Noch kein Zugang? Kostenlos starten mit {PROVIDERS[FREE_START].label}
              </button>
            )}
            <label className="form-label">
              {current.label} API-Schlüssel
              <input
                className="field"
                type="password"
                autoComplete="off"
                aria-label={`${current.label} API-Schlüssel`}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData("text").trim();
                  if (!pasted) return;
                  e.preventDefault();
                  setKey(pasted);
                  void loadModels(pasted);
                }}
                placeholder="Eigenen API-Schlüssel eingeben"
              />
            </label>
            <div className="model-label">
              <span className="form-label">Modell</span>
              <button
                className="text-button"
                disabled={!key || loading}
                onClick={() => void loadModels()}
              >
                {loading ? (
                  <LoaderCircle className="animate-spin" size={12} />
                ) : (
                  <Search size={12} />
                )}
                Modelle laden
              </button>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="model-select">
                  {model || "Verfügbare Modelle abrufen"}
                  <ChevronDown size={14} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="max-h-64 w-80">
                {models.length ? (
                  models.map((m) => (
                    <DropdownMenuItem key={m} onSelect={() => setModel(m)}>
                      {m}
                    </DropdownMenuItem>
                  ))
                ) : (
                  <DropdownMenuItem disabled>Zuerst Modelle laden</DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            <label className="form-label">
              Eigene Modell-ID (optional)
              <input
                className="field"
                aria-label="Eigene Modell-ID"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={`Modell-ID aus deinem ${current.label}-Konto`}
              />
            </label>
            <div className="privacy-note">
              <ShieldCheck size={17} />
              <div>
                <strong>Eigener Schlüssel · nur in diesem Browser</strong>
                <p>
                  Der Schlüssel wird nur lokal in diesem Browser gespeichert und nie in die Cloud
                  übertragen – auch nicht, wenn du angemeldet bist. „Verbindung entfernen“ löscht
                  ihn. Beim Senden gehen deine Nachricht, markierter Text, angehängte Bilder und der
                  Kontext an {current.company}. Im automatischen Kontext sind das passende
                  Abschnitte aus allen .tex-Dateien, die Gliederung und die Literaturliste; unter
                  dem Chat steht, was mitgeht, und du kannst dort auf eigene Auswahl umstellen.
                </p>
                <p>
                  Eine Verarbeitung in der EU wird nicht zugesichert.{" "}
                  <Link to="/datenschutz">Was mit deinen Daten passiert, je Anbieter</Link>
                </p>
              </div>
            </div>
            <label className="consent-label">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              Ich möchte den automatisch oder von mir gewählten Kontext bei KI-Anfragen an {current.company} senden.
            </label>
            {error && <p className="error-text">{error}</p>}
            <div className="dialog-actions">
              <button
                className="secondary-button"
                onClick={() => {
                  const keys = { ...p.ai.keys };
                  const models = { ...p.ai.models };
                  delete keys[provider];
                  delete models[provider];
                  const left = PROVIDER_IDS.find((id) => keys[id]);
                  p.onConfig({ provider: left ?? provider, keys, models });
                  p.onClose();
                }}
              >
                Verbindung entfernen
              </button>
              <button
                className="primary-button"
                disabled={!key.trim() || !model.trim() || !consent}
                onClick={() => {
                  p.onConfig({
                    provider,
                    keys: { ...p.ai.keys, [provider]: key.trim() },
                    models: { ...p.ai.models, [provider]: model.trim() },
                  });
                  p.onClose();
                }}
              >
                <Check size={14} />
                Verbindung nutzen
              </button>
            </div>
            <div className="reset-section">
              <div>
                <strong>Geöffnetes Projekt zurücksetzen</strong>
                <p>
                  Löscht den lokalen Stand in diesem Browser und stellt das Beispielprojekt wieder
                  her. Projekte in deiner Cloud bleiben erhalten.
                </p>
              </div>
              {confirmReset ? (
                <div className="dialog-actions">
                  <button className="secondary-button" onClick={() => setConfirmReset(false)}>
                    Abbrechen
                  </button>
                  <button className="danger-button" onClick={p.onReset}>
                    <RotateCcw size={14} />
                    Ja, alles zurücksetzen
                  </button>
                </div>
              ) : (
                <button
                  className="secondary-button full-width"
                  onClick={() => setConfirmReset(true)}
                >
                  <RotateCcw size={14} />
                  Projekt zurücksetzen
                </button>
              )}
            </div>
          </>
        )}
        {(p.dialog === "share" || p.dialog === "export") && (
          <>
            <ExportPanel files={p.files} onExport={p.onExport} />
            <div className="privacy-note">
              <Info size={16} />
              <div>
                <strong>Dein Projekt gehört dir</strong>
                <p>
                  Ohne Anmeldung liegt dein Paper nur lokal in diesem Browser, mit Konto zusätzlich
                  in deiner Cloud. Der ZIP-Export sichert es unabhängig davon. Einladungen für
                  gemeinsame Cloud-Projekte verwaltest du über „Teilen“.
                </p>
              </div>
            </div>
            <button className="secondary-button full-width" onClick={() => window.print()}>
              Vorschau drucken / als PDF speichern
            </button>
          </>
        )}
        {p.dialog === "newfile" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) {
                p.onNewFile(name.trim());
                setName("");
              }
            }}
          >
            <label className="form-label">
              Dateiname
              <input
                className="field"
                autoFocus
                aria-label="Neuer Dateiname"
                placeholder="kapitel/diskussion.tex"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <p className="field-hint">Unterstützt .tex und .bib. Ordner mit / anlegen.</p>
            <button className="primary-button full-width" disabled={!name.trim()}>
              <FilePlus2 size={14} />
              Datei erstellen
            </button>
          </form>
        )}
        {p.dialog === "firewall" && (
          <>
            <div className="firewall-summary">
              <span className="verified-tag">
                <Check size={12} />
                {citations.length - missing.length} in .bib
              </span>
              <span className={missing.length ? "warning-tag" : "verified-tag"}>
                <ShieldAlert size={12} />
                {missing.length} fehlend
              </span>
            </div>
            <div className="citation-list">
              {citations.map((c, i) => (
                <div className="citation-row" key={`${c.key}-${i}`}>
                  <div className="citation-key">
                    {c.missing ? (
                      <ShieldAlert size={16} className="removed" />
                    ) : (
                      <ShieldCheck size={16} className="added" />
                    )}
                    <strong>{c.key}</strong>
                  </div>
                  <span className="citation-location">{c.file}</span>
                  {c.missing ? (
                    <>
                      <span className="missing-label">Halluzination / Fehlt in .bib</span>
                      <button className="secondary-button" onClick={() => p.onLiterature(c.key)}>
                        <Search size={12} />
                        Crossref suchen
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="bib-label">
                        In .bib vorhanden · {verified[c.key] ?? "DOI nicht live geprüft"}
                      </span>
                      {c.doi && (
                        <button
                          className="text-button"
                          disabled={verified[c.key] === "Prüfung läuft …"}
                          onClick={() => {
                            setVerified((prev) => ({ ...prev, [c.key]: "Prüfung läuft …" }));
                            void verifyDoi(c.doi)
                              .then((ok) =>
                                setVerified((prev) => ({
                                  ...prev,
                                  [c.key]: ok ? "DOI verifiziert" : "DOI nicht gefunden",
                                })),
                              )
                              .catch(() =>
                                setVerified((prev) => ({
                                  ...prev,
                                  [c.key]: "Crossref nicht erreichbar",
                                })),
                              );
                          }}
                        >
                          <ExternalLink size={12} />
                          DOI live prüfen
                        </button>
                      )}
                    </>
                  )}
                </div>
              ))}
              {!citations.length && <p>Keine Zitationen im Projekt gefunden.</p>}
            </div>
            <BibliographyCheck files={p.files} onFiles={p.onFiles} />
          </>
        )}
        {p.dialog === "templates" && (
          <>
            <div className="auth-tabs template-tabs" role="tablist" aria-label="Art der Vorlage">
              {TEMPLATE_GROUPS.map((name) => (
                <button
                  key={name}
                  type="button"
                  role="tab"
                  aria-selected={group === name}
                  className={group === name ? "active" : ""}
                  onClick={() => {
                    setGroup(name);
                    setTemplate(null);
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
            <div className="citation-list">
              {TEMPLATES.filter((template) => template.group === group).map((template) => (
                <button
                  key={template.id}
                  className={template.id === chosen?.id ? "template-card active" : "template-card"}
                  aria-pressed={template.id === chosen?.id}
                  onClick={() => setTemplate(template)}
                >
                  <strong>{template.name}</strong>
                  <span>{template.description}</span>
                </button>
              ))}
            </div>
            {chosen?.source && (
              <p className="field-hint">
                Grundlage:{" "}
                <a href={chosen.source.url} target="_blank" rel="noreferrer">
                  {chosen.source.label}
                  <ExternalLink size={11} />
                </a>
              </p>
            )}
            <button
              className="primary-button full-width"
              disabled={!chosen}
              onClick={() => chosen && p.onTemplate(chosen)}
            >
              <FilePlus2 size={14} />
              {chosen ? `${chosen.name} als neues Projekt öffnen` : "Vorlage auswählen"}
            </button>
            <p className="field-hint">
              Die Vorlage ersetzt, was gerade geöffnet ist. Ein Cloud-Projekt bleibt in deiner Cloud
              erhalten; ein nur lokal gespeichertes Projekt bitte vorher als ZIP exportieren.
            </p>
          </>
        )}
        {p.dialog === "conference" && (
          <>
            <div className="conference-grid">
              {["IEEE", "NeurIPS", "Springer LNCS", "APA"].map((f) => (
                <button
                  key={f}
                  className={format === f ? "conference-option active" : "conference-option"}
                  onClick={() => setFormat(f)}
                >
                  <BookOpen size={20} />
                  <strong>{f}</strong>
                  <span>
                    {f === "IEEE"
                      ? "Technik & Informatik"
                      : f === "NeurIPS"
                        ? "Maschinelles Lernen"
                        : f === "APA"
                          ? "Psychologie & Sozialforschung"
                          : "Informatik"}
                  </span>
                </button>
              ))}
            </div>
            <p className="field-hint">
              Die KI erstellt einen überprüfbaren Vorschlag. Benötigte Klassen und Pakete müssen in
              deiner TeX-Umgebung verfügbar sein.
            </p>
            <button className="primary-button full-width" onClick={() => p.onConference(format)}>
              Änderung vorschlagen
            </button>
          </>
        )}
        {p.dialog === "layout" && (
          <>
            <div className="layout-results">
              {p.document.warnings.length ? (
                p.document.warnings.map((warning, i) => (
                  <div key={i}>
                    <ShieldAlert size={16} />
                    {warning}
                  </div>
                ))
              ) : (
                <div className="layout-pass">
                  <Check size={18} />
                  <span>Keine statischen Layout-Probleme gefunden.</span>
                </div>
              )}
            </div>
            <div className="privacy-note">
              <Info size={16} />
              <p>
                Die Browser-Vorschau unterstützt Titel, Abschnitte, einfache Formeln und Zitate.
                Tabellen, TikZ, Bilder, komplexe Pakete und echte Seitenumbrüche benötigen einen
                vollständigen TeX-Compiler.
              </p>
            </div>
            {p.document.warnings.length > 0 && (
              <button className="primary-button" onClick={() => p.onRepair(p.document.warnings)}>
                Mit KI prüfen
              </button>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
