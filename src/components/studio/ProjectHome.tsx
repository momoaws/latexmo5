import { useState } from "react";
import {
  FileText,
  FolderInput,
  LayoutTemplate,
  LoaderCircle,
  LogIn,
  Plus,
  Search,
} from "lucide-react";
import { LegalLinks } from "@/components/Legal";
import { locale, t } from "@/lib/i18n";
import { ProjectMenu, type ProjectEntry } from "./ProjectMenu";

/** From this many projects on, the list can be searched by name. */
const SEARCH_FROM = 6;

function place(project: ProjectEntry): string {
  if (project.shared) return t("Mit dir geteilt");
  return project.inCloud ? t("In der Cloud") : t("In diesem Browser");
}

/** The studio's first page: all projects as a list; choosing one opens it in the editor. */
export function ProjectHome(p: {
  projects: ProjectEntry[];
  /** Something is being opened, created or deleted. */
  busy: boolean;
  /** The list from the cloud is still on its way. */
  loading: boolean;
  /** Null while it is not known yet whether somebody is signed in. */
  signedIn: boolean | null;
  onNew: () => void;
  onImport: () => void;
  onTemplates: () => void;
  onSignIn: () => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const searchable = p.projects.length >= SEARCH_FROM;
  const wanted = searchable ? filter.trim().toLowerCase() : "";
  const shown = p.projects.filter((project) => project.title.toLowerCase().includes(wanted));
  return (
    <main className="project-home" aria-busy={p.busy || p.loading}>
      <div className="project-home-inner">
        <div className="project-home-top">
          <h1>{t("Meine Projekte")}</h1>
          <div className="project-home-actions">
            <button className="secondary-button" disabled={p.busy} onClick={p.onTemplates}>
              <LayoutTemplate size={14} />
              {t("Aus Vorlage")}
            </button>
            <button className="secondary-button" disabled={p.busy} onClick={p.onImport}>
              <FolderInput size={14} />
              {t("Projekt importieren")}
            </button>
            <button className="primary-button" disabled={p.busy} onClick={p.onNew}>
              <Plus size={14} />
              {t("Neues Projekt")}
            </button>
          </div>
        </div>
        {searchable && (
          <label className="project-home-search">
            <Search size={14} />
            <input
              type="search"
              aria-label={t("Projekte durchsuchen")}
              placeholder={t("Projekte durchsuchen")}
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          </label>
        )}
        <ul className="project-home-list">
          {shown.map((project) => (
            <li key={project.id}>
              {renaming === project.id ? (
                <input
                  className="field"
                  autoFocus
                  aria-label={t("Neuer Projektname")}
                  defaultValue={project.title}
                  maxLength={120}
                  onFocus={(event) => event.target.select()}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                    if (event.key !== "Escape") return;
                    event.currentTarget.value = project.title;
                    event.currentTarget.blur();
                  }}
                  onBlur={(event) => {
                    setRenaming(null);
                    const title = event.target.value.trim();
                    if (title && title !== project.title) project.onRename(title);
                  }}
                />
              ) : (
                <button
                  className="project-home-open"
                  title={project.title}
                  disabled={p.busy && !project.open}
                  onClick={project.onOpen}
                >
                  <FileText size={17} />
                  <strong>{project.title}</strong>
                  <span>{place(project)}</span>
                  <span>
                    {project.updatedAt
                      ? new Date(project.updatedAt).toLocaleString(locale(), {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })
                      : t("Zuletzt geöffnet")}
                  </span>
                </button>
              )}
              <ProjectMenu
                project={project}
                busy={p.busy}
                offerOpen
                onRename={() => setRenaming(project.id)}
              />
            </li>
          ))}
        </ul>
        {!shown.length && !p.loading && (
          <p className="project-home-note">{t("Kein Projekt mit diesem Namen.")}</p>
        )}
        {p.loading && (
          <p className="project-home-note" role="status">
            <LoaderCircle size={13} className="animate-spin" />
            {t("Cloud-Projekte werden geladen …")}
          </p>
        )}
        {p.signedIn === false && (
          <p className="project-home-note">
            {t(
              "Diese Projekte liegen nur in diesem Browser. Mit einem Konto hast du sie auf jedem Gerät.",
            )}
            <button className="text-button" onClick={p.onSignIn}>
              <LogIn size={12} />
              {t("Anmelden oder Konto erstellen")}
            </button>
          </p>
        )}
      </div>
      <LegalLinks />
    </main>
  );
}
