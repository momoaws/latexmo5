import { ExternalLink } from "lucide-react";
import { FREE_START, PROVIDERS } from "@/services/ai";

/** Leads someone without an API key to a free one of their own. */
export function FreeAiGuide({ open }: { open: boolean }) {
  const provider = PROVIDERS[FREE_START];
  return (
    <details className="free-guide" open={open}>
      <summary>Kostenlos starten mit {provider.label}, in drei Schritten</summary>
      <ol>
        <li>
          <a href={provider.keyUrl} target="_blank" rel="noreferrer">
            Schlüsselseite von {provider.label} öffnen
            <ExternalLink size={11} aria-hidden="true" />
          </a>{" "}
          und mit Google, GitHub oder E-Mail anmelden. Zahlungsdaten brauchst du dafür nicht.
        </li>
        <li>
          Auf „Create API Key“ klicken, einen Namen vergeben und den Schlüssel kopieren. Er beginnt
          mit <code>gsk_</code> und wird nur einmal angezeigt.
        </li>
        <li>Hier unten einfügen. Ein passendes Modell wählt die App dann selbst aus.</li>
      </ol>
      <p>
        <strong>Gut zu wissen:</strong> Kostenlos sind zurzeit 100 Anfragen am Tag möglich, bei
        langen Texten etwa eine pro Minute. Danach musst du warten; es entstehen keine Kosten,
        solange du bei {provider.label} keinen bezahlten Tarif buchst. {provider.label} trainiert
        laut Vertrag nicht mit deinen Texten, verarbeitet sie aber in den USA. Das Angebot gilt ab
        18 Jahren und richtet sich laut Vertrag nicht an Verbraucher. Unterliegt deine Arbeit einem
        Sperrvermerk, kläre die Nutzung vorher mit deiner Betreuung.
      </p>
    </details>
  );
}
