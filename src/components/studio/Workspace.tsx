import { t, useLanguage } from "@/lib/i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  Cloud,
  CloudAlert,
  CloudOff,
  LoaderCircle,
  FileCode2,
  PanelLeft,
  Sparkles,
  ShieldCheck,
  ArrowUpRight,
  MessageSquare,
  MessagesSquare,
  History,
  PencilLine,
  Eye,
} from "lucide-react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { ThemeMenu } from "@/components/ThemeMenu";
import { useTheme } from "@/lib/theme";
import { EditorView } from "@codemirror/view";
import { Toaster, toast } from "sonner";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable";
import { EditorPane, acceptLatex } from "./EditorPane";
import { PreviewPane, type SourceLocation } from "./PreviewPane";
import { ProjectHome } from "./ProjectHome";
import { Sidebar } from "./Sidebar";
import type { ProjectEntry } from "./ProjectMenu";
import type { FileActions } from "./FileMenu";
import { FileTabs } from "./FileTabs";
import {
  NO_TABS,
  closeHalf,
  closeOtherTabs,
  closeTab,
  deskOf,
  loadTabs,
  openBeside,
  openTab,
  partnerFile,
  renameTab,
  saveTabs,
  type Desk,
  type OpenTabs,
} from "@/services/open-tabs";
import { StudioLogo } from "@/components/StudioLogo";
import { ChatPane } from "./ChatPane";
import { StudioDialogs } from "./StudioDialogs";
import { MathFonts } from "./MathFonts";
import { Html, PaperBody } from "./PaperHtml";
import { AccountDialogs, AccountMenu, OPEN_PROJECT, type AccountDialog } from "./AccountDialogs";
import { useLocalProjects } from "./useLocalProjects";
import { useCloud } from "./useCloud";
import { useLibrarySync } from "./useLibrarySync";
import { bibFiles, mainBib } from "@/services/bib-edit";
import { useTeamChat } from "./useTeamChat";
import { TeamChat } from "./TeamChat";
import { useCollab, type CollabSignal } from "./useCollab";
import { useDraft, useLive } from "./useLive";
import { ModeControl, type EditMode } from "./ModeControl";
import { MentionsMenu } from "./MentionsMenu";
import { stepChange } from "./track-marks";
import { useMentions } from "./useMentions";
import { usePeople } from "./usePeople";
import { useTracking } from "./useTracking";
import { moveTracked, trackedChanges, type TrackedChange } from "@/services/track-changes";
import { type Mention } from "@/services/mentions";
import { CommentTour } from "./CommentTour";
import { useChangeLog } from "./useChangeLog";
import { CollabPanel, type CollabView, type CommentDraft } from "./CollabPanel";
import type { RemoteMarks } from "./collab-editor";
import {
  ALL_OPEN,
  filterThreads,
  locateComment,
  moveFileComments,
  threads,
  type CommentFilter,
  type PlacedThread,
  type Thread,
} from "@/services/comments";
import { commentRequest } from "@/services/comment-ai";
import { BRIEF_ROOM, briefFor, withBrief, type Brief } from "@/services/prompt-brief";
import { AcceptedFrom, hunks as textHunks, normalizeText, type LiveDoc } from "@/services/live-doc";
import type { Json } from "@/integrations/supabase/types";
import { saveLiveMarker } from "@/services/live-store";
import {
  applySuggestion,
  canMoveSuggestions,
  movedAnchors,
  moveFileSuggestions,
  placeSuggestions,
  type Suggestion,
} from "@/services/suggestions";
import { people, peerInitials, type Peer } from "@/services/presence";
import { PdfConsentDialog } from "./PdfDialogs";
import { CommandPalette, type PaletteCommand } from "./CommandPalette";
import { LayoutMenu, type LayoutView } from "./LayoutMenu";
import { CheckRulesDialog } from "./CheckRulesDialog";
import { WordCountDialog } from "./WordCountDialog";
import { usePdfWindow } from "./pdf-window";
import type { PageRead } from "./page-link";
import { PlaceLink, type LinkedPlace } from "@/services/place-link";
import { caretPlace, clearLinkedLine, scrollPlace, showInEditor } from "./linked-line";
import { changeSettings, useEditorSettings } from "./editor-settings";
import { gotoLine, openSearchPanel } from "@codemirror/search";
import { PDF_SERVICE, compilePdf as typesetPdf, hasPdfConsent } from "@/services/pdf";
import { NORMAL_RUN, loadCompileOptions, saveCompileOptions } from "@/services/compile-settings";
import {
  forgetLink,
  openLink,
  pendingLink,
  takeLink,
  type LinkInfo,
} from "@/services/project-links";
import { moveProject, useShelf } from "@/services/project-shelf";
import { leaveShelfSync, ShelfSync } from "@/services/shelf-sync";
import { currentLine, typeset, useRealPdf } from "./useRealPdf";
import { useFigures } from "./useFigures";
import { RenameDialog } from "./RenameDialog";
import { renameSymbol, symbolAt, type SymbolName } from "@/services/rename-symbol";
import type { ErrorMark } from "./error-marks";
import { goToDefinition, type Goto } from "./go-to-definition";
import { jumpToOtherEnd } from "./environment-typing";
import { reflow } from "./line-width";
import { ImageViewer } from "./ImageViewer";
import { canRepair, repairPrompt, type LatexProblem } from "@/services/latex-log";
import { useAuth } from "@/hooks/use-auth";
import { cameFromConfirmation, takeDeletion, takeSignInError } from "@/services/sign-in";
import { useSecurityOptions } from "./SecurityPanel";
import { useFreeAi } from "@/services/free-ai";
import { useOnline } from "@/hooks/use-online";
import { useSettled } from "@/hooks/use-settled";
import { readableError } from "@/lib/readable-error";
import { loadProject, type ProjectData } from "@/services/cloud";
import { freeTitle, readLocalProject } from "@/services/local-projects";
import { readProjectFiles } from "@/services/load-files";
import {
  checkFileName,
  duplicateFile,
  removeFile,
  renameFile,
  renameInMessages,
  usersOf,
  byFileName,
} from "@/services/project-files";
import { collectLabels, compileProject, isEnglish, parseOutline } from "@/services/compiler";
import { parseBib, type BibEntry } from "@/services/bibliography";
import {
  dataUrlToBlob,
  figureSnippet,
  imageSignature,
  isImageDataUrl,
  isImageFile,
  isPrintOnlyFigure,
  splitFiles,
} from "@/services/assets";
import { blankProject, exampleDiff, inInterfaceLanguage, isBlankStart, starterProject } from "@/services/starter";
import {
  AiError,
  applyDiff,
  exactDiff,
  parseAssistant,
  revertDiff,
  imagesOf,
  type Message,
  type ProposedDiff,
} from "@/services/gemini";
import { PROVIDERS, companyOf, type AiSource, askOnce, streamChat, streamWithContext, tooLong } from "@/services/ai";
import { buildContext, contextBudget } from "@/services/ai-context";
import { hunksBetween, planChanges, setHunk, type Hunk } from "@/services/changes";
import {
  IMAGE_TASKS,
  chatImageNames,
  imageNote,
  imageWish,
  joinImages,
  meansLastImages,
  planWithImages,
  type ChatImage,
  type ImageWish,
} from "@/services/chat-image";
import {
  addSource,
  bibFile,
  newSources,
  projectBib,
  removeCitation,
  verifySource,
  type CiteCheck,
} from "@/services/cite-guard";
import { checkPdf, checkSummary, type CheckProgress } from "@/services/pdf-check";
import { preparePreamble } from "@/services/inline-actions";
import { SketchDialog } from "./SketchDialog";
import { CompareDialog } from "./CompareDialog";
import { DocumentCheck } from "./DocumentCheck";
import { HandinCheck } from "./HandinCheck";
import { ClaimCheck } from "./ClaimCheck";
import { RelatedDialog } from "./RelatedDialog";
import { SourcePdfs, SourceViewer } from "./SourcePdfs";
import type { BibImport } from "./LibraryPanel";
import {
  linkSource,
  moveSource,
  pageCitation,
  passageContext,
  pickPassages,
  readSources,
} from "@/services/source-pdfs";
import { GitDialog } from "./GitDialog";
import { LOCAL_PROJECT, moveGitLink, loadGitLink, saveGitLink } from "@/services/git-sync";
import { supabase } from "@/integrations/supabase/client";
import { addToBib, citeAt, citeCommand, textStart } from "@/services/cite-insert";
import { replaceInFiles, type ReplaceScope, type SearchOptions } from "@/services/search";
import { mergeBib, type LiteratureResult } from "@/services/citations";
import { exportProject, deliverFile } from "@/services/project";
import { buildSubmission, zipSubmission } from "@/services/submission";
import type { ExportFormat } from "./ExportPanel";
import { ProjectPicker } from "./ProjectPicker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  asMain,
  clearPendingImport,
  documentFor,
  findMainFile,
  peekPendingImport,
  findProjects,
  importNotice,
  type ExportedProject,
} from "@/services/migrate";
import {
  WORKSPACE_STORAGE_KEY,
  assetsElsewhere,
  clearWorkspace,
  clearBrowserData,
  distrustCloudLink,
  loadCloudLink,
  loadAiConfig,
  loadAiPrefs,
  loadLayout,
  loadStoredAssets,
  loadWorkspace,
  saveAiConfig,
  saveAiPrefs,
  saveLayout,
  storeAssets,
  storeWorkspace,
} from "@/services/workspace-storage";

const DEFAULT_TITLE = "Neues Projekt";
/** What saving as a template adds to a title; a project started from it goes without. */
const TEMPLATE_MARK = / \((?:Vorlage|template)\)(?: \d+)?$/;
const SAMPLE_TITLE = "Beispielprojekt";
/** Free plans allow only so much per minute; the request then goes out again by itself. */
const tellWait = (seconds: number, busy = false) => {
  const text = busy
    ? t("Das KI-Modell ist gerade überlastet. In {0} Sekunden versucht die App es von selbst noch einmal.", seconds)
    : t("Das Minutenlimit deines KI-Zugangs ist erreicht. Es geht in {0} Sekunden von selbst weiter.", seconds);
  toast.info(text, {
    id: "ai-wait",
    duration: seconds * 1000,
  });
};
/** Most characters of the project that go along with a request to repair LaTeX errors. */
const REPAIR_CONTEXT = 30_000;
const DEFAULT_MODE = "Co-Autor";

/** Where a person's cursor is in this copy of the document, if it knows the place. */
function exact(doc: LiveDoc | null, file: string, peer: Peer) {
  if (!doc || !peer.anchor || !peer.head) return {};
  const anchor = doc.resolve(file, { from: peer.anchor, to: peer.anchor });
  const head = doc.resolve(file, { from: peer.head, to: peer.head });
  return anchor && head ? { at: { anchor: anchor.from, head: head.from } } : {};
}

/** What an answer makes of the project, and whether that is in the document already. */
type Proposal = {
  before: Record<string, string>;
  files: Record<string, string>;
  placed: boolean;
  content: string;
};

/** A line to go to, or with `at` the exact place in the file. */
type Place = SourceLocation & { at?: number };

/** The images that went along with a message, under the names they have or get in the project. */
type SentImages = { images: Array<{ name: string; file: string }>; wish: ImageWish };

export default function Workspace() {
  const theme = useTheme();
  const language = useLanguage();
  // The list of all projects comes first; the address says when the open one is in view, so
  // "back" leads to the list and a reload stays in the editor.
  const navigate = useNavigate();
  const home = useRouterState({
    select: (state) => (state.location.search as Record<string, unknown>)["ansicht"] !== "editor",
  });
  const showEditor = () => {
    if (home) void navigate({ to: "/studio", search: { ansicht: "editor" } as never });
  };
  const showHome = () => {
    if (!home) void navigate({ to: "/studio" });
  };
  // Read synchronously (this component only renders in the browser) so the editor
  // mounts with the saved project instead of an empty one.
  // A project handed over by the move page ("/umzug") opens instead of the saved one.
  const [handedOver] = useState(peekPendingImport);
  const [saved] = useState(() =>
    handedOver
      ? { ...loadWorkspace(), files: handedOver.files, active: handedOver.active, title: handedOver.title, messages: [], localId: null }
      : loadWorkspace(),
  );
  useEffect(() => {
    if (!handedOver) return;
    clearPendingImport();
    saveGitLink(LOCAL_PROJECT, null);
    const notice = importNotice(handedOver);
    if (notice) toast.warning(notice, { duration: 12_000 });
    else toast.success(t("Projekt importiert"));
  }, [handedOver]);
  const [savedLayout] = useState(loadLayout);
  const [files, setFiles] = useState<Record<string, string>>(
    () => saved?.files ?? blankProject(),
  );
  const [restoring, setRestoring] = useState(() => !handedOver && assetsElsewhere());
  const [active, setActive] = useState(saved?.active ?? "main.tex");
  const [openTabs, setOpenTabs] = useState<OpenTabs>(() =>
    handedOver ? NO_TABS : loadTabs(loadCloudLink()?.projectId ?? saved?.localId ?? ""),
  );
  const [title, setTitle] = useState(saved?.title ?? t(DEFAULT_TITLE));
  /** Which entry of the local project list is open (see useLocalProjects). */
  const [localId, setLocalId] = useState<string | null>(saved?.localId ?? null);
  const [sidebarTab, setSidebarTab] = useState("Dateien");
  const [mobileTab, setMobileTab] = useState("Editor & KI");
  // Between phone and desktop width the file list sits beside the editor instead of behind a tab.
  const [roomy, setRoomy] = useState(false);
  const [sidebar, setSidebar] = useState(savedLayout.sidebar);
  const [dock, setDock] = useState<"bottom" | "right">(savedLayout.dock);
  const [swapped, setSwapped] = useState(savedLayout.swapped);
  const [layoutView, setLayoutView] = useState<LayoutView>(savedLayout.view);
  /** Nothing but the text; ends with the page. */
  const [focusMode, setFocusMode] = useState(false);
  const [palette, setPalette] = useState(false);
  const [talk, setTalk] = useState(false);
  const [compileOptions, setCompileOptions] = useState(loadCompileOptions);
  useEffect(() => saveCompileOptions(compileOptions), [compileOptions]);
  const editorSettings = useEditorSettings();
  const [chatOpen, setChatOpen] = useState(true);
  const [dialog, setDialog] = useState<string | null>(null);
  /** The label or key at the cursor when the dialog for renaming was opened. */
  const [renaming, setRenaming] = useState<SymbolName | null>(null);
  // Images reach the preview as short blob URLs, so recompiling never copies megabytes of image data.
  const assetUrls = useRef(new Map<string, { data: string; url: string }>());
  const imageUrl = useCallback((name: string, data: string | undefined) => {
    if (!isImageDataUrl(data)) return undefined;
    const cached = assetUrls.current.get(name);
    if (cached?.data === data) return cached.url;
    if (cached) URL.revokeObjectURL(cached.url);
    try {
      const url = URL.createObjectURL(dataUrlToBlob(data));
      assetUrls.current.set(name, { data, url });
      return url;
    } catch {
      return undefined;
    }
  }, []);
  const { figure, version: figures } = useFigures();
  /** The main file of the document on show; a project may hold several. */
  const [firstDocument] = useState(() => documentFor(files, active));
  const documentRef = useRef(firstDocument);
  const build = useCallback(
    (source: Record<string, string>) =>
      compileProject(source, {
        assetUrl: (name) => imageUrl(name, source[name]),
        figure: (name, page) => figure(name, source[name], page),
        main: documentRef.current,
      }),
    [imageUrl, figure],
  );
  const [compiled, setCompiled] = useState(() => build(files));
  const [previewFocus, setPreviewFocus] = useState<(SourceLocation & { nonce: number }) | null>(
    null,
  );
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState("");
  const [chatSelection, setChatSelection] = useState("");
  const [context, setContext] = useState(["main.tex", "references.bib"]);
  const [prefs, setPrefs] = useState(loadAiPrefs);
  useEffect(() => saveAiPrefs(prefs), [prefs]);
  /** Files that take priority while the assistant picks its own context. */
  const [pinned, setPinned] = useState<string[]>([]);
  const [checking, setChecking] = useState(false);
  const [mode, setMode] = useState(saved?.mode ?? DEFAULT_MODE);
  const [messages, setMessages] = useState<Message[]>(saved?.messages ?? []);
  const [busy, setBusy] = useState(false);
  /** The running check with real LaTeX, apart from `busy` so that typing is still saved meanwhile. */
  const [pdfCheck, setPdfCheck] = useState<CheckProgress | null>(null);
  /** What a check needs at its end, minutes after the render it was started from. */
  const latest = useRef<{
    setHunks: (hunks: Hunk[], applied: boolean) => boolean;
    prefs: typeof prefs;
    runPdfCheck: (proposal?: Proposal | null) => Promise<void>;
  }>({ setHunks: () => false, prefs, runPdfCheck: async () => undefined });
  /** Counts opened projects, so a late result never lands in another one. */
  const opened = useRef(0);
  const [ai, setAi] = useState(loadAiConfig);
  const { user, ready: authReady, locked: codeMissing } = useAuth();
  const security = useSecurityOptions(user);
  const free = useFreeAi(user?.id ?? null);
  const apiKey = ai.keys[ai.provider] ?? "";
  const model = ai.models[ai.provider] ?? "";
  const ownAi = Boolean(apiKey && model);
  /** A key of one's own always goes first; the free AI steps in without one. */
  const provider: AiSource = !ownAi && free.active ? "studio" : ai.provider;
  const aiReady = ownAi || free.active;
  const [accountDialog, setAccountDialog] = useState<AccountDialog>(null);
  const [searchRequest, setSearchRequest] = useState(0);
  const [literatureQuery, setLiteratureQuery] = useState("");
  const [compact, setCompact] = useState(false);
  /** The editor being worked in; with two files side by side the other one is only in `views`. */
  const editor = useRef<EditorView | null>(null);
  const editorFile = useRef("");
  const views = useRef(new Map<string, EditorView>());
  /** Where the cursor stood in files that are not on show at the moment. */
  const places = useRef(new Map<string, { anchor: number; head: number }>());
  const abort = useRef<AbortController | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const pendingJump = useRef<Place | null>(null);
  /** Where jumps to a definition started, the last one at the end. */
  const trail = useRef<Array<Required<Place>>>([]);
  /** The figure a jump led to. */
  const [figureShown, setFigureShown] = useState<string | null>(null);
  const storageOk = useRef({ text: true, images: true });
  /** False while the browser refuses to keep the project; the header then says so. */
  const [stored, setStored] = useState(true);
  const filesRef = useRef(files);
  filesRef.current = files;

  // Image URLs are not revoked here: the rendered preview still points at them until the page closes.
  useEffect(() => () => abort.current?.abort(), []);

  // Persist layout settings
  useEffect(() => {
    saveLayout({ dock, swapped, sidebar, view: layoutView });
  }, [dock, swapped, sidebar, layoutView]);

  // Opens the connection to the AI provider ahead of the first question, which saves its setup time.
  useEffect(() => {
    if (!apiKey || provider === "studio") return;
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = new URL(PROVIDERS[provider].base ?? "https://generativelanguage.googleapis.com").origin;
    document.head.appendChild(link);
    return () => link.remove();
  }, [provider, apiKey]);

  // A share link is taken out of the address at once and waits until somebody is signed in.
  const [linksArrived, setLinksArrived] = useState(0);
  useEffect(() => {
    const look = () => {
      if (takeLink()) setLinksArrived((count) => count + 1);
    };
    look();
    window.addEventListener("hashchange", look);
    return () => window.removeEventListener("hashchange", look);
  }, []);
  // An invitation link opens the sign-in for guests; signed-in people see it in the project list.
  const invited = useRef(new URLSearchParams(window.location.search).has("einladung"));
  const [confirmed] = useState(cameFromConfirmation);

  // Persist files, active file, title, mode & chat history on every change (not for every word
  // of a streaming answer: that would rewrite the whole project many times per second)
  useEffect(() => {
    if (busy) return;
    void storeWorkspace({ files, active, title, messages, mode, localId }).then((ok) => {
      if (!ok && storageOk.current.text)
        toast.warning(t("Der Browser konnte das Projekt nicht lokal speichern. Bitte als ZIP exportieren."));
      storageOk.current.text = ok;
      setStored(storageOk.current.images && ok);
    });
  }, [files, active, title, messages, mode, localId, busy]);

  // Persist uploaded images separately, only when one is added, replaced or removed
  const images = imageSignature(files);
  useEffect(() => {
    if (restoring) return;
    void storeAssets(filesRef.current).then((ok) => {
      if (!ok && storageOk.current.images)
        toast.warning(
          t("Die Bilder sind zu groß für den lokalen Speicher und gehen beim Neuladen verloren. Bitte als ZIP exportieren."),
        );
      storageOk.current.images = ok;
      setStored(storageOk.current.text && ok);
    });
  }, [images, restoring]);

  // Large images live in IndexedDB, which can only be read after the start. Until they are back,
  // nothing is saved or synced, so the project never counts as "without images".
  useEffect(() => {
    if (!restoring) return;
    let cancelled = false;
    void loadStoredAssets().then((stored) => {
      if (cancelled) return;
      if (stored) setFiles((current) => ({ ...stored, ...current }));
      else {
        distrustCloudLink();
        toast.warning(t("Die Bilder dieses Projekts waren nicht mehr im Browser gespeichert."));
      }
      setRestoring(false);
    });
    return () => {
      cancelled = true;
    };
  }, [restoring]);

  // Two tabs share one local copy: the one edited last would silently replace the other's text.
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key !== WORKSPACE_STORAGE_KEY || !event.newValue) return;
      toast.warning(
        t("Das Studio ist in einem zweiten Tab geöffnet. Lokal bleibt nur der Stand, der zuletzt bearbeitet wurde. Bitte nur in einem Tab schreiben."),
        { id: "second-tab", duration: 12_000 },
      );
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);

  // Replaces the open project (cloud project opened, new project, ZIP import, reset). `soft`
  // only merges in what other people saved: the answer in progress, the open file and the
  // selection stay as they are.
  const stopLive = useRef<() => void>(() => undefined);
  const resetPdf = useRef<() => void>(() => undefined);
  const applyProject = useCallback(
    (project: ProjectData, soft = false) => {
      if (soft) {
        filesRef.current = project.files;
        setFiles(project.files);
        setActive(project.active);
        setContext((names) => names.filter((name) => project.files[name] !== undefined));
        setTitle(project.title);
        setMessages(project.messages);
        return;
      }
      stopLive.current();
      opened.current++;
      // Another project takes the place of the local one; its repository must not come along.
      saveGitLink(LOCAL_PROJECT, null);
      setLocalId(null);
      abort.current?.abort();
      resetPdf.current();
      filesRef.current = project.files;
      setFiles(project.files);
      setActive(project.active);
      setContext(
        [project.active, "references.bib"].filter(
          (name, index, list) => project.files[name] !== undefined && list.indexOf(name) === index,
        ),
      );
      setTitle(project.title);
      setMessages(project.messages);
      setCompiled(build(project.files));
      setDirty(false);
      setSelected("");
      setChatSelection("");
    },
    [build],
  );
  const online = useOnline();
  const projectData = useMemo(
    () => ({ title, files, active, messages }),
    [title, files, active, messages],
  );
  // Presence, comments and versions of the open cloud project. The live channel belongs to
  // useCloud, which hands over what it hears.
  const collabSignal = useRef<CollabSignal>(() => undefined);
  const chatSignal = useRef<() => Promise<void>>(async () => undefined);
  const mentionSignal = useRef<() => Promise<void>>(async () => undefined);
  const liveRef = useRef<Pick<ReturnType<typeof useLive>, "signal" | "flush"> | null>(null);
  const keepLocal = useRef<() => Promise<void>>(async () => undefined);
  const cloud = useCloud({
    user,
    data: projectData,
    apply: applyProject,
    onSignal: (event, payload) => {
      if (event === "presence" || event === "comment" || event === "suggestion")
{
        collabSignal.current(event, payload);
        if (event === "comment") void mentionSignal.current();
      } else if (event === "chat") void chatSignal.current();
      else {
        // Messages may have been missed while the connection or the tab was asleep.
        if (event === "subscribed" || event === "visible") void chatSignal.current();
        liveRef.current?.signal(event, payload);
      }
    },
    keepLocal: () => keepLocal.current(),
    beforeLeave: async () => liveRef.current?.flush(),
    ready: !restoring,
  });
  const cloudId = cloud.projectId;
  useEffect(() => {
    if (cloudId) moveGitLink(cloudId);
  }, [cloudId]);
  // Without an account the projects of this browser have a list of their own.
  const projectRef = useRef(projectData);
  projectRef.current = projectData;
  const onStored = useCallback((id: string) => {
    // Its tags were kept under a stand-in as long as it had no id.
    moveProject(OPEN_PROJECT, id);
    setLocalId(id);
  }, []);
  const local = useLocalProjects({
    openId: localId,
    inCloud: Boolean(cloudId),
    ready: !restoring,
    read: () => projectRef.current,
    show: (project, id) => {
      // Stored before imports were read with single line breaks.
      const files = Object.fromEntries(
        Object.entries(project.files).map(([name, text]) => [name, isImageFile(name) ? text : normalizeText(text)]),
      );
      applyProject({ ...project, files });
      setLocalId(id);
    },
    onStored,
    detach: cloud.detach,
  });
  keepLocal.current = local.keep;
  const localRef = useRef(local);
  localRef.current = local;
  const { adopted, forget } = local;
  useEffect(() => {
    if (!adopted) return;
    if (cloudId) moveProject(adopted, cloudId);
    setLocalId(null);
    void forget(adopted).catch(() => undefined);
  }, [adopted, forget, cloudId]);
  // Tags, archive and trash of the cloud projects are the same on every device.
  const shelfSync = useRef<ShelfSync | null>(null);
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!authReady) return;
    if (!userId) {
      leaveShelfSync();
      return;
    }
    const sync = new ShelfSync(userId);
    shelfSync.current = sync;
    return () => {
      sync.stop();
      shelfSync.current = null;
    };
  }, [authReady, userId]);
  const cloudIds = cloud.projects.map((project) => project.id).sort().join(" ");
  useEffect(() => {
    if (!userId || !cloudIds) return;
    const look = () => {
      if (document.visibilityState === "visible") void shelfSync.current?.sync(cloudIds.split(" "));
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [userId, cloudIds, home]);
  const refreshProjects = cloud.refresh;
  // The list of projects shows what others shared or handed over meanwhile.
  useEffect(() => {
    if (!home) return;
    const look = () => {
      if (document.visibilityState === "visible") void refreshProjects();
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [home, refreshProjects]);
  /** Nothing was started here yet: the first page offers ways to begin instead of a list. */
  const blankStart = !cloudId && !localId && isBlankStart(projectData) && !loadCloudLink();
  // Whoever arrives at the editor without a project (an old bookmark) chooses one first.
  useEffect(() => {
    if (blankStart) showHome();
    // Only on arrival; afterwards the visitor decides where to go.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // An empty frame is nothing to save to the cloud after signing in.
  const { offer: cloudOffer, dismissOffer } = cloud;
  useEffect(() => {
    if (cloudOffer && blankStart) dismissOffer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudOffer, blankStart]);
  const openSample = () =>
    void local.release().then((free) => {
      if (!free) return;
      applyProject({ title: t(SAMPLE_TITLE), files: starterProject(), active: "main.tex", messages: [] });
      showEditor();
    });
  const openLocal = (id: string) =>
    void local.open(id).then((done) => {
      if (!done) return;
      setAccountDialog(null);
      showEditor();
      if (user) void cloud.saveCurrentSoon();
    });
  const openCloud = (id: string) =>
    void cloud.open(id).then((done) => {
      setAccountDialog(null);
      if (done) showEditor();
    });
  const createProject = () =>
    void (user ? cloud.create() : local.create()).then((done) => done && showEditor());
  // The texts of an open cloud project live in a shared document (Yjs); `files` mirrors it.
  const live = useLive({
    projectId: cloud.projectId,
    userId: user?.id ?? null,
    local: () => filesRef.current,
    base: cloud.savedFiles,
    onAttach: (next, canEdit) => {
      filesRef.current = next;
      setFiles(next);
      cloud.attachLive(next, canEdit);
    },
    onText: (texts, mine) => {
      const before = filesRef.current;
      const after = { ...texts, ...splitFiles(before).images };
      filesRef.current = after;
      setFiles(after);
      setDirty(true);
      cloud.noteText(before, after, mine);
    },
  });
  liveRef.current = live;
  stopLive.current = live.stop;
  const { detachLive } = cloud;
  useEffect(() => {
    if (live.state !== "live") detachLive();
  }, [live.state, detachLive]);
  // Two files side by side: the editor being worked in is the one of the active file.
  const activeView = views.current.get(active);
  if (activeView?.dom.isConnected) {
    editor.current = activeView;
    editorFile.current = active;
  }
  const desk = deskOf(openTabs, files, active);
  // Every project has its own tabs. A local project that moves to the account keeps them.
  const tabsKey = cloudId ?? localId ?? "";
  const tabsOf = useRef(opened.current);
  useEffect(() => {
    if (tabsOf.current === opened.current) return;
    tabsOf.current = opened.current;
    places.current.clear();
    setOpenTabs(tabsKey ? loadTabs(tabsKey) : NO_TABS);
    // `opened` is a ref, so every render has to look; it changes once per project.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });
  useEffect(() => saveTabs(tabsKey, openTabs), [tabsKey, openTabs]);
  // However a file came to be open, it stays as a tab when another one is opened.
  useEffect(() => {
    setOpenTabs((open) => (open.tabs.includes(active) ? open : { ...open, tabs: [...open.tabs, active] }));
  }, [active, openTabs]);
  // A file someone else deleted cannot stay open.
  useEffect(() => {
    if (files[active] === undefined) setActive(findMainFile(files));
  }, [files, active]);

  // Suggest mode: everything typed goes into a private copy until it is handed in.
  const [suggestMode, setSuggestMode] = useState(false);
  const [handingIn, setHandingIn] = useState(false);
  const suggesting =
    live.state === "live" && (live.role === "commenter" || (live.canEdit && suggestMode));
  const noteOwnChanges = useChangeLog({
    doc: live.doc,
    projectId: cloud.projectId,
    canEdit: live.canEdit,
  });
  const tracking = useTracking({
    doc: live.doc,
    userId: user?.id ?? null,
    canEdit: live.canEdit,
  });
  const draft = useDraft({
    doc: live.doc,
    enabled: suggesting,
    userId: user?.id ?? null,
    projectId: cloud.projectId,
  });
  const draftDoc = suggesting ? (draft.draft?.copy ?? null) : null;
  /** What this person sees: the project, or their private copy of it. */
  const shown = useMemo(
    () => (draftDoc ? { ...files, ...draft.texts } : files),
    [draftDoc, draft.texts, files],
  );
  /** The files that edits are based on: the project, or the private copy in suggest mode. */
  const working = () => (draftDoc ? { ...filesRef.current, ...draftDoc.files() } : filesRef.current);

  // Real PDF: typeset by an outside LaTeX service, after the visitor agreed once.
  const workingRef = useRef(working);
  workingRef.current = working;
  // Reads the whole project, so it waits for a pause in typing; another file open counts at once.
  const calm = useSettled(shown, 600, String(opened.current));
  const documentMain = useMemo(() => {
    const found = documentFor(calm, active, documentRef.current);
    return shown[found] === undefined ? findMainFile(shown) : found;
    // Only whether the file is still there matters of `shown`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calm, active, Object.keys(shown).length]);
  documentRef.current = documentMain;
  const pdf = useRealPdf(workingRef, shown, compileOptions, documentMain);
  const { compile: compilePdf } = pdf;
  resetPdf.current = pdf.reset;

  const [linked] = useState(() => loadCloudLink() !== null);
  const starting = linked && !cloud.started && (!authReady || user !== null);
  const locked =
    starting ||
    handingIn ||
    live.state === "connecting" ||
    (live.state === "live"
      ? suggesting
        ? !draftDoc
        : !live.canEdit
      : live.state === "waiting" && !live.canEdit && !cloud.owner);
  /** Title, images and versions belong to the project itself, not to a suggestion. */
  const canEditProject = !cloud.projectId || live.canEdit || (!live.role && cloud.owner);

  const cloudStatus =
    cloud.projectId && (live.state === "waiting" || !live.online) ? "error" : cloud.status;
  const collab = useCollab({
    projectId: cloud.projectId,
    title,
    files,
    canEdit: live.state === "live" && live.canEdit,
    userId: user?.id ?? "",
  });
  collabSignal.current = collab.signal;
  const [teamChatOpen, setTeamChatOpen] = useState(false);
  const teamChat = useTeamChat({
    projectId: cloud.projectId,
    userId: user?.id ?? "",
    open: teamChatOpen && !home,
  });
  chatSignal.current = teamChat.signal;
  const here = useMemo(() => people(collab.peers), [collab.peers]);
  const seenPeople = useMemo(
    () => [
      ...collab.peers.map((peer) => ({ id: peer.userId, name: peer.name })),
      ...[...collab.comments, ...collab.suggestions].map((item) => ({
        id: item.author_id,
        name: item.author_name,
      })),
    ],
    [collab.peers, collab.comments, collab.suggestions],
  );
  const { people: members, name: memberName } = usePeople({
    projectId: cloud.projectId,
    seen: seenPeople,
    stamp: here.map((peer) => peer.userId).sort().join(),
  });
  const ownId = user?.id ?? "";
  const others = useMemo(() => members.filter((person) => person.id !== ownId), [members, ownId]);
  const nameOf = (id: string) => (id === ownId ? t("Du") : memberName(id));
  const [collabView, setCollabView] = useState<CollabView>(null);
  const [commentFilter, setCommentFilter] = useState<CommentFilter>(ALL_OPEN);
  /** The comment shown while walking through them. */
  const [tour, setTour] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState<CommentDraft | null>(null);
  const openComments = collab.comments.filter((item) => !item.parent_id && !item.resolved_at);
  const editorDoc = draftDoc ?? live.doc;
  const suggestions = useMemo(
    () => (live.doc ? placeSuggestions(live.doc, collab.suggestions) : []),
    // `files` changes with every edit of the document, and with it the places.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [live.doc, collab.suggestions, files],
  );
  const marksOf = (file: string): RemoteMarks => ({
      cursors: collab.peers
        .filter((peer) => peer.file === file)
        .map((peer) => ({
          id: peer.client,
          name: peer.name,
          color: peer.color,
          line: peer.line,
          col: peer.col,
          toLine: peer.toLine,
          toCol: peer.toCol,
          ...exact(editorDoc, file, peer),
        })),
      suggestions: (draftDoc ? placeSuggestions(draftDoc, collab.suggestions) : suggestions).flatMap(
        (item) =>
          item.at && item.file === file
            ? [{ id: item.id, ...item.at, replacement: item.replacement, name: item.author_name }]
            : [],
      ),
      commentLines: collab.comments
        .filter((item) => !item.parent_id && !item.resolved_at && item.file === file)
        .map((item) => locateComment(shown[file] ?? "", item.line, item.quote)),
    });
  const besideFile = compact ? null : desk.beside;
  const markSources = [collab.peers, collab.comments, collab.suggestions, suggestions, editorDoc, draftDoc];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const marks = useMemo(() => marksOf(active), [...markSources, active, shown[active]]);
  const besideMarks = useMemo(
    () => (besideFile ? marksOf(besideFile) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [...markSources, besideFile, besideFile && shown[besideFile]],
  );

  useEffect(() => {
    if (!authReady || !invited.current) return;
    invited.current = false;
    window.history.replaceState(null, "", window.location.pathname);
    if (!user) setAccountDialog("auth");
  }, [authReady, user]);
  // Back from a provider: without success the address says why, and a deletion goes on.
  useEffect(() => {
    const problem = takeSignInError();
    if (problem) toast.error(problem);
  }, []);
  useEffect(() => {
    if (user && takeDeletion(user.id)) setAccountDialog("delete");
  }, [user]);
  const greeted = useRef(false);
  useEffect(() => {
    if (!confirmed || !user || greeted.current) return;
    greeted.current = true;
    setAccountDialog("confirmed");
  }, [confirmed, user]);

  const [joining, setJoining] = useState<{ token: string; info: LinkInfo } | null>(null);
  const joinRef = useRef<(token: string, info: LinkInfo) => void>(() => undefined);
  joinRef.current = (token, info) => {
    void (async () => {
      try {
        if (!(await openLink(token, true))) throw new Error(t("Dieser Link gilt nicht mehr."));
        forgetLink();
        await cloud.refresh();
        if (info.projectId === cloud.projectId) {
          setAccountDialog(null);
          showEditor();
        } else openCloud(info.projectId);
      } catch (error) {
        toast.error(readableError(error, t("Beitreten fehlgeschlagen.")));
      }
    })();
  };
  useEffect(() => {
    if (!authReady) return;
    const token = pendingLink();
    if (!token) return;
    if (!user) {
      if (linksArrived) setAccountDialog("auth");
      return;
    }
    if (!cloud.started) return;
    let cancelled = false;
    openLink(token, false)
      .then((info) => {
        if (cancelled) return;
        if (!info) {
          forgetLink();
          toast.error(t("Dieser Link gilt nicht mehr. Bitte frag die Person, die ihn geschickt hat."));
        } else if (info.member) joinRef.current(token, info);
        else {
          setJoining({ token, info });
          setAccountDialog("join");
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) toast.error(readableError(error, t("Der Link konnte nicht geöffnet werden.")));
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, user, cloud.started, linksArrived]);

  // Problems and placeholders in the preview are written in the language of the interface.
  useEffect(() => {
    setCompiled(build(shownRef.current));
    // So is an example or an empty frame nobody has written in; the visitor's own text never changes.
    if (loadCloudLink() || loadGitLink(LOCAL_PROJECT) || messages.length) return;
    const translated = inInterfaceLanguage(filesRef.current);
    if (!translated) return;
    const project = {
      title: /^(?:Beispielprojekt|Sample project)$/.test(title) ? t(SAMPLE_TITLE) : title.replace(/^(?:Neues Projekt|New project)(?=$| \d+$| \(\d+\)$)/, t(DEFAULT_TITLE)),
      files: translated,
      active,
      messages,
    };
    applyProject(project);
    projectRef.current = project;
    setLocalId(localId);
  }, [language]);

  // Auto-compile live preview on edit (debounced 400ms)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setCompiled(build(shown));
      setDirty(false);
    }, 400);
    return () => window.clearTimeout(timer);
    // `figures`: a PDF figure the draft asked for has been drawn.
  }, [shown, build, figures, documentMain]);

  const shownRef = useRef(shown);
  shownRef.current = shown;
  const compile = useCallback(() => {
    setCompiled(build(shownRef.current));
    setDirty(false);
  }, [build]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 899px)");
    const room = window.matchMedia("(min-width: 640px)");
    const sync = () => {
      setCompact(media.matches);
      setRoomy(room.matches);
    };
    sync();
    media.addEventListener("change", sync);
    room.addEventListener("change", sync);
    return () => {
      media.removeEventListener("change", sync);
      room.removeEventListener("change", sync);
    };
  }, []);

  /** "Compile" always means LaTeX; the draft follows the typing by itself. */
  const recompile = useCallback(() => {
    compile();
    compilePdf();
  }, [compile, compilePdf]);
  const refreshDraft = useCallback(() => {
    compile();
    toast.success(t("Browser-Vorschau aktualisiert"));
  }, [compile]);
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        // Many press this out of habit to save: without consent it must not ask every time.
        if (!home) (hasPdfConsent() ? recompile : refreshDraft)();
      } else if (home) {
        return;
      } else if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "p") {
        // Vim and Emacs move up a line with Ctrl+P.
        if (e.ctrlKey && !e.shiftKey && editorSettings.keys !== "default" && editor.current?.hasFocus) return;
        e.preventDefault();
        setPalette(true);
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === "Enter") {
        e.preventDefault();
        if (!compact) setFocusMode((on) => !on);
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setSidebarTab("Dateien");
        setSidebar(true);
        setMobileTab("Dateien");
        setSearchRequest((count) => count + 1);
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [recompile, refreshDraft, home, compact, editorSettings.keys]);

  const savePdf = async (data: Uint8Array<ArrayBuffer>, kind = "") => {
    const name = title.trim().replace(/[\\/:*?"<>|]+/g, " ").slice(0, 80) || "dokument";
    // The other documents of a project carry their file's name, so no PDF looks like another.
    const own =
      documentMain === findMainFile(shown)
        ? ""
        : ` ${documentMain.replace(/\.tex$/i, "").replace(/\//g, "-")}`;
    const file = kind ? `${name}${own} ${kind}.pdf` : `${name}${own}.pdf`;
    await deliverFile(new Blob([data], { type: "application/pdf" }), file);
  };

  /** What has changed between two states, as a PDF by latexdiff. */
  const saveDifferences = (before: Record<string, string>, after: Record<string, string>) =>
    new Promise<void>((resolve, reject) => {
      pdf.withConsent(() => {
        typesetPdf(after, undefined, { ...NORMAL_RUN, before, main: documentMain })
          .then((built) => savePdf(built.data, t("Vergleich")))
          .then(resolve, reject);
      }, resolve);
    });

  /** Saves the PDF on show, or typesets the project first when there is none or the text changed. */
  const downloadPdf = () => {
    const save = (built: { data: Uint8Array<ArrayBuffer>; lines: boolean }) => {
      void savePdf(built.data);
      if (built.lines)
        toast.info(t("Das PDF trägt Zeilennummern. Für die Abgabe schaltest du sie über dem PDF aus."));
    };
    if (pdf.current && pdf.built && !pdf.built.draft) {
      pdf.show("pdf");
      save(pdf.built);
    } else compilePdf(save, true);
  };
  /** The draft shows them at once; the PDF on show is typeset again, one not on show when it is opened. */
  const setPageLines = (lines: boolean) => {
    setCompileOptions((options) => ({ ...options, lines }));
    if (pdf.mode === "pdf") pdf.withLines(lines);
  };

  const example = exampleDiff(files["main.tex"] ?? "");
  // Read from the whole project, so they follow a moment after the last key instead of with each.
  const paused = useSettled(files, 250, String(opened.current));
  const outline = useMemo(() => parseOutline(paused, documentMain), [paused, documentMain]);
  const labels = useMemo(() => collectLabels(paused), [paused]);
  const bibText = Object.entries(files)
    .filter(([name]) => name.endsWith(".bib"))
    .map(([, text]) => text)
    .join("\n");
  const citeOptions = useMemo(
    () =>
      parseBib(bibText).map((entry) => ({
        key: entry.key,
        detail: [entry.fields["author"]?.split(/\s+and\s+/i)[0]?.split(",")[0], entry.fields["year"]]
          .filter(Boolean)
          .join(" "),
      })),
    [bibText],
  );
  const filesBeside = compact && roomy;
  const view = filesBeside && mobileTab === "Dateien" ? "Editor & KI" : mobileTab;
  const editorVisible = !home && (!compact || view === "Editor & KI");

  /**
   * Puts texts set by the app into the open editors at once. Left to the next render, a keystroke
   * in between would write the editor's old text back over the change.
   */
  const fillEditors = (texts: Record<string, string>) => {
    for (const [file, view] of views.current) {
      const text = texts[file];
      if (text === undefined || !view.dom.isConnected) continue;
      const changes = textHunks(view.state.doc.toString(), normalizeText(text));
      if (changes.length)
        view.dispatch({
          changes: changes.map(({ from, to, replacement }) => ({ from, to, insert: replacement })),
        });
    }
  };

  /** Every change that does not come from typing goes through here. False when it is not allowed. */
  const updateFiles = (next: Record<string, string>): boolean => {
    if (locked) {
      toast.info(
        live.role === "viewer"
          ? t("Du kannst dieses Projekt nur lesen.")
          : t("Das Projekt wird gerade verbunden. Bitte gleich noch einmal versuchen."),
      );
      return false;
    }
    const current = working();
    const { text, images: pictures } = splitFiles(next);
    if (draftDoc) {
      if (
        imageSignature(current) !== imageSignature(next) ||
        Object.keys(draftDoc.files()).some((name) => text[name] === undefined) ||
        Object.keys(text).some((name) => current[name] === undefined)
      ) {
        toast.info(t("Dateien und Bilder lassen sich nicht vorschlagen, nur Änderungen am Text."));
        return false;
      }
      draftDoc.setFiles(text);
    } else if (live.docRef.current) {
      if (imageSignature(current) !== imageSignature(next)) {
        filesRef.current = { ...splitFiles(current).text, ...pictures };
        setFiles(filesRef.current);
      }
      live.docRef.current.setFiles(text);
    } else {
      if (loadCloudLink()) {
        // Edited without the shared document: useCloud notes what changed, and it is merged in as
        // soon as the document is reachable.
        saveLiveMarker(null);
      }
      filesRef.current = next;
      setFiles(next);
      fillEditors(text);
    }
    setDirty(true);
    return true;
  };

  const arrange = (next: Desk) => {
    setOpenTabs({ tabs: next.tabs, beside: next.beside, right: next.right });
    if (next.active === active) return;
    setActive(next.active);
    const view = views.current.get(next.active);
    const range = view?.dom.isConnected ? view.state.selection.main : null;
    setSelected(view && range ? view.state.sliceDoc(range.from, range.to) : "");
  };

  // Following somebody: their file and their part of the text stay on this screen.
  const [following, setFollowing] = useState<string | null>(null);
  const [editorCount, setEditorCount] = useState(0);
  const { follow: tellFollow } = collab;
  const followPerson = useCallback(
    (id: string | null) => {
      setFollowing(id);
      tellFollow(id);
    },
    [tellFollow],
  );
  const followingRef = useRef(following);
  followingRef.current = following;
  const stopFollowing = () => {
    if (followingRef.current) followPerson(null);
  };
  /** The tab of that person which moved last. */
  const leader = following
    ? (collab.peers
        .filter((peer) => peer.userId === following)
        .sort((a, b) => b.seen - a.seen)[0] ?? null)
    : null;
  useEffect(() => {
    if (following && home) followPerson(null);
  }, [following, home, followPerson]);
  const leaderGone = Boolean(following) && !leader;
  useEffect(() => {
    if (!leaderGone) return;
    toast.info(t("Die Person, der du gefolgt bist, hat das Projekt verlassen."));
    followPerson(null);
  }, [leaderGone, followPerson]);
  useEffect(() => {
    if (!leader || shownRef.current[leader.file] === undefined || isImageFile(leader.file)) return;
    if (leader.file !== active) {
      arrange(openTab(desk, leader.file));
      return;
    }
    const view = editor.current;
    if (!view?.dom.isConnected || editorFile.current !== active) return;
    const { doc } = view.state;
    const start = (line: number) => doc.line(Math.max(1, Math.min(line, doc.lines))).from;
    const top = leader.top ?? leader.toLine;
    const onScreen = leader.toLine >= top && leader.toLine <= (leader.bottom ?? leader.toLine);
    const effects = [EditorView.scrollIntoView(start(top), { y: "start", yMargin: 0 })];
    view.dispatch({ effects });
    if (!onScreen) return;
    // A smaller window shows fewer lines: then the place where that person writes counts.
    const timer = window.setTimeout(() => {
      if (view.dom.isConnected)
        view.dispatch({ effects: EditorView.scrollIntoView(start(leader.toLine), { y: "nearest", yMargin: 30 }) });
    }, 30);
    return () => window.clearTimeout(timer);
    // Only where that person is matters, not every sign of life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [following, leader?.client, leader?.file, leader?.top, leader?.bottom, leader?.toLine, active, editorCount, editorSettings.visual]);

  // Editor and page follow each other. What the person did last decides what counts in the editor:
  // where they write, or what they scrolled to.
  const [link] = useState(() => new PlaceLink());
  link.on = editorSettings.linked;
  const lastInput = useRef<"caret" | "scroll" | "both">("scroll");
  const told = useRef<"caret" | "scroll">("scroll");
  const telling = useRef(0);
  /** Opened only because the page was scrolled there; the next such file takes its tab. */
  const passingTab = useRef<string | null>(null);
  const passing = useRef(0);
  useEffect(() => () => window.clearTimeout(passing.current), []);
  const linkedEditor = () => {
    const view = views.current.get(active);
    return view?.dom.isConnected && /\.(tex|ltx)$/i.test(active) ? view : null;
  };
  link.ask = () => {
    const view = linkedEditor();
    return view && (told.current === "scroll" ? scrollPlace : caretPlace)(view, active);
  };
  const tellPage = (kind: "caret" | "scroll") => {
    if (link.leader !== "editor" || (lastInput.current !== kind && lastInput.current !== "both")) return;
    told.current = kind;
    // Once per picture, and after the editor has scrolled to the cursor itself.
    cancelAnimationFrame(telling.current);
    telling.current = requestAnimationFrame(() => {
      const place = link.on && link.leader === "editor" ? link.ask() : null;
      if (place) link.fromEditor(place);
    });
  };
  /** From now on the editor leads and the page follows. */
  const leadFromEditor = (input: typeof lastInput.current) => {
    window.clearTimeout(passing.current);
    link.leader = "editor";
    lastInput.current = input;
    if (input !== "both") told.current = input;
    for (const view of views.current.values()) clearLinkedLine(view);
  };
  link.toEditor = (place) => {
    window.clearTimeout(passing.current);
    if (followingRef.current || shown[place.file] === undefined) return;
    const view = views.current.get(place.file);
    if (view?.dom.isConnected) {
      for (const other of views.current.values()) if (other !== view) clearLinkedLine(other);
      return showInEditor(view, place);
    }
    // Another chapter: opened once the reader pauses there, not for every one they scroll past.
    passing.current = window.setTimeout(() => {
      if (link.leader === "page" && link.place?.file === place.file) openPassing.current(place.file);
    }, 200);
  };
  const openPassing = useRef<(file: string) => void>(() => undefined);
  openPassing.current = (file) => {
    const next = openTab(desk, file);
    const old = passingTab.current;
    passingTab.current = desk.tabs.includes(file) ? null : file;
    arrange(old && old === active && old !== file && !desk.beside ? closeTab(next, old) : next);
  };

  /** The other half was clicked or reached with the keyboard: from now on everything goes there. */
  const workIn = (name: string) => {
    if (name === active) return;
    stopFollowing();
    arrange(openTab(desk, name));
    setContext((names) => (names.includes(name) ? names : [...names, name]));
  };
  const showBeside = (name: string) => {
    onFile(name);
    if (compact) return;
    if (layoutView === "pdf") setLayoutView("split");
    arrange(openBeside(desk, name));
  };
  const splitEditor = () => {
    if (desk.beside) return arrange(closeHalf(desk, desk.beside));
    const partner = partnerFile(desk, files);
    if (partner) showBeside(partner);
    else toast.info(t("Das Projekt hat nur eine Textdatei."));
  };

  const onFile = (name: string) => {
    stopFollowing();
    leadFromEditor("caret");
    passingTab.current = null;
    arrange(openTab(desk, name));
    setContext([
      name,
      ...(name !== "references.bib" && files["references.bib"] !== undefined
        ? ["references.bib"]
        : []),
    ]);
    setMobileTab("Editor & KI");
  };

  const reveal = (view: EditorView, { line, at }: Place) => {
    if (at !== undefined) {
      const anchor = Math.min(at, view.state.doc.length);
      view.dispatch({
        selection: { anchor },
        effects: EditorView.scrollIntoView(anchor, { y: "center" }),
      });
      view.focus();
      return;
    }
    const target = view.state.doc.line(Math.max(1, Math.min(line, view.state.doc.lines)));
    view.dispatch({
      selection: { anchor: target.from, head: target.to },
      effects: EditorView.scrollIntoView(target.from, { y: "center" }),
    });
    view.focus();
  };

  /** `picked`: by a click on the page, which then stays where it is. */
  const jumpTo = (location: Place, picked = false) => {
    if (files[location.file] === undefined || isImageFile(location.file)) return;
    stopFollowing();
    leadFromEditor("caret");
    if (picked) link.leader = "page";
    const view = views.current.get(location.file);
    if (editorVisible && view?.dom.isConnected) {
      workIn(location.file);
      reveal(view, location);
    } else {
      pendingJump.current = location;
      onFile(location.file);
      if (picked) link.leader = "page";
    }
  };

  const onDefinition: Goto = (link, target) => {
    if (!target) {
      toast.info(
        link.kind === "file"
          ? t("Datei fehlt: {0}", link.path)
          : link.kind === "cite"
            ? t("Die Quelle „{0}“ steht in keiner .bib-Datei des Projekts.", link.name)
            : t("Das Label „{0}“ gibt es im Projekt nicht.", link.kind === "label" ? link.name : ""),
      );
      return;
    }
    if (isImageFile(target.file)) {
      setFigureShown(target.file);
      return;
    }
    if ("defines" in link && link.defines) {
      toast.info(t("„{0}“ wird hier festgelegt.", link.name));
      return;
    }
    const view = editor.current;
    if (view) {
      const at = view.state.selection.main.head;
      trail.current = [
        ...trail.current.slice(-49),
        { file: active, line: view.state.doc.lineAt(at).number, at },
      ];
    }
    jumpTo(target);
  };
  const onBack = () => {
    const place = trail.current.pop();
    if (!place) toast.info(t("Du bist noch nirgendwohin gesprungen."));
    else if (files[place.file] === undefined) onBack();
    else jumpTo(place);
  };

  /** Shows a change that was just made, unless the visitor is writing in the editor right now. */
  const [changed, setChanged] = useState<SourceLocation | null>(null);
  useEffect(() => {
    if (!changed) return;
    setChanged(null);
    if (shownRef.current[changed.file] === undefined || editor.current?.hasFocus) return;
    const view = views.current.get(changed.file);
    if (view?.dom.isConnected) {
      const { doc } = view.state;
      const at = doc.line(Math.max(1, Math.min(changed.line, doc.lines))).from;
      view.dispatch({
        selection: { anchor: at },
        effects: EditorView.scrollIntoView(at, { y: "center" }),
      });
    } else {
      pendingJump.current = changed;
      setActive(changed.file);
    }
    // Runs once per change, with the files and the editor of that render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changed]);
  const showChange = (hunks: Hunk[]): string => {
    // Packages added to the preamble are not what was asked for.
    const first = hunks.find((hunk) => !hunk.after.every((line) => /^\s*(\\usepackage|$)/.test(line))) ?? hunks[0];
    if (!first) return "";
    const line = first.line + Math.max(0, first.after.findIndex((text) => text.trim()));
    setChanged({ file: first.file, line });
    return t("{0}: {1}, Zeile {2}", hunks.length === 1 ? t("1 Änderung eingesetzt") : t("{0} Änderungen eingesetzt", hunks.length), first.file, line);
  };

  const onView = (file: string, view: EditorView) => {
    for (const [name, old] of views.current)
      if (!old.dom.isConnected) {
        const { anchor, head } = old.state.selection.main;
        places.current.set(name, { anchor, head });
        views.current.delete(name);
      }
    views.current.set(file, view);
    if (file === active) {
      editor.current = view;
      editorFile.current = file;
    }
    if (followingRef.current) setEditorCount((count) => count + 1);
    const jump = pendingJump.current?.file === file ? pendingJump.current : null;
    // Back at a file, or the same one in a new editor (project connected): stay at the same place.
    const previous = places.current.get(file);
    if (previous?.head && !jump) {
      const at = (position: number) => Math.min(position, view.state.doc.length);
      view.dispatch({
        selection: { anchor: at(previous.anchor), head: at(previous.head) },
        effects: EditorView.scrollIntoView(at(previous.head), { y: "center" }),
      });
    }
    if (jump) {
      pendingJump.current = null;
      reveal(view, jump);
    }
    // The editor has its size and its place only after the next picture on the screen.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!link.on || !view.dom.isConnected || jump) return;
        if (link.leader === "editor") tellPage(told.current);
        else if (link.place?.file === file) showInEditor(view, link.place);
      }),
    );
  };

  /** Adds sources and figures from the computer to the open project. */
  const loadFiles = async (list: File[], folder = "") => {
    const { added, problems } = await readProjectFiles(list, working(), folder);
    for (const problem of problems) toast.error(problem);
    const names = Object.keys(added);
    if (!names.length || !updateFiles({ ...working(), ...added })) return;
    const source = names.find((name) => name.endsWith(".tex")) ?? names.find((name) => !isImageFile(name));
    if (source) onFile(source);
    toast.success(names.length === 1 ? t("{0} geladen", names[0]) : t("{0} Dateien geladen", names.length));
  };
  // Files chosen for a project that was not open wait until it is and takes changes.
  const waitingFiles = useRef<{ id: string; files: File[] } | null>(null);
  const openId = cloud.projectId ?? localId;
  const settled = !locked && (!cloud.projectId || live.state === "live");
  useEffect(() => {
    const waiting = waitingFiles.current;
    if (!waiting || !settled || waiting.id !== openId) return;
    waitingFiles.current = null;
    void loadFiles(waiting.files);
    // Runs when a project has opened; loadFiles is the one of that render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, settled]);

  const rename = (from: string, typed: string): boolean => {
    try {
      const before = normalizeText(working()[from] ?? "");
      const placed = suggestions.filter((item) => item.file === from);
      tracking.flush();
      const noted = live.doc ? trackedChanges(live.doc, from) : [];
      const { files: next, name, changed } = renameFile(working(), from, typed);
      if (name === from) return true;
      if (!updateFiles(moveSource(next, from, name))) return false;
      if (live.doc) moveTracked(live.doc, name, before, noted);
      setOpenTabs((open) => renameTab(open, from, name));
      if (active === from) setActive(name);
      const renamed = (list: string[]) => list.map((file) => (file === from ? name : file));
      setContext(renamed);
      setPinned(renamed);
      setMessages((all) => renameInMessages(all, from, name));
      const projectId = cloud.projectId;
      if (projectId && collab.comments.some((item) => item.file === from))
        void moveFileComments(projectId, from, name).catch((error) =>
          toast.error(readableError(error, t("Die Kommentare blieben beim alten Dateinamen."))),
        );
      if (projectId && placed.length && live.doc) {
        const anchors = movedAnchors(live.doc, name, before, placed);
        const move = () =>
          // The others need the renamed file first, or the new places mean nothing to them.
          void live
            .flush()
            .then(() => moveFileSuggestions(projectId, from, name, anchors))
            .catch(() =>
              toast.error(t("Die Vorschläge blieben beim alten Dateinamen."), {
                duration: 30_000,
                action: { label: t("Erneut versuchen"), onClick: move },
              }),
            );
        move();
      }
      toast.success(
        changed === 0
          ? t("{0} heißt jetzt {1}", from, name)
          : changed === 1
            ? t("{0} heißt jetzt {1}. Ein Verweis wurde angepasst.", from, name)
            : t("{0} heißt jetzt {1}. {2} Verweise wurden angepasst.", from, name, changed),
      );
      return true;
    } catch (error) {
      toast.error(readableError(error, t("Umbenennen fehlgeschlagen.")));
      return false;
    }
  };
  const renameRef = useRef(rename);
  renameRef.current = rename;

  /** What can be done with one file of the open project. */
  const fileActions: FileActions = {
    beside: compact ? undefined : showBeside,
    rename: (from, typed) => {
      const projectId = cloud.projectId;
      if (!projectId || !collab.suggestions.some((item) => item.file === from))
        return rename(from, typed);
      // Asked first, because a renamed file could not take its suggestions along afterwards.
      void canMoveSuggestions(projectId)
        .then((can) => {
          if (can) renameRef.current(from, typed);
          else toast.info(t("Zu {0} gibt es offene Vorschläge. Bitte zuerst darüber entscheiden.", from));
        })
        .catch((error: unknown) => toast.error(readableError(error, t("Umbenennen fehlgeschlagen."))));
      return true;
    },
    duplicate: (from) => {
      const { files: next, name } = duplicateFile(working(), from);
      if (!updateFiles(next)) return;
      if (!isImageFile(name)) onFile(name);
      toast.success(t("Kopie {0} angelegt", name));
    },
    download: (name) => {
      const content = working()[name] ?? "";
      const blob = isImageDataUrl(content)
        ? dataUrlToBlob(content)
        : new Blob([content], { type: "text/plain;charset=utf-8" });
      void deliverFile(blob, name.split("/").pop() ?? name).catch((error) =>
        toast.error(readableError(error, t("Herunterladen fehlgeschlagen."))),
      );
    },
    remove: (name) => {
      try {
        const next = removeFile(working(), name);
        if (!updateFiles(next)) return;
        if (active === name) setActive(findMainFile(next));
        toast.success(t("{0} gelöscht", name));
      } catch (error) {
        toast.error(readableError(error, t("Löschen fehlgeschlagen.")));
      }
    },
    usersOf: (name) => usersOf(working(), name),
  };

  const commit = (next: Record<string, string>): boolean => {
    if (!updateFiles(next)) return false;
    if (next[active] === undefined) setActive(findMainFile(next));
    setCompiled(build(next));
    setDirty(false);
    return true;
  };

  const apply = (diff: ProposedDiff, place?: { message: number; edit: number }): boolean => {
    try {
      const before = working();
      const next = applyDiff(before, diff);
      if (!commit(next)) return false;
      const hunks = hunksBetween(before, next);
      // From now on the change is shown and undone like those that fitted right away.
      if (place)
        setMessages((all) =>
          all.map((m, index) =>
            index === place.message && m.failed
              ? {
                  ...m,
                  changes: [...(m.changes ?? []), ...hunks],
                  failed: m.failed.filter((edit) => edit !== place.edit),
                }
              : m,
          ),
        );
      toast.success(showChange(hunks) || t("Änderung übernommen"));
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("Änderung konnte nicht übernommen werden."),
      );
      return false;
    }
  };

  const revert = (diff: ProposedDiff): boolean => {
    try {
      if (!commit(revertDiff(working(), diff))) return false;
      toast.success(t("Änderung zurückgenommen"));
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("Änderung konnte nicht zurückgenommen werden."),
      );
      return false;
    }
  };

  /**
   * Works out what a finished answer changes, puts it in unless the visitor wants to review first,
   * and looks up every source the answer brings in. Returns what the edits make of the project, or null without any.
   */
  const finish = (history: Message[], content: string, sent: SentImages | null = null): Proposal | null => {
    const { diffs, sources, text } = parseAssistant(content);
    const now = working();
    const target = active.endsWith(".tex") ? active : findMainFile(now);
    const plain = sent ? null : planChanges(now, diffs);
    const plan = sent
      ? planWithImages(now, diffs, { ...sent, target })
      : {
          before: now,
          files: plain?.files ?? now,
          hunks: plain?.hunks ?? [],
          failed: (plain?.failed ?? []).map((diff) => diffs.indexOf(diff)),
          used: [],
        };
    const { before } = plan;
    const answer: Message = {
      role: "assistant",
      content,
      ...(plan.hunks.length ? { changes: plan.hunks } : {}),
      ...(plan.failed.length ? { failed: plan.failed } : {}),
    };
    setMessages([...history, answer]);
    const placed = plan.hunks.length > 0 && !prefs.reviewFirst && commit(plan.files);
    // The change waits in the chat, but its images have to be there once it is accepted.
    const missing = plan.used.filter((name) => now[name] === undefined);
    if (missing.length && !placed && prefs.reviewFirst && updateFiles(before))
      toast.success(
        missing.length === 1
          ? t("{0} liegt jetzt bei deinen Dateien", missing[0])
          : t("{0} Bilder liegen jetzt bei deinen Dateien", missing.length),
      );
    const done = placed ? showChange(plan.hunks) : "";
    if (plan.failed.length)
      toast.warning(
        t("{0}{1} von {2} Vorschlägen passten nicht zur Datei und stehen noch im Chat.", placed ? `${done}. ` : "", plan.failed.length, diffs.length),
      );
    else if (placed) toast.success(done);
    const claims = newSources(
      before,
      [...diffs.map((diff) => ({ file: diff.file, text: diff.replacement })), { file: "", text }],
      sources,
    ).slice(0, 12);
    const proposal = plan.hunks.length ? { before, files: plan.files, placed, content } : null;
    if (!claims.length) return proposal;
    setChecking(true);
    void Promise.all(claims.map((claim) => verifySource(claim)))
      .then((checks) => {
        setMessages((all) =>
          all.map((m) => (m.role === "assistant" && m.content === content ? { ...m, checks } : m)),
        );
        const doubtful = checks.filter((check) => check.status !== "bestätigt").length;
        if (doubtful)
          toast.warning(
            doubtful === 1 ? t("Eine neue Quelle ist nicht bestätigt.") : t("{0} neue Quellen sind nicht bestätigt.", doubtful),
          );
      })
      .finally(() => setChecking(false));
    return proposal;
  };

  // The answer arrives long after the question: by then the project may be in another mode.
  const finishRef = useRef(finish);
  finishRef.current = finish;

  /** Switches changes on or off. False when not every one of them could be switched. */
  const setHunks = (hunks: Hunk[], applied: boolean): boolean => {
    const before = working();
    let next = before;
    let failed = 0;
    for (const hunk of hunks) {
      try {
        next = setHunk(next, hunk, applied);
      } catch {
        failed++;
      }
    }
    if (next !== before && !commit(next)) return false;
    if (failed) toast.error(t("Eine Stelle wurde inzwischen bearbeitet und blieb unverändert."));
    return failed === 0;
  };

  /** Adds a found source, or returns the key it already has in the project. Empty when it could not be added. */
  const citeSource = (item: LiteratureResult): string => {
    const current = working();
    const { files: next, key } = addToBib(current, item);
    return next === current || updateFiles(next) ? key : "";
  };

  const patchFile = (file: string, at: number, insert: string): boolean => {
    const current = working();
    const source = current[file] ?? "";
    return updateFiles({ ...current, [file]: source.slice(0, at) + insert + source.slice(at) });
  };

  /** Puts generated LaTeX at the cursor, or at the end of the document when no .tex file is open. */
  const insertLatex = (latex: string, done = t("LaTeX-Code eingefügt")) => {
    const view = editor.current;
    if (locked) {
      updateFiles(working());
      return;
    }
    // A cursor nobody has moved stands before \\documentclass, where nothing may be put.
    const at = view?.state.selection.main.head ?? 0;
    if (active.endsWith(".tex") && editorVisible && view && at >= textStart(working()[active] ?? "")) {
      acceptLatex(view, active, working(), { from: at, to: at }, latex, patchFile);
    } else {
      const pre = preparePreamble(working(), latex, [], active);
      if (pre.insert) patchFile(pre.file, pre.at, pre.insert);
      const target = active.endsWith(".tex") ? active : pre.file;
      const source = working()[target] ?? "";
      const end = source.lastIndexOf("\\end{document}");
      const position = end >= 0 ? end : source.length;
      patchFile(target, position, `${position && source[position - 1] !== "\n" ? "\n" : ""}${pre.snippet}\n`);
      pendingJump.current = { file: target, line: source.slice(0, position).split("\n").length };
      onFile(target);
    }
    toast.success(done);
  };

  const insertImage = (...names: string[]) =>
    insertLatex(
      names.map(figureSnippet).join("\n").trimEnd(),
      names.length === 1
        ? t("Abbildung mit {0} eingefügt", names[0])
        : t("{0} Abbildungen eingefügt", names.length),
    );

  /** Files dropped or pasted into the text: pictures become figures there, the rest joins the project. */
  const insertFiles = async (list: File[]) => {
    const project = opened.current;
    const { added, problems } = await readProjectFiles(list, working());
    for (const problem of problems) toast.error(problem);
    const names = Object.keys(added);
    // Reading takes a moment; by then another project may be open.
    if (!names.length || opened.current !== project) return;
    if (!updateFiles({ ...workingRef.current(), ...added })) return;
    const pictures = names.filter(isImageFile);
    if (pictures.length) insertImage(...pictures);
    else toast.success(names.length === 1 ? t("{0} geladen", names[0]) : t("{0} Dateien geladen", names.length));
  };

  const cursorLine = (): number | undefined => {
    const view = editor.current;
    return view && editorVisible && active.endsWith(".tex")
      ? view.state.doc.lineAt(view.state.selection.main.head).number
      : undefined;
  };

  /** What goes along with a typed message so that the model gets a complete request. */
  const briefOf = (text: string, withImage: boolean): Brief => {
    // Nothing is quoted from a file the visitor did not choose for the AI.
    const line = prefs.autoContext || context.includes(active) ? cursorLine() : undefined;
    const brief = briefFor({ text, files: working(), active, ...(line ? { line } : {}) });
    const wish = withImage ? imageWish(text) : "open";
    if (wish === "open") return brief;
    // The first line names the task, which the words alone would take for writing or drawing.
    const { label, task } = IMAGE_TASKS[wish];
    return { ...brief, label, lines: [t(task), ...brief.lines.slice(1)] };
  };

  const contextFor = (
    question: string,
    budget: number,
    extra: string[],
    source: Record<string, string> = working(),
  ) => {
    const line = cursorLine();
    return buildContext(source, {
      active,
      ...(line ? { line } : {}),
      question,
      budget,
      pinned: [...(prefs.autoContext ? pinned : context), ...extra],
      only: !prefs.autoContext,
    });
  };

  const openLiterature = (query: string) => {
    setLiteratureQuery(query);
    setSidebarTab("Literatur");
    setSidebar(true);
    setMobileTab("Dateien");
    setDialog(null);
  };

  const lastImages = useRef<{ images: ChatImage[]; names: string[]; project: number } | null>(null);

  /**
   * Asks the AI; `extra` files join the chosen context. Returns what the answer changes. `typed`
   * marks the visitor's own words, which get a brief; the app's own requests are complete already.
   */
  const send = async (
    text: string,
    attached: ChatImage[],
    extra: string[] = [],
    typed = false,
  ): Promise<Proposal | null> => {
    if (busy || abort.current) return null;
    if (!aiReady) {
      setDialog("settings");
      return null;
    }
    // "Füge es ein" right after a question about an image means that image.
    const last = lastImages.current;
    const asked = messages.filter((m) => m.role === "user").at(-1);
    const images = attached.length
      ? attached
      : last &&
          last.project === opened.current &&
          asked &&
          imagesOf(asked).join("\n") === last.names.join("\n") &&
          meansLastImages(text)
        ? last.images
        : [];
    const names = chatImageNames(images, working());
    const sent: SentImages | null = images.length
      ? {
          images: images.map((image, index) => ({ name: names[index] ?? image.name, file: image.file })),
          wish: imageWish(text),
        }
      : null;
    lastImages.current = sent && { images, names, project: opened.current };
    const own: Message = {
      role: "user",
      content: text,
      ...(typed ? {} : { app: true }),
      ...(sent ? { images: names } : {}),
    };
    let history: Message[] = [...messages, own];
    const next: Message[] = [...history, { role: "assistant", content: "" }];
    setMessages(next);
    setBusy(true);
    setChatOpen(true);
    setMobileTab("Editor & KI");
    const controller = new AbortController();
    abort.current = controller;
    // Every update draws the whole studio again. About twelve per second read as fluently as one per
    // screen refresh and leave the time in between to scrolling and typing.
    let latest = "";
    let timer = 0;
    const show = () => {
      timer = 0;
      setMessages([...history, { role: "assistant", content: latest }]);
    };
    // Only the model sees the brief and the note on the image; the chat keeps the visitor's words.
    const told = (seen = true, more = ""): Message[] => {
      const words = typed ? withBrief(text, briefOf(text, sent !== null)) : text;
      const note = sent ? imageNote(names, sent.wish, seen) : "";
      return [...messages, { role: "user", content: words + note + more }];
    };
    try {
      const request = {
        mode,
        messages: told(),
        images: images.map((image) => image.input),
        signal: controller.signal,
        onWait: tellWait,
        onToken: (content: string) => {
          latest = content;
          if (!timer) timer = window.setTimeout(show, 80);
        },
      };
      const questions = history.filter((m) => m.role === "user").slice(-2);
      const question = questions.map((m) => m.content).join("\n");
      // Only what the visitor asks looks into the papers, and only where the app picks the context.
      const papers =
        typed && prefs.autoContext && prefs.sourcePdfs ? await readSources(working()) : [];
      if (controller.signal.aborted) throw new DOMException("", "AbortError");
      const context = (budget: number) => {
        const passages = papers.length ? pickPassages(papers, question, budget / 4) : [];
        const quoted = passageContext(passages);
        if (papers.length) {
          const pages = new Map(
            passages.map((item) => [`${item.name} ${item.page}`, { file: item.name, page: item.page }]),
          );
          history = [
            ...messages,
            { ...own, ...(pages.size ? { passages: [...pages.values()] } : {}) },
          ];
        }
        const found = contextFor(
          question,
          (typed ? budget - BRIEF_ROOM : budget) - quoted.length,
          extra,
        );
        return quoted ? { ...found, text: `${found.text}\n\n${quoted}` } : found;
      };
      const ask = async () => {
        try {
          return await streamWithContext({ ...request, provider, apiKey, model }, context);
        } catch (error) {
          // Free plans count every image against a small limit; side by side they count as one.
          if (images.length < 2 || !tooLong(error)) throw error;
          const joined = await joinImages(request.images);
          return streamWithContext(
            {
              ...request,
              images: [joined],
              messages: told(true, "\n\nDie Bilder liegen nebeneinander in einem, Bild 1 links."),
              provider,
              apiKey,
              model,
            },
            context,
          );
        }
      };
      await ask().catch((error: unknown) => {
        // A model without eyes can still put the image where the text speaks of it.
        const blind = error instanceof AiError && [400, 404, 415, 422].includes(error.status);
        if (!sent || sent.wish !== "insert" || !blind) throw error;
        return streamWithContext(
          { ...request, images: [], messages: told(false), provider, apiKey, model },
          context,
        );
      });
      if (timer) window.clearTimeout(timer);
      return finishRef.current(history, latest, sent);
    } catch (error) {
      if (timer) window.clearTimeout(timer);
      if (latest) show();
      if (error instanceof Error && error.name === "AbortError") toast.info(t("Antwort gestoppt"));
      else {
        const message = readableError(error, t("KI-Anfrage fehlgeschlagen."));
        toast.error(message);
        setMessages((prev) =>
          prev.map((m, index) =>
            index === prev.length - 1
              ? { ...m, content: m.content ? `${m.content}\n\n[${t("Verbindung unterbrochen")}]` : message }
              : m,
          ),
        );
      }
    } finally {
      setBusy(false);
      abort.current = null;
    }
    return null;
  };

  /**
   * Typesets, lets the AI repair and typesets again until the PDF is right. All attempts happen on
   * a copy; what helped goes into the document at the end, in one message with every change.
   * `proposal` is an answer whose edits still wait for the visitor: it is checked as if accepted.
   */
  const runPdfCheck = async (proposal: Proposal | null = null) => {
    if (abort.current) return;
    if (locked) {
      updateFiles(working());
      return;
    }
    const start = proposal?.files ?? working();
    const project = opened.current;
    const main = documentMain;
    const controller = new AbortController();
    abort.current = controller;
    setPdfCheck({ phase: "latex", request: 0, steps: [] });
    setChatOpen(true);
    try {
      const result = await checkPdf({
        files: start,
        signal: controller.signal,
        typeset: (current, signal) => typeset(current, signal, { ...NORMAL_RUN, main }),
        onProgress: setPdfCheck,
        ask: async (prompt, current, about, signal) => {
          let answer = "";
          await streamWithContext(
            {
              provider,
              apiKey,
              model,
              mode: "LaTeX / TikZ",
              messages: [{ role: "user", content: prompt }],
              images: [],
              signal,
              onWait: tellWait,
              onToken: (text) => {
                answer = text;
              },
            },
            // The errors come with their lines, so little context is enough and saves quota.
            (budget) => contextFor(prompt, Math.min(budget, REPAIR_CONTEXT), about, current),
          );
          return answer;
        },
      });
      if (opened.current !== project) return;
      const hunks = hunksBetween(start, result.files);
      const { setHunks: place, prefs: now } = latest.current;
      const direct = !proposal && !now.reviewFirst && result.outcome !== "stopped";
      const placed = hunks.length > 0 && direct && place(hunks, true);
      // Shown is the PDF of the text in the document, not that of repairs still waiting.
      const run = placed || !hunks.length ? result.run : result.first;
      if (run && !proposal) pdf.accept(run);
      const summary = checkSummary(result, hunks.length, placed);
      setMessages((all) => [
        // Repairs of a waiting answer join its changes, so both are accepted together.
        ...(proposal && hunks.length
          ? all.map((m) =>
              m.role === "assistant" && m.content === proposal.content
                ? { ...m, changes: hunksBetween(proposal.before, result.files) }
                : m,
            )
          : all),
        {
          role: "assistant",
          content: proposal && hunks.length ? t("{0} Sie stehen oben im Vorschlag.", summary) : summary,
          pdfCheck: { outcome: result.outcome, steps: result.steps },
          ...(hunks.length && !proposal ? { changes: hunks } : {}),
        },
      ]);
      if (result.outcome === "clean") toast.success(t("PDF ohne Fehler"));
      else if (result.outcome !== "stopped")
        toast.warning(t("PDF-Prüfung beendet. Das Ergebnis steht im Chat."));
    } finally {
      abort.current = null;
      setPdfCheck(null);
    }
  };

  /** Checks an answer's changes with real LaTeX when that is switched on. */
  const checkAnswer = (proposal: Proposal | null) => {
    if (!proposal || !latest.current.prefs.pdfCheck) return false;
    pdf.withConsent(() => void latest.current.runPdfCheck(proposal.placed ? null : proposal));
    return true;
  };

  /** Repairs every error of the real LaTeX run and checks the result until it is right. */
  const fixAll = () => {
    if (!aiReady) setDialog("settings");
    else pdf.withConsent(() => void latest.current.runPdfCheck());
  };

  /** Lets the AI repair one error of the real LaTeX run, then typesets again to check the result. */
  const fixProblems = async (problems: LatexProblem[]) => {
    const now = working();
    const placed = problems.map((problem) => {
      const line = currentLine(problem, now[problem.file]);
      return line === undefined ? problem : { ...problem, line };
    });
    const proposal = await send(
      repairPrompt(placed, now),
      [],
      placed.map((problem) => problem.file),
    );
    if (!checkAnswer(proposal) && proposal?.placed) compilePdf();
  };
  latest.current = { setHunks, prefs, runPdfCheck };
  // The marks in the editor outlive a render, so their buttons always call the newest version.
  const fixRef = useRef(fixProblems);
  fixRef.current = fixProblems;
  const pdfProblems = pdf.report?.problems;
  const errorsOf = (file: string): ErrorMark[] =>
      (pdfProblems ?? []).flatMap((problem) => {
        const line = problem.file === file ? currentLine(problem, shown[file] ?? "") : undefined;
        return line === undefined
          ? []
          : [
              {
                line,
                message: problem.message,
                severity: problem.severity,
                ...(canRepair(problem) ? { onFix: () => void fixRef.current([problem]) } : {}),
              },
            ];
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const errorMarks = useMemo(() => errorsOf(active), [pdfProblems, active, shown[active]]);
  const besideErrors = useMemo(
    () => (besideFile ? errorsOf(besideFile) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pdfProblems, besideFile, besideFile && shown[besideFile]],
  );

  const exportAs = async (format: ExportFormat) => {
    if (format === "pdf") {
      // The question for consent and LaTeX's errors appear outside this dialog.
      setDialog(null);
      setMobileTab("Vorschau");
      downloadPdf();
      return;
    }
    const name = title.replace(/[^\p{L}\p{N}_-]+/gu, "-") || "projekt";
    try {
      let notes: string[] = [];
      if (format === "projekt") await deliverFile(await exportProject(files, messages), `${name}.zip`);
      else if (format === "word") {
        const { exportDocx } = await import("@/services/docx");
        const result = await exportDocx(asMain(files, documentMain));
        notes = result.notes;
        await deliverFile(result.blob, `${name}.docx`);
      } else if (format === "markdown") {
        const { exportMarkdown } = await import("@/services/markdown");
        const result = await exportMarkdown(asMain(files, documentMain));
        notes = result.notes;
        await deliverFile(result.blob, result.extension === "md" ? `${name}.md` : `${name}-markdown.zip`);
      } else {
        const blob = await zipSubmission(buildSubmission(asMain(files, documentMain), format).files);
        await deliverFile(blob, `${name}-${format}.zip`);
      }
      if (notes.length) toast.warning(notes.slice(0, 3).join(" "), { duration: 12_000 });
    } catch {
      toast.error(t("Export fehlgeschlagen. Bitte erneut versuchen."));
    }
  };

  const [importChoices, setImportChoices] = useState<ExportedProject[]>([]);
  const [importing, setImporting] = useState(false);
  const openImport = async (project: ExportedProject) => {
    setImporting(true);
    try {
      const next = await project.load();
      // An import opens as its own project instead of overwriting the open one.
      if (!(await local.release())) return;
      applyProject({ title: next.title, files: next.files, active: next.active, messages: [] });
      setImportChoices([]);
      setAccountDialog(null);
      showEditor();
      const notice = importNotice(next);
      if (notice) toast.warning(notice, { duration: 12_000 });
      else toast.success(t("Projekt importiert"));
      if (user) void cloud.saveCurrentSoon();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Import fehlgeschlagen."));
    } finally {
      setImporting(false);
    }
  };

  const addCitation = (item: LiteratureResult) => {
    const before = working();
    const { files: next, key, bib } = addToBib(before, item);
    const view = active.endsWith(".tex") && editorVisible ? editor.current : null;
    const at = view?.state.selection.main.head ?? -1;
    const source = before[active] ?? "";
    // Without a place in the text the source only goes into the list; at the end of the document
    // or in front of \\documentclass the citation would do harm.
    if (!view || at < textStart(source)) {
      if (next === before || updateFiles(next))
        toast.success(
          t("Quelle {0} steht in {1}. Zum Zitieren setze den Cursor in den Text und klicke noch einmal.", key, bib),
          { duration: 8000 },
        );
      return;
    }
    if (updateFiles(citeAt(before, item, active, at).files))
      toast.success(t("Quelle {0} eingefügt", key));
  };

  // Two states side by side, the document check, works around a source and an opened paper.
  const [compare, setCompare] = useState<{ version: string | null } | null>(null);
  const [checks, setChecks] = useState(false);
  const [handin, setHandin] = useState(false);
  const [claimCheck, setClaimCheck] = useState(false);
  const [related, setRelated] = useState<BibEntry | null>(null);
  const [paper, setPaper] = useState<{ name: string; page: number } | null>(null);
  const knownEntries = useMemo(
    () => (related ? bibFiles(shown).flatMap((name) => parseBib(shown[name] ?? "")) : []),
    [related, shown],
  );

  const tool = (value: string) => {
    if (value === "import") importInput.current?.click();
    else if (value === "compare") setCompare({ version: null });
    else if (value === "check") setChecks(true);
    else if (value === "handin") setHandin(true);
    else if (value === "claims") setClaimCheck(true);
    else if (value === "comments" || value === "versions") setCollabView(value);
    else if (value === "rename") {
      const view = editor.current;
      setRenaming(
        view && editorVisible
          ? symbolAt(active, view.state.doc.toString(), view.state.selection.main.head)
          : null,
      );
      setDialog(value);
    } else setDialog(value);
  };

  // The notification with "Rückgängig" outlives this render.
  const commitRef = useRef(commit);
  commitRef.current = commit;
  // Only people who may edit let the linked library write into the project on its own.
  const library = useLibrarySync({
    files: shown,
    read: workingRef,
    commit,
    paused: locked || suggesting || !canEditProject,
  });

  const importBib = (bibtex: string): BibImport => {
    const current = working();
    const name = mainBib(current);
    const merged = mergeBib(current[name] ?? "", bibtex);
    const { added, skipped, completed, renamed } = merged;
    if ((added || completed) && !updateFiles({ ...current, [name]: merged.text }))
      return { added: 0, skipped, completed: 0, renamed: [] };
    return { added, skipped, completed, renamed };
  };

  /** Repairs from the bibliography check, with a way back as long as those files stay untouched. */
  const applyChecked = (next: Record<string, string>, message: string) => {
    const before = working();
    const changed = Object.keys(next).filter((name) => next[name] !== before[name]);
    if (!changed.length) return;
    if (!commit(next)) return;
    toast.success(message, {
      duration: 10_000,
      action: {
        label: t("Rückgängig"),
        onClick: () => {
          const now = workingRef.current();
          if (changed.some((name) => now[name] !== next[name]))
            toast.error(t("Die Dateien wurden inzwischen geändert."));
          else commitRef.current({ ...now, ...Object.fromEntries(changed.map((name) => [name, before[name] ?? ""])) });
        },
      },
    });
  };

  const replaceEverywhere = (
    query: string,
    replacement: string,
    options: SearchOptions,
    scope: ReplaceScope,
  ) => {
    const { files: next, count, changed } = replaceInFiles(working(), query, replacement, options, scope);
    if (!count) toast.info(t("Diese Stelle wurde inzwischen geändert."));
    else
      applyChecked(
        next,
        count === 1
          ? t("Eine Stelle ersetzt")
          : changed === 1
            ? t("{0} Stellen in einer Datei ersetzt", count)
            : t("{0} Stellen in {1} Dateien ersetzt", count, changed),
      );
  };

  /** Lets the AI carry out a comment. Returns the changes it made, null when nothing was asked. */
  const solveComment = async (thread: Thread): Promise<ProposedDiff[] | null> => {
    if (!aiReady) {
      setCollabView(null);
      setDialog("settings");
      return null;
    }
    const request = commentRequest(thread, working());
    let answer = "";
    try {
      await streamChat({
        ...request,
        mode,
        images: [],
        signal: new AbortController().signal,
        onWait: tellWait,
        onToken: (text) => {
          answer = text;
        },
        provider,
        apiKey,
        model,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("KI-Anfrage fehlgeschlagen."));
      return null;
    }
    const { diffs, text } = parseAssistant(answer);
    let next = working();
    const done: ProposedDiff[] = [];
    for (const diff of diffs) {
      if (diff.file !== thread.file || !diff.original.trim()) continue;
      try {
        const exact = exactDiff(next, diff);
        next = applyDiff(next, exact);
        done.push(exact);
      } catch {
        /* The passage it wants to change is not there; nothing is changed for it. */
      }
    }
    if (!done.length) {
      toast.warning(
        diffs.length
          ? t("Die Änderung der KI passte nicht zum Text. Bitte versuche es noch einmal.")
          : text.slice(0, 300) || t("Die KI hat keine Änderung vorgeschlagen."),
        { duration: 10_000 },
      );
      return null;
    }
    if (!commit(next)) return null;
    if (done.length < diffs.length)
      toast.warning(t("{0} von {1} Änderungen passten nicht und wurden ausgelassen.", diffs.length - done.length, diffs.length));
    return done;
  };

  const decide = async (item: Suggestion, accept: boolean): Promise<void> => {
    const doc = live.docRef.current;
    if (!doc) return;
    if (accept && !placeSuggestions(doc, [item])[0]?.at) {
      toast.warning(t("Diese Stelle wurde inzwischen geändert. Der Vorschlag passt nicht mehr."));
      return;
    }
    // Decide first, so two people accepting at once do not put the text in twice.
    const first = await collab.decide(item.id, accept ? "accepted" : "rejected");
    if (first === false) toast.info(t("Darüber hat schon jemand anderes entschieden."));
    else if (first && accept && !applySuggestion(doc, item, new AcceptedFrom(item.author_name)))
      toast.error(t("Die Stelle wurde gerade geändert. Vorgeschlagen war: {0}", item.replacement), {
        duration: 20_000,
      });
  };

  const decideTracked = (list: TrackedChange[], accept: boolean) => {
    if (!tracking.decide(list, accept)) toast.info(t("Darüber hat schon jemand anderes entschieden."));
  };
  const chooseMode = (next: EditMode) => {
    setSuggestMode(next === "suggest");
    if (next === "track") tracking.track(true);
    else if (next === "edit" && tracking.everyone)
      toast.info(t("In diesem Projekt werden die Änderungen von allen verfolgt."), {
        action: { label: t("Für alle ausschalten"), onClick: () => tracking.trackEveryone(false) },
      });
    else if (next === "edit") tracking.track(false);
  };
  const nextTracked = (by: 1 | -1) => () => {
    const first = tracking.changes[0];
    if (!first) {
      toast.info(t("Es gibt keine verfolgten Änderungen."));
      return;
    }
    inEditor((view) => {
      if (stepChange(view, by)) return;
      const text = live.doc?.files()[first.file] ?? "";
      jumpTo({ file: first.file, line: text.slice(0, first.from).split("\n").length });
    })();
  };

  const handIn = async () => {
    const changes = draft.draft?.changes() ?? [];
    if (!changes.length) return;
    setHandingIn(true);
    if (await collab.suggest(changes)) {
      await draft.reset();
      toast.success(
        changes.length === 1 ? t("Änderung vorgeschlagen") : t("{0} Änderungen vorgeschlagen", changes.length),
      );
    }
    setHandingIn(false);
  };

  // A new editor whenever it has to work on another document.
  const editorKey = useMemo(
    () => (editorDoc ? crypto.randomUUID() : "local"),
    [editorDoc],
  );
  const visitComment = (item: PlacedThread) => {
    setCollabView(null);
    setCommentDraft(null);
    setTour(item.thread.id);
    jumpTo({ file: item.thread.file, line: item.line });
  };
  const visitThread = (thread: Thread) =>
    visitComment({ thread, line: locateComment(shown[thread.file] ?? "", thread.line, thread.quote) });
  // Mentions lead to their comment, also into another project.
  const [wanted, setWanted] = useState<Pick<Mention, "projectId" | "threadId"> | null>(null);
  const openMention = (mention: Mention) => {
    mentions.read([mention.id]);
    setWanted(mention);
    if (mention.projectId === cloud.projectId) showEditor();
    else openCloud(mention.projectId);
  };
  const mentions = useMentions(user?.id ?? null, (mention) =>
    toast.info(t("{0} hat dich erwähnt: {1}", mention.author, mention.body.slice(0, 140)), {
      duration: 10_000,
      action: { label: t("Ansehen"), onClick: () => openMentionRef.current(mention) },
    }),
  );
  const openMentionRef = useRef(openMention);
  openMentionRef.current = openMention;
  mentionSignal.current = mentions.reload;
  useEffect(() => {
    if (!wanted || home || wanted.projectId !== cloud.projectId || live.state !== "live") return;
    if (!collab.comments.length) return;
    setWanted(null);
    const thread = threads(collab.comments).find((item) => item.id === wanted.threadId);
    if (!thread) {
      toast.info(t("Diesen Kommentar gibt es nicht mehr."));
      return;
    }
    setCommentFilter({ ...ALL_OPEN, state: thread.resolved_at ? "all" : "open" });
    visitThread(thread);
    // Waits for the project and its comments; the rest is that of the render in which they came.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, home, cloud.projectId, live.state, collab.comments]);
  // Whoever has the comments of a project open has seen the mentions in it.
  const { list: mentionList, unread: unreadMentions, read: readMentions } = mentions;
  useEffect(() => {
    if (collabView !== "comments") return;
    const here = mentionList.filter((item) => item.projectId === cloud.projectId && unreadMentions.has(item.id));
    if (here.length) readMentions(here.map((item) => item.id));
  }, [collabView, mentionList, unreadMentions, readMentions, cloud.projectId]);

  const walkComments = () => {
    const first = filterThreads(threads(collab.comments), ALL_OPEN, user?.id ?? "", shown)[0];
    setCommentFilter(ALL_OPEN);
    if (first) visitComment(first);
    else toast.info(t("Es gibt keine offenen Kommentare."));
  };

  /** For everything that reads the whole project: the files after a pause in typing. */
  const settledFiles = useSettled(shown, 600, String(opened.current));
  /** For tools that look for the main file themselves: the document on show is the main one here. */
  const reading = handin || checks || dialog === "words";
  const ownFiles = useMemo(
    () => (reading ? asMain(shown, documentMain) : shown),
    [reading, shown, documentMain],
  );
  /** Noting the main file may add a line at the top, which the text itself does not have. */
  const ownLine = (file: string, line: number) => {
    const lines = (text = "") => text.split("\n").length;
    return Math.max(1, line - lines(ownFiles[file]) + lines(shown[file]));
  };
  const tourItems = useMemo(
    () =>
      tour
        ? filterThreads(threads(collab.comments), commentFilter, user?.id ?? "", settledFiles)
        : [],
    [tour, collab.comments, commentFilter, user?.id, settledFiles],
  );

  const tourBar = tour && tourItems.length > 0 && (
    <CommentTour
      items={tourItems}
      current={tour}
      userId={user?.id ?? ""}
      canResolve={({ thread }) =>
        live.canEdit || (live.role === "commenter" && thread.author_id === user?.id)
      }
      onGo={visitComment}
      onResolve={(id) => collab.resolve(id, true)}
      onList={() => setCollabView("comments")}
      onClose={() => setTour(null)}
    />
  );
  const showTabs = desk.tabs.length > 1;
  const editorOf = (file: string) => (
    <EditorPane
      key={`${file}:${editorKey}`}
      file={file}
      titled={!showTabs || besideFile !== null}
      content={shown[file] ?? ""}
      onChange={(value) => {
        if (filesRef.current[file] !== value) updateFiles({ ...filesRef.current, [file]: value });
      }}
      live={
        editorDoc
          ? { doc: editorDoc, ...(draftDoc && live.doc ? { original: live.doc } : {}) }
          : undefined
      }
      track={{
        name: nameOf,
        decide: () =>
          live.canEdit && !draftDoc ? (change, accept) => decideTracked([change], accept) : null,
      }}
      onLines={(top, bottom) => {
        if (file !== active) return;
        collab.showLines(file, top, bottom);
        tellPage("scroll");
      }}
      onOwnMove={(input) => {
        if (file !== active) return;
        stopFollowing();
        passingTab.current = null;
        leadFromEditor(input === "keydown" ? "caret" : input === "pointerdown" ? "both" : "scroll");
      }}
      readOnly={locked}
      above={
        leader && file === active && (
          <div className="follow-bar" style={{ borderColor: leader.color }} role="status">
            <Eye size={12} />
            <span>{t("Du folgst {0}. Sobald du selbst scrollst oder schreibst, endet das.", leader.name)}</span>
            <button className="text-button" onClick={stopFollowing}>
              {t("Nicht mehr folgen")}
            </button>
          </div>
        )
      }
      below={file === active ? tourBar : null}
      modeControl={
        cloud.projectId ? (
          <ModeControl
            role={live.role}
            state={live.state}
            suggesting={suggesting}
            tracking={tracking.on}
            count={draft.count}
            busy={handingIn}
            onMode={chooseMode}
            onHandIn={() => void handIn()}
            onDiscard={() => void draft.reset()}
          />
        ) : null
      }
      onView={(view) => onView(file, view)}
      selected={file === active ? selected : ""}
      onSelection={(text) => {
        if (file === active) setSelected(text);
      }}
      dock={dock}
      onDock={() => {
        setDock(dock === "bottom" ? "right" : "bottom");
        setChatOpen(true);
      }}
      onSwap={() => setSwapped(!swapped)}
      onFocusMode={compact ? undefined : () => setFocusMode(!focusMode)}
      focusMode={focusMode}
      split={besideFile !== null}
      onSplit={compact ? undefined : splitEditor}
      onCloseHalf={() => arrange(closeHalf(desk, file))}
      onTool={tool}
      onCompile={recompile}
      onSendSelection={() => {
        setChatSelection(selected);
        setChatOpen(true);
      }}
      onSidebar={() => setSidebar(true)}
      sidebarHidden={!sidebar}
      dirty={dirty}
      citeOptions={citeOptions}
      labels={labels}
      onShowInPreview={(line) => {
        if (pdf.mode === "draft") setPreviewFocus({ file, line, nonce: Date.now() });
        else if (!pdf.reveal(file, line)) toast.info(t("Diese Stelle steht nicht im PDF."));
        if (compact) setMobileTab("Vorschau");
      }}
      marks={file === active ? marks : (besideMarks ?? marks)}
      errors={file === active ? errorMarks : (besideErrors ?? errorMarks)}
      onCursor={(cursor, anchor, head) => {
        if (file !== active) return;
        tellPage("caret");
        const place = (at: number) => editorDoc?.anchor(file, at, at).from as Json;
        collab.announce({
          file,
          ...cursor,
          ...(editorDoc ? { anchor: place(anchor), head: place(head) } : {}),
        });
      }}
      onComment={
        cloud.projectId && live.role !== "viewer"
          ? (line, quote) => {
              setCommentDraft({ file, line, quote });
              setCollabView("comments");
            }
          : undefined
      }
      files={shown}
      aiReady={aiReady}
      onAsk={(request) => askOnce({ ...request, provider, apiKey, model, onWait: tellWait })}
      onAiSettings={() => setDialog("settings")}
      onCite={citeSource}
      onPatch={patchFile}
      onFiles={(change) => updateFiles(change(working()))}
      onFile={onFile}
      onDefinition={onDefinition}
      onBack={onBack}
      imageUrl={(name) =>
        isPrintOnlyFigure(name) ? figure(name, shown[name])?.url : imageUrl(name, shown[name])
      }
      figures={figures}
      onInsertImage={(name) => insertImage(name)}
      onInsertFiles={(list) => void insertFiles(list)}
    />
  );
  /** One file, or two side by side; clicking into a half makes it the one being worked in. */
  const half = (file: string) => (
    <div
      className="editor-half"
      data-split={besideFile ? true : undefined}
      data-active={(besideFile && file === active) || undefined}
      onPointerDownCapture={() => workIn(file)}
      onFocusCapture={() => workIn(file)}
      onDropCapture={() => workIn(file)}
    >
      {editorOf(file)}
    </div>
  );
  const [left, right] = besideFile
    ? desk.right
      ? [besideFile, active]
      : [active, besideFile]
    : [active, null];
  const editorPane = (
    <div className="editor-area">
      {showTabs && (
        <FileTabs
          desk={{ ...desk, beside: besideFile }}
          dirty={dirty}
          onOpen={onFile}
          onClose={(name) => arrange(closeTab(desk, name))}
        />
      )}
      <div className="editor-halves">
        {compact ? (
          half(active)
        ) : (
          <ResizablePanelGroup
            orientation="horizontal"
            resizeTargetMinimumSize={{ coarse: 24, fine: 8 }}
          >
            <ResizablePanel id="file-left" minSize="20%">
              {half(left)}
            </ResizablePanel>
            {right && (
              <>
                <ResizableHandle withHandle className="studio-resizer split-resizer" />
                <ResizablePanel id="file-right" defaultSize="50%" minSize="20%">
                  {half(right)}
                </ResizablePanel>
              </>
            )}
          </ResizablePanelGroup>
        )}
      </div>
    </div>
  );

  // Shown under the chat: what a question asked right now would send along.
  const autoContext = useMemo(
    () =>
      prefs.autoContext
        ? buildContext(settledFiles, { active, question: "", budget: contextBudget(provider), pinned })
        : null,
    [prefs.autoContext, settledFiles, active, provider, pinned],
  );
  const bibName = bibFile(files);
  const aiFiles = useMemo(
    () =>
      new Set(
        autoContext
          ? [
              ...autoContext.parts.map((part) => part.file),
              ...(autoContext.bibEntries && bibName ? [bibName] : []),
            ]
          : context,
      ),
    [autoContext, bibName, context],
  );
  const chatPane = (
    <ChatPane
      files={shown}
      context={prefs.autoContext ? pinned : context}
      onContext={(name) =>
        (prefs.autoContext ? setPinned : setContext)((prev) =>
          prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name],
        )
      }
      messages={messages}
      example={example}
      mode={mode}
      onMode={setMode}
      busy={busy}
      onSend={(text, images) => void send(text, images, [], true).then(checkAnswer)}
      onBrief={briefOf}
      pdfCheck={prefs.pdfCheck}
      onPdfCheck={(on) => setPrefs({ ...prefs, pdfCheck: on })}
      check={pdfCheck}
      onStop={() => abort.current?.abort()}
      onApply={apply}
      onRevert={revert}
      onCrossref={openLiterature}
      onCollapse={() => setChatOpen(false)}
      apiReady={aiReady}
      onSettings={() => setDialog("settings")}
      freeOffer={free.on}
      free={provider === "studio" ? free : null}
      selection={chatSelection}
      auto={autoContext}
      onAuto={(on) => setPrefs({ ...prefs, autoContext: on })}
      reviewFirst={prefs.reviewFirst}
      onReviewFirst={(on) => setPrefs({ ...prefs, reviewFirst: on })}
      onSetHunks={(list, applied) => {
        if (setHunks(list, applied) && applied) showChange(list);
      }}
      onJump={(file, line) => jumpTo({ file, line })}
      onSource={(name, page) => setPaper({ name, page })}
      checking={checking}
      onAddSource={(check: CiteCheck) => {
        if (!check.record) return;
        if (commit(addSource(working(), check.key, check.record)))
          toast.success(t("Quelle {0} steht jetzt in der .bib-Datei", check.key));
      }}
      onRemoveCite={(key) => {
        if (commit(removeCitation(working(), key)))
          toast.success(t("Beleg {0} entfernt", key));
      }}
    />
  );

  const pickPdf = (at: Parameters<typeof pdf.locate>[0]) => {
    const location = pdf.locate(at);
    if (location) jumpTo(location, true);
    else if (pdf.built?.sync)
      toast.info(t("Diese Stelle hat LaTeX selbst erzeugt, etwa ein Verzeichnis."));
  };
  /** What somebody reads in the PDF, here or in its own tab. */
  const readPdf = (at: PageRead) => {
    const found = pdf.reading(at);
    link.fromPage(found && { ...found, at: at.at, kind: "scroll" });
  };
  const pdfWindow = usePdfWindow(
    {
      title,
      data: pdf.built?.data ?? null,
      busy: pdf.busy,
      current: pdf.current,
      errors: pdf.report?.problems.filter((problem) => problem.severity === "error").length ?? 0,
      focus: pdf.focus,
    },
    {
      pick: pickPdf,
      read: readPdf,
      shown: (first) => {
        if (link.leader === "editor" || first) showInWindow.current(link.current());
      },
      compile: () => compilePdf(),
    },
  );
  const showInWindow = useRef<(place: LinkedPlace | null) => void>(() => undefined);
  showInWindow.current = (place) => pdfWindow.place(place && pdf.follow(place));
  const pdfInWindow = pdfWindow.open;
  useEffect(() => {
    if (!pdfInWindow) return;
    showInWindow.current(link.current());
    return link.onPlace((place) => showInWindow.current(place));
  }, [link, pdfInWindow, editorSettings.linked]);
  const setLinked = (linked: boolean) => {
    changeSettings({ linked });
    if (!linked) for (const view of views.current.values()) clearLinkedLine(view);
  };
  /** Shows the PDF in a tab of its own. Without consent nothing could be shown there. */
  const detachPdf =
    typeof BroadcastChannel === "undefined" || window.parent !== window
      ? undefined
      : () => {
          const open = () => {
            if (!pdfWindow.show()) {
              toast.error(t("Der Browser hat den neuen Tab blockiert. Bitte Pop-ups für diese Seite erlauben."));
              return;
            }
            if (layoutView === "pdf") setLayoutView("split");
            pdf.show("pdf");
          };
          if (hasPdfConsent()) open();
          else pdf.withConsent(open);
        };
  const present = () => {
    if (pdf.built) setTalk(true);
    else compilePdf(() => setTalk(true));
  };
  const previewPane = (
    <PreviewPane
      settings={{
        files: shown,
        main: documentMain,
        readOnly: locked,
        options: compileOptions,
        onOptions: setCompileOptions,
        onFiles: (next) => void commit(next),
        busy: pdf.busy,
        onStop: pdf.stop,
        onFresh: pdf.fresh,
      }}
      talk={talk}
      onTalk={setTalk}
      document={compiled}
      dirty={dirty}
      onJump={jumpTo}
      link={link}
      linked={editorSettings.linked}
      onLinked={setLinked}
      focus={previewFocus}
      onCompile={recompile}
      onRefresh={refreshDraft}
      onCheck={() => {
        compile();
        setDialog("layout");
      }}
      onPdf={downloadPdf}
      onLines={setPageLines}
      pdf={{
        mode: pdf.mode,
        onMode: pdf.show,
        onWithdraw: () => {
          // A running check would go on sending the project.
          if (pdfCheck) abort.current?.abort();
          pdf.withdraw();
          toast.success(t("Zustimmung zurückgezogen. Vor dem nächsten PDF fragt die App wieder."));
        },
        data: pdf.built?.data ?? null,
        synced: Boolean(pdf.built?.sync),
        current: pdf.current,
        busy: pdf.busy,
        report: pdf.report,
        focus: pdf.focus,
        onPick: pickPdf,
        onFollow: pdf.follow,
        onReading: pdf.reading,
        onDetach: detachPdf,
        onJump: (problem) =>
          jumpTo({
            file: problem.file,
            line: currentLine(problem, shown[problem.file]) ?? problem.line ?? 1,
          }),
        onFix: (problems) => void fixProblems(problems),
        onFixAll: fixAll,
        fixing: busy || pdfCheck !== null,
        onStop: () => abort.current?.abort(),
      }}
    />
  );

  const centerPane = (
    <div className="center-column">
      {chatOpen && dock === "bottom" ? (
        <ResizablePanelGroup
          orientation="vertical"
          resizeTargetMinimumSize={{ coarse: 24, fine: 8 }}
        >
          <ResizablePanel id="text" defaultSize="61%" minSize="25%">
            {editorPane}
          </ResizablePanel>
          <ResizableHandle withHandle className="studio-resizer vertical" />
          <ResizablePanel id="chat-below" defaultSize="39%" minSize="24%">
            {chatPane}
          </ResizablePanel>
        </ResizablePanelGroup>
      ) : (
        editorPane
      )}
      {!chatOpen && (
        <button className="reopen-chat" onClick={() => setChatOpen(true)}>
          <Sparkles size={13} />{t("KI-Assistent öffnen")}<ChevronDown size={12} />
        </button>
      )}
    </div>
  );

  /** Reads any project of the list; the open one as it stands in the workspace. */
  const readProject = async (id: string): Promise<ProjectData> => {
    if (id === OPEN_PROJECT || id === cloud.projectId) return projectRef.current;
    const project = cloud.projects.some((item) => item.id === id)
      ? await loadProject(id)
      : await readLocalProject(id);
    if (!project) throw new Error(t("Dieses Projekt existiert nicht mehr."));
    return {
      title: project.title,
      files: project.files,
      active: project.active,
      messages: project.messages,
    };
  };
  const withProject = (id: string, action: (project: ProjectData) => Promise<unknown>) => {
    // Without its images the open project would be copied incompletely.
    if (restoring) return;
    void readProject(id)
      .then(action)
      .catch((error) => toast.error(readableError(error, t("Projekt konnte nicht gelesen werden."))));
  };
  /** A template carries no chat; its name says what it is until the person changes it. */
  const saveTemplate = (id: string, save: (project: ProjectData) => Promise<boolean>) =>
    withProject(id, async (project) => {
      const taken = [...cloud.projects, ...local.projects].map((item) => item.title);
      const name = freeTitle(t("{0} (Vorlage)", project.title.replace(TEMPLATE_MARK, "")), taken);
      if (!(await save({ ...project, title: name, messages: [] }))) return;
      toast.success(t("„{0}“ liegt jetzt bei deinen Vorlagen", name));
    });
  const startFromTemplate = (id: string) =>
    withProject(id, async (project) => {
      const taken = [title, ...[...cloud.projects, ...local.projects].map((item) => item.title)];
      if (!(await local.release())) return;
      applyProject({
        ...project,
        title: freeTitle(project.title.replace(TEMPLATE_MARK, ""), taken),
        messages: [],
      });
      setDialog(null);
      showEditor();
      toast.success(t("Vorlage „{0}“ geöffnet", project.title));
      if (user) void cloud.saveCurrentSoon();
    });
  const renameCloud = (id: string, next: string) => {
    if (id === cloud.projectId && canEditProject) setTitle(next.trim() || t(DEFAULT_TITLE));
    void cloud.rename(id, next);
  };
  const deleteCloud = async (id: string) => {
    const wasOpen = id === cloud.projectId;
    const deleted = await cloud.remove(id);
    if (!deleted || !wasOpen) return;
    showHome();
    const next = cloud.projects.find((project) => project.id !== id);
    if (!next) {
      await localRef.current.replaceDeleted();
      return;
    }
    // An empty frame takes the deleted project's place, so opening the next one keeps nothing of it.
    const blank = { title: t(DEFAULT_TITLE), files: blankProject(), active: "main.tex", messages: [] };
    applyProject(blank);
    projectRef.current = blank;
    await cloud.open(next.id);
  };
  const loadInto = (id: string, open: boolean, list: File[]) => {
    if (open) {
      showEditor();
      void loadFiles(list);
    } else {
      waitingFiles.current = { id, files: list };
      void (cloud.projects.some((item) => item.id === id) ? cloud.open(id) : local.open(id)).then(
        (done) => {
          if (done) showEditor();
          else waitingFiles.current = null;
        },
      );
    }
  };
  const entry = (id: string, name: string, own: Partial<ProjectEntry>): ProjectEntry => ({
    id,
    shelfId: id,
    title: name,
    open: false,
    shared: false,
    inCloud: false,
    onOpen: () => openLocal(id),
    onRename: (next) => void local.rename(id, next),
    onLoadFiles: (list) => loadInto(id, own.open === true, list),
    onDuplicate: () => withProject(id, local.copy),
    onSaveTemplate: () => saveTemplate(id, local.saveTemplate),
    onUseTemplate: () => startFromTemplate(id),
    onDownload: () =>
      withProject(id, async (project) =>
        deliverFile(
          await exportProject(project.files, project.messages),
          `${project.title.replace(/[^\p{L}\p{N}_-]+/gu, "-") || "projekt"}.zip`,
        ),
      ),
    onDelete: () => void local.remove(id),
    ...own,
  });
  const projectEntries: ProjectEntry[] = [
    ...(cloud.projectId
      ? []
      : [
          entry(OPEN_PROJECT, title, {
            shelfId: localId ?? OPEN_PROJECT,
            open: true,
            onOpen: showEditor,
            onRename: setTitle,
            onDelete: () =>
              void local.replaceDeleted().then((done) => {
                if (!done) return;
                showHome();
                toast.success(t("Projekt gelöscht"));
              }),
          }),
        ]),
    ...cloud.projects
      .map((project) => {
        const open = project.id === cloud.projectId;
        return entry(project.id, open ? title : project.title, {
          open,
          shared: project.user_id !== user?.id,
          inCloud: true,
          updatedAt: project.updated_at,
          onOpen: open ? showEditor : () => openCloud(project.id),
          onRename: (next) => renameCloud(project.id, next),
          onDuplicate: () => withProject(project.id, cloud.copy),
          onSaveTemplate: () => saveTemplate(project.id, cloud.saveTemplate),
          onDelete: () => void deleteCloud(project.id),
        });
      }),
    ...local.projects.map((project) =>
      entry(project.id, project.title, { updatedAt: project.updated_at }),
    ),
  ].sort(
    (a, b) =>
      Number(b.open) - Number(a.open) || (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""),
  );
  const shelf = useShelf();
  const ownTemplates = projectEntries.filter(
    (project) => shelf.projects[project.shelfId]?.place === "template",
  );
  const projectsBusy = cloud.busy || local.busy || restoring || starting;

  const sidebarPane = (
    <Sidebar
      key={literatureQuery}
      title={title}
      onTitle={(next) => canEditProject && setTitle(next)}
      tab={sidebarTab}
      onTab={setSidebarTab}
      files={files}
      active={active}
      context={aiFiles}
      onFile={onFile}
      outline={outline}
      onReplace={locked ? undefined : replaceEverywhere}
      onJump={jumpTo}
      onSettings={() => setDialog("settings")}
      onCollapse={() => {
        setSidebar(false);
        setMobileTab("Editor & KI");
      }}
      onShare={() => setAccountDialog("share")}
      onProjects={showHome}
      project={projectEntries.find((project) => project.open)}
      projectsBusy={projectsBusy}
      onImportProject={() => importInput.current?.click()}
      onNewFile={() => setDialog("newfile")}
      onAddCitation={addCitation}
      onImportBib={importBib}
      onRelated={setRelated}
      sources={
        <SourcePdfs
          files={settledFiles}
          onUpload={(list, folder) => void loadFiles(list, folder)}
          onMove={(from, to) => fileActions.rename(from, to)}
          onOpen={(name, page) => setPaper({ name, page })}
          onCite={(key, page) => {
            const current = working();
            insertLatex(
              pageCitation(key, page, isEnglish(current[findMainFile(current)] ?? ""), citeCommand(current)),
              t("Zitat mit Seite {0} eingefügt", page),
            );
          }}
          onLink={(name, key) => updateFiles(linkSource(working(), name, key))}
          onAddSource={citeSource}
          onCheckClaims={() => tool("claims")}
          forAi={prefs.sourcePdfs}
          onForAi={(on) => setPrefs({ ...prefs, sourcePdfs: on })}
        />
      }
      onUpload={(list, folder) => void loadFiles(list, folder)}
      onInsertImage={(name) => insertImage(name)}
      fileActions={fileActions}
      messages={messages}
      literatureQuery={literatureQuery}
      searchRequest={searchRequest}
      inCloud={Boolean(cloud.projectId)}
      library={library}
    />
  );

  const workspacePanels = (
    <ResizablePanelGroup orientation="horizontal" resizeTargetMinimumSize={{ coarse: 24, fine: 8 }}>
      {swapped ? (
        <>
          <ResizablePanel id="preview" defaultSize="48%" minSize="25%">
            {previewPane}
          </ResizablePanel>
          <ResizableHandle withHandle className="studio-resizer" />
          <ResizablePanel id="editor" defaultSize="52%" minSize="25%">
            {centerPane}
          </ResizablePanel>
        </>
      ) : (
        <>
          <ResizablePanel id="editor" defaultSize="52%" minSize="25%">
            {centerPane}
          </ResizablePanel>
          <ResizableHandle withHandle className="studio-resizer" />
          <ResizablePanel id="preview" defaultSize="48%" minSize="25%">
            {previewPane}
          </ResizablePanel>
        </>
      )}
      {dock === "right" && chatOpen && (
        <>
          <ResizableHandle withHandle className="studio-resizer" />
          <ResizablePanel id="chat" defaultSize="30%" minSize="22%">
            {chatPane}
          </ResizablePanel>
        </>
      )}
    </ResizablePanelGroup>
  );

  /** The preview gives way to its own tab; hidden panels stay alive, so nothing is lost. */
  const paneView: LayoutView = focusMode || pdfWindow.open ? "editor" : layoutView;
  const chooseView = (next: LayoutView) => {
    if (pdfWindow.open) pdfWindow.close();
    setFocusMode(false);
    setLayoutView(next);
  };
  const inEditor = (action: (view: EditorView) => unknown) => () => {
    if (layoutView === "pdf") setLayoutView("split");
    setMobileTab("Editor & KI");
    const view = editor.current;
    if (!view) return;
    view.focus();
    action(view);
  };
  const isTexOpen = /\.(tex|ltx)$/i.test(active);
  const commands: PaletteCommand[] = [
    { group: t("Projekt"), label: t("Kompilieren"), keys: "S", run: recompile },
    { group: t("Projekt"), label: t("PDF herunterladen"), run: downloadPdf },
    { group: t("Projekt"), label: t("Neue Datei"), run: () => setDialog("newfile") },
    { group: t("Projekt"), label: t("Exportieren: PDF, Abgabe, arXiv, Word"), run: () => setDialog("share") },
    { group: t("Projekt"), label: t("Projekt importieren"), run: () => importInput.current?.click() },
    { group: t("Projekt"), label: t("Beispielprojekt öffnen"), run: openSample },
    { group: t("Projekt"), label: t("Teilen"), run: () => setAccountDialog("share") },
    { group: t("Projekt"), label: t("Meine Projekte"), run: showHome },
    ...(security
      ? [{ group: t("Konto"), label: t("Anmeldung und Sicherheit"), run: () => setAccountDialog("security") }]
      : []),
    ...(cloud.projectId
      ? [
          { group: t("Projekt"), label: t("Versionsverlauf"), run: () => setCollabView("versions") },
          { group: t("Projekt"), label: t("Änderungen je Person"), run: () => setCollabView("changes") },
          { group: t("Projekt"), label: t("Kommentare"), run: () => setCollabView("comments") },
          { group: t("Projekt"), label: t("Offene Kommentare durchgehen"), run: walkComments },
          { group: t("Projekt"), label: t("Nächste verfolgte Änderung"), run: nextTracked(1) },
          { group: t("Projekt"), label: t("Vorige verfolgte Änderung"), run: nextTracked(-1) },
          ...(live.canEdit
            ? [
                {
                  group: t("Projekt"),
                  label: tracking.on ? t("Änderungen nicht mehr verfolgen") : t("Änderungen verfolgen"),
                  run: () => chooseMode(tracking.on ? "edit" : "track"),
                },
              ]
            : []),
          ...here.map((peer) => ({
            group: t("Projekt"),
            label: following === peer.userId ? t("{0} nicht mehr folgen", peer.name) : t("{0} folgen", peer.name),
            run: () => followPerson(following === peer.userId ? null : peer.userId),
          })),
        ]
      : []),
    ...(teamChat.available
      ? [{ group: t("Projekt"), label: t("Team-Chat"), run: () => setTeamChatOpen(true) }]
      : []),
    { group: t("Projekt"), label: t("Wörter zählen"), run: () => setDialog("words") },
    { group: t("Projekt"), label: t("Dokument prüfen"), run: () => tool("check") },
    { group: t("Projekt"), label: t("Abgabe-Check"), run: () => tool("handin") },
    { group: t("Projekt"), label: t("Prüfregeln"), run: () => tool("rules") },
    { group: t("Projekt"), label: t("Belege prüfen"), run: () => tool("claims") },
    { group: t("Projekt"), label: t("Stände vergleichen"), run: () => tool("compare") },
    { group: t("Projekt"), label: t("Browser-Vorschau drucken"), run: () => window.print() },
    { group: t("Bearbeiten"), label: t("Suchen und ersetzen"), keys: "F", run: inEditor(openSearchPanel) },
    {
      group: t("Bearbeiten"),
      label: t("In allen Dateien suchen"),
      keys: "⇧F",
      run: () => {
        setSidebarTab("Dateien");
        setSidebar(true);
        setMobileTab("Dateien");
        setSearchRequest((count) => count + 1);
      },
    },
    {
      group: t("Bearbeiten"),
      label: t("Label oder Quelle umbenennen"),
      run: () => tool("rename"),
    },
    { group: t("Bearbeiten"), label: t("Gehe zu Zeile"), keys: "⇧L", run: inEditor(gotoLine) },
    {
      group: t("Bearbeiten"),
      label: t("Zur Definition springen"),
      run: inEditor((view) => goToDefinition(view, () => ({ file: active, files: shown }), onDefinition)),
    },
    { group: t("Bearbeiten"), label: t("Zurück zur vorherigen Stelle"), run: onBack },
    ...(isTexOpen
      ? [
          {
            group: t("Bearbeiten"),
            label: t("Zwischen \\begin und \\end springen"),
            keys: "⇧E",
            run: inEditor(jumpToOtherEnd),
          },
          {
            group: t("Bearbeiten"),
            label: t("Absatz auf {0} Zeichen umbrechen", editorSettings.lineWidth || 80),
            run: inEditor((view) => reflow(view, editorSettings.lineWidth || 80)),
          },
        ]
      : []),
    { group: t("Ansicht"), label: t("Editor und PDF"), run: () => chooseView("split") },
    { group: t("Ansicht"), label: t("Nur Editor"), run: () => chooseView("editor") },
    { group: t("Ansicht"), label: t("Nur PDF"), run: () => chooseView("pdf") },
    {
      group: t("Ansicht"),
      label: editorSettings.linked ? t("Editor und PDF trennen") : t("Editor und PDF verbinden"),
      run: () => setLinked(!editorSettings.linked),
    },
    {
      group: t("Ansicht"),
      label: compileOptions.lines
        ? t("Zeilennummern ausblenden")
        : t("Zeilennummern anzeigen"),
      run: () => setPageLines(!compileOptions.lines),
    },
    ...(detachPdf ? [{ group: t("Ansicht"), label: t("PDF in eigenem Tab"), run: detachPdf }] : []),
    {
      group: t("Ansicht"),
      label: focusMode ? t("Fokusmodus beenden") : t("Fokusmodus: nur der Text"),
      keys: "⇧Enter",
      run: () => setFocusMode(!focusMode),
    },
    ...(compact
      ? []
      : [
          {
            group: t("Ansicht"),
            label: desk.beside ? t("Nur eine Datei zeigen") : t("Zwei Dateien nebeneinander"),
            run: splitEditor,
          },
        ]),
    ...(desk.tabs.length > 1
      ? [
          { group: t("Ansicht"), label: t("Tab schließen"), run: () => arrange(closeTab(desk, active)) },
          { group: t("Ansicht"), label: t("Andere Tabs schließen"), run: () => arrange(closeOtherTabs(desk)) },
        ]
      : []),
    { group: t("Ansicht"), label: t("PDF präsentieren"), run: present },
    ...(isTexOpen
      ? [
          {
            group: t("Ansicht"),
            label: editorSettings.visual ? t("Zum Code wechseln") : t("Zum visuellen Editor wechseln"),
            run: () => changeSettings({ visual: !editorSettings.visual }),
          },
        ]
      : []),
    {
      group: t("Ansicht"),
      label: sidebar ? t("Seitenleiste schließen") : t("Seitenleiste öffnen"),
      run: () => setSidebar(!sidebar),
    },
    {
      group: t("Ansicht"),
      label: chatOpen ? t("KI-Assistent schließen") : t("KI-Assistent öffnen"),
      run: () => setChatOpen(!chatOpen),
    },
    ...(isTexOpen && !locked
      ? (
          [
            ["Gleichung", "\\begin{equation}\n  a = b\n\\end{equation}"],
            ["Aufzählung", "\\begin{itemize}\n  \\item \n\\end{itemize}"],
            ["Nummerierte Liste", "\\begin{enumerate}\n  \\item \n\\end{enumerate}"],
            ["Inhaltsverzeichnis", "\\tableofcontents"],
            ["Seitenumbruch", "\\newpage"],
          ] as const
        ).map(([label, latex]) => ({
          group: t("Einfügen"),
          label: t(label),
          run: () => insertLatex(latex),
        }))
      : []),
    { group: t("Einfügen"), label: t("Bild in LaTeX umwandeln"), run: () => setDialog("sketch") },
    { group: t("Hilfsmittel"), label: t("Zitations-Firewall"), run: () => setDialog("firewall") },
    { group: t("Hilfsmittel"), label: t("Konferenz-Konverter"), run: () => setDialog("conference") },
    {
      group: t("Hilfsmittel"),
      label: t("Neues Projekt aus Vorlage"),
      run: () => setDialog("templates"),
    },
    {
      group: t("Hilfsmittel"),
      label: t("Mit GitHub oder GitLab abgleichen"),
      run: () => setDialog("git"),
    },
    { group: t("Hilfsmittel"), label: t("API-Schlüssel"), run: () => setDialog("settings") },
  ];

  return (
    <div
      className={`studio-app view-${paneView}${focusMode && !home ? " focus-mode" : ""}`}
      data-testid="studio-ready"
    >
      <MathFonts />
      <header className="app-header">
        <div className="header-wordmark">
          <Link to={language === "en" ? "/en" : "/"} className="header-home" title={t("Zur Startseite")}>
            <StudioLogo small />
            <strong>scriptandria</strong>
          </Link>
          <span className="version-label">BETA</span>
        </div>
        {!home && (
          <>
            <button
              className="header-project-switch"
              title={t("Alle Projekte anzeigen")}
              onClick={showHome}
            >
              <ChevronLeft size={13} />
              <span>{t("Meine Projekte")}</span>
            </button>
            <div className="header-project">
              <span className="header-slash">/</span>
              <FileCode2 size={13} />
              <span>{title}</span>
            </div>
          </>
        )}
        <div className="header-actions">
          {!home && <span className="session-note" role="status">
            {!stored && cloudStatus !== "saving" && cloudStatus !== "saved" ? (
              <>
                <CloudAlert size={13} />{t("Nicht gespeichert · bitte als ZIP exportieren")}</>
            ) : !online ? (
              <>
                <CloudOff size={13} />{t("Offline · lokal gespeichert")}</>
            ) : cloudStatus === "saving" ? (
              <>
                <LoaderCircle size={13} className="animate-spin" />{t("Speichert…")}</>
            ) : cloudStatus === "saved" ? (
              <>
                <Cloud size={13} />{t("In Cloud gespeichert")}</>
            ) : cloudStatus === "error" ? (
              <>
                <CloudAlert size={13} />{t("Cloud nicht erreichbar · lokal gespeichert")}</>
            ) : (
              <>
                <CloudOff size={13} />{t("Lokal gespeichert")}</>
            )}
          </span>}
          {!home && cloud.projectId && (
            <>
              {here.length > 0 && (
                <span className="peer-stack" role="group" aria-label={t("Gerade im Projekt: {0}", here.map((peer) => peer.name).join(", "))}>
                  {here.slice(0, 4).map((peer) => (
                    <button
                      key={peer.userId}
                      className="peer-dot"
                      style={{ backgroundColor: peer.color }}
                      aria-pressed={following === peer.userId}
                      aria-label={following === peer.userId ? t("{0} nicht mehr folgen", peer.name) : t("{0} folgen", peer.name)}
                      title={[
                        t("{0} ist gerade hier{1}", peer.name, peer.file ? ` · ${peer.file}` : ""),
                        ...(collab.peers.some((tab) => tab.userId === peer.userId && tab.follows === ownId)
                          ? [t("Folgt dir gerade")]
                          : []),
                        following === peer.userId ? t("Klick: nicht mehr folgen") : t("Klick: beim Scrollen und Schreiben folgen"),
                      ].join("\n")}
                      onClick={() => followPerson(following === peer.userId ? null : peer.userId)}
                    >
                      {peerInitials(peer.name)}
                    </button>
                  ))}
                  {here.length > 4 && <span className="peer-dot more">+{here.length - 4}</span>}
                </span>
              )}
              {teamChat.available && (
                <button
                  className="privacy-button collab-button team-chat-button"
                  title={t("Team-Chat")}
                  aria-label={
                    teamChat.unread
                      ? t("Team-Chat, neue Nachrichten: {0}", teamChat.unread)
                      : t("Team-Chat")
                  }
                  aria-expanded={teamChatOpen}
                  onClick={() => setTeamChatOpen(!teamChatOpen)}
                >
                  <MessagesSquare size={13} />
                  {teamChat.unread > 0 && (
                    <span className="unread">{teamChat.unread > 99 ? "99+" : teamChat.unread}</span>
                  )}
                </button>
              )}
              <button className="privacy-button collab-button" title={t("Kommentare")} aria-label={t("Kommentare")} onClick={() => setCollabView("comments")}>
                <MessageSquare size={13} />
                {openComments.length > 0 && <span>{openComments.length}</span>}
              </button>
              <button className="privacy-button collab-button" title={t("Vorgeschlagene Änderungen")} aria-label={t("Vorgeschlagene Änderungen")} onClick={() => setCollabView("suggestions")}>
                <PencilLine size={13} />
                {suggestions.length + tracking.changes.length > 0 && (
                  <span>{suggestions.length + tracking.changes.length}</span>
                )}
              </button>
              <button className="privacy-button collab-button" title={t("Versionsverlauf")} aria-label={t("Versionsverlauf")} onClick={() => setCollabView("versions")}>
                <History size={13} />
              </button>
            </>
          )}
          <MentionsMenu
            list={mentions.list}
            unread={mentions.unread}
            title={(id) => cloud.projects.find((project) => project.id === id)?.title ?? t("Projekt")}
            onOpen={openMention}
            onReadAll={() => mentions.read(mentions.list.map((item) => item.id))}
          />
          {!home && !compact && (
            <LayoutMenu
              view={layoutView}
              onView={chooseView}
              detached={pdfWindow.open}
              onDetach={detachPdf}
              onAttach={pdfWindow.close}
              onFocus={() => setFocusMode(true)}
            />
          )}
          <LanguageSwitch />
          <ThemeMenu />
          <button
            className="privacy-button key-button"
            aria-label={t("API-Schlüssel")}
            onClick={() => setDialog("settings")}
          >
            <ShieldCheck size={13} />
            <span className="key-label">{t("API-Schlüssel")}</span>
            <span className={aiReady ? "online-dot" : "offline-dot"} />
          </button>
          {!home && (
            <button className="header-share" onClick={() => setDialog("share")}>{t("Exportieren")}<ArrowUpRight size={12} />
            </button>
          )}
          <AccountMenu
            user={user}
            ready={authReady}
            profile={cloud.profile}
            onOpen={setAccountDialog}
            onProjects={showHome}
            inProject={!home}
            security={security !== null}
            onSignOut={() => void cloud.signOut()}
          />
        </div>
      </header>
      {home ? (
        <ProjectHome
          projects={blankStart ? projectEntries.filter((project) => project.id !== OPEN_PROJECT) : projectEntries}
          busy={projectsBusy}
          loading={!authReady || (user !== null && !cloud.started)}
          known={local.loaded}
          signedIn={authReady ? user !== null : null}
          onNew={createProject}
          onImport={() => importInput.current?.click()}
          onTemplates={() => setDialog("templates")}
          onSample={openSample}
          onSignIn={() => setAccountDialog("auth")}
        />
      ) : (
      <>
      <nav className="mobile-tabs" aria-label={t("Arbeitsbereich")}>
        {(filesBeside ? ["Editor & KI", "Vorschau"] : ["Dateien", "Editor & KI", "Vorschau"]).map((tab) => (
          <button
            key={tab}
            className={view === tab ? "active" : ""}
            onClick={() => setMobileTab(tab)}
          >
            {tab === "Dateien" ? (
              <PanelLeft size={14} />
            ) : tab === "Vorschau" ? (
              <FileCode2 size={14} />
            ) : (
              <Sparkles size={14} />
            )}
            <span>{t(tab)}</span>
          </button>
        ))}
      </nav>
      <main className="workspace-layout">
        {!compact ? (
          <div className="desktop-workspace">
            <ResizablePanelGroup
              orientation="horizontal"
              resizeTargetMinimumSize={{ coarse: 24, fine: 8 }}
            >
              {sidebar && !focusMode && (
                <>
                  <ResizablePanel defaultSize="19%" minSize="15%" maxSize="28%">
                    {sidebarPane}
                  </ResizablePanel>
                  <ResizableHandle className="studio-resizer sidebar-resizer" />
                </>
              )}
              <ResizablePanel defaultSize={sidebar && !focusMode ? "81%" : "100%"} minSize="65%">
                {workspacePanels}
              </ResizablePanel>
            </ResizablePanelGroup>
          </div>
        ) : (
          <div className={filesBeside && sidebar ? "mobile-workspace with-files" : "mobile-workspace"}>
            {filesBeside && sidebar && <div className="beside-files">{sidebarPane}</div>}
            <div
              className="mobile-files"
              style={{ display: view === "Dateien" ? "block" : "none" }}
            >
              {view === "Dateien" && sidebarPane}
            </div>
            <div
              className="mobile-editor"
              style={{ display: view === "Editor & KI" ? "flex" : "none" }}
            >
              {view === "Editor & KI" && (
                <>
                  <div className="mobile-code">{editorPane}</div>
                  {chatOpen ? (
                    <div className="mobile-chat">{chatPane}</div>
                  ) : (
                    <button className="reopen-chat" onClick={() => setChatOpen(true)}>
                      <MessageSquare size={14} />{t("KI-Assistent öffnen")}</button>
                  )}
                </>
              )}
            </div>
            <div
              className="mobile-preview"
              style={{ display: view === "Vorschau" ? "block" : "none" }}
            >
              {view === "Vorschau" && previewPane}
            </div>
          </div>
        )}
      </main>
      </>
      )}
      <StudioDialogs
        dialog={dialog === "sketch" || dialog === "git" || dialog === "words" || dialog === "rename" || dialog === "rules" ? null : dialog}
        onClose={() => setDialog(null)}
        files={shown}
        main={documentMain}
        document={compiled}
        ai={ai}
        free={free}
        onSignIn={() => {
          setDialog(null);
          setAccountDialog("auth");
        }}
        onConfig={(next) => {
          setAi(next);
          saveAiConfig(next);
        }}
        onNewFile={(typed) => {
          let name: string;
          try {
            name = checkFileName(/\.[^./]+$/.test(typed) ? typed : `${typed}.tex`, files);
            if (isImageFile(name)) throw new Error(t("Bilder bitte hochladen."));
          } catch (error) {
            toast.error(readableError(error, t("Bitte einen anderen Dateinamen verwenden.")));
            return;
          }
          if (!updateFiles({ ...files, [name]: "" })) return;
          onFile(name);
          setDialog(null);
        }}
        onHandin={() => {
          setDialog(null);
          setHandin(true);
        }}
        onExport={exportAs}
        onConference={(format) => {
          setDialog(null);
          if (!aiReady) {
            setDialog("settings");
            toast.info(t("Trag einen API-Schlüssel ein, um einen Formatvorschlag zu erstellen."));
          } else
            void send(
              t("Konvertiere die Präambel von {0} für {1}. Gib eine überprüfbare diff-json-Änderung zurück. Erhalte den Inhalt und alle Zitationen.", findMainFile(files), format),
              [],
            ).then(checkAnswer);
        }}
        onLiterature={openLiterature}
        ownTemplates={ownTemplates}
        templatesBusy={projectsBusy}
        onTemplate={(template) => {
          // A template opens as its own project instead of overwriting the open one.
          void local.release().then((free) => {
            if (!free) return;
            applyProject({
              title: t(template.title),
              files: { ...template.files },
              active: "main.tex",
              messages: [],
            });
            setDialog(null);
            showEditor();
            toast.success(t("Vorlage „{0}“ geöffnet", t(template.name)));
            if (user) void cloud.saveCurrentSoon();
          });
        }}
        onFiles={applyChecked}
        onReset={() => {
          // A reset never overwrites a cloud project: it is detached first and stays in the cloud.
          void cloud.detach().then((free) => {
            if (!free) return;
            clearWorkspace();
            if (localId) void local.forget(localId).catch(() => undefined);
            applyProject({
              title: t(DEFAULT_TITLE),
              files: blankProject(),
              active: "main.tex",
              messages: [],
            });
            setMode(DEFAULT_MODE);
            setDialog(null);
            showHome();
            toast.success(t("Projekt zurückgesetzt"));
          });
        }}
        onRepair={(issues) => {
          setDialog(null);
          void send(
            t("Prüfe diese möglichen Layout-Probleme und schlage konkrete Reparaturen vor:\n{0}", issues.join("\n")),
            [],
          ).then(checkAnswer);
        }}
      />
      {!home && focusMode && (
        <button className="focus-exit" onClick={() => setFocusMode(false)}>
          {t("Fokusmodus beenden")}
        </button>
      )}
      <CommandPalette
        open={palette && !home}
        onClose={() => setPalette(false)}
        commands={commands}
        files={Object.keys(shown).sort(byFileName)}
        onFile={(name) => (isImageFile(name) ? insertImage(name) : onFile(name))}
      />
      <RenameDialog
        open={dialog === "rename"}
        onClose={() => setDialog(null)}
        files={shown}
        start={renaming}
        onRename={(symbol, to) => {
          const { files: next, count } = renameSymbol(working(), symbol, to);
          setDialog(null);
          applyChecked(
            next,
            count === 1
              ? t("„{0}“ heißt jetzt „{1}“, an einer Stelle geändert", symbol.name, to)
              : t("„{0}“ heißt jetzt „{1}“, an {2} Stellen geändert", symbol.name, to, count),
          );
        }}
      />
      <ImageViewer
        files={shown}
        images={Object.keys(shown).filter(isImageFile).sort(byFileName)}
        name={figureShown}
        onName={setFigureShown}
        onInsert={(name) => insertImage(name)}
        onDownload={fileActions.download}
      />
      <WordCountDialog open={dialog === "words"} onClose={() => setDialog(null)} files={ownFiles} />
      <CheckRulesDialog
        open={dialog === "rules"}
        onClose={() => setDialog(null)}
        files={shown}
        readOnly={locked}
        onFiles={(change) => updateFiles(change(working()))}
      />
      <PdfConsentDialog
        open={pdf.asking}
        onClose={pdf.decline}
        onPrint={() => {
          pdf.decline();
          window.print();
        }}
        onAgree={pdf.agree}
      />
      <input
        type="file"
        accept=".zip,.tex,.bib,.cls,.sty,.bst,.png,.jpg,.jpeg,.svg,.webp,.pdf,.eps"
        multiple
        className="hidden"
        ref={importInput}
        aria-label={t("Projekt importieren")}
        onChange={(e) => {
          const uploads = Array.from(e.target.files ?? []);
          if (!uploads.length) return;
          void findProjects(uploads)
            .then((projects) => {
              const [only, ...more] = projects;
              if (only && !more.length) return openImport(only);
              setImportChoices(projects);
              return undefined;
            })
            .catch((error) =>
              toast.error(error instanceof Error ? error.message : t("Import fehlgeschlagen.")),
            );
          e.target.value = "";
        }}
      />
      <Dialog open={importChoices.length > 0} onOpenChange={(open) => !open && setImportChoices([])}>
        <DialogContent className="studio-dialog">
          <DialogHeader>
            <DialogTitle>{t("Welches Projekt möchtest du öffnen?")}</DialogTitle>
            <DialogDescription>{t("Der Export enthält {0} Projekte. Für ein weiteres lädst du dieselbe Datei später noch einmal hoch.", importChoices.length)}</DialogDescription>
          </DialogHeader>
          <ProjectPicker
            projects={importChoices}
            busy={importing}
            onPick={(project) => void openImport(project)}
          />
        </DialogContent>
      </Dialog>
      <div className="print-document">
        <article className="print-paper">
          <Html as="h1" html={compiled.title} />
          <Html className="print-author" html={compiled.author} />
          <Html className="print-date" html={compiled.date} />
          {compiled.abstract && (
            <section className="print-abstract">
              <h4>{compiled.english ? "Abstract" : "Zusammenfassung"}</h4>
              <Html as="p" html={compiled.abstract} />
            </section>
          )}
          <PaperBody className="print-body" blocks={compiled.blocks} />
        </article>
      </div>
      <AccountDialogs
        dialog={accountDialog}
        onClose={() => setAccountDialog(null)}
        user={user}
        locked={codeMissing}
        security={security}
        profile={cloud.profile}
        projects={cloud.projects}
        activeId={cloud.projectId}
        owner={cloud.owner}
        onOpen={setAccountDialog}
        busy={cloud.busy}
        offer={cloud.offer}
        localTitle={title}
        onSaveLocal={() => void cloud.saveCurrent()}
        onDismissOffer={cloud.dismissOffer}
        onOpenProject={openCloud}
        onDeleteAccount={async (password, wipe, proof) => {
          await cloud.deleteAccount(password, proof);
          setAccountDialog(null);
          if (!wipe) {
            toast.success(t("Dein Konto ist gelöscht. Das geöffnete Projekt bleibt in diesem Browser."));
            return;
          }
          await clearBrowserData();
          // Starts afresh, so nothing still in memory is saved back.
          window.location.replace(window.location.pathname);
        }}
        onHandedOver={cloud.refresh}
        join={joining?.info ?? null}
        onJoin={() => joining && joinRef.current(joining.token, joining.info)}
        onDecline={() => {
          forgetLink();
          setAccountDialog(null);
        }}
        linkWaiting={linksArrived > 0 && !user}
        onSaveProfile={(next) => void cloud.updateProfile(next).then(() => setAccountDialog(null))}
      />
      <GitDialog
        open={dialog === "git"}
        onClose={() => setDialog((current) => (current === "git" ? null : current))}
        blocked={
          !canEditProject
            ? t("Du kannst dieses Projekt nur lesen oder kommentieren.")
            : suggesting
              ? t("Wechsle vom Vorschlagen zum Bearbeiten, um abzugleichen.")
              : locked || restoring
                ? t("Das Projekt wird gerade verbunden. Bitte gleich noch einmal versuchen.")
                : ""
        }
        project={{
          projectId: cloud.projectId,
          read: () => filesRef.current,
          apply: (next) => commitRef.current(next),
          openProject: async (next, connect) => {
            if (!(await local.release())) return false;
            applyProject({ ...next, messages: [] });
            connect();
            if (user) void cloud.saveCurrentSoon();
            return true;
          },
        }}
      />
      <SketchDialog
        open={dialog === "sketch"}
        onClose={() => setDialog((current) => (current === "sketch" ? null : current))}
        ready={aiReady}
        company={companyOf(provider)}
        onSettings={() => setDialog("settings")}
        onAsk={(request) => askOnce({ ...request, provider, apiKey, model, onWait: tellWait })}
        onInsert={insertLatex}
      />
      {compare && !home && (
        <CompareDialog
          title={title}
          files={shown}
          projectId={cloud.projectId}
          version={compare.version}
          {...(PDF_SERVICE.own ? { onPdf: saveDifferences } : {})}
          onClose={() => setCompare(null)}
        />
      )}
      <DocumentCheck
        key={`check-${opened.current}`}
        open={checks && !home}
        onOpen={setChecks}
        files={ownFiles}
        company={ownAi ? companyOf(provider) : null}
        budget={contextBudget(provider)}
        readOnly={locked}
        onAsk={(request) => askOnce({ ...request, provider, apiKey, model, onWait: tellWait })}
        onSettings={() => {
          setChecks(false);
          setDialog("settings");
        }}
        onJump={(file, line) => jumpTo({ file, line: ownLine(file, line) })}
        onApply={apply}
      />
      <HandinCheck
        key={`handin-${opened.current}`}
        project={openId ?? "open"}
        open={handin && !home}
        onOpen={setHandin}
        files={ownFiles}
        readOnly={locked}
        pdf={pdf.current ? pdf.built : null}
        setting={pdf.busy}
        onTypeset={() => pdf.compile(undefined, true)}
        onJump={(file, line) => jumpTo({ file, line: ownLine(file, line) })}
        onApply={apply}
        onPackage={() => {
          setHandin(false);
          setDialog("share");
        }}
      />
      <ClaimCheck
        key={`claims-${opened.current}`}
        open={claimCheck && !home}
        onOpen={setClaimCheck}
        files={settledFiles}
        english={isEnglish(settledFiles[findMainFile(settledFiles)] ?? "")}
        company={ownAi ? companyOf(provider) : null}
        budget={contextBudget(provider)}
        readOnly={locked}
        onAsk={(request) => askOnce({ ...request, provider, apiKey, model, onWait: tellWait })}
        onSettings={() => {
          setClaimCheck(false);
          setDialog("settings");
        }}
        onJump={(file, line) => jumpTo({ file, line })}
        onApply={apply}
        onUpload={(list, folder) => void loadFiles(list, folder)}
        onOpenPaper={(name, page) => setPaper({ name, page })}
        auto={prefs.autoClaims}
        onAuto={(on) => setPrefs({ ...prefs, autoClaims: on })}
      />
      {related && !home && (
        <RelatedDialog
          key={related.key}
          entry={related}
          entries={knownEntries}
          onAdd={(item) => {
            const key = citeSource(item);
            if (key) toast.success(t("Quelle {0} steht jetzt in der .bib-Datei", key));
          }}
          onClose={() => setRelated(null)}
        />
      )}
      {paper && !home && shown[paper.name] !== undefined && (
        <SourceViewer
          key={`${paper.name} ${paper.page}`}
          files={shown}
          at={paper}
          onClose={() => setPaper(null)}
        />
      )}
      {teamChatOpen && teamChat.available && !home && cloud.projectId && (
        <TeamChat
          key={cloud.projectId}
          chat={teamChat}
          userId={user?.id ?? ""}
          owner={cloud.owner}
          onShare={() => setAccountDialog("share")}
          onClose={() => setTeamChatOpen(false)}
        />
      )}
      <CollabPanel
        view={collabView}
        onClose={() => {
          setCollabView(null);
          setCommentDraft(null);
        }}
        projectId={cloud.projectId}
        title={title}
        files={files}
        userId={user?.id ?? ""}
        owner={cloud.owner}
        canEdit={live.canEdit}
        canComment={live.role !== "viewer"}
        canRestore={live.state === "live" && live.canEdit && !suggesting}
        suggesting={suggesting}
        suggestions={suggestions}
        tracking={{
          changes: tracking.changes,
          everyone: tracking.everyone,
          onEveryone: live.canEdit ? tracking.trackEveryone : null,
          onDecide: decideTracked,
          name: nameOf,
        }}
        people={others}
        onDecide={decide}
        onWithdraw={async (id) => void (await collab.withdraw(id))}
        onSolve={locked ? undefined : solveComment}
        onRevert={revert}
        comments={collab.comments}
        draft={commentDraft}
        onDraftDone={() => setCommentDraft(null)}
        onAdd={collab.comment}
        onResolve={collab.resolve}
        onDelete={collab.remove}
        onView={setCollabView}
        filter={commentFilter}
        onFilter={setCommentFilter}
        onVisit={visitThread}
        noteChanges={noteOwnChanges}
        onJump={(file, line) => {
          setCollabView(null);
          setCommentDraft(null);
          jumpTo({ file, line });
        }}
        onCompare={(version) => {
          setCollabView(null);
          setCompare({ version });
        }}
        onRestore={(restored) => {
          const nextActive = restored[active] !== undefined ? active : findMainFile(restored);
          if (!updateFiles(restored)) return;
          if (nextActive !== active) onFile(nextActive);
          setCompiled(build(restored));
          setCollabView(null);
        }}
      />
      <Toaster theme={theme} position="bottom-center" richColors />
    </div>
  );
}
