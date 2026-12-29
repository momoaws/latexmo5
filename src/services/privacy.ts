import { PROVIDERS, PROVIDER_IDS, type ProviderId } from "./ai";
import { BOT_CHECK } from "./bot-check";
import { FREE_AI } from "./free-ai";
import { PDF_SERVICE } from "./pdf";

/**
 * Who receives data from this app: the single source for the privacy page. A new outside service
 * must be added here; src/test/privacy.test.ts fails for any address the code uses but this list
 * does not name. State only what a source backs, and say "ungeprüft" where there is none.
 */
export type Recipient = {
  name: string;
  /** Addresses the app contacts for this. */
  hosts: string[];
  when: string;
  what: string;
  place: { kind: "eu" | "outside" | "unverified"; label: string };
  note?: string;
  source?: string;
};

/** When the statements about the providers below were last compared with their sources. */
export const PRIVACY_CHECKED = "23. Dezember 2026";

const AI: Record<ProviderId, Pick<Recipient, "place" | "note"> & { source: string }> = {
  groq: {
    place: { kind: "outside", label: "USA" },
    note: "Nutzt Anfragen laut Vertrag nicht zum Training und speichert sie im Normalfall nicht. Bei Störungen oder Missbrauchsverdacht bleiben Protokolle bis zu 30 Tage in den USA.",
    source: "https://console.groq.com/docs/your-data",
  },
  cerebras: {
    place: { kind: "outside", label: "USA und weitere Länder" },
    note: "Bewahrt Anfragen und Antworten laut Anbieter nicht auf.",
    source: "https://www.cerebras.ai/privacy-policy",
  },
  gemini: {
    place: { kind: "outside", label: "weltweit" },
    note: "Erlaubt die Nutzung in Apps für Menschen in der EU, der Schweiz und Großbritannien nur mit bezahltem Zugang. Protokolliert Anfragen laut Google für begrenzte Zeit, um Missbrauch zu erkennen. Verarbeitung ist in jedem Land mit Google-Standort möglich.",
    source: "https://ai.google.dev/gemini-api/terms",
  },
  openrouter: {
    place: { kind: "outside", label: "wechselnd" },
    note: "Reicht Anfragen an den Anbieter des gewählten Modells weiter. Die Anbieter der kostenlosen Modelle, die diese App empfiehlt, dürfen damit trainieren. Das lässt sich im OpenRouter-Konto ausschließen, dann antworten diese Modelle aber nicht mehr.",
    source: "https://openrouter.ai/docs/guides/privacy/provider-logging",
  },
  mistral: {
    place: { kind: "unverified", label: "nicht festgelegt" },
    note: "Französischer Anbieter. Für den hier genutzten Zugang sagt Mistral keinen festen Verarbeitungsort zu. Anfragen aus dem kostenlosen Testzugang können ins Training fließen; im Mistral-Konto gibt es dafür einen Schalter.",
    source: "https://docs.mistral.ai/studio/regional-inference",
  },
  deepseek: {
    place: { kind: "outside", label: "China" },
    note: "Verarbeitet und speichert Daten laut eigener Erklärung in China und nutzt sie auch zum Training, sofern man nicht widerspricht.",
    source: "https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html",
  },
};

export const AI_RECIPIENTS: Recipient[] = PROVIDER_IDS.map((id) => ({
  name: PROVIDERS[id].label,
  hosts: [new URL(PROVIDERS[id].base ?? "https://generativelanguage.googleapis.com").hostname],
  when: "Wenn du mit deinem Schlüssel dieses Anbieters eine Frage stellst",
  what: "Deine Frage, markierter Text, der jüngste Gesprächsverlauf, der Kontext aus deinem Projekt mit passenden Textstellen aus deinen Quellen-PDFs, angehängte Bilder und dein API-Schlüssel. Bei der Dokumentprüfung der ganze Text, bei der Belegprüfung die Sätze mit Belegen und Textstellen oder Abstracts der Quellen",
  ...AI[id],
}));

/** Worded to hold before and after the owner turns it on (see supabase/functions/free-ai). */
export const FREE_AI_RECIPIENT: Recipient = {
  name: `${FREE_AI.company} (kostenlose KI)`,
  hosts: ["api.groq.com"],
  when: "Wenn die kostenlose KI angeboten wird, du sie eingeschaltet hast und eine Frage ohne eigenen Schlüssel stellst",
  what: "Deine Frage, markierter Text, der jüngste Gesprächsverlauf und der Kontext aus deinem Projekt mit passenden Textstellen aus deinen Quellen-PDFs. Nicht dabei sind Name und E-Mail-Adresse deines Kontos und Bilder",
  place: { kind: "outside", label: "USA" },
  note: "Die Anfrage läuft über den Server dieser App bei Supabase, der den Text nur weiterreicht und nicht speichert. Groq nutzt Anfragen laut Vertrag nicht zum Training und speichert sie im Normalfall nicht. Bei Störungen oder Missbrauchsverdacht bleiben Protokolle bis zu 30 Tage in den USA. Das Angebot gilt erst ab 18 Jahren.",
  source: "https://console.groq.com/docs/your-data",
};

/** True once the real PDF is typeset in the EU: then the page leads with it. */
export const PDF_IN_EU = PDF_SERVICE.location === "eu";

export const PDF_RECIPIENT: Recipient = {
  name: PDF_SERVICE.name,
  hosts: [new URL(PDF_SERVICE.url).hostname],
  when: "Wenn du ein echtes PDF erstellst oder die KI es prüfen und korrigieren lässt, nach deiner einmaligen Zustimmung",
  what: "Alle Projektdateien: Text, Literatur und Bilder. Nicht dabei sind die Quellen-PDFs im Ordner „quellen“, Chat, Konto und Schlüssel",
  place: PDF_IN_EU ? { kind: "eu", label: "EU" } : { kind: "unverified", label: "ungeprüft" },
  ...(PDF_SERVICE.own
    ? {
        note: "Eigener Server. Projekte liegen dort nur im Arbeitsspeicher und werden nach jedem PDF gelöscht. Zwischendateien, in denen auch Text steht, bleiben etwa 30 Minuten im Arbeitsspeicher, damit das nächste PDF schneller fertig ist.",
      }
    : {
        note: "Externer Dienst. Wo er die Daten verarbeitet und wie lange er sie aufbewahrt, ist nicht belegt. Vertrauliche Arbeiten besser nicht damit übersetzen; „Vorschau drucken“ bleibt im Browser.",
      }),
};

/** Holds the standard contractual clauses; accepting the Supabase terms concludes it. */
export const CLOUD_CONTRACT = "https://supabase.com/legal/dpa";

export const CLOUD_RECIPIENT: Recipient = {
  name: "Supabase (Konto und Cloud)",
  hosts: ["supabase.co"],
  when: "Nur mit Konto: laufend, während ein Cloud-Projekt geöffnet ist",
  what: "E-Mail-Adresse, Passwort (nur als Hash gespeichert), was Google oder GitHub bei der Anmeldung übermittelt, eingerichtete Passkeys und Authenticator-Apps, Profil, Projekte mit Bildern und Chatverlauf, jede Änderung am Text, Vorschläge, Kommentare, Nachrichten im Team-Chat, Versionen und eingeladene Adressen",
  place: { kind: "eu", label: "Irland (EU)" },
  note: "Die Datenbank liegt in der AWS-Region eu-west-1. Der Betreiber Supabase ist ein US-Unternehmen; Metadaten, Protokolle und Supportdaten können laut Anbieter auch außerhalb der EU verarbeitet werden.",
  source: "https://supabase.com/privacy",
};

/** Worded to hold before and after the owner turns the emails on (see supabase/functions/send-invite). */
export const INVITE_RECIPIENT: Recipient = {
  name: "Resend (Einladungen per E-Mail)",
  hosts: ["api.resend.com"],
  when: "Wenn du jemanden einlädst und der automatische E-Mail-Versand eingeschaltet ist",
  what: "E-Mail-Adresse der eingeladenen Person, dein Anzeigename (ohne Namen deine E-Mail-Adresse), der Projekttitel und die vergebene Rolle. Keine Projektinhalte",
  place: { kind: "outside", label: "USA" },
  note: "Solange der Versand ausgeschaltet ist, geht nichts an Resend, und du gibst den Einladungstext selbst weiter. Resend speichert Nachrichten und Protokolle laut Anbieter in den USA, auch bei Versand über die EU.",
  source: "https://resend.com/security/gdpr",
};

/** Worded to hold before and after the owner turns the providers on (see sign-in.ts). */
export const SIGN_IN_RECIPIENTS: Recipient[] = [
  {
    name: "Google (Anmeldung)",
    hosts: ["accounts.google.com"],
    when: "Wenn die Anmeldung mit Google angeboten wird und du sie benutzt",
    what: "Dass du dich bei dieser App anmeldest, deine IP-Adresse und Angaben zum Browser. Wir erhalten von Google deine E-Mail-Adresse, deinen Namen und dein Profilbild. Keine Projekte",
    place: { kind: "outside", label: "weltweit" },
    source: "https://policies.google.com/privacy",
  },
  {
    name: "GitHub (Anmeldung)",
    hosts: ["github.com"],
    when: "Wenn die Anmeldung mit GitHub angeboten wird und du sie benutzt",
    what: "Dass du dich bei dieser App anmeldest, deine IP-Adresse und Angaben zum Browser. Wir erhalten von GitHub deine E-Mail-Adresse, deinen Namen und dein Profilbild, aber keinen Zugriff auf deine Repositories. Keine Projekte",
    place: { kind: "outside", label: "USA" },
    source:
      "https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement",
  },
];

/** Worded to hold before and after the owner turns the check on (see bot-check.ts). */
export const BOT_RECIPIENT: Recipient = {
  name: "Cloudflare Turnstile (Schutz vor Bots)",
  hosts: [new URL(BOT_CHECK.script).hostname],
  when: "Wenn der Schutz eingeschaltet ist und du das Formular zum Anmelden, Registrieren, Zurücksetzen des Passworts oder Löschen des Kontos öffnest",
  what: "IP-Adresse, Angaben zu Browser und Verbindung und die Adresse dieser App. Nicht dabei sind E-Mail-Adresse, Passwort und Projekte",
  place: { kind: "unverified", label: "ungeprüft" },
  note: "Cloudflare ist ein US-Unternehmen. Es prüft damit in unserem Auftrag, ob ein Mensch das Formular ausfüllt, und nutzt die Signale laut eigener Erklärung auch, um die Erkennung zu verbessern. Solange der Schutz ausgeschaltet ist, geht nichts an Turnstile.",
  source: "https://www.cloudflare.com/turnstile-privacy-policy/",
};

export const LITERATURE_RECIPIENTS: Recipient[] = [
  {
    name: "Crossref",
    hosts: ["api.crossref.org"],
    when: "Bei Literatursuche und Quellenprüfung, wenn du zu einem Quellen-PDF einen Eintrag anlegst, und automatisch, wenn die KI eine neue Quelle nennt",
    what: "Suchbegriffe oder die DOI aus dem PDF; bei der Prüfung Titel, Erstautor und DOI deiner Quellen",
    place: { kind: "unverified", label: "ungeprüft" },
  },
  {
    name: "PubMed",
    hosts: ["eutils.ncbi.nlm.nih.gov"],
    when: "Bei der Suche in PubMed und automatisch, wenn die KI eine neue Quelle nennt",
    what: "Suchbegriffe oder Titel der Quelle",
    place: { kind: "outside", label: "USA" },
  },
  {
    name: "arXiv",
    hosts: ["export.arxiv.org"],
    when: "Bei der Suche in arXiv und der Quellenprüfung, auch automatisch, wenn die KI eine neue Quelle nennt",
    what: "Suchbegriffe, Titel oder arXiv-Nummer. Die Anfrage läuft über den Server der App, arXiv sieht deine IP-Adresse nicht",
    place: { kind: "unverified", label: "ungeprüft" },
  },
  {
    name: "Zotero",
    hosts: ["api.zotero.org"],
    when: "Wenn du Zotero verbindest, danach beim Öffnen des Projekts und alle fünf Minuten",
    what: "Dein Zotero-Schlüssel und welche Sammlungen du verknüpft hast",
    place: { kind: "unverified", label: "ungeprüft" },
  },
  {
    name: "Mendeley",
    hosts: ["api.mendeley.com"],
    when: "Wenn du dich bei Mendeley anmeldest, danach beim Öffnen des Projekts und alle fünf Minuten",
    what: "Dein Mendeley-Zugang und welche Sammlungen du verknüpft hast",
    place: { kind: "unverified", label: "ungeprüft" },
  },
  {
    name: "OpenAlex",
    hosts: ["api.openalex.org"],
    when: "Bei der Literatursuche, wenn du die Literaturdatei prüfen lässt, wenn du zu einer Quelle zitierende oder verwandte Arbeiten ansiehst und wenn du Belege prüfen lässt, zu denen weder PDF noch Abstract im Projekt liegt",
    what: "DOIs der gefundenen oder geprüften Quellen; ohne DOI der Titel der Quelle, zu der du verwandte Arbeiten suchst oder Belege prüfst",
    place: { kind: "unverified", label: "ungeprüft" },
  },
];

const GIT_WHEN =
  "Nur wenn du ein Projekt mit einem Repository verbindest: beim Öffnen des Git-Fensters und bei jedem Abgleich";
const GIT_WHAT =
  "Dein Zugangsschlüssel für diesen Dienst und beim Abgleichen alle Projektdateien: Text, Literatur, Bilder und Quellen-PDFs, dazu deine Beschreibung der Änderung. Nicht dabei sind Chat und andere Schlüssel";

/** Repositories the visitor connects; each gets data straight from the browser. */
export const GIT_RECIPIENTS: Recipient[] = [
  {
    name: "GitHub",
    hosts: ["api.github.com"],
    when: GIT_WHEN,
    what: GIT_WHAT,
    place: { kind: "outside", label: "USA" },
    note: "Wer dein Repository lesen darf, legst du bei GitHub fest. In einem öffentlichen Repository kann jeder die Arbeit lesen.",
    source:
      "https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement",
  },
  {
    name: "GitLab",
    hosts: ["gitlab.com"],
    when: GIT_WHEN,
    what: GIT_WHAT,
    place: { kind: "outside", label: "USA" },
    note: "Trägst du einen eigenen GitLab-Server ein, etwa den deiner Hochschule, gehen die Daten nur dorthin und nicht an gitlab.com.",
    source: "https://about.gitlab.com/privacy/",
  },
];

export const HOSTING_RECIPIENT: Recipient = {
  name: "Lovable (Auslieferung der App)",
  hosts: ["lovable.app"],
  when: "Beim Öffnen der App",
  what: "Technische Zugriffsdaten wie IP-Adresse und Browser, wie bei jeder Website. Keine Projektdateien",
  place: { kind: "unverified", label: "ungeprüft" },
  note: "Lovable hat seinen Hauptsitz in Schweden und kann Daten laut eigener Erklärung auch in anderen Ländern verarbeiten, darunter den USA.",
  source: "https://lovable.dev/privacy",
};

/**
 * Added by Lovable to the published app, not by this code. The owner turns it off in Lovable under
 * Project settings > General > Publishing > Visitor analytics; then this entry can go.
 */
export const ANALYTICS_RECIPIENT: Recipient = {
  name: "Lovable (Besuchsstatistik)",
  hosts: ["lovable.app"],
  when: "Während du die App benutzt, solange die Statistik eingeschaltet ist",
  what: "Aufgerufene Seiten, Herkunft, Land, Browser, Gerätetyp, Besuchsdauer, Ladezeiten und Browserfehler mit ihrer Meldung, die ein kurzes Stück deines Textes enthalten kann. Je nach Einstellung auch Klicks mit der Beschriftung des Knopfs, die einen Datei- oder Projektnamen enthalten kann",
  place: { kind: "unverified", label: "ungeprüft" },
  note: "Laut Anbieter ohne Cookies und ohne Speicherung deiner IP-Adresse. Einzelne Besuche bleiben 90 Tage gespeichert, Zusammenfassungen ein Jahr. Sendet dein Browser das Signal „Global Privacy Control“, werden keine Klicks erfasst.",
  source: "https://docs.lovable.dev/features/analytics",
};

export const RECIPIENTS: Recipient[] = [
  HOSTING_RECIPIENT,
  ANALYTICS_RECIPIENT,
  CLOUD_RECIPIENT,
  ...SIGN_IN_RECIPIENTS,
  INVITE_RECIPIENT,
  BOT_RECIPIENT,
  PDF_RECIPIENT,
  FREE_AI_RECIPIENT,
  ...AI_RECIPIENTS,
  ...LITERATURE_RECIPIENTS,
  ...GIT_RECIPIENTS,
];
