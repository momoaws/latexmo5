import { useMemo, useRef, useState } from "react";
import { Check, FileSearch, KeyRound, LoaderCircle, ShieldAlert, Sparkles, Square } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { t } from "@/lib/i18n";
import { readableError } from "@/lib/readable-error";
import {
  AREAS,
  checkParts,
  inspectDocument,
  readDocument,
  requestsFor,
  type CheckRun,
  type Finding,
} from "@/services/document-check";
import type { ProposedDiff } from "@/services/gemini";
import "./science.css";

type Files = Record<string, string>;

/**
 * Checks the whole document: rules at once, the visitor's AI on request. The panel stays mounted
 * while it is closed, so the list is still there after a jump into the text.
 */
export function DocumentCheck(p: {
  open: boolean;
  onOpen: (open: boolean) => void;
  files: Files;
  /** The visitor's own access; null without a key. */
  company: string | null;
  budget: number;
  readOnly: boolean;
  onAsk: (request: { system: string; prompt: string; signal: AbortSignal }) => Promise<string>;
  onSettings: () => void;
  onJump: (file: string, line: number) => void;
  onApply: (diff: ProposedDiff) => boolean;
}) {
  const [run, setRun] = useState<CheckRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stopped, setStopped] = useState(false);
  const [settled, setSettled] = useState<Set<string>>(new Set());
  const stop = useRef<AbortController | null>(null);
  const rules = useMemo(() => (p.open ? inspectDocument(p.files) : []), [p.open, p.files]);
  const parts = useMemo(
    () => (p.open ? checkParts(p.files, p.budget) : []),
    [p.open, p.files, p.budget],
  );
  const requests = requestsFor(parts);

  const start = async () => {
    const controller = new AbortController();
    stop.current = controller;
    setBusy(true);
    setError("");
    setStopped(false);
    setSettled(new Set());
    try {
      await readDocument({
        files: p.files,
        parts,
        signal: controller.signal,
        onProgress: setRun,
        ask: (system, prompt, signal) => p.onAsk({ system, prompt, signal }),
      });
    } catch (reason) {
      if (controller.signal.aborted) setStopped(true);
      else setError(readableError(reason, t("KI-Anfrage fehlgeschlagen.")));
    } finally {
      setBusy(false);
      stop.current = null;
    }
  };

  // A passage that is no longer there was corrected or rewritten.
  const current = (item: Finding) =>
    !item.original || (p.files[item.file] ?? "").includes(item.original);
  const list = [...rules, ...(run?.findings ?? []).filter(current)].filter(
    (item) => !settled.has(item.id),
  );
  const settle = (item: Finding) => setSettled((all) => new Set([...all, item.id]));
  const jump = (item: Finding) => {
    const source = p.files[item.file] ?? "";
    const at = item.original ? source.indexOf(item.original) : -1;
    p.onOpen(false);
    p.onJump(item.file, at < 0 ? item.line : source.slice(0, at).split("\n").length);
  };

  return (
    <Sheet open={p.open} onOpenChange={p.onOpen}>
      <SheetContent className="document-check flex w-full flex-col gap-3 sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{t("Dokument prüfen")}</SheetTitle>
          <SheetDescription>
            {t("Struktur, Begriffe, Verweise, Belege und Abbildungen, abschnittsweise.")}
          </SheetDescription>
        </SheetHeader>
        <div className="check-ai">
          {p.company === null ? (
            <>
              <p>
                {t(
                  "Die Prüfung unten läuft ohne KI. Mit deinem eigenen API-Schlüssel liest die KI zusätzlich jeden Abschnitt.",
                )}
              </p>
              <button className="secondary-button full-width" onClick={p.onSettings}>
                <KeyRound size={13} />
                {t("API-Schlüssel eintragen")}
              </button>
            </>
          ) : busy ? (
            <>
              <p role="status">
                <LoaderCircle size={13} className="animate-spin" />{" "}
                {t("Anfrage {0} von {1} …", Math.min((run?.done ?? 0) + 1, run?.total ?? 1), run?.total ?? 1)}
              </p>
              <button className="secondary-button full-width" onClick={() => stop.current?.abort()}>
                <Square size={12} />
                {t("Stopp")}
              </button>
            </>
          ) : (
            <>
              <p>
                {parts.length
                  ? t(
                      "Die KI liest den ganzen Text. Er geht dafür an {0} und braucht {1}.",
                      p.company,
                      requests === 1 ? t("1 Anfrage") : t("{0} Anfragen", requests),
                    )
                  : t("Für die KI ist noch zu wenig Text da.")}
              </p>
              <button
                className="primary-button full-width"
                disabled={!parts.length}
                onClick={() => void start()}
              >
                <Sparkles size={13} />
                {run ? t("Noch einmal mit KI prüfen") : t("Mit KI prüfen")}
              </button>
            </>
          )}
          {error && <p className="error-text">{error}</p>}
          {!busy && run && (stopped || error) && (
            <p className="field-hint">
              {t("Nach {0} von {1} Anfragen beendet. Was bis dahin auffiel, steht unten.", run.done, run.total)}
            </p>
          )}
          {!busy && run && run.failed.length > 0 && (
            <p className="field-hint">
              {t("Ohne brauchbare Antwort blieben: {0}.", run.failed.join(", "))}
            </p>
          )}
          {!busy && run && run.dropped > 0 && (
            <p className="field-hint">
              {t("{0} Hinweise der KI passten zu keiner Textstelle und sind weggelassen.", run.dropped)}
            </p>
          )}
        </div>
        <div className="check-list">
          {!list.length && (
            <p className="check-clean">
              <Check size={15} />
              {run && !busy && !stopped && !error
                ? t("Nichts Auffälliges gefunden.")
                : t("Die Regeln finden nichts Auffälliges.")}
            </p>
          )}
          {AREAS.map((area) => {
            const own = list.filter((item) => item.area === area.id);
            if (!own.length) return null;
            return (
              <section key={area.id} aria-label={t(area.label)}>
                <h4>
                  {t(area.label)} <span>{own.length}</span>
                </h4>
                {own.map((item, index) => (
                  <div className={`check-item ${item.level}`} key={`${item.id}-${index}`}>
                    <p>
                      {item.ai ? (
                        <Sparkles size={12} aria-label={t("Hinweis der KI")} />
                      ) : item.level === "fehler" ? (
                        <ShieldAlert size={12} aria-label={t("Fehler")} />
                      ) : (
                        <FileSearch size={12} aria-label={t("Hinweis")} />
                      )}
                      <span>{item.text}</span>
                    </p>
                    {item.original && (
                      <p className="change-text">
                        {item.replacement ? <del>{item.original}</del> : <q>{item.original}</q>}
                        {item.replacement && <ins>{item.replacement}</ins>}
                      </p>
                    )}
                    <div className="check-actions">
                      <button className="text-button" onClick={() => jump(item)}>
                        {t("{0}, Zeile {1}", item.file, item.line)}
                      </button>
                      <span className="status-spacer" />
                      {item.replacement && item.original && !p.readOnly && (
                        <button
                          className="text-button"
                          onClick={() => {
                            const done = p.onApply({
                              file: item.file,
                              title: t("Dokument prüfen"),
                              original: item.original ?? "",
                              replacement: item.replacement ?? "",
                              reason: item.text,
                            });
                            if (done) settle(item);
                          }}
                        >
                          <Check size={11} />
                          {t("Übernehmen")}
                        </button>
                      )}
                      <button className="text-button" onClick={() => settle(item)}>
                        {t("Ausblenden")}
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}
