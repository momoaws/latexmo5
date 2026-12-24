import { t } from "@/lib/i18n";
import { ExternalLink } from "lucide-react";
import { FREE_START, PROVIDERS } from "@/services/ai";
import { FREE_AI, type FreeAiState } from "@/services/free-ai";

/** Leads someone without an API key to a free one of their own. */
export function FreeAiGuide({ open }: { open: boolean }) {
  const provider = PROVIDERS[FREE_START];
  return (
    <details className="free-guide" open={open}>
      <summary>{t("Kostenlos starten mit {0}, in drei Schritten", provider.label)}</summary>
      <ol>
        <li>
          <a href={provider.keyUrl} target="_blank" rel="noreferrer">
            {t("Schlüsselseite von {0} öffnen", provider.label)}
            <ExternalLink size={11} aria-hidden="true" />
          </a>{" "}
          {t("und mit Google, GitHub oder E-Mail anmelden. Zahlungsdaten brauchst du dafür nicht.")}
        </li>
        <li>
          {t(
            "Auf „Create API Key“ klicken, einen Namen vergeben und den Schlüssel kopieren. Er beginnt mit",
          )}{" "}
          <code>gsk_</code> {t("und wird nur einmal angezeigt.")}
        </li>
        <li>{t("Hier unten einfügen. Ein passendes Modell wählt die App dann selbst aus.")}</li>
      </ol>
      <p>
        <strong>{t("Gut zu wissen:")}</strong>{" "}
        {t(
          "Kostenlos sind zurzeit 100 Anfragen am Tag möglich, bei langen Texten etwa eine pro Minute. Danach musst du warten; es entstehen keine Kosten, solange du bei {0} keinen bezahlten Tarif buchst. {1} trainiert laut Vertrag nicht mit deinen Texten, verarbeitet sie aber in den USA. Das Angebot gilt ab 18 Jahren und richtet sich laut Vertrag nicht an Verbraucher. Unterliegt deine Arbeit einem Sperrvermerk, kläre die Nutzung vorher mit deiner Betreuung.",
          provider.label,
          provider.label,
        )}
      </p>
    </details>
  );
}

/** Switches the app's own free AI on and off; shown only while the owner offers it. */
export function StudioAi({
  free,
  ownKey,
  onSignIn,
  onStart,
}: {
  free: FreeAiState;
  ownKey: boolean;
  onSignIn: () => void;
  onStart: () => void;
}) {
  if (!free.on) return null;
  return (
    <section className="free-guide studio-ai" aria-label={t("Kostenlose KI ohne Schlüssel")}>
      <strong>{t("Kostenlose KI ohne Schlüssel")}</strong>
      <p>
        {t(
          "{0} Anfragen am Tag, solange das gemeinsame Tageskontingent aller Nutzer reicht. Deine Frage, markierter Text und der Kontext aus deinem Projekt gehen über unseren Server an {1} in den USA. {1} trainiert laut Vertrag nicht damit. Bilder liest sie nicht.",
          free.limit,
          FREE_AI.company,
        )}
      </p>
      {free.active ? (
        <>
          <p role="status">
            {ownKey
              ? t("Eingeschaltet. Zurzeit antwortet dein eigener Schlüssel.")
              : t("Eingeschaltet, heute noch {0} Anfragen.", free.left ?? free.limit)}
          </p>
          <button className="secondary-button" onClick={() => free.agree(false)}>
            {t("Ausschalten")}
          </button>
        </>
      ) : free.signedIn ? (
        <button
          className="primary-button"
          onClick={() => {
            free.agree(true);
            onStart();
          }}
        >
          {t("Ich bin mindestens 18 und einverstanden: einschalten")}
        </button>
      ) : (
        <button className="primary-button" onClick={onSignIn}>
          {t("Anmelden und kostenlos nutzen")}
        </button>
      )}
    </section>
  );
}
