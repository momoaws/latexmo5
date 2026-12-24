import { t } from "@/lib/i18n";
import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  FileCode2,
  FileImage,
  Folder,
  FolderInput,
  FolderOpen,
  MessageSquare,
  PanelLeftClose,
  Plus,
  Search,
  Settings2,
  ArrowUpRight,
  LoaderCircle,
  CornerDownRight,
  ImagePlus,
  CornerDownLeft,
  Trash2,
  Sparkles,
} from "lucide-react";
import { IMAGE_ACCEPT, isImageFile, isPrintOnlyFigure } from "@/services/assets";
import type { OutlineItem } from "@/services/compiler";
import {
  LITERATURE_SOURCES,
  searchLiterature,
  type LiteratureResult,
  type LiteratureSource,
} from "@/services/citations";
import type { Message } from "@/services/gemini";
import { searchFiles } from "@/services/search";
import { readableError } from "@/lib/readable-error";
import { StudioLogo } from "@/components/StudioLogo";
import { ProjectMenu, type ProjectEntry } from "./ProjectMenu";
import { LibraryPanel } from "./LibraryPanel";
import type { LibrarySync } from "./useLibrarySync";
export function Sidebar(p: {
  title: string;
  onTitle: (value: string) => void;
  tab: string;
  onTab: (tab: string) => void;
  files: Record<string, string>;
  active: string;
  /** The files the assistant reads with the next question. */
  context: Set<string>;
  onFile: (name: string) => void;
  outline: OutlineItem[];
  onJump: (place: { file: string; line: number }) => void;
  onSettings: () => void;
  onCollapse: () => void;
  onShare: () => void;
  /** Opens the list of projects. */
  onProjects: () => void;
  /** Always in view, whichever tab is open; the open project comes first. */
  projects: ProjectEntry[];
  projectsBusy: boolean;
  onNewProject: () => void;
  /** Asks for a ZIP or loose files and opens them as a project of their own. */
  onImportProject: () => void;
  onNewFile: () => void;
  onAddCitation: (item: LiteratureResult) => void;
  /** Adds entries (BibTeX) to the project's bibliography and reports how many were new. */
  onImportBib: (bibtex: string) => { added: number; skipped: number };
  onUploadImages: (files: File[]) => void;
  onInsertImage: (name: string) => void;
  onDeleteImage: (name: string) => void;
  messages: Message[];
  literatureQuery: string;
  /** Counts the requests (shortcut) to search in all files. */
  searchRequest: number;
  /** True while the open project is synced with the cloud. */
  inCloud: boolean;
  library: LibrarySync;
}) {
  const [filter, setFilter] = useState("");
  const [searchOpen, setSearchOpen] = useState(p.searchRequest > 0);
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!p.searchRequest) return;
    setSearchOpen(true);
    searchInput.current?.focus();
    searchInput.current?.select();
  }, [p.searchRequest]);
  const searched = useDeferredValue(searchOpen ? filter : "");
  const found = useMemo(() => searchFiles(p.files, searched), [p.files, searched]);
  const [query, setQuery] = useState(p.literatureQuery);
  const [results, setResults] = useState<LiteratureResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [source, setSource] = useState<LiteratureSource>("crossref");
  const sourceLabel = LITERATURE_SOURCES.find((item) => item.id === source)?.label ?? "Crossref";
  const [outlineOpen, setOutlineOpen] = useState(true);
  const [closedFolders, setClosedFolders] = useState<string[]>([]);
  const [renaming, setRenaming] = useState<string | null>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const openProject = p.projects.find((project) => project.open);
  const imageInput = useRef<HTMLInputElement>(null);
  const matches = (name: string) =>
    !searchOpen || name.toLowerCase().includes(filter.trim().toLowerCase());
  const sources = Object.keys(p.files).filter((name) => !isImageFile(name));
  const folders = [
    ...new Set(sources.filter((f) => f.includes("/")).map((f) => f.slice(0, f.lastIndexOf("/")))),
  ].sort();
  const images = Object.keys(p.files).filter(isImageFile);
  const search = async () => {
    if (!query.trim()) return;
    setBusy(true);
    setError("");
    try {
      setResults(await searchLiterature(query, source));
    } catch (e) {
      setError(readableError(e, t("Suche fehlgeschlagen.")));
    } finally {
      setBusy(false);
    }
  };
  /** Shows which files the assistant has in its context. */
  const aiMark = (name: string) =>
    p.context.has(name) && (
      <span
        className="tree-context"
        role="img"
        aria-label={t("Im Kontext der KI")}
        title={t("Im Kontext der KI")}
      >
        <Sparkles size={10} />
      </span>
    );
  const fileTree = (
    <div className="file-tree">
      {sources
        .filter((f) => !f.includes("/") && matches(f))
        .map((name) => (
          <button
            key={name}
            onClick={() => p.onFile(name)}
            className={`tree-file ${p.active === name ? "active" : ""}`}
          >
            <FileCode2 size={14} />
            <span>{name}</span>
            {aiMark(name)}
          </button>
        ))}
      {folders.map((folder) => {
        const inside = sources.filter(
          (f) => f.slice(0, Math.max(0, f.lastIndexOf("/"))) === folder && matches(f),
        );
        const open = !closedFolders.includes(folder);
        if (!inside.length) return null;
        return (
          <Fragment key={folder}>
            <button
              className="tree-folder"
              aria-expanded={open}
              onClick={() =>
                setClosedFolders((list) =>
                  open ? [...list, folder] : list.filter((name) => name !== folder),
                )
              }
            >
              {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
              <Folder size={14} />
              {folder}
            </button>
            {open &&
              inside.map((name) => (
                <button
                  key={name}
                  className={`tree-file nested ${p.active === name ? "active" : ""}`}
                  onClick={() => p.onFile(name)}
                >
                  <FileCode2 size={14} />
                  <span>{name.split("/").pop()}</span>
                  {aiMark(name)}
                </button>
              ))}
          </Fragment>
        );
      })}
      {images.filter(matches).map((name) => (
        <div className="tree-image" key={name}>
          {isPrintOnlyFigure(name) ? null : <img src={p.files[name]} alt="" />}
          <span title={name}>{name.split("/").pop()}</span>
          <button
            className="icon-button"
            aria-label={t("{0} in Editor einfügen", name)}
            title={t("In Editor einfügen")}
            onClick={() => p.onInsertImage(name)}
          >
            <CornerDownLeft size={13} />
          </button>
          <button
            className="icon-button"
            aria-label={t("{0} löschen", name)}
            title={t("Bild löschen")}
            onClick={() => p.onDeleteImage(name)}
          >
            <Trash2 size={12} />
          </button>
        </div>
      ))}
      {images.length === 0 && !filter && (
        <button
          className="tree-placeholder"
          title={t("Bild hochladen (PNG, JPG, SVG, WebP)")}
          onClick={() => imageInput.current?.click()}
        >
          <FileImage size={14} />
          {t("Bild hochladen")}
          <span>{t("PNG · JPG · SVG · WebP")}</span>
        </button>
      )}
    </div>
  );
  return (
    <aside className="studio-sidebar" aria-label={t("Projektdateien")}>
      <div className="sidebar-brand">
        <StudioLogo />
        <span>
          LaTeX <strong>{t("AI Studio")}</strong>
        </span>
        <div className="status-spacer" />
        <button className="icon-button" aria-label={t("Einstellungen")} onClick={p.onSettings}>
          <Settings2 size={15} />
        </button>
        <button
          className="icon-button"
          aria-label={t("Seitenleiste schließen")}
          onClick={p.onCollapse}
        >
          <PanelLeftClose size={15} />
        </button>
      </div>
      <div className="project-heading">
        <div className="project-name">
          <input
            ref={titleInput}
            aria-label={t("Projektname")}
            value={p.title}
            onChange={(e) => p.onTitle(e.target.value)}
          />
          {openProject && (
            <ProjectMenu
              project={openProject}
              busy={p.projectsBusy}
              onRename={() => titleInput.current?.select()}
              onProjects={p.onProjects}
              onImport={p.onImportProject}
            />
          )}
        </div>
        <button className="share-button" onClick={p.onShare}>
          {t("Teilen")}
          <ArrowUpRight size={11} />
        </button>
      </div>
      <div className="sidebar-tabs">
        {["Dateien", "Chats", "Literatur"].map((tab) => (
          <button key={tab} className={p.tab === tab ? "active" : ""} onClick={() => p.onTab(tab)}>
            {t(tab)}
          </button>
        ))}
        <span className="status-spacer" />
        <>
          <button
            className="icon-button"
            aria-label={t("In allen Dateien suchen")}
            title={t("In allen Dateien suchen (⌘⇧F · Strg+Umschalt+F)")}
            aria-expanded={searchOpen}
            onClick={() => {
              setSearchOpen(!searchOpen);
              setFilter("");
            }}
          >
            <Search size={13} />
          </button>
          <button
            className="icon-button"
            aria-label={t("Bild hochladen")}
            title={t("Bild hochladen (PNG, JPG, SVG, WebP)")}
            onClick={() => imageInput.current?.click()}
          >
            <ImagePlus size={14} />
          </button>
          <input
            ref={imageInput}
            type="file"
            accept={IMAGE_ACCEPT}
            multiple
            className="hidden"
            aria-label={t("Bilddateien auswählen")}
            onChange={(e) => {
              p.onUploadImages([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
          <button className="icon-button" aria-label={t("Neue Datei")} onClick={p.onNewFile}>
            <Plus size={15} />
          </button>
        </>
      </div>
      <div className="project-meta">
        <button title={t("Meine Projekte")} onClick={p.onProjects}>
          {t("PERSÖNLICHER ARBEITSBEREICH")}
          <ChevronRight size={10} />
        </button>
        <span className="status-spacer" />
        <button
          className="icon-button"
          aria-label={t("Projekt importieren")}
          title={t("Projekt importieren (ZIP oder LaTeX-Dateien)")}
          disabled={p.projectsBusy}
          onClick={p.onImportProject}
        >
          <FolderInput size={14} />
        </button>
        <button
          className="icon-button"
          aria-label={t("Neues Projekt")}
          title={t("Neues Projekt")}
          disabled={p.projectsBusy}
          onClick={p.onNewProject}
        >
          <Plus size={14} />
        </button>
      </div>
      <div className={p.tab === "Dateien" ? "workspace-tree" : "workspace-tree shared"}>
        {searchOpen && (
          <input
            ref={searchInput}
            autoFocus
            className="field file-search"
            aria-label={t("In allen Dateien suchen")}
            placeholder={t("Text oder Dateiname …")}
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              setSearchOpen(false);
              setFilter("");
            }}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        )}
        {p.projects.map((project) => (
          <Fragment key={project.id}>
            <div className="tree-project-row">
              {renaming === project.id ? (
                <input
                  className="field"
                  autoFocus
                  aria-label={t("Neuer Projektname")}
                  defaultValue={project.title}
                  maxLength={120}
                  onFocus={(e) => e.target.select()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key !== "Escape") return;
                    e.currentTarget.value = project.title;
                    e.currentTarget.blur();
                  }}
                  onBlur={(e) => {
                    setRenaming(null);
                    const title = e.target.value.trim();
                    if (title && title !== project.title) project.onRename(title);
                  }}
                />
              ) : (
                <button
                  className={`tree-project ${project.open ? "active" : ""}`}
                  aria-current={project.open || undefined}
                  title={project.title}
                  disabled={p.projectsBusy}
                  onClick={() => !project.open && project.onOpen()}
                >
                  {project.open ? <FolderOpen size={14} /> : <Folder size={14} />}
                  <span>{project.title}</span>
                </button>
              )}
              <ProjectMenu
                project={project}
                busy={p.projectsBusy}
                onRename={() => setRenaming(project.id)}
              />
            </div>
            {project.open && fileTree}
          </Fragment>
        ))}
        {searched.trim().length > 1 && (
          <div className="search-results">
            <p className="search-summary" role="status">
              {found.total
                ? t(
                    "{0} Treffer in {1} {2}{3}",
                    found.total,
                    found.files,
                    found.files === 1 ? t("Datei") : t("Dateien"),
                    found.total > found.hits.length
                      ? t(", die ersten {0} werden gezeigt", found.hits.length)
                      : "",
                  )
                : t("Kein Treffer im Text.")}
            </p>
            {found.hits.map((hit, index) => (
              <Fragment key={index}>
                {found.hits[index - 1]?.file !== hit.file && (
                  <p className="search-file" title={hit.file}>
                    {hit.file}
                  </p>
                )}
                <button className="search-hit" onClick={() => p.onJump(hit)}>
                  <span>{hit.line}</span>
                  <code>
                    {hit.before}
                    <mark>{hit.match}</mark>
                    {hit.after}
                  </code>
                </button>
              </Fragment>
            ))}
          </div>
        )}
      </div>
      {p.tab !== "Dateien" && (
        <div className="sidebar-content">
          {p.tab === "Chats" && (
            <div className="sidebar-chat-list">
              <div className="sidebar-section-label">{t("AKTUELLES GESPRÄCH")}</div>
              {p.messages.length ? (
                p.messages
                  .filter((m) => m.role === "user")
                  .map((m, i) => (
                    <div className="saved-chat" key={i}>
                      <MessageSquare size={14} />
                      <span>{m.content.slice(0, 80)}</span>
                    </div>
                  ))
              ) : (
                <div className="sidebar-empty">
                  <MessageSquare size={23} />
                  <p>{t("Platz für gute Gedanken.")}</p>
                  <span>{t("Deine Fragen erscheinen hier.")}</span>
                </div>
              )}
            </div>
          )}
          {p.tab === "Literatur" && (
            <div className="literature-panel">
              <div className="sidebar-section-label">{t("LITERATURSUCHE")}</div>
              <div className="auth-tabs" role="tablist" aria-label={t("Quelle der Literatursuche")}>
                {LITERATURE_SOURCES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={source === item.id}
                    className={source === item.id ? "active" : ""}
                    onClick={() => {
                      setSource(item.id);
                      setResults([]);
                      setError("");
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void search();
                }}
              >
                <div className="literature-search">
                  <input
                    aria-label={t("Literatur suchen")}
                    placeholder={t("Titel, Autor oder DOI …")}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  <button aria-label={t("{0} durchsuchen", sourceLabel)} disabled={busy}>
                    {busy ? (
                      <LoaderCircle size={15} className="animate-spin" />
                    ) : (
                      <Search size={15} />
                    )}
                  </button>
                </div>
              </form>
              <p className="literature-hint">
                {t("Suchbegriffe werden an {0} gesendet.", sourceLabel)}
              </p>
              {error && <p className="error-text">{error}</p>}
              {results.map((item, i) => (
                <div
                  className="literature-result"
                  key={`${item.doi}-${item.arxiv ?? item.pmid ?? ""}-${i}`}
                >
                  <h4>{item.title}</h4>
                  <p>{item.authors}</p>
                  <span>
                    {item.year} · {item.journal}
                  </span>
                  {item.doi && (
                    <a href={`https://doi.org/${item.doi}`} target="_blank" rel="noreferrer">
                      {t("DOI")}
                      <ArrowUpRight size={11} />
                    </a>
                  )}
                  {item.arxiv && (
                    <a
                      href={`https://arxiv.org/abs/${item.arxiv}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t("arXiv")}
                      <ArrowUpRight size={11} />
                    </a>
                  )}
                  {item.pmid && (
                    <a
                      href={`https://pubmed.ncbi.nlm.nih.gov/${item.pmid}/`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t("PubMed")}
                      <ArrowUpRight size={11} />
                    </a>
                  )}
                  <button onClick={() => p.onAddCitation(item)}>
                    <Plus size={12} />
                    {t("In .bib & zitieren")}
                  </button>
                </div>
              ))}
              {!results.length && !busy && (
                <div className="sidebar-empty">
                  <BookOpen size={24} />
                  <p>{t("Fundierte Forschung.")}</p>
                  <span>{t("Finde Literatur und übernimm echte Quellen in dein Paper.")}</span>
                </div>
              )}
              <LibraryPanel sync={p.library} files={p.files} onImportBib={p.onImportBib} />
            </div>
          )}
        </div>
      )}
      {/* Chats and literature need the room beside the files. */}
      {p.tab === "Dateien" && (
        <div className="document-outline">
          <button
            className="outline-heading"
            aria-expanded={outlineOpen}
            onClick={() => setOutlineOpen(!outlineOpen)}
          >
            <span>{t("DOKUMENTSTRUKTUR")}</span>
            {outlineOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
          {outlineOpen &&
            p.outline.map((item, index) => (
              <button
                key={`${item.file}-${index}`}
                className={`outline-item level-${item.level}`}
                onClick={() => p.onJump(item)}
                title={`${item.file}:${item.line}`}
              >
                {item.level === 0 ? (
                  <FileCode2 size={12} />
                ) : item.level === 2 ? (
                  <CornerDownRight size={11} />
                ) : (
                  <span className="outline-dot" />
                )}
                <span>{item.title}</span>
              </button>
            ))}
        </div>
      )}
      <div className="sidebar-bottom">
        <span className="local-badge">
          <span className="online-dot" />
          {p.inCloud ? t("Cloud-Projekt") : t("Lokales Projekt")}
        </span>
        <Link to="/impressum" className="privacy-link">
          {t("Impressum")}
        </Link>
        <Link to="/datenschutz" className="privacy-link">
          {t("Datenschutz")}
        </Link>
      </div>
    </aside>
  );
}
