import { t } from "@/lib/i18n";
import { byFileName } from "@/services/project-files";
import {
  Fragment,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link } from "@tanstack/react-router";
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileCode2,
  FileImage,
  FileUp,
  Folder,
  MessageSquare,
  PanelLeftClose,
  Plus,
  Replace,
  ReplaceAll,
  Search,
  Settings2,
  ArrowUpRight,
  LoaderCircle,
  CornerDownRight,
  CornerDownLeft,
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
import {
  PLAIN_SEARCH,
  searchFiles,
  type ReplaceScope,
  type SearchOptions,
} from "@/services/search";
import { readableError } from "@/lib/readable-error";
import { StudioLogo } from "@/components/StudioLogo";
import { DRAGGED_FILE } from "./editor-settings";
import { FileMenu, FileNameField, type FileActions } from "./FileMenu";
import { PROJECT_FILES, ProjectMenu, type ProjectEntry } from "./ProjectMenu";
import { ImageViewer } from "./ImageViewer";
import { LibraryPanel, type BibImport } from "./LibraryPanel";
import type { BibEntry } from "@/services/bibliography";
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
  /** Replaces matches of the search in all files; undefined while nothing may be changed. */
  onReplace:
    | ((query: string, replacement: string, options: SearchOptions, scope: ReplaceScope) => void)
    | undefined;
  onJump: (place: { file: string; line: number }) => void;
  onSettings: () => void;
  onCollapse: () => void;
  onShare: () => void;
  /** Leads to the list of all projects. */
  onProjects: () => void;
  /** The open project; its files are in view whichever tab is open. */
  project: ProjectEntry | undefined;
  projectsBusy: boolean;
  /** Asks for a ZIP or loose files and opens them as a project of their own. */
  onImportProject: () => void;
  onNewFile: () => void;
  onAddCitation: (item: LiteratureResult) => void;
  /** Adds entries (BibTeX) to the project's bibliography and reports how many were new. */
  onImportBib: (bibtex: string) => BibImport;
  /** Looks up what cites a source and what is close to it. */
  onRelated: (entry: BibEntry) => void;
  /** The papers of the project, shown under the literature search. */
  sources: ReactNode;
  /** Adds sources and figures from the computer to the open project. */
  onUpload: (files: File[], folder?: string) => void;
  onInsertImage: (name: string) => void;
  fileActions: FileActions;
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
  const [searchOptions, setSearchOptions] = useState(PLAIN_SEARCH);
  const found = useMemo(
    () => searchFiles(p.files, searched, 200, searchOptions),
    [p.files, searched, searchOptions],
  );
  const [replacing, setReplacing] = useState(false);
  const [replacement, setReplacement] = useState("");
  // What is replaced is what the list shows, never what is still being searched for.
  const canReplace = Boolean(p.onReplace) && searched === filter && found.total > 0;
  const replace = (scope: ReplaceScope) => {
    if (canReplace) p.onReplace?.(filter, replacement, searchOptions, scope);
  };
  const searchSwitch = (name: keyof typeof PLAIN_SEARCH, sign: string, label: string) => (
    <button
      className="search-switch"
      aria-label={label}
      title={label}
      aria-pressed={searchOptions[name]}
      onClick={() => setSearchOptions({ ...searchOptions, [name]: !searchOptions[name] })}
    >
      {sign}
    </button>
  );
  const [query, setQuery] = useState(p.literatureQuery);
  const [results, setResults] = useState<LiteratureResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [source, setSource] = useState<LiteratureSource>("crossref");
  const sourceLabel = LITERATURE_SOURCES.find((item) => item.id === source)?.label ?? "Crossref";
  const [outlineOpen, setOutlineOpen] = useState(true);
  const [closedFolders, setClosedFolders] = useState<string[]>([]);
  const titleInput = useRef<HTMLInputElement>(null);
  const uploadInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [renamingFile, setRenamingFile] = useState<string | null>(null);
  const matches = (name: string) =>
    !searchOpen || name.toLowerCase().includes(filter.trim().toLowerCase());
  const sources = Object.keys(p.files).filter((name) => !isImageFile(name)).sort(byFileName);
  const folders = [
    ...new Set(sources.filter((f) => f.includes("/")).map((f) => f.slice(0, f.lastIndexOf("/")))),
  ].sort(byFileName);
  const images = Object.keys(p.files).filter(isImageFile).sort(byFileName);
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
  /** The folder a dragged file is over; "" is the top level, null nothing. */
  const [dropFolder, setDropFolder] = useState<string | null>(null);
  const takesDrop = (folder: string) => ({
    onDragOver: (event: React.DragEvent) => {
      if (!event.dataTransfer.types.some((type) => type === DRAGGED_FILE || type === "Files")) return;
      event.preventDefault();
      event.stopPropagation();
      setDropFolder(folder);
    },
    onDragLeave: (event: React.DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropFolder(null);
    },
    onDrop: (event: React.DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
      setDropFolder(null);
      const target = folder ? `${folder}/` : "";
      const own = event.dataTransfer.getData(DRAGGED_FILE);
      const list = [...event.dataTransfer.files];
      if (own) {
        const next = target + own.split("/").pop();
        if (next !== own) p.fileActions.rename(own, next);
      } else if (list.length) p.onUpload(list, target);
    },
  });
  const dragged = (name: string) => ({
    draggable: true,
    onDragStart: (event: React.DragEvent) => {
      event.dataTransfer.setData(DRAGGED_FILE, name);
      event.dataTransfer.effectAllowed = "copyMove";
    },
    onDragEnd: () => setDropFolder(null),
  });
  const nameField = (name: string) => (
    <FileNameField
      key={name}
      name={name}
      onRename={(next) => p.fileActions.rename(name, next)}
      onClose={() => setRenamingFile(null)}
    />
  );
  const sourceRow = (name: string, nested: boolean) =>
    renamingFile === name ? (
      nameField(name)
    ) : (
      <div className={`tree-file-row ${p.active === name ? "active" : ""}`} key={name}>
        <button
          {...dragged(name)}
          onClick={() => p.onFile(name)}
          title={name}
          className={`tree-file ${nested ? "nested" : ""} ${p.active === name ? "active" : ""}`}
        >
          <FileCode2 size={14} />
          <span>{nested ? name.split("/").pop() : name}</span>
          {aiMark(name)}
        </button>
        <FileMenu name={name} actions={p.fileActions} onRename={() => setRenamingFile(name)} />
      </div>
    );
  const fileTree = (
    <div className={dropFolder === "" ? "file-tree drop-target" : "file-tree"} {...takesDrop("")}>
      {sources.filter((f) => !f.includes("/") && matches(f)).map((name) => sourceRow(name, false))}
      {folders.map((folder) => {
        const inside = sources.filter(
          (f) => f.slice(0, Math.max(0, f.lastIndexOf("/"))) === folder && matches(f),
        );
        const open = !closedFolders.includes(folder);
        if (!inside.length) return null;
        return (
          <Fragment key={folder}>
            <button
              className={dropFolder === folder ? "tree-folder drop-target" : "tree-folder"}
              {...takesDrop(folder)}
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
            {open && inside.map((name) => sourceRow(name, true))}
          </Fragment>
        );
      })}
      {images.filter(matches).map((name) =>
        renamingFile === name ? (
          nameField(name)
        ) : (
          <div className="tree-image" key={name}>
            <button
              className="tree-image-open"
              {...dragged(name)}
              aria-label={t("{0} ansehen", name)}
              title={name}
              onClick={() => setViewing(name)}
            >
              {isPrintOnlyFigure(name) ? (
                <FileImage size={14} />
              ) : (
                <img src={p.files[name]} alt="" />
              )}
              <span>{name.split("/").pop()}</span>
            </button>
            <button
              className="icon-button"
              aria-label={t("{0} in Editor einfügen", name)}
              title={t("In Editor einfügen")}
              onClick={() => p.onInsertImage(name)}
            >
              <CornerDownLeft size={13} />
            </button>
            <FileMenu name={name} actions={p.fileActions} onRename={() => setRenamingFile(name)} />
          </div>
        ),
      )}
      {images.length === 0 && !filter && (
        <button
          className="tree-placeholder"
          title={t("Bild hochladen (PNG, JPG, SVG, WebP, BMP, GIF)")}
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
          <strong>scriptandria</strong>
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
      <button className="sidebar-back" onClick={p.onProjects}>
        <ChevronLeft size={13} />
        {t("Meine Projekte")}
      </button>
      <div className="project-heading">
        <div className="project-name">
          <input
            ref={titleInput}
            aria-label={t("Projektname")}
            value={p.title}
            onChange={(e) => p.onTitle(e.target.value)}
          />
          {p.project && (
            <ProjectMenu
              project={p.project}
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
            aria-label={t("Dateien hochladen")}
            title={t("Dateien hochladen (LaTeX, Literatur, Daten, Bilder)")}
            onClick={() => uploadInput.current?.click()}
          >
            <FileUp size={14} />
          </button>
          <input
            ref={uploadInput}
            type="file"
            accept={PROJECT_FILES}
            multiple
            className="hidden"
            aria-label={t("Dateien für das offene Projekt auswählen")}
            onChange={(e) => {
              const list = [...(e.target.files ?? [])];
              e.target.value = "";
              if (list.length) p.onUpload(list);
            }}
          />
          <input
            ref={imageInput}
            type="file"
            accept={IMAGE_ACCEPT}
            multiple
            className="hidden"
            aria-label={t("Bilddateien auswählen")}
            onChange={(e) => {
              const list = [...(e.target.files ?? [])];
              e.target.value = "";
              if (list.length) p.onUpload(list);
            }}
          />
          <button className="icon-button" aria-label={t("Neue Datei")} onClick={p.onNewFile}>
            <Plus size={15} />
          </button>
        </>
      </div>
      <div className={p.tab === "Dateien" ? "workspace-tree" : "workspace-tree shared"}>
        {searchOpen && (
          <div className="search-switches" role="group" aria-label={t("Suchoptionen")}>
            {p.onReplace && (
              <button
                className="search-switch replace-switch"
                aria-expanded={replacing}
                onClick={() => setReplacing(!replacing)}
              >
                {t("Ersetzen")}
              </button>
            )}
            {searchSwitch("matchCase", "Aa", t("Groß- und Kleinschreibung beachten"))}
            {searchSwitch("wholeWord", "W", t("Nur ganze Wörter"))}
            {searchSwitch("regex", ".*", t("Regulärer Ausdruck"))}
          </div>
        )}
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
        {searchOpen && replacing && (
          <div className="replace-row">
            <input
              className="field file-search"
              aria-label={t("In allen Dateien ersetzen durch")}
              placeholder={t("Ersetzen durch …")}
              title={searchOptions.regex ? t("$1 steht für die erste Klammer des Ausdrucks") : undefined}
              value={replacement}
              onChange={(e) => setReplacement(e.target.value)}
            />
            <button className="replace-all" disabled={!canReplace} onClick={() => replace({})}>
              {t("Alle ersetzen")}
            </button>
          </div>
        )}
        {fileTree}
        {searched.trim().length > (searchOptions.regex ? 0 : 1) && (
          <div className="search-results">
            <p className="search-summary" role="status">
              {found.invalid
                ? t("Dieser reguläre Ausdruck ist nicht vollständig oder ungültig.")
                : found.total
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
                    <span>{hit.file}</span>
                    {replacing && (
                      <button
                        className="icon-button"
                        disabled={!canReplace}
                        aria-label={t("In {0} alle ersetzen", hit.file)}
                        title={t("In {0} alle ersetzen", hit.file)}
                        onClick={() => replace({ file: hit.file })}
                      >
                        <ReplaceAll size={13} />
                      </button>
                    )}
                  </p>
                )}
                <div className="search-line">
                <button className="search-hit" onClick={() => p.onJump(hit)}>
                  <span>{hit.line}</span>
                  <code>
                    {hit.before}
                    <mark>{hit.match}</mark>
                    {hit.after}
                  </code>
                </button>
                {replacing && (
                  <button
                    className="icon-button"
                    disabled={!canReplace}
                    aria-label={t("Treffer in Zeile {0} ersetzen", hit.line)}
                    title={t("Diesen Treffer ersetzen")}
                    onClick={() => replace({ file: hit.file, index: hit.index })}
                  >
                    <Replace size={13} />
                  </button>
                )}
                </div>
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
              {p.sources}
              <LibraryPanel
                sync={p.library}
                files={p.files}
                onImportBib={p.onImportBib}
                onRelated={p.onRelated}
              />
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
                ) : item.level >= 2 ? (
                  <CornerDownRight size={11} />
                ) : (
                  <span className="outline-dot" />
                )}
                <span>{item.title}</span>
              </button>
            ))}
        </div>
      )}
      <ImageViewer
        files={p.files}
        images={images}
        name={viewing}
        onName={setViewing}
        onInsert={p.onInsertImage}
        onDownload={p.fileActions.download}
      />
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
