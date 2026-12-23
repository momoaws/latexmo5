import { Check, CircleAlert, LoaderCircle, Square, Undo2 } from "lucide-react";
import { MAX_REPAIRS, type CheckProgress, type CheckStep } from "@/services/pdf-check";

/** What a check costs the visitor, said wherever one can be started. */
export const CHECK_COST = `Höchstens ${MAX_REPAIRS} KI-Anfragen über deinen eigenen Schlüssel.`;

const errors = (count: number) => (count ? `${count} Fehler` : "keine Fehler");

/** What happened in a check, one line per LaTeX run or discarded attempt. */
export function PdfCheckSteps({ steps }: { steps: CheckStep[] }) {
  if (!steps.length) return null;
  return (
    <ol className="pdf-check" aria-label="Ablauf der PDF-Prüfung">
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
              ? `PDF erstellt und geprüft: ${errors(step.errors)}`
              : step.kind === "repair"
                ? `Korrigiert und neu geprüft: ${step.errors ? `noch ${errors(step.errors)}` : errors(0)}`
                : `Versuch verworfen: ${step.reason}`}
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
          ? "LaTeX setzt das PDF …"
          : `KI korrigiert (Anfrage ${check.request} von höchstens ${MAX_REPAIRS}) …`}
        <span className="status-spacer" />
        <button onClick={onStop}>
          <Square size={9} />
          Stoppen
        </button>
      </p>
    </div>
  );
}
