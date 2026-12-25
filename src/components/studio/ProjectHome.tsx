import { useMemo, useState } from "react";
import {
  Archive,
  BookOpen,
  FilePlus2,
  FileText,
  FolderInput,
  LayoutTemplate,
  LoaderCircle,
  LogIn,
  Plus,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { LegalLinks } from "@/components/Legal";
import { locale, t } from "@/lib/i18n";
import {
  changeTag,
  orderProjects,
  useShelf,
  type ProjectOrder,
} from "@/services/project-shelf";
import { ProjectMenu, type ProjectEntry } from "./ProjectMenu";

/** From this many projects on, the list can be searched by name. */
const SEARCH_FROM = 6;
const ORDER_KEY = "latex-studio-project-order";
const ORDERS: Record<ProjectOrder, string> = {
  newest: "Zuletzt geändert zuerst",
  oldest: "Am längsten unverändert zuerst",
  name: "Name A bis Z",
  "name-down": "Name Z bis A",
};
type Section = "all" | "own" | "shared" | "template" | "archive" | "trash";
const SECTIONS: Record<Section, string> = {
  all: "Alle",
  own: "Eigene",
  shared: "Geteilte",
  template: "Vorlagen",
  archive: "Archiv",
  trash: "Papierkorb",
};

function savedOrder(): ProjectOrder {
  try {
    const saved = localStorage.getItem(ORDER_KEY) ?? "";
    return Object.hasOwn(ORDERS, saved) ? (saved as ProjectOrder) : "newest";
  } catch {
    return "newest";
  }
}

function place(project: ProjectEntry): string {
  if (project.shared) return t("Mit dir geteilt");
  return project.inCloud ? t("In der Cloud") : t("In diesem Browser");
}

/** What somebody sees who has no project yet: ways to begin instead of an empty list. */
function FirstStart(p: {
  busy: boolean;
  signedIn: boolean | null;
  onNew: () => void;
  onImport: () => void;
  onTemplates: () => void;
  onSample: () => void;
  onSignIn: () => void;
}) {
  const ways = [
    {
      icon: LayoutTemplate,
      title: t("Mit einer Vorlage"),
      text: t("Abschlussarbeit, Vortrag, Poster, Lebenslauf oder Paper mit fertigem Aufbau"),
      run: p.onTemplates,
    },
    {
      icon: FilePlus2,
      title: t("Leeres Dokument"),
      text: t("Nur Titel und Einleitung, den Rest schreibst du"),
      run: p.onNew,
    },
    {
      icon: FolderInput,
      title: t("Projekt mitbringen"),
      text: t("ZIP-Datei aus Overleaf oder Prism, oder einzelne LaTeX-Dateien"),
      run: p.onImport,
    },
    {
      icon: BookOpen,
      title: t("Beispiel ansehen"),
      text: t("Ein kurzer Rundgang mit Text, Formel, Tabelle und Quelle"),
      run: p.onSample,
    },
  ];
  return (
    <main className="project-home" aria-busy={p.busy}>
      <div className="project-home-inner first-start">
        <h1>{t("Womit möchtest du anfangen?")}</h1>
        <div className="first-start-ways">
          {ways.map((way) => (
            <button key={way.title} disabled={p.busy} onClick={way.run}>
              <way.icon size={20} aria-hidden="true" />
              <strong>{way.title}</strong>
              <span>{way.text}</span>
            </button>
          ))}
        </div>
        {p.signedIn === false && (
          <p className="project-home-note">
            {t("Du kannst ohne Konto schreiben, dann bleibt alles in diesem Browser. Mit einem Konto hast du deine Projekte auf jedem Gerät.")}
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

/** The studio's first page: all projects as a list; choosing one opens it in the editor. */
export function ProjectHome(p: {
  projects: ProjectEntry[];
  /** Something is being opened, created or deleted. */
  busy: boolean;
  /** The list from the cloud is still on its way. */
  loading: boolean;
  /** The list of this browser was read. */
  known: boolean;
  /** Null while it is not known yet whether somebody is signed in. */
  signedIn: boolean | null;
  onNew: () => void;
  onImport: () => void;
  onTemplates: () => void;
  onSample: () => void;
  onSignIn: () => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const searchable = p.projects.length >= SEARCH_FROM;
  const wanted = searchable ? filter.trim().toLowerCase() : "";
  const shelf = useShelf();
  const [section, setSection] = useState<Section>("all");
  const [chosenTag, setTag] = useState("");
  // The tag may have been removed in the meantime.
  const tag = shelf.tags.includes(chosenTag) ? chosenTag : "";
  const [renamingTag, setRenamingTag] = useState(false);
  const [order, setOrder] = useState(savedOrder);
  const placeOf = (project: ProjectEntry) => shelf.projects[project.shelfId]?.place;
  const tagsOf = (project: ProjectEntry) => shelf.projects[project.shelfId]?.tags ?? [];
  const inSection = (project: ProjectEntry, wantedSection: Section) => {
    const where = placeOf(project);
    if (wantedSection === "archive" || wantedSection === "trash" || wantedSection === "template")
      return where === wantedSection;
    return !where && (wantedSection === "all" || project.shared === (wantedSection === "shared"));
  };
  const count = (which: Section) => p.projects.filter((project) => inSection(project, which)).length;
  const ordered = useMemo(() => orderProjects(p.projects, order), [p.projects, order]);
  const shown = ordered.filter(
    (project) =>
      inSection(project, section) &&
      (!tag || tagsOf(project).includes(tag)) &&
      project.title.toLowerCase().includes(wanted),
  );
  const sections = (Object.keys(SECTIONS) as Section[]).filter(
    (which) => which === "all" || which === section || (which === "own" ? count("shared") > 0 : count(which) > 0),
  );
  if (!p.projects.length && p.known && !p.loading) return <FirstStart {...p} />;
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
        <div className="project-home-filters">
          {sections.length > 1 && (
            <div className="project-home-sections" role="group" aria-label={t("Projekte filtern")}>
              {sections.map((which) => (
                <button key={which} aria-pressed={section === which} onClick={() => setSection(which)}>
                  {which === "template" ? <LayoutTemplate size={12} /> : which === "archive" ? <Archive size={12} /> : which === "trash" ? <Trash2 size={12} /> : null}
                  {t(SECTIONS[which])}
                  <span>{count(which)}</span>
                </button>
              ))}
            </div>
          )}
          {shelf.tags.length > 0 && (
            <div className="project-home-tags" role="group" aria-label={t("Schlagwörter")}>
              {shelf.tags.map((name) =>
                renamingTag && name === tag ? (
                  <input
                    key={name}
                    className="field"
                    autoFocus
                    defaultValue={name}
                    maxLength={40}
                    aria-label={t("Name des Schlagworts")}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") event.currentTarget.value = name;
                      if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
                    }}
                    onBlur={(event) => {
                      setTag(changeTag(name, event.target.value));
                      setRenamingTag(false);
                    }}
                  />
                ) : (
                  <button key={name} aria-pressed={tag === name} onClick={() => setTag(tag === name ? "" : name)}>
                    {name}
                  </button>
                ),
              )}
              {tag && !renamingTag && (
                <>
                  <button
                    className="icon-button"
                    aria-label={t("Schlagwort {0} umbenennen", tag)}
                    title={t("Schlagwort {0} umbenennen", tag)}
                    onClick={() => setRenamingTag(true)}
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label={t("Schlagwort {0} entfernen", tag)}
                    title={t("Schlagwort {0} entfernen", tag)}
                    onClick={() => changeTag(tag, null)}
                  >
                    <X size={12} />
                  </button>
                </>
              )}
            </div>
          )}
          {p.projects.length > 1 && (
            <select
              className="project-home-order"
              aria-label={t("Reihenfolge")}
              value={order}
              onChange={(event) => {
                const next = event.target.value as ProjectOrder;
                setOrder(next);
                try {
                  localStorage.setItem(ORDER_KEY, next);
                } catch {
                  /* Without storage the order lasts until the page closes. */
                }
              }}
            >
              {Object.entries(ORDERS).map(([name, label]) => (
                <option key={name} value={name}>
                  {t(label)}
                </option>
              ))}
            </select>
          )}
        </div>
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
                  onClick={section === "template" ? project.onUseTemplate : project.onOpen}
                >
                  {section === "template" ? <LayoutTemplate size={17} /> : <FileText size={17} />}
                  <strong>
                    {project.title}
                    {tagsOf(project).map((name) => (
                      <em key={name}>{name}</em>
                    ))}
                  </strong>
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
        {!shown.length && p.known && !p.loading && (
          <p className="project-home-note">{wanted
              ? t("Kein Projekt mit diesem Namen.")
              : section === "trash"
                ? t("Der Papierkorb ist leer.")
                : t("Hier liegt kein Projekt.")}</p>
        )}
        {shown.length > 0 && ["trash", "archive", "template"].includes(section) && (
          <p className="project-home-note">
            {section === "trash"
              ? t("Diese Projekte sind noch gespeichert. Endgültig löschst du sie über die drei Punkte.")
              : section === "template"
                ? t("Ein Klick beginnt ein neues Projekt aus der Vorlage. Ändern kannst du sie über die drei Punkte.")
                : t("Archivierte Projekte bleiben erhalten und lassen sich wie gewohnt öffnen.")}{" "}
            {t("Die Ordnung der Liste gilt in diesem Browser.")}
          </p>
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
