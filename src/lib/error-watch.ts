import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { handleError, saveReportChoice } from "@/services/error-report";

/** One question at a time, however many errors follow each other. */
const TOAST = "error-report";

function ask(send: () => Promise<boolean>): void {
  toast(t("In der App ist ein Fehler aufgetreten. Dürfen wir ihn sehen?"), {
    id: TOAST,
    duration: 20_000,
    description: t(
      "Gesendet werden nur Art und Stelle im Programm, Seite, Browser und System. Kein Text aus deiner Arbeit, kein Name.",
    ),
    action: {
      label: t("Senden"),
      onClick: () =>
        void send().then((sent) =>
          sent
            ? toast.success(t("Danke, der Fehlerbericht ist angekommen."), { id: TOAST })
            : toast.error(t("Der Fehlerbericht konnte nicht gesendet werden."), { id: TOAST }),
        ),
    },
    cancel: { label: t("Nie fragen"), onClick: () => saveReportChoice("never") },
  });
}

/** Watches for errors nobody caught. Returns the way to stop. */
export function watchErrors(): () => void {
  const onError = (event: ErrorEvent) => void handleError(event.error, ask);
  const onRejection = (event: PromiseRejectionEvent) => void handleError(event.reason, ask);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}
