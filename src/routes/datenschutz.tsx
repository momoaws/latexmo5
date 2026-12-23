import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ExternalLink } from "lucide-react";
import {
  AI_RECIPIENTS,
  CLOUD_RECIPIENT,
  GIT_RECIPIENTS,
  HOSTING_RECIPIENT,
  INVITE_RECIPIENT,
  LITERATURE_RECIPIENTS,
  PDF_IN_EU,
  PDF_RECIPIENT,
  PRIVACY_CHECKED,
  type Recipient,
} from "@/services/privacy";

const DESCRIPTION =
  "Welche Daten LaTeX AI Studio wohin sendet: Projekt, API-Schlüssel, KI-Anfragen, PDF und Cloud, mit Empfänger und Ort.";

export const Route = createFileRoute("/datenschutz")({
  head: () => ({
    meta: [
      { title: "Wohin gehen meine Daten? | LaTeX AI Studio" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Wohin gehen meine Daten? | LaTeX AI Studio" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PrivacyPage,
});

/** `brief` leaves out what is the same for the whole list and already said above it. */
function Recipients({ list, brief = false }: { list: Recipient[]; brief?: boolean }) {
  return (
    <ul className="privacy-list">
      {list.map((item) => (
        <li key={item.name}>
          <div className="privacy-row-head">
            <h3>{item.name}</h3>
            <span className="privacy-place" data-kind={item.place.kind}>
              Ort: {item.place.label}
            </span>
          </div>
          {!brief && (
            <dl>
              <dt>Wann</dt>
              <dd>{item.when}.</dd>
              <dt>Was</dt>
              <dd>{item.what}.</dd>
            </dl>
          )}
          {item.note && <p>{item.note}</p>}
          {item.source && (
            <a href={item.source} target="_blank" rel="noreferrer">
              Angaben des Anbieters
              <ExternalLink size={11} aria-hidden="true" />
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

function PrivacyPage() {
  return (
    <div className="move-page">
      <header className="move-bar">
        <Link to="/" className="move-brand">
          LaTeX AI Studio
        </Link>
        <Link to="/studio" className="move-link">
          Zum Arbeitsbereich
          <ArrowRight size={13} />
        </Link>
      </header>

      <main className="move-main privacy-page">
        <h1>Wohin gehen meine Daten?</h1>
        <p className="move-lead">
          {PDF_IN_EU
            ? "Deine Arbeit wird in der EU gespeichert und in der EU gesetzt. Ohne Konto bleibt sie in deinem Browser, bis du ein PDF erstellst oder die KI fragst."
            : "Ohne Konto bleibt deine Arbeit in deinem Browser, bis du selbst ein PDF erstellst oder die KI fragst. Hier steht, wer dann was bekommt."}
        </p>

        <section>
          <h2>In deinem Browser</h2>
          <p>
            Projekt, Bilder, Chatverlauf und Einstellungen liegen im Speicher dieses Browsers. Auch
            die Vorschau, die Rechtschreibprüfung, die Suche in deinen Dateien und der ZIP-Export laufen dort. Wer die
            Browserdaten löscht, löscht auch ein nur lokal gespeichertes Projekt.
          </p>
          <p>
            Deine API-Schlüssel, dein Zotero-Schlüssel und deine Zugangsschlüssel für GitHub und GitLab bleiben ebenfalls hier. Sie gehen nur an
            den Anbieter, zu dem sie gehören, nie an den Server dieser App und nie in die Cloud.
          </p>
        </section>

        <section>
          <h2>KI-Anfragen</h2>
          <p>
            Es gibt keine eingebaute KI. Fragen gehen direkt aus deinem Browser an den Anbieter,
            dessen Schlüssel du eingetragen hast, und dort gelten dessen Bedingungen. Übertragen
            werden deine Frage, markierter Text, der jüngste Gesprächsverlauf, angehängte Bilder,
            der Schlüssel dieses Anbieters und der Kontext aus deinem Projekt.
          </p>
          <p>
            Der Kontext kann bei kurzen Arbeiten der gesamte Text sein. Bei langen sind es passende
            Abschnitte aus allen Kapiteln, dazu Gliederung, Labels und Literaturliste. Unter dem
            Chat siehst du, was mitgeht, und kannst es selbst auswählen.
          </p>
          <p>
            Ist ein Schlüssel gespeichert, baut die App beim Öffnen schon eine leere Verbindung zu
            diesem Anbieter auf; Inhalte gehen erst mit deiner Frage hinaus.
          </p>
          <Recipients list={AI_RECIPIENTS} brief />
        </section>

        <section>
          <h2>Echtes PDF</h2>
          <Recipients list={[PDF_RECIPIENT]} />
        </section>

        <section>
          <h2>Konto und Cloud</h2>
          <p>
            Ein Konto ist freiwillig. Zugriff auf ein Cloud-Projekt haben du und die Personen, die
            du einlädst. Wer die Datenbank betreibt, kann technisch darauf zugreifen; die Projekte
            sind nicht Ende-zu-Ende-verschlüsselt.
          </p>
          <Recipients list={[CLOUD_RECIPIENT, INVITE_RECIPIENT]} />
        </section>

        <section>
          <h2>Literatur</h2>
          <Recipients list={LITERATURE_RECIPIENTS} />
        </section>

        <section>
          <h2>GitHub und GitLab</h2>
          <p>
            Die Verbindung ist freiwillig. Dein Browser spricht direkt mit dem Dienst, die Daten laufen nicht über
            einen Server dieser App.
          </p>
          <Recipients list={GIT_RECIPIENTS} />
        </section>

        <section>
          <h2>Auslieferung der App</h2>
          <Recipients list={[HOSTING_RECIPIENT]} />
        </section>

        <p className="privacy-foot">
          Angaben zu den Anbietern zuletzt abgeglichen am {PRIVACY_CHECKED}. „Ungeprüft“ heißt: Es
          liegt kein Beleg vor, deshalb versprechen wir nichts.
        </p>
      </main>
    </div>
  );
}
