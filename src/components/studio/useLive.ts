import { t } from "@/lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { mergeProject } from "@/services/collab";
import { LiveDoc, LiveDraft, type Files } from "@/services/live-doc";
import { liveStoreName, loadLiveMarker, persist, saveLiveMarker } from "@/services/live-store";
import { LiveSync, fetchRole, supabaseIo, type ProjectRole } from "@/services/live-sync";
import { splitFiles } from "@/services/assets";

/**
 * - "off": no cloud project is open, the workspace works on its own.
 * - "connecting": the shared document is being fetched; typing waits for it (about a second).
 * - "live": every change goes through the shared document.
 * - "waiting": it could not be fetched. Work goes on locally and is merged in once it can.
 */
export type LiveState = "off" | "connecting" | "live" | "waiting";
export type LiveSignal = "update" | "access" | "subscribed" | "visible";

const RETRY = [3000, 6000, 15_000, 30_000, 60_000];
const canWrite = (role: ProjectRole | null) => role === "owner" || role === "editor";
const asProject = (files: Files) => ({ title: "", files, active: "", messages: [] });

/** Connects the open cloud project to its shared document and keeps both sides equal. */
export function useLive(options: {
  projectId: string | null;
  userId: string | null;
  /** The files as they are in the workspace right now. */
  local: () => Files;
  /** The files as they were last saved to the cloud; null when unknown. */
  base: () => Files | null;
  /** The shared document took over: show exactly these files. */
  onAttach: (files: Files, canEdit: boolean) => void;
  /** Texts changed, by this browser (`mine`) or by someone else. */
  onText: (texts: Files, mine: boolean) => void;
}) {
  const { projectId, userId } = options;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [state, setState] = useState<LiveState>("off");
  const [online, setOnline] = useState(true);
  const [role, setRole] = useState<ProjectRole | null>(null);
  const [doc, setDoc] = useState<LiveDoc | null>(null);
  const [epoch, setEpoch] = useState(0);
  const docRef = useRef<LiveDoc | null>(null);
  const sync = useRef<LiveSync | null>(null);
  const roleRef = useRef<ProjectRole | null>(null);
  const retryNow = useRef<(() => void) | null>(null);
  const release = useRef<(() => void) | null>(null);

  /** Lets go of the document at once, before another project is put into the workspace. */
  const stop = useCallback(() => {
    if (!release.current) return;
    release.current();
    release.current = null;
    setEpoch((value) => value + 1);
  }, []);

  useEffect(() => {
    setOnline(true);
    if (!projectId || !userId) {
      setState("off");
      setRole(null);
      roleRef.current = null;
      return;
    }
    setState("connecting");
    let stopped = false;
    let attempt = 0;
    let running = false;
    let timer: number | null = null;
    let live: LiveDoc | null = null;
    let current: LiveSync | null = null;

    const again = () => {
      if (stopped || timer !== null) return;
      timer = window.setTimeout(
        () => {
          timer = null;
          void start();
        },
        RETRY[Math.min(attempt++, RETRY.length - 1)],
      );
    };

    const attach = (next: LiveDoc, known: boolean, own: ProjectRole) => {
      const local = optionsRef.current.local();
      if (canWrite(own) && !(known && loadLiveMarker()?.projectId === projectId)) {
        // Edits from before the shared document was there: compare with the last saved state.
        const base = optionsRef.current.base();
        const { merged, conflicts } = mergeProject(
          base && asProject(splitFiles(base).text),
          asProject(splitFiles(local).text),
          asProject(next.files()),
        );
        next.setFiles(merged.files);
        if (conflicts.length)
          toast.warning(
            t("Gleichzeitig geändert: {0}. Deine Fassung wurde behalten.", conflicts.join(", ")),
          );
      }
      next.onFiles((texts, mine) => optionsRef.current.onText(texts, mine));
      saveLiveMarker({ projectId, role: own });
      docRef.current = next;
      setDoc(next);
      optionsRef.current.onAttach({ ...next.files(), ...splitFiles(local).images }, canWrite(own));
      setState("live");
    };

    const start = async () => {
      if (stopped || running) return;
      running = true;
      try {
        if (live && current) {
          // Already working on the stored copy; only the server was missing.
          if (!(await current.connect(() => ({})))) again();
          return;
        }
        let own: ProjectRole | null;
        try {
          own = await fetchRole(projectId);
        } catch (error) {
          const marker = loadLiveMarker();
          if (marker?.projectId !== projectId) throw error;
          own = marker.role;
        }
        if (stopped) return;
        roleRef.current = own;
        setRole(own);
        if (!own) {
          setState("waiting");
          return;
        }
        const next = new LiveDoc();
        if (canWrite(own)) await persist(next, liveStoreName(userId, projectId));
        const known = !next.empty;
        const nextSync = new LiveSync(next, supabaseIo(projectId), {
          canEdit: canWrite(own),
          onOnline: (value) => !stopped && setOnline(value),
          onDenied: () => !stopped && setEpoch((value) => value + 1),
        });
        let connected = false;
        try {
          connected = await nextSync.connect(
            () => optionsRef.current.base() ?? optionsRef.current.local(),
          );
        } catch (error) {
          console.error(error);
        }
        if (stopped || (!connected && !known)) {
          nextSync.stop();
          next.destroy();
          if (!stopped) {
            setState("waiting");
            again();
          }
          return;
        }
        live = next;
        current = nextSync;
        sync.current = nextSync;
        attach(next, known, own);
        if (!connected) {
          setOnline(false);
          again();
        }
      } catch (error) {
        console.error(error);
        if (!stopped) {
          if (!live) setState("waiting");
          again();
        }
      } finally {
        running = false;
      }
    };

    retryNow.current = () => {
      if (current?.connected) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
      void start();
    };
    const online = () => {
      retryNow.current?.();
      void current?.flush();
      void current?.pull();
    };
    window.addEventListener("online", online);
    void start();

    const end = () => {
      if (stopped) return;
      stopped = true;
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener("online", online);
      retryNow.current = null;
      sync.current = null;
      docRef.current = null;
      setDoc(null);
      const [oldDoc, oldSync] = [live, current];
      if (oldDoc && oldSync)
        void oldSync.flush().finally(() => {
          oldSync.stop();
          oldDoc.destroy();
        });
    };
    release.current = end;
    return end;
  }, [projectId, userId, epoch]);

  const signal = useCallback((event: LiveSignal, payload?: unknown) => {
    const id = optionsRef.current.projectId;
    if (!id) return;
    if (event === "update") {
      const seq = Number((payload as { seq?: unknown } | null)?.seq);
      if (sync.current?.connected) sync.current.ring(seq);
      else retryNow.current?.();
      return;
    }
    if (event !== "access") {
      retryNow.current?.();
      void sync.current?.pull();
      void sync.current?.flush();
    }
    if (event === "visible") return;
    void fetchRole(id)
      .then((next) => {
        // Without any access the cloud sync notices and lets the project go.
        if (!next || !roleRef.current || next === roleRef.current) return;
        if (optionsRef.current.projectId !== id) return;
        if (canWrite(next) && canWrite(roleRef.current)) {
          // The project changed hands. Both may write as before, so nothing has to reconnect.
          if (next === "owner") toast.info(t("Dieses Projekt gehört jetzt dir."));
          roleRef.current = next;
          setRole(next);
          saveLiveMarker({ projectId: id, role: next });
          return;
        }
        toast.info(
          next === "viewer"
            ? t("Du kannst dieses Projekt jetzt nur noch lesen.")
            : next === "commenter"
              ? t("Du kannst in diesem Projekt jetzt kommentieren und Änderungen vorschlagen.")
              : t("Du kannst dieses Projekt jetzt bearbeiten."),
        );
        setEpoch((value) => value + 1);
      })
      .catch(() => undefined);
  }, []);

  return {
    state,
    online,
    role,
    canEdit: canWrite(role),
    doc,
    docRef,
    signal,
    stop,
    /** Sends what is still waiting, for example before another project is opened. */
    flush: useCallback(async () => {
      await sync.current?.flush();
    }, []),
  };
}

/** The private copy behind "suggest changes"; it survives switching the mode off and reloading. */
export function useDraft(options: {
  doc: LiveDoc | null;
  enabled: boolean;
  userId: string | null;
  projectId: string | null;
}) {
  const { doc, enabled, userId, projectId } = options;
  const [draft, setDraft] = useState<LiveDraft | null>(null);
  const [texts, setTexts] = useState<Files>({});
  const [count, setCount] = useState(0);
  const [round, setRound] = useState(0);
  const store = useRef<{ clear: () => Promise<void> } | null>(null);

  useEffect(() => {
    if (!doc || !enabled || !userId || !projectId) return;
    let stopped = false;
    let timer: number | null = null;
    const next = new LiveDraft(doc);
    void persist(next.copy, liveStoreName(userId, projectId, "draft")).then((saved) => {
      if (stopped) return;
      store.current = saved;
      const recount = () => {
        timer = null;
        if (!stopped) setCount(next.changes().length);
      };
      setTexts(next.copy.files());
      recount();
      next.copy.onFiles((files) => {
        setTexts(files);
        timer ??= window.setTimeout(recount, 300);
      });
      setDraft(next);
    });
    return () => {
      stopped = true;
      if (timer !== null) window.clearTimeout(timer);
      store.current = null;
      setDraft(null);
      setCount(0);
      next.destroy();
    };
  }, [doc, enabled, userId, projectId, round]);

  return {
    draft,
    texts,
    count,
    /** Throws the private changes away and starts again from the shared text. */
    reset: useCallback(async () => {
      await store.current?.clear();
      setRound((value) => value + 1);
    }, []),
  };
}
