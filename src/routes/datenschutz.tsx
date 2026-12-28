import { t, usePageLanguage } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import { DraftNotice, LegalPage, OperatorAddress, OperatorEmail } from "@/components/Legal";
import { hasPdfConsent, withdrawPdfConsent } from "@/services/pdf";
import {
  reportChoice,
  saveReportChoice,
  type ReportChoice,
} from "@/services/error-report";
import {
  AI_RECIPIENTS,
  ANALYTICS_RECIPIENT,
  BOT_RECIPIENT,
  CLOUD_CONTRACT,
  CLOUD_RECIPIENT,
  FREE_AI_RECIPIENT,
  GIT_RECIPIENTS,
  HOSTING_RECIPIENT,
  INVITE_RECIPIENT,
  LITERATURE_RECIPIENTS,
  PDF_IN_EU,
  PDF_RECIPIENT,
  SIGN_IN_RECIPIENTS,
  PRIVACY_CHECKED,
  type Recipient,
} from "@/services/privacy";

const DESCRIPTION =
  "Datenschutzerklärung von Scriptandria: welche Daten wohin gehen, warum, wie lange sie bleiben und wie du sie löschst.";

export const Route = createFileRoute("/datenschutz")({
  head: () => ({
    meta: [
      { title: t("Datenschutzerklärung | Scriptandria") },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Datenschutzerklärung | Scriptandria" },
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
            <h3>{t(item.name)}</h3>
            <span className="privacy-place" data-kind={item.place.kind}>{t("Ort: {0}", t(item.place.label))}</span>
          </div>
          {!brief && (
            <dl>
              <dt>{t("Wann")}</dt>
              <dd>{t(item.when)}.</dd>
              <dt>{t("Was")}</dt>
              <dd>{t(item.what)}.</dd>
            </dl>
          )}
          {item.note && <p>{t(item.note)}</p>}
          {item.source && (
            <a href={item.source} target="_blank" rel="noreferrer">{t("Angaben des Anbieters")}<ExternalLink size={11} aria-hidden="true" />
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Whether this browser agreed to the outside LaTeX service, and the way to take that back. */
function PdfConsent() {
  // The stored answer is only known in the browser, never while the page is built on the server.
  const [agreed, setAgreed] = useState<boolean | null>(null);
  useEffect(() => setAgreed(hasPdfConsent()), []);
  if (agreed === null) return null;
  return (
    <p role="status">
      {agreed
        ? t("In diesem Browser hast du eingewilligt.")
        : t("In diesem Browser liegt keine Einwilligung vor.")}{" "}
      {agreed && (
        <button
          className="legal-button"
          onClick={() => {
            withdrawPdfConsent();
            setAgreed(false);
          }}
        >{t("Einwilligung zurücknehmen")}</button>
      )}
    </p>
  );
}

/** Whether this browser sends error reports, and the way to change that. */
function ErrorReports() {
  const [choice, setChoice] = useState<ReportChoice | null>(null);
  useEffect(() => setChoice(reportChoice()), []);
  if (choice === null) return null;
  const options: [ReportChoice, string][] = [
    ["ask", t("Jedes Mal fragen")],
    ["always", t("Immer senden")],
    ["never", t("Nie senden und nicht fragen")],
  ];
  return (
    <fieldset className="legal-choice">
      <legend>{t("Fehlerberichte aus diesem Browser")}</legend>
      {options.map(([value, label]) => (
        <label key={value}>
          <input
            type="radio"
            name="error-reports"
            checked={choice === value}
            onChange={() => {
              saveReportChoice(value);
              setChoice(value);
            }}
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

function PrivacyPage() {
  usePageLanguage();
  return (
    <LegalPage>
      <h1>{t("Datenschutzerklärung")}</h1>
      <p className="move-lead">
        {PDF_IN_EU
          ? t("Deine Arbeit wird in der EU gespeichert und in der EU gesetzt. Ohne Konto bleibt sie in deinem Browser, bis du ein PDF erstellst oder die KI fragst.")
          : t("Ohne Konto bleibt deine Arbeit in deinem Browser, bis du selbst ein PDF erstellst oder die KI fragst. Hier steht, wer dann was bekommt.")}
      </p>
      <DraftNotice />

      <section>
        <h2>{t("Wer verantwortlich ist")}</h2>
        <OperatorAddress />
        <p>{t("E-Mail:")}{" "}<OperatorEmail />{t(". An diese Adresse kannst du dich mit allen Fragen zu deinen Daten wenden.")}</p>
      </section>

      <section>
        <h2>{t("In deinem Browser")}</h2>
        <p>{t("Deine Projekte mit Bildern und Chatverlauf und deine Einstellungen liegen im Speicher dieses Browsers. Auch die Vorschau, die Prüfung von Rechtschreibung, Grammatik und Stil, die Suche in deinen Dateien und der ZIP-Export laufen dort. Wer die Browserdaten löscht, löscht auch alle nur lokal gespeicherten Projekte.")}</p>
        <p>{t("Deine API-Schlüssel, dein Zotero-Schlüssel und deine Zugangsschlüssel für GitHub und GitLab bleiben ebenfalls hier. Sie gehen nur an den Anbieter, zu dem sie gehören, nie an den Server dieser App und nie in die Cloud.")}</p>
        <p>{t("Dieser Speicher ist nötig, damit die App deine Arbeit behält, dich angemeldet lässt und ohne Internet startet (§ 25 Abs. 2 Nr. 2 TDDDG). Werbung gibt es nicht. Eine Besuchsstatistik führt Lovable, sie steht unten unter „Auslieferung der App“.")}</p>
      </section>

      <section>
        <h2>{t("KI-Anfragen")}</h2>
        <p>{t("Mit eigenem Schlüssel gehen Fragen direkt aus deinem Browser an dessen Anbieter, und dort gelten dessen Bedingungen. Übertragen werden deine Frage, markierter Text, der jüngste Gesprächsverlauf, angehängte Bilder, der Schlüssel dieses Anbieters und der Kontext aus deinem Projekt.")}</p>
        <p>{t("Der Kontext kann bei kurzen Arbeiten der gesamte Text sein. Bei langen sind es passende Abschnitte aus allen Kapiteln, dazu Gliederung, Labels und Literaturliste. Unter dem Chat siehst du, was mitgeht, und kannst es selbst auswählen.")}</p>
        <p>{t("Hast du Paper als Quellen-PDFs im Projekt, liest dein Browser sie selbst. Zu deiner Frage gehen nur passende Textstellen daraus mit. Welche das waren, steht an der Frage; im Reiter „Literatur“ schaltest du es ab. „Dokument prüfen“ schickt den ganzen Text Abschnitt für Abschnitt an den Anbieter deines Schlüssels, „Belege prüfen“ die Sätze mit Belegen und passende Textstellen aus den Quellen. Beides geschieht erst, wenn du es startest oder das automatische Prüfen neuer Belege einschaltest.")}</p>
        <p>{t("Ist ein Schlüssel gespeichert, baut die App beim Öffnen schon eine leere Verbindung zu diesem Anbieter auf; Inhalte gehen erst mit deiner Frage hinaus.")}</p>
        <p>{t("Wird die kostenlose KI angeboten und schaltest du sie ein, laufen Fragen ohne eigenen Schlüssel über den Server dieser App. Dort zählen wir nur, wie viele Anfragen dein Konto an einem Tag gestellt hat; die Texte werden nicht gespeichert.")}</p>
        <Recipients list={[FREE_AI_RECIPIENT]} />
        <Recipients list={AI_RECIPIENTS} brief />
      </section>

      <section>
        <h2>{t("Echtes PDF")}</h2>
        <p>{t("Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Du kannst sie jederzeit zurücknehmen; was bis dahin übertragen wurde, bleibt davon unberührt.")}</p>
        <PdfConsent />
        <Recipients list={[PDF_RECIPIENT]} />
      </section>

      <section>
        <h2>{t("Konto und Cloud")}</h2>
        <p>{t("Ein Konto ist freiwillig. Zugriff auf ein Cloud-Projekt haben du und die Personen, die du einlädst. Wer die Datenbank betreibt, kann technisch darauf zugreifen; die Projekte sind nicht Ende-zu-Ende-verschlüsselt.")}</p>
        <p>{t("Wer an einem Projekt mitarbeitet, sieht die Namen und Beiträge der anderen, wer gerade daran arbeitet und wer welche Stelle geändert hat. Hat dich jemand eingeladen, stammt deine E-Mail-Adresse von dieser Person. Trittst du über einen Link bei, sehen sie die Person, der das Projekt gehört, und alle, die namentlich eingeladen sind. Deine Schlagwörter, dein Archiv und dein Papierkorb sieht nur dein Konto.")}</p>
        <Recipients list={[CLOUD_RECIPIENT, ...SIGN_IN_RECIPIENTS, INVITE_RECIPIENT, BOT_RECIPIENT]} />
      </section>

      <section>
        <h2>{t("Literatur")}</h2>
        <Recipients list={LITERATURE_RECIPIENTS} />
      </section>

      <section>
        <h2>{t("GitHub und GitLab")}</h2>
        <p>{t("Die Verbindung ist freiwillig. Dein Browser spricht direkt mit dem Dienst, die Daten laufen nicht über einen Server dieser App.")}</p>
        <Recipients list={GIT_RECIPIENTS} />
      </section>

      <section>
        <h2>{t("Auslieferung der App")}</h2>
        <p>{t("Lovable setzt dabei technische Cookies, die Angriffe abwehren und dir durchgehend dieselbe Version der App liefern.")}</p>
        <Recipients list={[HOSTING_RECIPIENT, ANALYTICS_RECIPIENT]} />
      </section>

      <section id="fehlerberichte">
        <h2>{t("Fehlerberichte")}</h2>
        <p>{t("Tritt in der App ein Fehler auf, fragt sie, ob sie ihn melden darf. Ohne deine Einwilligung wird kein Bericht gesendet (Art. 6 Abs. 1 lit. a DSGVO). Du kannst sie hier jederzeit für die Zukunft ändern.")}</p>
        <p>{t("Ein Bericht enthält die Art des Fehlers, die Stelle im Programm, die aufgerufene Seite und Name und Version deines Browsers und den Namen deines Betriebssystems. Er enthält weder die Fehlermeldung selbst, weil sie Text aus deiner Arbeit zitieren kann, noch Dateinamen, Konto oder E-Mail-Adresse. Er liegt in unserer Datenbank bei Supabase in Irland.")}</p>
        <ErrorReports />
      </section>

      <section>
        <h2>{t("Warum wir Daten verarbeiten dürfen")}</h2>
        <ul className="legal-list">
          <li>
            <strong>{t("Konto, Cloud, Zusammenarbeit, Literatur, Git-Abgleich und KI-Anfragen:")}</strong>{" "}{t("um die Funktion bereitzustellen, die du benutzt (Art. 6 Abs. 1 lit. b DSGVO).")}</li>
          <li>
            <strong>{t("Einladungen:")}</strong>{" "}{t("unser Interesse und das der einladenden Person, gemeinsam an einem Projekt zu arbeiten (Art. 6 Abs. 1 lit. f DSGVO).")}</li>
          <li>
            <strong>{t("Zugriffsdaten, Protokolle und Besuchsstatistik:")}</strong>{" "}{t("unser Interesse, die App sicher und zuverlässig auszuliefern und zu verbessern (Art. 6 Abs. 1 lit. f DSGVO).")}</li>
          <li>
            <strong>{t("Schutz vor Bots:")}</strong>{" "}{t("unser Interesse, massenhaft angelegte Konten und Angriffe auf Passwörter abzuwehren (Art. 6 Abs. 1 lit. f DSGVO).")}</li>
          <li>
            <strong>{t("Echtes PDF und Fehlerberichte:")}</strong>{" "}{t("deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO).")}</li>
        </ul>
        <p>{t("Für ein Konto brauchst du eine E-Mail-Adresse und ein Passwort oder, wo angeboten, ein Konto bei Google oder GitHub, alles andere ist freiwillig. Es gibt keine automatisierten Entscheidungen über dich und kein Profiling.")}</p>
      </section>

      <section>
        <h2>{t("Übertragung in Länder außerhalb der EU")}</h2>
        <p>{t("Bei jedem Empfänger oben steht, wo er Daten verarbeitet, soweit das belegt ist. Mit Supabase gelten dafür die Standardvertragsklauseln der EU-Kommission (Art. 46 Abs. 2 lit. c DSGVO), sie sind Teil des")}{" "}<a href={CLOUD_CONTRACT} target="_blank" rel="noreferrer">{t("Vertrags zur Auftragsverarbeitung")}</a>{t(". KI-Anbieter, Zotero, Mendeley, GitHub und GitLab nutzt du mit deinem eigenen Zugang; für die Verarbeitung dort gelten deren Bedingungen.")}</p>
      </section>

      <section>
        <h2>{t("Wie lange Daten bleiben")}</h2>
        <ul className="legal-list">
          <li>
            <strong>{t("Konto und Projekte:")}</strong>{" "}{t("bis du sie löschst. Von automatisch gesicherten Versionen bleiben die letzten 50 je Projekt. Nachrichten im Team-Chat bleiben, bis du oder die Person, der das Projekt gehört, sie löscht. Wer welche Stelle geändert hat, bleibt 90 Tage gespeichert; ältere Einträge löscht die nächste Änderung im Projekt. Bilder über 2 MB bleiben im Dateispeicher der Cloud, bis das ganze Projekt gelöscht wird.")}</li>
          <li>
            <strong>{t("Einladungen:")}</strong>{" "}{t("bis die Person entfernt, das Projekt oder das Konto gelöscht wird. Links zum Teilen gelten, bis sie abgeschaltet werden. Der Nachweis einer versandten Einladungs-E-Mail bleibt bis zur Löschung eines der beiden Konten.")}</li>
          <li>
            <strong>{t("Hinweise, wer gerade mitarbeitet:")}</strong>{" "}{t("etwa drei Tage.")}</li>
          <li>
            <strong>{t("Protokolle der Datenbank und der Anmeldung:")}</strong>{" "}{t("für uns einen Tag einsehbar.")}</li>
          <li>
            <strong>{t("Anzahl deiner kostenlosen KI-Anfragen:")}</strong>{" "}{t("je Tag, höchstens etwa 40 Tage nach dem Tag; mit dem Konto wird sie sofort gelöscht.")}</li>
          <li>
            <strong>{t("Fehlerberichte:")}</strong>{" "}{t("90 Tage. Ältere werden gelöscht, sobald ein neuer Bericht eintrifft.")}</li>
          <li>
            <strong>{t("Daten in deinem Browser:")}</strong>{" "}{t("bis du sie dort löschst.")}</li>
        </ul>
      </section>

      <section id="konto-loeschen">
        <h2>{t("Konto löschen")}</h2>
        <p>{t("Klicke im Arbeitsbereich oben rechts auf dein Bild, dann auf „Profil bearbeiten“ und „Konto löschen“. Nach Eingabe deines Passworts oder, bei einem Konto ohne Passwort, nach erneuter Anmeldung bei Google oder GitHub werden Konto, Profil, deine Projekte mit allen Versionen, Kommentaren und Nachrichten und die Einladungen an dich sofort und endgültig gelöscht.")}</p>
        <p>{t("In Projekten anderer Personen bleiben deine Texte, Kommentare, Vorschläge, Chat-Nachrichten und aufgezeichneten Änderungen stehen, aber ohne deinen Namen. Möchtest du auch sie entfernen, lösche sie vorher oder schreib uns.")}</p>
      </section>

      <section>
        <h2>{t("Deine Rechte")}</h2>
        <p>{t("Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit (Art. 15 bis 18 und 20 DSGVO). Deine Projekte kannst du jederzeit selbst als ZIP exportieren.")}</p>
        <p>
          <strong>{t("Widerspruchsrecht:")}</strong>{" "}{t("Gegen Verarbeitungen, die auf unserem berechtigten Interesse beruhen, kannst du aus Gründen, die sich aus deiner besonderen Situation ergeben, jederzeit Widerspruch einlegen (Art. 21 DSGVO).")}</p>
        <p>{t("Du kannst dich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel an deinem Wohnort (Art. 77 DSGVO).")}</p>
      </section>

      <p className="privacy-foot">{t("Angaben zu den Anbietern zuletzt abgeglichen am {0}. „Ungeprüft“ heißt: Es liegt kein Beleg vor, deshalb versprechen wir nichts.", t(PRIVACY_CHECKED))}</p>
    </LegalPage>
  );
}
