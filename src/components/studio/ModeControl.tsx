import { Eye, LoaderCircle, PencilLine, Send, Trash2 } from "lucide-react";
import type { ProjectRole } from "@/services/live-sync";
import type { LiveState } from "./useLive";

/** Says how this person works in the shared project: editing, suggesting changes or reading. */
export function ModeControl(p: {
  role: ProjectRole | null;
  state: LiveState;
  suggesting: boolean;
  count: number;
  busy: boolean;
  onMode: (suggest: boolean) => void;
  onHandIn: () => void;
  onDiscard: () => void;
}) {
  if (p.state === "connecting")
    return (
      <span className="mode-note" role="status">
        <LoaderCircle size={12} className="animate-spin" />
        Verbinden …
      </span>
    );
  if (p.role === "viewer")
    return (
      <span className="mode-note">
        <Eye size={12} />
        Nur lesen
      </span>
    );
  if (p.state !== "live") return null;
  return (
    <>
      {p.suggesting && p.count > 0 && (
        <>
          <button
            className="icon-button"
            aria-label="Eigene Änderungen verwerfen"
            title="Eigene Änderungen verwerfen"
            disabled={p.busy}
            onClick={p.onDiscard}
          >
            <Trash2 size={12} />
          </button>
          <button
            className="primary-button mode-hand-in"
            title="Deine Änderungen den anderen vorschlagen"
            disabled={p.busy}
            onClick={p.onHandIn}
          >
            {p.busy ? <LoaderCircle size={12} className="animate-spin" /> : <Send size={12} />}
            {p.count} einreichen
          </button>
        </>
      )}
      {p.role === "commenter" ? (
        <span className="mode-note">
          <PencilLine size={12} />
          Vorschlagen
        </span>
      ) : (
        <select
          className="mode-select"
          aria-label="Bearbeitungsmodus"
          title="Bearbeiten ändert den Text sofort. Vorschlagen sammelt deine Änderungen, über die dann entschieden wird."
          value={p.suggesting ? "suggest" : "edit"}
          disabled={p.busy}
          onChange={(e) => p.onMode(e.target.value === "suggest")}
        >
          <option value="edit">Bearbeiten</option>
          <option value="suggest">Vorschlagen</option>
        </select>
      )}
    </>
  );
}
