import { t } from "@/lib/i18n";
import { Check, CircleAlert, LoaderCircle, Square, Undo2 } from "lucide-react";
import { MAX_REPAIRS, type CheckProgress, type CheckStep } from "@/services/pdf-check";

/** What a check costs the visitor, said wherever one can be started. */
export const checkCost = () =>
  t("Höchstens {0} KI-Anfragen über deinen eigenen Schlüssel.", MAX_REPAIRS);

const errors = (count: number) =>
  count ? (count === 1 ? t("1 Fehler") : t("{0} Fehler", count)) : t("keine Fehler");

/** What happened in a check, one line per LaTeX run or discarded attempt. */
export function PdfCheckSteps({ steps }: { steps: CheckStep[] }) {
  if (!steps.length) return null;
  return (
    <ol className="pdf-check" aria-label={t("Ablauf der PDF-Prüfung")}>
      {steps.map((step, index) => (
        <li key={index} className={step.kind === "discarded" ? "discarded" : ""}>
          {step.kind === "discarded" ? (
            <Undo2 size={11} />
          ) : step.errors ? (
            <CircleAlert size={11} />
          ) : (
            <Check size={11} />
          )}
          <span>
            {step.kind === "run"
              ? t("PDF erstellt und geprüft: {0}", errors(step.errors))
              : step.kind === "repair"
                ? t(
                    "Korrigiert und neu geprüft: {0}",
                    step.errors ? t("noch {0}", errors(step.errors)) : errors(0),
                  )
                : t("Versuch verworfen: {0}", step.reason)}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function PdfCheckProgress({ check, onStop }: { check: CheckProgress; onStop: () => void }) {
  return (
    <div className="pdf-check-live" role="status">
      <PdfCheckSteps steps={check.steps} />
      <p>
        <LoaderCircle className="animate-spin" size={12} />
        {check.phase === "latex"
          ? t("LaTeX setzt das PDF …")
          : t("KI korrigiert (Anfrage {0} von höchstens {1}) …", check.request, MAX_REPAIRS)}
        <span className="status-spacer" />
        <button onClick={onStop}>
          <Square size={9} />
          {t("Stoppen")}
        </button>
      </p>
    </div>
  );
}
