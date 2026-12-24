import { useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { locale, t } from "@/lib/i18n";
import { countProject } from "@/services/word-count";

/** Words, headings, formulas and figures of the whole document, file by file. */
export function WordCountDialog(p: {
  open: boolean;
  onClose: () => void;
  files: Record<string, string>;
}) {
  const result = useMemo(() => (p.open ? countProject(p.files) : null), [p.open, p.files]);
  if (!result) return null;
  const { total, files } = result;
  const number = (value: number) => value.toLocaleString(locale());
  const all = (count: typeof total) => count.text + count.headings + count.outside;
  return (
    <Dialog open onOpenChange={(open) => !open && p.onClose()}>
      <DialogContent className="studio-dialog">
        <DialogHeader>
          <DialogTitle>{t("{0} Wörter im Dokument", number(all(total)))}</DialogTitle>
          <DialogDescription>
            {t("Gezählt wird, was Leser sehen: ohne Befehle, Kommentare, Formeln und Literaturverzeichnis.")}
          </DialogDescription>
        </DialogHeader>
        <dl className="count-list">
          {(
            [
              [t("Fließtext"), total.text],
              [t("Überschriften"), total.headings],
              [t("Beschriftungen und Fußnoten"), total.outside],
              [t("Formeln im Text"), total.inlineMath],
              [t("Abgesetzte Formeln"), total.displayMath],
              [t("Abbildungen"), total.figures],
              [t("Tabellen"), total.tables],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{number(value)}</dd>
            </div>
          ))}
        </dl>
        {files.length > 1 && (
          <>
            <h4 className="count-heading">{t("Wörter je Datei")}</h4>
            <dl className="count-list files">
              {files.map(({ name, count }) => (
                <div key={name}>
                  <dt title={name}>{name}</dt>
                  <dd>{number(all(count))}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
