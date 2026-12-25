import { HomeLink, LanguageSwitch } from "@/components/LanguageSwitch";
import { t, usePageLanguage } from "@/lib/i18n";
import { LegalLinks } from "@/components/Legal";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, FileArchive, LoaderCircle, TriangleAlert, Upload } from "lucide-react";
import { ProjectPicker } from "@/components/studio/ProjectPicker";
import {
  findProjects,
  setPendingImport,
  type ExportedProject,
  type ImportedProject,
} from "@/services/migrate";
import { isBlankStart, isStarter } from "@/services/starter";
import { loadCloudLink, loadWorkspace, prepareWorkspace, saveCloudLink } from "@/services/workspace-storage";

export const Route = createFileRoute("/umzug")({
  head: () => ({
    meta: [
      { title: t("Prism ist offline – hier weiterschreiben | LaTeX AI Studio") },
      {
        name: "description",
        content:
          "So bekommst du deine Projekte aus Prism noch bis zum 1. Januar 2027. Archiv hochladen und weiterschreiben: Dateien, Literatur und Bilder kommen mit, ohne Konto.",
      },
      { property: "og:title", content: "Prism ist offline – hier weiterschreiben" },
      {
        property: "og:description",
        content: "Export aus Prism oder Overleaf hochladen, Projekt ist sofort geöffnet.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MovePage,
});

/** The title of work in this browser that an import would replace, or null when nothing is lost. */
function unsavedLocalProject(): string | null {
  const saved = loadWorkspace();
  if (!saved?.files) return null;
  const link = loadCloudLink();
  if (link && !link.dirty) return null; // safe in the cloud
  const title = saved.title ?? t("Neues Projekt");
  const blank = !saved.localId && isBlankStart({ title, files: saved.files, messages: saved.messages ?? [] });
  return blank || isStarter(saved.files) ? null : title;
}

const steps = [
  {
    title: "Projekte holen",
    text: "Prism: bei OpenAI anfordern, wie oben beschrieben. Overleaf: Menü → Download → Source.",
  },
  {
    title: "Hier hochladen",
    text: "Die ZIP-Datei ablegen oder auswählen. Sie wird in deinem Browser gelesen.",
  },
  {
    title: "Weiterschreiben",
    text: "Dein Projekt öffnet sich mit Editor, Vorschau und KI-Unterstützung – ohne Konto.",
  },
];

function MovePage() {
  usePageLanguage();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [hydrated, setHydrated] = useState(false);
  const [reading, setReading] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState<{ project: ImportedProject; replaces: string } | null>(
    null,
  );
  const [choices, setChoices] = useState<ExportedProject[]>([]);
  useEffect(() => setHydrated(true), []);

  const open = (project: ImportedProject) => {
    setPendingImport(project);
    saveCloudLink(null); // opens as its own project, never over an existing cloud project
    void navigate({ to: "/studio", search: { ansicht: "editor" } as never });
  };

  const pick = async (choice: ExportedProject) => {
    setError("");
    setReading(true);
    try {
      const project = await choice.load();
      await prepareWorkspace();
      const replaces = unsavedLocalProject();
      if (replaces) setWaiting({ project, replaces });
      else open(project);
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : t("Der Export konnte nicht gelesen werden."),
      );
    } finally {
      setReading(false);
    }
  };

  const take = async (uploads: File[]) => {
    if (!uploads.length || reading) return;
    setError("");
    setWaiting(null);
    setChoices([]);
    setReading(true);
    try {
      const projects = await findProjects(uploads);
      const [only, ...more] = projects;
      if (only && !more.length) await pick(only);
      else setChoices(projects);
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : t("Der Export konnte nicht gelesen werden."),
      );
    } finally {
      setReading(false);
    }
  };

  return (
    <div className="move-page">
      <header className="move-bar">
        <HomeLink className="move-brand">LaTeX AI Studio</HomeLink>
        <LanguageSwitch />
        <Link to="/studio" className="move-link">
          {t("Zum Arbeitsbereich")}
          <ArrowRight size={13} />
        </Link>
      </header>

      <main className="move-main">
        <p className="move-kicker">{t("Umzug in einem Klick")}</p>
        <h1>{t("Prism ist offline – hier weiterschreiben")}</h1>
        <p className="move-lead">
          {t(
            "Lade deinen Export aus Prism oder Overleaf hoch. Dein Projekt ist sofort geöffnet, mit allen Dateien, deiner Literatur und deinen Bildern.",
          )}
        </p>

        <div
          className="move-drop"
          data-over={over}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void take(Array.from(e.dataTransfer.files));
          }}
        >
          <FileArchive size={26} aria-hidden="true" />
          <strong>{t("Export hier ablegen")}</strong>
          <span>
            {t("ZIP aus Prism oder Overleaf, auch mit mehreren Projekten, oder einzelne Dateien")}
          </span>
          <button
            className="move-button"
            disabled={!hydrated || reading}
            onClick={() => input.current?.click()}
          >
            {reading ? <LoaderCircle size={15} className="animate-spin" /> : <Upload size={15} />}
            {reading ? t("Wird gelesen …") : t("Export auswählen")}
          </button>
          <input
            ref={input}
            type="file"
            multiple
            accept=".zip,.tex,.bib,.cls,.sty,.bst,.png,.jpg,.jpeg,.svg,.webp,.pdf,.eps"
            className="hidden"
            aria-label={t("Export aus Prism oder Overleaf")}
            onChange={(e) => {
              void take(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </div>

        {error && (
          <p className="move-error" role="alert">
            <TriangleAlert size={14} />
            {error}
          </p>
        )}

        {choices.length > 0 && !waiting && (
          <section aria-label={t("Projekt auswählen")}>
            <p className="move-lead">
              {t(
                "Der Export enthält {0} Projekte. Welches möchtest du öffnen? Die anderen holst du später mit derselben Datei.",
                choices.length,
              )}
            </p>
            <ProjectPicker
              projects={choices}
              busy={reading}
              onPick={(project) => void pick(project)}
            />
          </section>
        )}

        {waiting && (
          <div
            className="move-confirm"
            role="alertdialog"
            aria-label={t("Vorhandenes Projekt ersetzen")}
          >
            <p>
              {t(
                "In diesem Browser liegt bereits „{0}“, das nicht in der Cloud gesichert ist. Es wird durch „{1}“ ersetzt.",
                waiting.replaces,
                waiting.project.title,
              )}
            </p>
            <div>
              <button className="move-button" onClick={() => open(waiting.project)}>
                {t("Ersetzen und öffnen")}
              </button>
              <button className="move-ghost" onClick={() => setWaiting(null)}>
                {t("Abbrechen")}
              </button>
            </div>
          </div>
        )}

        <section className="move-request" aria-labelledby="prism-holen">
          <h2 id="prism-holen">{t("So bekommst du deine Projekte aus Prism")}</h2>
          <p>
            {t("Der Export in Prism selbst geht nicht mehr. Du kannst deine Projekte aber")}{" "}
            <strong>{t("bis zum 1. Januar 2027")}</strong>{" "}
            {t("bei OpenAI anfordern. Bis zum 1. Februar 2027 löscht OpenAI die Daten.")}
          </p>
          <ol>
            <li>
              {t("Öffne das")}{" "}
              <a href="https://privacy.openai.com" target="_blank" rel="noreferrer">
                {t("Datenschutzportal von OpenAI")}
              </a>{" "}
              {t(
                "und wähle „Make a Privacy Request“, „I have a consumer ChatGPT account“ und dann „Download my data“.",
              )}
            </li>
            <li>
              {t(
                "Melde dich mit dem Konto an, das du für Prism benutzt hast, und fordere alle Daten an.",
              )}
            </li>
            <li>
              {t(
                "Warte auf die E-Mail vom OpenAI Privacy Center, das dauert mindestens 24 Stunden. Dort führt „View My Report“ zu „Download Archive“.",
              )}
            </li>
            <li>
              {t(
                "Lade das Archiv hier hoch. Das Studio nimmt daraus nur den Ordner „Prism“. Ist es größer als 200 MB, entpacke es und lade nur diesen Ordner als ZIP hoch.",
              )}
            </li>
          </ol>
          <p>
            {t(
              "Projekte, die dir jemand freigegeben hat, sind nicht dabei: Bitte die Person, der sie gehören, um eine Kopie. Bei gesperrten Konten und Konten von Business, Enterprise oder Edu schreibst du von deiner Prism-Adresse an support@openai.com, Betreff „Prism project export issue“.",
            )}{" "}
            <a
              href="https://help.openai.com/en/articles/20001615-prism-to-codex-migration-guide"
              target="_blank"
              rel="noreferrer"
            >
              {t("Anleitung von OpenAI")}
            </a>
          </p>
        </section>

        <ol className="move-steps">
          {steps.map((step, index) => (
            <li key={step.title}>
              <span>{index + 1}</span>
              <div>
                <h2>{t(step.title)}</h2>
                <p>{t(step.text)}</p>
              </div>
            </li>
          ))}
        </ol>

        <section className="move-notes">
          <div>
            <h2>{t("Das kommt mit")}</h2>
            <ul>
              <li>
                {t(
                  "Alle .tex-Dateien samt Ordnern und verschachtelten Kapiteln, die Hauptdatei wird erkannt",
                )}
              </li>
              <li>{t("Literatur (.bib) sowie eigene Klassen und Stile (.cls, .sty, .bst)")}</li>
              <li>{t("Bilder als PNG, JPG, SVG, WebP, PDF und EPS")}</li>
              <li>{t("Der Titel deines Dokuments als Projektname")}</li>
            </ul>
          </div>
          <div>
            <h2>{t("Gut zu wissen")}</h2>
            <ul>
              <li>
                {t(
                  "Abbildungen als PDF oder EPS erscheinen im heruntergeladenen PDF, nicht in der Vorschau",
                )}
              </li>
              <li>
                {t("Kommentare und Versionsverlauf aus dem alten Werkzeug stecken nicht im Export")}
              </li>
              <li>
                {t(
                  "Mit einem Konto liegt dein Projekt zusätzlich in der Cloud und lässt sich teilen",
                )}
              </li>
            </ul>
          </div>
        </section>
        <p className="privacy-foot">
          <Link to="/datenschutz">{t("Wohin gehen meine Daten?")}</Link>
        </p>
      </main>
      <LegalLinks />
    </div>
  );
}
