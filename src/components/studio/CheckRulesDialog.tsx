import { useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { t } from "@/lib/i18n";
import { CHECK_RULES, RULE_GROUPS, rulesOff, setRulesOff, type RuleGroup } from "@/services/check-rules";
import { findMainFile } from "@/services/migrate";

/** Which rules the check while typing follows in this project. */
export function CheckRulesDialog(p: {
  open: boolean;
  onClose: () => void;
  files: Record<string, string>;
  readOnly: boolean;
  onFiles: (change: (files: Record<string, string>) => Record<string, string>) => boolean;
}) {
  const main = p.files[findMainFile(p.files)] ?? "";
  const off = useMemo(() => rulesOff(main), [main]);
  if (!p.open) return null;
  // Harper has hundreds of rules; only those somebody switched off are worth a line.
  const single = [...off].filter((id) => id.startsWith("en-"));
  const save = (next: Set<string>) =>
    p.onFiles((files) => {
      const name = findMainFile(files);
      return { ...files, [name]: setRulesOff(files[name] ?? "", next) };
    });
  const toggle = (id: string, on: boolean) => {
    const next = new Set(off);
    if (on) next.delete(id);
    else next.add(id);
    save(next);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && p.onClose()}>
      <DialogContent className="studio-dialog">
        <DialogHeader>
          <DialogTitle>{t("Prüfregeln")}</DialogTitle>
          <DialogDescription>
            {t("Die Auswahl steht als Kommentar oben in der Hauptdatei und gilt für alle im Projekt.")}
          </DialogDescription>
        </DialogHeader>
        <div className="rule-groups">
          {(Object.keys(RULE_GROUPS) as RuleGroup[]).map((group) => (
            <fieldset key={group} disabled={p.readOnly}>
              <legend>{t(RULE_GROUPS[group])}</legend>
              {CHECK_RULES.filter((rule) => rule.group === group).map((rule) => (
                <label key={rule.id} className="setting-check">
                  <input
                    type="checkbox"
                    checked={!off.has(rule.id)}
                    onChange={(event) => toggle(rule.id, event.target.checked)}
                  />
                  <span>{t(rule.label)}</span>
                  <code>{rule.id}</code>
                </label>
              ))}
            </fieldset>
          ))}
          {single.length > 0 && (
            <fieldset disabled={p.readOnly}>
              <legend>{t("Einzelne Regeln für Englisch")}</legend>
              {single.map((id) => (
                <label key={id} className="setting-check">
                  <input type="checkbox" checked={false} onChange={() => toggle(id, true)} />
                  <span>{id.slice(3).replace(/(?<=[a-z])(?=[A-Z])/g, " ")}</span>
                </label>
              ))}
            </fieldset>
          )}
        </div>
        <p className="rule-note">
          {t("Für eine einzelne Zeile genügt dahinter ein Kommentar wie {0}. Auch {1} aus ChkTeX wird verstanden.", "% check-off: dots", "% chktex 11")}
        </p>
        <p className="rule-note">
          {t("Alles wird in deinem Browser geprüft, dein Text wird dafür nicht verschickt. Für englische Texte lädt die Grammatikprüfung einmal etwa 8 MB.")}
        </p>
        {off.size > 0 && !p.readOnly && (
          <button className="secondary-button" onClick={() => save(new Set())}>
            {t("Alle Regeln einschalten")}
          </button>
        )}
      </DialogContent>
    </Dialog>
  );
}
