import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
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
  History,
  PencilLine,
} from "lucide-react";
import { EditorView } from "@codemirror/view";
import { Toaster, toast } from "sonner";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable";
import { EditorPane } from "./EditorPane";
import { PreviewPane, type SourceLocation } from "./PreviewPane";
import { Sidebar, StudioLogo } from "./Sidebar";
import { ChatPane } from "./ChatPane";
import { StudioDialogs } from "./StudioDialogs";
import { MathFonts } from "./MathFonts";
import { AccountDialogs, AccountMenu, type AccountDialog } from "./AccountDialogs";
import { useCloud } from "./useCloud";
import { useCollab, type CollabSignal } from "./useCollab";
import { useDraft, useLive } from "./useLive";
import { ModeControl } from "./ModeControl";
import { CollabPanel, type CollabView, type CommentDraft } from "./CollabPanel";
import type { RemoteMarks } from "./collab-editor";
import { locateComment, type Thread } from "@/services/comments";
import { commentRequest } from "@/services/comment-ai";
import { LOCAL, type LiveDoc } from "@/services/live-doc";
import type { Json } from "@/integrations/supabase/types";
import { saveLiveMarker } from "@/services/live-store";
import { applySuggestion, placeSuggestions, type Suggestion } from "@/services/suggestions";
import { people, peerInitials, type Peer } from "@/services/presence";
import { PdfDialogs, type PdfState } from "./PdfDialogs";
import { PdfError, compilePdf, hasPdfConsent, savePdfConsent } from "@/services/pdf";
import { useAuth } from "@/hooks/use-auth";
import { useOnline } from "@/hooks/use-online";
import { readableError } from "@/lib/readable-error";
import type { ProjectData } from "@/services/cloud";
import { collectLabels, compileProject, parseOutline } from "@/services/compiler";
import { parseBib } from "@/services/bibliography";
import {
  MAX_IMAGE_BYTES,
  dataUrlToBlob,
  figureSnippet,
  imageSignature,
  isImageDataUrl,
  isImageFile,
  readImageFile,
  safeImageName,
  splitFiles,
} from "@/services/assets";
import { starterFiles, introductionOriginal, introductionImproved } from "@/services/starter";
import {
  applyDiff,
  parseAssistant,
  revertDiff,
  type Message,
  type ProposedDiff,
  type ImageInput,
} from "@/services/gemini";
import { PROVIDERS, streamChat } from "@/services/ai";
import { supabase } from "@/integrations/supabase/client";
import { mergeBib, toBibTex, type LiteratureResult } from "@/services/citations";
import { exportProject, deliverFile } from "@/services/project";
import {
  clearPendingImport,
  findMainFile,
  peekPendingImport,
  readExport,
  skippedNotice,
} from "@/services/migrate";
import {
  WORKSPACE_STORAGE_KEY,
  assetsElsewhere,
  clearWorkspace,
  distrustCloudLink,
  loadCloudLink,
  loadAiConfig,
  loadLayout,
  loadStoredAssets,
  loadWorkspace,
  saveAiConfig,
  saveLayout,
  saveWorkspace,
  storeAssets,
} from "@/services/workspace-storage";

const DEFAULT_TITLE = "Neues Projekt";
const DEFAULT_MODE = "Gutachter (Streng)";

/** Where a person's cursor is in this copy of the document, if it knows the place. */
function exact(doc: LiveDoc | null, file: string, peer: Peer) {
  if (!doc || !peer.anchor || !peer.head) return {};
  const anchor = doc.resolve(file, { from: peer.anchor, to: peer.anchor });
  const head = doc.resolve(file, { from: peer.head, to: peer.head });
  return anchor && head ? { at: { anchor: anchor.from, head: head.from } } : {};
}

const exampleDiff: ProposedDiff = {
  file: "main.tex",
  title: "Einleitung präzisieren",
  original: introductionOriginal,
  replacement: introductionImproved,
  reason:
    "Ein konkreterer Einstieg verbindet den wissenschaftlichen Kontext mit deiner Forschungsfrage. Dies ist ein Beispielvorschlag, keine KI-generierte Antwort.",
};

export default function Workspace() {
  // Read synchronously (this component only renders in the browser) so the editor
  // mounts with the saved project instead of the starter files.
  // A project handed over by the move page ("/umzug") opens instead of the saved one.
  const [handedOver] = useState(peekPendingImport);
  const [saved] = useState(() =>
    handedOver
      ? { ...loadWorkspace(), files: handedOver.files, active: handedOver.active, title: handedOver.title, messages: [] }
      : loadWorkspace(),
  );
  useEffect(() => {
    if (!handedOver) return;
    clearPendingImport();
    const notice = skippedNotice(handedOver.skipped);
    if (notice) toast.warning(notice, { duration: 12_000 });
    else toast.success("Projekt importiert");
  }, [handedOver]);
  const [savedLayout] = useState(loadLayout);
  const [files, setFiles] = useState<Record<string, string>>(
    () => saved?.files ?? { ...starterFiles },
  );
  const [restoring, setRestoring] = useState(() => !handedOver && assetsElsewhere());
  const [active, setActive] = useState(saved?.active ?? "main.tex");
  const [title, setTitle] = useState(saved?.title ?? DEFAULT_TITLE);
  const [sidebarTab, setSidebarTab] = useState("Dateien");
  const [mobileTab, setMobileTab] = useState("Editor & KI");
  // Between phone and desktop width the file list sits beside the editor instead of behind a tab.
  const [roomy, setRoomy] = useState(false);
  const [sidebar, setSidebar] = useState(savedLayout.sidebar);
  const [dock, setDock] = useState<"bottom" | "right">(savedLayout.dock);
  const [swapped, setSwapped] = useState(savedLayout.swapped);
  const [chatOpen, setChatOpen] = useState(true);
  const [dialog, setDialog] = useState<string | null>(null);
  // Images reach the preview as short blob URLs, so recompiling never copies megabytes of image data.
  const assetUrls = useRef(new Map<string, { data: string; url: string }>());
  const build = useCallback(
    (source: Record<string, string>) =>
      compileProject(source, {
        assetUrl: (name) => {
          const data = source[name];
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
        },
      }),
    [],
  );
  const [compiled, setCompiled] = useState(() => build(files));
  const [previewFocus, setPreviewFocus] = useState<(SourceLocation & { nonce: number }) | null>(
    null,
  );
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState("");
  const [chatSelection, setChatSelection] = useState("");
  const [context, setContext] = useState(["main.tex", "references.bib"]);
  const [mode, setMode] = useState(saved?.mode ?? DEFAULT_MODE);
  const [messages, setMessages] = useState<Message[]>(saved?.messages ?? []);
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useState(loadAiConfig);
  const provider = ai.provider;
  const apiKey = ai.keys[provider] ?? "";
  const model = ai.models[provider] ?? "";
  const [accountDialog, setAccountDialog] = useState<AccountDialog>(null);
  const [searchRequest, setSearchRequest] = useState(0);
  const [literatureQuery, setLiteratureQuery] = useState("");
  const [compact, setCompact] = useState(false);
  const editor = useRef<EditorView | null>(null);
  const abort = useRef<AbortController | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const pendingJump = useRef<SourceLocation | null>(null);
  const storageOk = useRef({ text: true, images: true });
  const filesRef = useRef(files);
  filesRef.current = files;

  // Image URLs are not revoked here: the rendered preview still points at them until the page closes.
  useEffect(() => () => abort.current?.abort(), []);

  // Persist layout settings
  useEffect(() => {
    saveLayout({ dock, swapped, sidebar });
  }, [dock, swapped, sidebar]);

  // Opens the connection to the AI provider ahead of the first question, which saves its setup time.
  useEffect(() => {
    if (!apiKey || !provider) return;
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = new URL(PROVIDERS[provider].base ?? "https://generativelanguage.googleapis.com").origin;
    document.head.appendChild(link);
    return () => link.remove();
  }, [provider, apiKey]);

  // An invitation link opens the sign-in for guests and the project list for signed-in people.
  const invited = useRef(new URLSearchParams(window.location.search).has("einladung"));

  // Persist files, active file, title, mode & chat history on every change (not for every word
  // of a streaming answer: that would rewrite the whole project many times per second)
  useEffect(() => {
    if (busy) return;
    const ok = saveWorkspace({ files, active, title, messages, mode });
    if (!ok && storageOk.current.text)
      toast.warning("Der Browser konnte das Projekt nicht lokal speichern. Bitte als ZIP exportieren.");
    storageOk.current.text = ok;
  }, [files, active, title, messages, mode, busy]);

  // Persist uploaded images separately, only when one is added, replaced or removed
  const images = imageSignature(files);
  useEffect(() => {
    if (restoring) return;
    void storeAssets(filesRef.current).then((ok) => {
      if (!ok && storageOk.current.images)
        toast.warning(
          "Die Bilder sind zu groß für den lokalen Speicher und gehen beim Neuladen verloren. Bitte als ZIP exportieren.",
        );
      storageOk.current.images = ok;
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
        toast.warning("Die Bilder dieses Projekts waren nicht mehr im Browser gespeichert.");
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
        "Das Studio ist in einem zweiten Tab geöffnet. Lokal bleibt nur der Stand, der zuletzt bearbeitet wurde. Bitte nur in einem Tab schreiben.",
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
      abort.current?.abort();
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
  const { user, ready: authReady } = useAuth();
  const online = useOnline();
  const projectData = useMemo(
    () => ({ title, files, active, messages }),
    [title, files, active, messages],
  );
  // Presence, comments and versions of the open cloud project. The live channel belongs to
  // useCloud, which hands over what it hears.
  const collabSignal = useRef<CollabSignal>(() => undefined);
  const liveRef = useRef<Pick<ReturnType<typeof useLive>, "signal" | "flush"> | null>(null);
  const cloud = useCloud({
    user,
    data: projectData,
    apply: applyProject,
    onSignal: (event, payload) => {
      if (event === "presence" || event === "comment" || event === "suggestion")
        collabSignal.current(event, payload);
      else liveRef.current?.signal(event, payload);
    },
    beforeLeave: async () => liveRef.current?.flush(),
    ready: !restoring,
  });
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
  // A file someone else deleted cannot stay open.
  useEffect(() => {
    if (files[active] === undefined) setActive(findMainFile(files));
  }, [files, active]);

  // Suggest mode: everything typed goes into a private copy until it is handed in.
  const [suggestMode, setSuggestMode] = useState(false);
  const [handingIn, setHandingIn] = useState(false);
  const suggesting =
    live.state === "live" && (live.role === "commenter" || (live.canEdit && suggestMode));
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
  });
  collabSignal.current = collab.signal;
  const here = useMemo(() => people(collab.peers), [collab.peers]);
  const [collabView, setCollabView] = useState<CollabView>(null);
  const [commentDraft, setCommentDraft] = useState<CommentDraft | null>(null);
  const openComments = collab.comments.filter((item) => !item.parent_id && !item.resolved_at);
  const activeText = shown[active] ?? "";
  const editorDoc = draftDoc ?? live.doc;
  const suggestions = useMemo(
    () => (live.doc ? placeSuggestions(live.doc, collab.suggestions) : []),
    // `files` changes with every edit of the document, and with it the places.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [live.doc, collab.suggestions, files],
  );
  const marks = useMemo<RemoteMarks>(
    () => ({
      cursors: collab.peers
        .filter((peer) => peer.file === active)
        .map((peer) => ({
          id: peer.client,
          name: peer.name,
          color: peer.color,
          line: peer.line,
          col: peer.col,
          toLine: peer.toLine,
          toCol: peer.toCol,
          ...exact(editorDoc, active, peer),
        })),
      suggestions: (draftDoc ? placeSuggestions(draftDoc, collab.suggestions) : suggestions).flatMap(
        (item) =>
          item.at && item.file === active
            ? [{ id: item.id, ...item.at, replacement: item.replacement, name: item.author_name }]
            : [],
      ),
      commentLines: collab.comments
        .filter((item) => !item.parent_id && !item.resolved_at && item.file === active)
        .map((item) => locateComment(activeText, item.line, item.quote)),
    }),
    [collab.peers, collab.comments, collab.suggestions, suggestions, active, activeText, editorDoc, draftDoc],
  );

  useEffect(() => {
    if (!authReady || !invited.current) return;
    invited.current = false;
    window.history.replaceState(null, "", window.location.pathname);
    setAccountDialog(user ? "projects" : "auth");
  }, [authReady, user]);

  // Auto-compile live preview on edit (debounced 400ms)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setCompiled(build(shown));
      setDirty(false);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [shown, build]);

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

  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        compile();
        toast.success("Browser-Vorschau aktualisiert");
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
  }, [compile]);

  // Real PDF: the project is typeset by an outside LaTeX service, after the visitor agreed once.
  const [pdf, setPdf] = useState<PdfState>({ step: "idle" });
  const makePdf = async () => {
    setPdf({ step: "working" });
    try {
      const blob = await compilePdf(filesRef.current);
      const name = title.trim().replace(/[\\/:*?"<>|]+/g, " ").slice(0, 80) || "dokument";
      await deliverFile(blob, `${name}.pdf`);
      setPdf({ step: "idle" });
      toast.success("PDF erstellt");
    } catch (error) {
      setPdf({
        step: "failed",
        message: error instanceof Error ? error.message : "Das PDF konnte nicht erstellt werden.",
        log: error instanceof PdfError ? error.log : "",
      });
    }
  };

  const outline = useMemo(() => parseOutline(files), [files]);
  const labels = useMemo(() => collectLabels(files), [files]);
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
  const editorVisible = !compact || view === "Editor & KI";

  /** The files that edits are based on: the project, or the private copy in suggest mode. */
  const working = () => (draftDoc ? { ...filesRef.current, ...draftDoc.files() } : filesRef.current);

  /** Every change that does not come from typing goes through here. False when it is not allowed. */
  const updateFiles = (next: Record<string, string>): boolean => {
    if (locked) {
      toast.info(
        live.role === "viewer"
          ? "Du kannst dieses Projekt nur lesen."
          : "Das Projekt wird gerade verbunden. Bitte gleich noch einmal versuchen.",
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
        toast.info("Dateien und Bilder lassen sich nicht vorschlagen, nur Änderungen am Text.");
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
    }
    setDirty(true);
    return true;
  };

  const onFile = (name: string) => {
    setActive(name);
    setContext([
      name,
      ...(name !== "references.bib" && files["references.bib"] !== undefined
        ? ["references.bib"]
        : []),
    ]);
    setSelected("");
    setMobileTab("Editor & KI");
  };

  const reveal = (view: EditorView, line: number) => {
    const target = view.state.doc.line(Math.max(1, Math.min(line, view.state.doc.lines)));
    view.dispatch({
      selection: { anchor: target.from, head: target.to },
      effects: EditorView.scrollIntoView(target.from, { y: "center" }),
    });
    view.focus();
  };

  const jumpTo = (location: SourceLocation) => {
    if (files[location.file] === undefined || isImageFile(location.file)) return;
    if (active === location.file && editorVisible && editor.current)
      reveal(editor.current, location.line);
    else {
      pendingJump.current = location;
      onFile(location.file);
    }
  };

  const editorFile = useRef("");
  const onView = (view: EditorView) => {
    const previous = editorFile.current === active ? editor.current?.state.selection.main : null;
    editor.current = view;
    editorFile.current = active;
    // The same file in a new editor (project connected, mode switched): stay at the same place.
    if (previous?.head && !pendingJump.current) {
      const at = (position: number) => Math.min(position, view.state.doc.length);
      view.dispatch({
        selection: { anchor: at(previous.anchor), head: at(previous.head) },
        effects: EditorView.scrollIntoView(at(previous.head), { y: "center" }),
      });
    }
    if (pendingJump.current) {
      const location = pendingJump.current;
      pendingJump.current = null;
      reveal(view, location.line);
    }
  };

  const uploadImages = async (list: File[]) => {
    const added: Record<string, string> = {};
    for (const file of list) {
      if (!isImageFile(file.name)) {
        toast.error(`${file.name}: Nur PNG, JPG, SVG, WebP, PDF oder EPS werden unterstützt.`);
        continue;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        toast.error(`${file.name} ist größer als 2 MB. Bitte verkleinern.`);
        continue;
      }
      try {
        const name = safeImageName(file.name, { ...filesRef.current, ...added });
        added[name] = await readImageFile(file);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Bild konnte nicht gelesen werden.");
      }
    }
    const names = Object.keys(added);
    if (!names.length) return;
    if (!updateFiles({ ...working(), ...added })) return;
    toast.success(names.length === 1 ? `${names[0]} hochgeladen` : `${names.length} Bilder hochgeladen`);
  };

  const insertImage = (name: string) => {
    const snippet = figureSnippet(name);
    const target = active.endsWith(".tex") ? active : "main.tex";
    const view = editor.current;
    if (locked) {
      updateFiles(filesRef.current);
      return;
    }
    if (target === active && editorVisible && view) {
      const line = view.state.doc.lineAt(view.state.selection.main.head);
      view.dispatch({
        changes: { from: line.to, insert: `\n${snippet.trimEnd()}` },
        selection: { anchor: line.to + 1 },
        scrollIntoView: true,
        userEvent: "input",
      });
      view.focus();
    } else {
      const content = working()[target] ?? "";
      const end = content.indexOf("\\end{document}");
      const position = end >= 0 ? end : content.length;
      updateFiles({
        ...working(),
        [target]: `${content.slice(0, position)}${snippet}\n${content.slice(position)}`,
      });
      pendingJump.current = { file: target, line: content.slice(0, position).split("\n").length };
      onFile(target);
    }
    toast.success(`Abbildung mit ${name} eingefügt`);
  };

  const deleteImage = (name: string) => {
    if (!updateFiles(Object.fromEntries(Object.entries(working()).filter(([n]) => n !== name))))
      return;
    toast.success(`${name} gelöscht`);
  };

  const commit = (next: Record<string, string>): boolean => {
    if (!updateFiles(next)) return false;
    setCompiled(build(next));
    setDirty(false);
    return true;
  };

  const apply = (diff: ProposedDiff): boolean => {
    try {
      if (!commit(applyDiff(working(), diff))) return false;
      toast.success("Änderung übernommen");
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Änderung konnte nicht übernommen werden.",
      );
      return false;
    }
  };

  const revert = (diff: ProposedDiff): boolean => {
    try {
      if (!commit(revertDiff(working(), diff))) return false;
      toast.success("Änderung zurückgenommen");
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Änderung konnte nicht zurückgenommen werden.",
      );
      return false;
    }
  };

  /** Puts every edit of a finished answer into the files; the ones that do not fit stay as cards. */
  const applyAll = (diffs: ProposedDiff[]) => {
    if (!diffs.length) return;
    let next = working();
    let done = 0;
    for (const diff of diffs) {
      try {
        next = applyDiff(next, diff);
        done += 1;
      } catch {
        /* Stays visible as a proposal the user can retry. */
      }
    }
    if (done && !commit(next)) return;
    if (done === diffs.length)
      toast.success(done === 1 ? "Änderung automatisch eingesetzt" : `${done} Änderungen automatisch eingesetzt`);
    else
      toast.warning(
        `${diffs.length - done} von ${diffs.length} Änderungen passten nicht zur Datei und wurden nicht eingesetzt.`,
      );
  };

  const openLiterature = (query: string) => {
    setLiteratureQuery(query);
    setSidebarTab("Literatur");
    setSidebar(true);
    setMobileTab("Dateien");
    setDialog(null);
  };

  const send = async (text: string, image: ImageInput | null) => {
    if (busy) return;
    if (!apiKey || !model) {
      setDialog("settings");
      return;
    }
    const history: Message[] = [...messages, { role: "user", content: text }];
    const next: Message[] = [...history, { role: "assistant", content: "" }];
    setMessages(next);
    setBusy(true);
    setChatOpen(true);
    setMobileTab("Editor & KI");
    const controller = new AbortController();
    abort.current = controller;
    // Show at most one update per screen refresh, however fast the words arrive.
    let latest = "";
    let frame = 0;
    const show = () => {
      frame = 0;
      setMessages([...history, { role: "assistant", content: latest }]);
    };
    try {
      const request = {
        mode,
        messages: history,
        files: Object.fromEntries(
          context
            .filter((name) => shown[name] !== undefined)
            .map((name) => [name, shown[name] ?? ""]),
        ),
        image,
        signal: controller.signal,
        onToken: (content: string) => {
          latest = content;
          if (!frame) frame = window.requestAnimationFrame(show);
        },
      };
      await streamChat({ ...request, provider, apiKey, model });
      if (frame) window.cancelAnimationFrame(frame);
      show();
      applyAll(parseAssistant(latest).diffs);
    } catch (error) {
      if (frame) window.cancelAnimationFrame(frame);
      if (latest) show();
      if (error instanceof Error && error.name === "AbortError") toast.info("Antwort gestoppt");
      else {
        const message = readableError(error, "KI-Anfrage fehlgeschlagen.");
        toast.error(message);
        setMessages((prev) =>
          prev.map((m, index) =>
            index === prev.length - 1
              ? { ...m, content: m.content ? `${m.content}\n\n[Verbindung unterbrochen]` : message }
              : m,
          ),
        );
      }
    } finally {
      setBusy(false);
      abort.current = null;
    }
  };

  const exportZip = async () => {
    try {
      const blob = await exportProject(files, messages);
      await deliverFile(blob, `${title.replace(/[^\p{L}\p{N}_-]+/gu, "-") || "projekt"}.zip`);
    } catch {
      toast.error("Export fehlgeschlagen. Bitte erneut versuchen.");
    }
  };

  const addCitation = (item: LiteratureResult) => {
    const current = working();
    const { key, entry } = toBibTex(item, current["references.bib"] ?? "");
    const next: Record<string, string> = {
      ...current,
      "references.bib": `${current["references.bib"] ?? ""}\n\n${entry}`,
    };
    const target = active.endsWith(".tex") ? active : "main.tex";
    const content = next[target] ?? "";
    const position =
      target === active && editor.current
        ? editor.current.state.selection.main.head
        : content.indexOf("\\end{document}") >= 0
          ? content.indexOf("\\end{document}")
          : content.length;
    next[target] = `${content.slice(0, position)}\\cite{${key}}${content.slice(position)}`;
    if (updateFiles(next)) toast.success(`Quelle ${key} eingefügt`);
  };

  const tool = (value: string) => {
    if (value === "import") importInput.current?.click();
    else if (value === "comments" || value === "versions") setCollabView(value);
    else setDialog(value);
  };

  const importBib = (bibtex: string) => {
    const current = working();
    const name = files["references.bib"] !== undefined ? "references.bib" : (Object.keys(files).find((file) => file.endsWith(".bib")) ?? "references.bib");
    const merged = mergeBib(current[name] ?? "", bibtex);
    if (merged.added && !updateFiles({ ...current, [name]: merged.text }))
      return { added: 0, skipped: merged.skipped };
    return { added: merged.added, skipped: merged.skipped };
  };

  /** Lets the AI carry out a comment. Returns the changes it made, null when nothing was asked. */
  const solveComment = async (thread: Thread): Promise<ProposedDiff[] | null> => {
    if (!apiKey || !model) {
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
        image: null,
        signal: new AbortController().signal,
        onToken: (text) => {
          answer = text;
        },
        provider,
        apiKey,
        model,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "KI-Anfrage fehlgeschlagen.");
      return null;
    }
    const { diffs, text } = parseAssistant(answer);
    let next = working();
    const done: ProposedDiff[] = [];
    for (const diff of diffs) {
      if (diff.file !== thread.file || !diff.original.trim()) continue;
      try {
        next = applyDiff(next, diff);
        done.push(diff);
      } catch {
        /* The passage it wants to change is not there; nothing is changed for it. */
      }
    }
    if (!done.length) {
      toast.warning(
        diffs.length
          ? "Die Änderung der KI passte nicht zum Text. Bitte versuche es noch einmal."
          : text.slice(0, 300) || "Die KI hat keine Änderung vorgeschlagen.",
        { duration: 10_000 },
      );
      return null;
    }
    if (!commit(next)) return null;
    if (done.length < diffs.length)
      toast.warning(`${diffs.length - done.length} von ${diffs.length} Änderungen passten nicht und wurden ausgelassen.`);
    return done;
  };

  const decide = async (item: Suggestion, accept: boolean): Promise<void> => {
    const doc = live.docRef.current;
    if (!doc) return;
    if (accept && !placeSuggestions(doc, [item])[0]?.at) {
      toast.warning("Diese Stelle wurde inzwischen geändert. Der Vorschlag passt nicht mehr.");
      return;
    }
    // Decide first, so two people accepting at once do not put the text in twice.
    const first = await collab.decide(item.id, accept ? "accepted" : "rejected");
    if (first === false) toast.info("Darüber hat schon jemand anderes entschieden.");
    else if (first && accept && !applySuggestion(doc, item, LOCAL))
      toast.error(`Die Stelle wurde gerade geändert. Vorgeschlagen war: ${item.replacement}`, {
        duration: 20_000,
      });
  };

  const handIn = async () => {
    const changes = draft.draft?.changes() ?? [];
    if (!changes.length) return;
    setHandingIn(true);
    if (await collab.suggest(changes)) {
      await draft.reset();
      toast.success(
        changes.length === 1 ? "Änderung vorgeschlagen" : `${changes.length} Änderungen vorgeschlagen`,
      );
    }
    setHandingIn(false);
  };

  // A new editor whenever it has to work on another document.
  const editorKey = useMemo(
    () => (editorDoc ? crypto.randomUUID() : "local"),
    [editorDoc],
  );
  const editorPane = (
    <EditorPane
      key={`${active}:${editorKey}`}
      file={active}
      content={shown[active] ?? ""}
      onChange={(value) => updateFiles({ ...filesRef.current, [active]: value })}
      live={
        editorDoc
          ? { doc: editorDoc, ...(draftDoc && live.doc ? { original: live.doc } : {}) }
          : undefined
      }
      readOnly={locked}
      modeControl={
        cloud.projectId ? (
          <ModeControl
            role={live.role}
            state={live.state}
            suggesting={suggesting}
            count={draft.count}
            busy={handingIn}
            onMode={setSuggestMode}
            onHandIn={() => void handIn()}
            onDiscard={() => void draft.reset()}
          />
        ) : null
      }
      onView={onView}
      selected={selected}
      onSelection={setSelected}
      dock={dock}
      onDock={() => {
        setDock(dock === "bottom" ? "right" : "bottom");
        setChatOpen(true);
      }}
      onSwap={() => setSwapped(!swapped)}
      onTool={tool}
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
        setPreviewFocus({ file: active, line, nonce: Date.now() });
        if (compact) setMobileTab("Vorschau");
      }}
      marks={marks}
      onCursor={(cursor, anchor, head) => {
        const place = (at: number) => editorDoc?.anchor(active, at, at).from as Json;
        collab.announce({
          file: active,
          ...cursor,
          ...(editorDoc ? { anchor: place(anchor), head: place(head) } : {}),
        });
      }}
      onComment={
        cloud.projectId && live.role !== "viewer"
          ? (line, quote) => {
              setCommentDraft({ file: active, line, quote });
              setCollabView("comments");
            }
          : undefined
      }
    />
  );

  const chatPane = (
    <ChatPane
      files={shown}
      context={context}
      onContext={(name) =>
        setContext((prev) =>
          prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name],
        )
      }
      messages={messages}
      example={files["main.tex"]?.includes(introductionOriginal) ? exampleDiff : null}
      mode={mode}
      onMode={setMode}
      busy={busy}
      onSend={(text, image) => void send(text, image)}
      onStop={() => abort.current?.abort()}
      onApply={apply}
      onRevert={revert}
      onCrossref={openLiterature}
      onCollapse={() => setChatOpen(false)}
      apiReady={Boolean(apiKey && model)}
      onSettings={() => setDialog("settings")}
      selection={chatSelection}
    />
  );

  const previewPane = (
    <PreviewPane
      document={compiled}
      dirty={dirty}
      onJump={jumpTo}
      focus={previewFocus}
      onCompile={() => {
        compile();
        toast.success("Browser-Vorschau aktualisiert");
      }}
      onCheck={() => {
        compile();
        setDialog("layout");
      }}
      pdfBusy={pdf.step === "working"}
      onPdf={() => (hasPdfConsent() ? void makePdf() : setPdf({ step: "ask" }))}
    />
  );

  const centerPane = (
    <div className="center-column">
      {chatOpen && dock === "bottom" ? (
        <ResizablePanelGroup
          orientation="vertical"
          resizeTargetMinimumSize={{ coarse: 24, fine: 8 }}
        >
          <ResizablePanel defaultSize="61%" minSize="25%">
            {editorPane}
          </ResizablePanel>
          <ResizableHandle withHandle className="studio-resizer vertical" />
          <ResizablePanel defaultSize="39%" minSize="24%">
            {chatPane}
          </ResizablePanel>
        </ResizablePanelGroup>
      ) : (
        editorPane
      )}
      {!chatOpen && (
        <button className="reopen-chat" onClick={() => setChatOpen(true)}>
          <Sparkles size={13} />
          KI-Assistent öffnen
          <ChevronDown size={12} />
        </button>
      )}
    </div>
  );

  const sidebarPane = (
    <Sidebar
      key={literatureQuery}
      title={title}
      onTitle={(next) => canEditProject && setTitle(next)}
      tab={sidebarTab}
      onTab={setSidebarTab}
      files={files}
      active={active}
      onFile={onFile}
      outline={outline}
      onJump={jumpTo}
      onSettings={() => setDialog("settings")}
      onCollapse={() => {
        setSidebar(false);
        setMobileTab("Editor & KI");
      }}
      onShare={() => setAccountDialog("share")}
      onNewFile={() => setDialog("newfile")}
      onAddCitation={addCitation}
      onImportBib={importBib}
      onUploadImages={(list) => void uploadImages(list)}
      onInsertImage={insertImage}
      onDeleteImage={deleteImage}
      messages={messages}
      literatureQuery={literatureQuery}
      searchRequest={searchRequest}
      inCloud={Boolean(cloud.projectId)}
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

  return (
    <div className="studio-app" data-testid="studio-ready">
      <MathFonts />
      <header className="app-header">
        <div className="header-wordmark">
          <StudioLogo small />
          <strong>LaTeX AI Studio</strong>
          <span className="version-label">BETA</span>
        </div>
        <div className="header-project">
          <span className="header-slash">/</span>
          {user ? (
            <button
              className="header-project-switch"
              title="Projekt wechseln"
              onClick={() => setAccountDialog("projects")}
            >
              <FileCode2 size={13} />
              <span>{title}</span>
              <ChevronDown size={11} />
            </button>
          ) : (
            <>
              <FileCode2 size={13} />
              <span>{title}</span>
              <ChevronDown size={11} />
            </>
          )}
        </div>
        <div className="header-actions">
          <span className="session-note" role="status">
            {!online ? (
              <>
                <CloudOff size={13} />
                Offline · lokal gespeichert
              </>
            ) : cloudStatus === "saving" ? (
              <>
                <LoaderCircle size={13} className="animate-spin" />
                Speichert…
              </>
            ) : cloudStatus === "saved" ? (
              <>
                <Cloud size={13} />
                In Cloud gespeichert
              </>
            ) : cloudStatus === "error" ? (
              <>
                <CloudAlert size={13} />
                Cloud nicht erreichbar · lokal gespeichert
              </>
            ) : (
              <>
                <CloudOff size={13} />
                Lokal gespeichert
              </>
            )}
          </span>
          {cloud.projectId && (
            <>
              {here.length > 0 && (
                <span className="peer-stack" aria-label={`Gerade im Projekt: ${here.map((peer) => peer.name).join(", ")}`}>
                  {here.slice(0, 4).map((peer) => (
                    <span key={peer.userId} className="peer-dot" style={{ backgroundColor: peer.color }} title={`${peer.name} ist gerade hier${peer.file ? ` · ${peer.file}` : ""}`}>
                      {peerInitials(peer.name)}
                    </span>
                  ))}
                  {here.length > 4 && <span className="peer-dot more">+{here.length - 4}</span>}
                </span>
              )}
              <button className="privacy-button collab-button" title="Kommentare" aria-label="Kommentare" onClick={() => setCollabView("comments")}>
                <MessageSquare size={13} />
                {openComments.length > 0 && <span>{openComments.length}</span>}
              </button>
              <button className="privacy-button collab-button" title="Vorgeschlagene Änderungen" aria-label="Vorgeschlagene Änderungen" onClick={() => setCollabView("suggestions")}>
                <PencilLine size={13} />
                {suggestions.length > 0 && <span>{suggestions.length}</span>}
              </button>
              <button className="privacy-button collab-button" title="Versionsverlauf" aria-label="Versionsverlauf" onClick={() => setCollabView("versions")}>
                <History size={13} />
              </button>
            </>
          )}
          <button className="privacy-button" onClick={() => setDialog("settings")}>
            <ShieldCheck size={13} />
            <span>API-Schlüssel</span>
            <span className={apiKey ? "online-dot" : "offline-dot"} />
          </button>
          <button className="header-share" onClick={() => setDialog("share")}>
            Exportieren
            <ArrowUpRight size={12} />
          </button>
          <AccountMenu
            user={user}
            ready={authReady}
            profile={cloud.profile}
            onOpen={setAccountDialog}
            onSignOut={() => void cloud.signOut()}
          />
        </div>
      </header>
      <nav className="mobile-tabs" aria-label="Arbeitsbereich">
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
            <span>{tab}</span>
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
              {sidebar && (
                <>
                  <ResizablePanel defaultSize="19%" minSize="15%" maxSize="28%">
                    {sidebarPane}
                  </ResizablePanel>
                  <ResizableHandle className="studio-resizer sidebar-resizer" />
                </>
              )}
              <ResizablePanel defaultSize={sidebar ? "81%" : "100%"} minSize="65%">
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
                      <MessageSquare size={14} />
                      KI-Assistent öffnen
                    </button>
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
      <StudioDialogs
        dialog={dialog}
        onClose={() => setDialog(null)}
        files={files}
        document={compiled}
        ai={ai}
        onConfig={(next) => {
          setAi(next);
          saveAiConfig(next);
        }}
        onNewFile={(name) => {
          if (
            !/^[\p{L}\p{N}_./-]+\.(tex|bib)$/u.test(name) ||
            name.split("/").some((part) => part === "..") ||
            name.startsWith("/")
          ) {
            toast.error("Bitte einen gültigen .tex- oder .bib-Dateinamen verwenden.");
            return;
          }
          if (files[name] !== undefined) {
            toast.error("Diese Datei existiert bereits.");
            return;
          }
          if (!updateFiles({ ...files, [name]: "" })) return;
          onFile(name);
          setDialog(null);
        }}
        onExport={() => void exportZip()}
        onConference={(format) => {
          setDialog(null);
          if (!apiKey) {
            setDialog("settings");
            toast.info("Trag einen API-Schlüssel ein, um einen Formatvorschlag zu erstellen.");
          } else
            void send(
              `Konvertiere die Präambel von main.tex für ${format}. Gib eine überprüfbare diff-json-Änderung zurück. Erhalte den Inhalt und alle Zitationen.`,
              null,
            );
        }}
        onLiterature={openLiterature}
        onTemplate={(template) => {
          // A template opens as its own project instead of overwriting the open cloud project.
          void cloud.detach().then((free) => {
            if (!free) return;
            applyProject({
              title: template.title,
              files: { ...template.files },
              active: "main.tex",
              messages: [],
            });
            setDialog(null);
            toast.success(`Vorlage „${template.name}“ geöffnet`);
            if (user) void cloud.saveCurrentSoon();
          });
        }}
        onReset={() => {
          // A reset never overwrites a cloud project: it is detached first and stays in the cloud.
          void cloud.detach().then((free) => {
            if (!free) return;
            clearWorkspace();
            applyProject({
              title: DEFAULT_TITLE,
              files: { ...starterFiles },
              active: "main.tex",
              messages: [],
            });
            setMode(DEFAULT_MODE);
            setDialog(null);
            toast.success("Projekt zurückgesetzt");
          });
        }}
        onRepair={(issues) => {
          setDialog(null);
          void send(
            `Prüfe diese möglichen Layout-Probleme und schlage konkrete Reparaturen vor:\n${issues.join("\n")}`,
            null,
          );
        }}
      />
      <PdfDialogs
        state={pdf}
        onClose={() => setPdf({ step: "idle" })}
        onPrint={() => {
          setPdf({ step: "idle" });
          window.print();
        }}
        onAgree={() => {
          savePdfConsent();
          void makePdf();
        }}
      />
      <input
        type="file"
        accept=".zip,.tex,.bib,.cls,.sty,.bst"
        multiple
        className="hidden"
        ref={importInput}
        aria-label="Projekt importieren"
        onChange={(e) => {
          const uploads = Array.from(e.target.files ?? []);
          if (!uploads.length) return;
          void readExport(uploads)
            .then(async (next) => {
              // An import opens as its own project instead of overwriting the open cloud project.
              if (!(await cloud.detach())) return;
              applyProject({
                title: next.title,
                files: next.files,
                active: next.active,
                messages: [],
              });
              const notice = skippedNotice(next.skipped);
              if (notice) toast.warning(notice, { duration: 12_000 });
              else toast.success("Projekt importiert");
              if (user) void cloud.saveCurrentSoon();
            })
            .catch((error) =>
              toast.error(error instanceof Error ? error.message : "Import fehlgeschlagen."),
            );
          e.target.value = "";
        }}
      />
      <div className="print-document">
        <article className="print-paper">
          <h1 dangerouslySetInnerHTML={{ __html: compiled.title }} />
          <div className="print-author" dangerouslySetInnerHTML={{ __html: compiled.author }} />
          <div className="print-date" dangerouslySetInnerHTML={{ __html: compiled.date }} />
          {compiled.abstract && (
            <section className="print-abstract">
              <h4>Zusammenfassung</h4>
              <p dangerouslySetInnerHTML={{ __html: compiled.abstract }} />
            </section>
          )}
          <div className="print-body" dangerouslySetInnerHTML={{ __html: compiled.body }} />
        </article>
      </div>
      <AccountDialogs
        dialog={accountDialog}
        onClose={() => setAccountDialog(null)}
        user={user}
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
        onOpenProject={(id) => void cloud.open(id).then(() => setAccountDialog(null))}
        onCreateProject={() => void cloud.create().then(() => setAccountDialog(null))}
        onRenameProject={(id, next) => {
          if (id === cloud.projectId && canEditProject) setTitle(next.trim() || DEFAULT_TITLE);
          void cloud.rename(id, next);
        }}
        onDeleteProject={(id) => void cloud.remove(id)}
        onSaveProfile={(next) => void cloud.updateProfile(next).then(() => setAccountDialog(null))}
      />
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
        onJump={(file, line) => {
          setCollabView(null);
          setCommentDraft(null);
          jumpTo({ file, line });
        }}
        onRestore={(restored) => {
          const nextActive = restored[active] !== undefined ? active : "main.tex";
          if (!updateFiles(restored)) return;
          if (nextActive !== active) onFile(nextActive);
          setCompiled(build(restored));
          setCollabView(null);
        }}
      />
      <Toaster theme="dark" position="bottom-center" richColors />
    </div>
  );
}
