import { t } from "@/lib/i18n";
import { Link } from "@tanstack/react-router";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PDF_SERVICE } from "@/services/pdf";

/** Asks once before the project first goes to the outside LaTeX service. */
export function PdfConsentDialog(p: {
  open: boolean;
  onAgree: () => void;
  onPrint: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={p.open} onOpenChange={(open) => !open && p.onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Echtes PDF erstellen")}</DialogTitle>
          <DialogDescription>
            {t(
              "Für ein originalgetreues PDF wird dein Projekt mit echtem LaTeX übersetzt. Dazu gehen bei jedem Kompilieren des PDFs alle Projektdateien (Text, Literatur, Bilder) an den externen Dienst",
            )}{" "}
            <strong>{PDF_SERVICE.name}</strong>
            {t(
              ", der das PDF zurückschickt. {0}",
              PDF_SERVICE.location === "eu"
                ? t("Er verarbeitet die Daten in der EU.")
                : t(
                    "Der Dienst gehört nicht zu dieser App; wo er die Daten verarbeitet und wie lange er sie aufbewahrt, ist nicht geprüft.",
                  ),
            )}{" "}
            {PDF_SERVICE.location !== "eu" && (
              <strong>
                {t("Vertrauliche Arbeiten, etwa mit Sperrvermerk, bitte nicht damit übersetzen.")}
              </strong>
            )}{" "}
            {t("Chatverlauf, Konto und KI-Schlüssel werden nicht übertragen.")}{" "}
            <Link to="/datenschutz">{t("Wohin gehen meine Daten?")}</Link>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <button className="secondary-button" onClick={p.onPrint}>
            {t("Lieber Browser-Vorschau drucken")}
          </button>
          <button className="primary-button" onClick={p.onAgree}>
            {t("Einverstanden, PDF erstellen")}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
