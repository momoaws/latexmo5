import { t } from "@/lib/i18n";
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
import { FreeAiGuide, StudioAi } from "./FreeAiGuide";
import type { FreeAiState } from "@/services/free-ai";
import { ExportPanel, type ExportFormat } from "./ExportPanel";
import { TEMPLATES, TEMPLATE_GROUPS, type Template } from "@/services/templates";
import type { CompiledDocument } from "@/services/compiler";
export function StudioDialogs(p: {
  dialog: string | null;
  onClose: () => void;
  files: Record<string, string>;
  document: CompiledDocument;
  ai: AiConfig;
  free: FreeAiState;
  onSignIn: () => void;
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
        setError(t("Keine unterstützten Modelle gefunden. Eigene Modell-ID eingeben."));
    } catch (e) {
      if (run === lookup.current) setError(readableError(e, t("Verbindung fehlgeschlagen.")));
    } finally {
      if (run === lookup.current) setLoading(false);
    }
  };
  const citations = scanCitations(p.files);
  const missing = citations.filter((c) => c.missing);
  const titles: Record<string, string> = {
    settings: t("KI & Datenschutz"),
    share: t("Dein Paper. Dein Projekt."),
    export: t("Projekt exportieren"),
    newfile: t("Neue Datei"),
    firewall: t("Zitations-Firewall"),
    conference: t("Konferenz-Konverter"),
    layout: t("Layout prüfen"),
    templates: t("Vorlagen"),
  };
  const descriptions: Record<string, string> = {
    settings:
      t("Trag den API-Schlüssel deines KI-Anbieters ein. Er bleibt in diesem Browser, und du behältst die Kontrolle über den Kontext."),
    share: t("Als PDF, für die Abgabe, für arXiv, für Word oder als vollständige Sicherung."),
    export: t("Als PDF, für die Abgabe, für arXiv, für Word oder als vollständige Sicherung."),
    newfile: t("Füge deinem wissenschaftlichen Projekt eine Quelldatei hinzu."),
    firewall: t("Prüft Zitate im Text und jeden Eintrag der Literaturdatei."),
    conference:
      t("Lass eine neue Präambel vorschlagen und prüfe die Änderungen, bevor du sie übernimmst."),
    templates:
      t("Eine Vorlage öffnet sich als neues Projekt. Hochschulvorlagen folgen veröffentlichten Vorgaben, sind aber nicht offiziell. Bitte mit deiner Betreuung abgleichen."),
    layout:
      t("Statische Prüfung des Quelltexts und der Browser-Vorschau. Keine vollständige TeX-Diagnose."),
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
            <StudioAi
              free={p.free}
              ownKey={Boolean(p.ai.keys[p.ai.provider] && p.ai.models[p.ai.provider])}
              onSignIn={p.onSignIn}
              onStart={p.onClose}
            />
            <div className="auth-tabs provider-tabs" role="tablist" aria-label={t("KI-Anbieter")}>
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
            <p className="field-hint">{t("{0} {1} Die Modelle sind schnellste zuerst sortiert.", t(current.note), t(current.access ?? ""))}{" "}{provider !== FREE_START && (
                <a href={current.keyUrl} target="_blank" rel="noreferrer">{t("Eigenen Schlüssel bei {0} erstellen", current.label)}<ExternalLink size={11} />
                </a>
              )}
            </p>
            {provider === FREE_START ? (
              <FreeAiGuide open={!p.free.on && !Object.values(p.ai.keys).some(Boolean)} />
            ) : (
              <button className="text-button" onClick={() => choose(FREE_START)}>{t("Noch kein Zugang? Kostenlos starten mit {0}", PROVIDERS[FREE_START].label)}</button>
            )}
            <label className="form-label">{t("{0} API-Schlüssel", current.label)}<input
                className="field"
                type="password"
                autoComplete="off"
                aria-label={t("{0} API-Schlüssel", current.label)}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData("text").trim();
                  if (!pasted) return;
                  e.preventDefault();
                  setKey(pasted);
                  void loadModels(pasted);
                }}
                placeholder={t("Eigenen API-Schlüssel eingeben")}
              />
            </label>
            <div className="model-label">
              <span className="form-label">{t("Modell")}</span>
              <button
                className="text-button"
                disabled={!key || loading}
                onClick={() => void loadModels()}
              >
                {loading ? (
                  <LoaderCircle className="animate-spin" size={12} />
                ) : (
                  <Search size={12} />
                )}{t("Modelle laden")}</button>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="model-select">
                  {model || t("Verfügbare Modelle abrufen")}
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
                  <DropdownMenuItem disabled>{t("Zuerst Modelle laden")}</DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            <label className="form-label">{t("Eigene Modell-ID (optional)")}<input
                className="field"
                aria-label={t("Eigene Modell-ID")}
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={t("Modell-ID aus deinem {0}-Konto", current.label)}
              />
            </label>
            <div className="privacy-note">
              <ShieldCheck size={17} />
              <div>
                <strong>{t("Eigener Schlüssel · nur in diesem Browser")}</strong>
                <p>{t("Der Schlüssel wird nur lokal in diesem Browser gespeichert und nie in die Cloud übertragen – auch nicht, wenn du angemeldet bist. „Verbindung entfernen“ löscht ihn. Beim Senden gehen deine Nachricht, markierter Text, angehängte Bilder und der Kontext an {0}. Im automatischen Kontext sind das passende Abschnitte aus allen .tex-Dateien, die Gliederung und die Literaturliste; unter dem Chat steht, was mitgeht, und du kannst dort auf eigene Auswahl umstellen.", current.company)}</p>
                <p>{t("Eine Verarbeitung in der EU wird nicht zugesichert.")}{" "}<Link to="/datenschutz">{t("Was mit deinen Daten passiert, je Anbieter")}</Link>
                </p>
              </div>
            </div>
            <label className="consent-label">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />{t("Ich möchte den automatisch oder von mir gewählten Kontext bei KI-Anfragen an {0} senden.", current.company)}</label>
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
              >{t("Verbindung entfernen")}</button>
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
                <Check size={14} />{t("Verbindung nutzen")}</button>
            </div>
            <div className="reset-section">
              <div>
                <strong>{t("Geöffnetes Projekt zurücksetzen")}</strong>
                <p>{t("Löscht den lokalen Stand in diesem Browser und stellt das Beispielprojekt wieder her. Projekte in deiner Cloud bleiben erhalten.")}</p>
              </div>
              {confirmReset ? (
                <div className="dialog-actions">
                  <button className="secondary-button" onClick={() => setConfirmReset(false)}>{t("Abbrechen")}</button>
                  <button className="danger-button" onClick={p.onReset}>
                    <RotateCcw size={14} />{t("Ja, alles zurücksetzen")}</button>
                </div>
              ) : (
                <button
                  className="secondary-button full-width"
                  onClick={() => setConfirmReset(true)}
                >
                  <RotateCcw size={14} />{t("Projekt zurücksetzen")}</button>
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
                <strong>{t("Dein Projekt gehört dir")}</strong>
                <p>{t("Ohne Anmeldung liegt dein Paper nur lokal in diesem Browser, mit Konto zusätzlich in deiner Cloud. Der ZIP-Export sichert es unabhängig davon. Einladungen für gemeinsame Cloud-Projekte verwaltest du über „Teilen“.")}</p>
              </div>
            </div>
            <button className="secondary-button full-width" onClick={() => window.print()}>{t("Vorschau drucken / als PDF speichern")}</button>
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
            <label className="form-label">{t("Dateiname")}<input
                className="field"
                autoFocus
                aria-label={t("Neuer Dateiname")}
                placeholder={t("kapitel/diskussion.tex")}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <p className="field-hint">{t("Zum Beispiel .tex, .bib, .sty, .cls oder .csv; ohne Endung wird es eine .tex-Datei. Ordner mit / anlegen.")}</p>
            <button className="primary-button full-width" disabled={!name.trim()}>
              <FilePlus2 size={14} />{t("Datei erstellen")}</button>
          </form>
        )}
        {p.dialog === "firewall" && (
          <>
            <div className="firewall-summary">
              <span className="verified-tag">
                <Check size={12} />{t("{0} in .bib", citations.length - missing.length)}</span>
              <span className={missing.length ? "warning-tag" : "verified-tag"}>
                <ShieldAlert size={12} />{t("{0} fehlend", missing.length)}</span>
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
                      <span className="missing-label">{t("Halluzination / Fehlt in .bib")}</span>
                      <button className="secondary-button" onClick={() => p.onLiterature(c.key)}>
                        <Search size={12} />{t("Crossref suchen")}</button>
                    </>
                  ) : (
                    <>
                      <span className="bib-label">{t("In .bib vorhanden · {0}", t(verified[c.key] ?? "") || t("DOI nicht live geprüft"))}</span>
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
                                  [c.key]: ok ? t("DOI verifiziert") : t("DOI nicht gefunden"),
                                })),
                              )
                              .catch(() =>
                                setVerified((prev) => ({
                                  ...prev,
                                  [c.key]: t("Crossref nicht erreichbar"),
                                })),
                              );
                          }}
                        >
                          <ExternalLink size={12} />{t("DOI live prüfen")}</button>
                      )}
                    </>
                  )}
                </div>
              ))}
              {!citations.length && <p>{t("Keine Zitationen im Projekt gefunden.")}</p>}
            </div>
            <BibliographyCheck files={p.files} onFiles={p.onFiles} />
          </>
        )}
        {p.dialog === "templates" && (
          <>
            <div className="auth-tabs template-tabs" role="tablist" aria-label={t("Art der Vorlage")}>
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
                  {t(name)}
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
                  <strong>{t(template.name)}</strong>
                  <span>{t(template.description)}</span>
                </button>
              ))}
            </div>
            {chosen?.source && (
              <p className="field-hint">{t("Grundlage:")}{" "}<a href={chosen.source.url} target="_blank" rel="noreferrer">
                  {t(chosen.source.label)}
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
              {chosen ? t("{0} als neues Projekt öffnen", t(chosen.name)) : t("Vorlage auswählen")}
            </button>
            <p className="field-hint">{t("Die Vorlage ersetzt, was gerade geöffnet ist. Ein Cloud-Projekt bleibt in deiner Cloud erhalten; ein nur lokal gespeichertes Projekt bitte vorher als ZIP exportieren.")}</p>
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
                      ? t("Technik & Informatik")
                      : f === "NeurIPS"
                        ? t("Maschinelles Lernen")
                        : f === "APA"
                          ? t("Psychologie & Sozialforschung")
                          : t("Informatik")}
                  </span>
                </button>
              ))}
            </div>
            <p className="field-hint">{t("Die KI erstellt einen überprüfbaren Vorschlag. Benötigte Klassen und Pakete müssen in deiner TeX-Umgebung verfügbar sein.")}</p>
            <button className="primary-button full-width" onClick={() => p.onConference(format)}>{t("Änderung vorschlagen")}</button>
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
                  <span>{t("Keine statischen Layout-Probleme gefunden.")}</span>
                </div>
              )}
            </div>
            <div className="privacy-note">
              <Info size={16} />
              <p>{t("Die Browser-Vorschau unterstützt Titel, Abschnitte, einfache Formeln und Zitate. Tabellen, TikZ, Bilder, komplexe Pakete und echte Seitenumbrüche benötigen einen vollständigen TeX-Compiler.")}</p>
            </div>
            {p.document.warnings.length > 0 && (
              <button className="primary-button" onClick={() => p.onRepair(p.document.warnings)}>{t("Mit KI prüfen")}</button>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
