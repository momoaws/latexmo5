import { t } from "@/lib/i18n";
import { Eye, LoaderCircle, PencilLine, Send, Trash2 } from "lucide-react";
import type { ProjectRole } from "@/services/live-sync";
import type { LiveState } from "./useLive";

export type EditMode = "edit" | "track" | "suggest";

/** Says how this person works in the shared project: editing, suggesting changes or reading. */
export function ModeControl(p: {
  role: ProjectRole | null;
  state: LiveState;
  suggesting: boolean;
  tracking: boolean;
  count: number;
  busy: boolean;
  onMode: (mode: EditMode) => void;
  onHandIn: () => void;
  onDiscard: () => void;
}) {
  if (p.state === "connecting")
    return (
      <span className="mode-note" role="status">
        <LoaderCircle size={12} className="animate-spin" />
        {t("Verbinden …")}
      </span>
    );
  if (p.role === "viewer")
    return (
      <span className="mode-note">
        <Eye size={12} />
        {t("Nur lesen")}
      </span>
    );
  if (p.state !== "live") return null;
  return (
    <>
      {p.suggesting && p.count > 0 && (
        <>
          <button
            className="icon-button"
            aria-label={t("Eigene Änderungen verwerfen")}
            title={t("Eigene Änderungen verwerfen")}
            disabled={p.busy}
            onClick={p.onDiscard}
          >
            <Trash2 size={12} />
          </button>
          <button
            className="primary-button mode-hand-in"
            title={t("Deine Änderungen den anderen vorschlagen")}
            disabled={p.busy}
            onClick={p.onHandIn}
          >
            {p.busy ? <LoaderCircle size={12} className="animate-spin" /> : <Send size={12} />}
            {t("{0} einreichen", p.count)}
          </button>
        </>
      )}
      {p.role === "commenter" ? (
        <span className="mode-note">
          <PencilLine size={12} />
          {t("Vorschlagen")}
        </span>
      ) : (
        <select
          className="mode-select"
          aria-label={t("Bearbeitungsmodus")}
          title={t(
            "Bearbeiten ändert den Text sofort. Beim Verfolgen sehen alle farbig im Text, was du geändert hast, und wer bearbeiten darf, kann es annehmen oder ablehnen. Vorschlagen sammelt deine Änderungen, bis du sie einreichst.",
          )}
          value={p.suggesting ? "suggest" : p.tracking ? "track" : "edit"}
          disabled={p.busy}
          onChange={(e) => p.onMode(e.target.value as EditMode)}
        >
          <option value="edit">{t("Bearbeiten")}</option>
          <option value="track">{t("Änderungen verfolgen")}</option>
          <option value="suggest">{t("Vorschlagen")}</option>
        </select>
      )}
    </>
  );
}
