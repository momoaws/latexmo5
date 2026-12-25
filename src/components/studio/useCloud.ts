import { t } from "@/lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { readableError } from "@/lib/readable-error";
import {
  confirmPassword,
  createProject,
  deleteAccount,
  deleteProject,
  getProfile,
  getProjectVersion,
  leaveProject,
  listProjects,
  loadProject,
  renameProject,
  resumeAction,
  saveProfile,
  saveProject,
  type CloudProject,
  type CloudProjectMeta,
  type Profile,
  type ProjectData,
} from "@/services/cloud";
import { placeProject } from "@/services/project-shelf";
import { baseFromDirtyParts, changedParts, mergeProject } from "@/services/collab";
import { imageSignature, splitFiles } from "@/services/assets";
import { clearLiveStores } from "@/services/live-store";
import { freeTitle } from "@/services/local-projects";
import { blankProject } from "@/services/starter";
import { loadCloudLink, saveCloudLink } from "@/services/workspace-storage";

export type CloudStatus = "local" | "saving" | "saved" | "error";
export type ChannelEvent =
  "presence" | "comment" | "suggestion" | "chat" | "update" | "access" | "subscribed" | "visible";
/**
 * How the shared live document (see useLive) relates to this cloud project: "off" while it is not
 * there yet (nothing is saved, edits wait), "edit" or "read" once it holds the text files. Then
 * the row's text files are only a copy of it, written for the project list, versions and exports.
 */
type LiveMode = "off" | "edit" | "read";
const SAVE_DELAY = 1500;
/** Pauses before the next try while the cloud cannot be reached, in seconds. */
const RETRY_PAUSES = [5, 15, 30, 60];
const UNSAVED =
  "Deine letzten Änderungen sind noch nicht in der Cloud. Bitte warte, bis die Verbindung wieder steht, oder sichere das Projekt vorher als ZIP.";
const GONE =
  "Dieses Cloud-Projekt wurde gelöscht oder ist nicht mehr für dich freigegeben. Dein Stand bleibt lokal erhalten.";
const content = (project: CloudProject): ProjectData => ({
  title: project.title,
  files: project.files,
  active: project.active,
  messages: project.messages,
});

const sorted = (files: Record<string, string>) =>
  Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1));

const same = (a: ProjectData | null, b: ProjectData) =>
  a !== null &&
  a.files === b.files &&
  a.messages === b.messages &&
  a.title === b.title &&
  a.active === b.active;

const message = (error: unknown, fallback: string) => readableError(error, fallback);

/**
 * Keeps the open project in sync with the signed-in user's cloud projects. Guests never touch it:
 * without a user the status stays "local" and the workspace keeps using the browser's storage.
 * `apply` must put exactly the given objects into the workspace state, so a freshly loaded
 * project is recognised as already saved. With `soft` it only merges in what other people saved
 * and must not interrupt what the user is doing.
 *
 * Several people can work on one project: a save only goes through while the cloud copy is the
 * version this browser last saw; otherwise the newer copy is merged in first and the save retried.
 * Text files are the exception: they belong to the shared live document and are never taken from
 * the row while it is attached.
 */
export function useCloud(options: {
  user: User | null;
  data: ProjectData;
  apply: (project: ProjectData, soft?: boolean) => void;
  /** Hears what else the project's live channel reports: people, comments, live changes, access. */
  onSignal?: (event: ChannelEvent, payload: unknown) => void;
  /** Sends live changes that still wait, before the project is left. */
  beforeLeave?: () => Promise<void>;
  /** Stores an open local project before a cloud project takes its place. Rejects when it cannot. */
  keepLocal?: () => Promise<void>;
  /** False while the local copy is still being read; nothing is compared or synced until then. */
  ready?: boolean;
}) {
  const { data, apply } = options;
  const localReady = options.ready !== false;
  const user = localReady ? options.user : null;
  const signalRef = useRef(options.onSignal);
  signalRef.current = options.onSignal;
  const leaveRef = useRef(options.beforeLeave);
  leaveRef.current = options.beforeLeave;
  const keepRef = useRef(options.keepLocal);
  keepRef.current = options.keepLocal;
  const [live, setLiveState] = useState<LiveMode>("off");
  const liveRef = useRef<LiveMode>("off");
  /** The start of the session (what is in the cloud, what is only here) is settled. */
  const [started, setStarted] = useState(false);
  /** This browser changed texts that the row does not have yet. */
  const ownText = useRef(false);
  const setLive = useCallback((mode: LiveMode) => {
    liveRef.current = mode;
    setLiveState(mode);
  }, []);
  const [projects, setProjects] = useState<CloudProjectMeta[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [status, setStatus] = useState<CloudStatus>("local");
  const [offer, setOffer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState<Profile>({ display_name: "", avatar_url: null });

  const dataRef = useRef(data);
  dataRef.current = data;
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const userRef = useRef(user);
  userRef.current = user;
  const idRef = useRef<string | null>(null);
  const synced = useRef<ProjectData | null>(null);
  /** Save time of the cloud copy this browser last saw. */
  const version = useRef("");
  const timer = useRef<number | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  /** Failed attempts in a row; each one schedules the next try. */
  const [failures, setFailures] = useState(0);
  const failing = useRef(false);
  const [startAttempt, setStartAttempt] = useState(0);
  const startFailed = useRef(false);

  const succeeded = useCallback(() => {
    failing.current = false;
    setFailures(0);
  }, []);
  /** Reports the first failure of a streak; while offline the header already says so. */
  const failed = useCallback((error: unknown, fallback: string) => {
    setStatus("error");
    if (!failing.current && navigator.onLine) toast.error(message(error, fallback));
    failing.current = true;
    setFailures((count) => count + 1);
  }, []);

  const link = useCallback(
    (id: string | null, syncedAt = "", dirty = false) => {
      if (id !== idRef.current) {
        setLive("off");
        ownText.current = false;
      }
      idRef.current = id;
      version.current = id ? syncedAt : "";
      setProjectId(id);
      const current = userRef.current;
      saveCloudLink(id && current ? { userId: current.id, projectId: id, syncedAt, dirty } : null);
      if (!id) {
        synced.current = null;
        setStatus("local");
      }
    },
    [setLive],
  );

  const touch = (meta: CloudProjectMeta) =>
    setProjects((list) => [meta, ...list.filter((project) => project.id !== meta.id)]);

  /** Asks for the list again: projects may have been shared, handed over or deleted elsewhere. */
  const refresh = useCallback(async () => {
    const current = userRef.current;
    if (!current) return;
    try {
      const list = await listProjects();
      if (userRef.current?.id === current.id) setProjects(list);
    } catch {
      /* The list of before stays until the next time. */
    }
  }, []);

  const gone = useCallback(
    (id: string) => {
      link(null);
      setProjects((list) => list.filter((project) => project.id !== id));
      toast.warning(t(GONE));
    },
    [link],
  );

  /**
   * Merges a newer cloud copy into the open project. True when local changes are left that the
   * cloud does not have yet.
   */
  const absorb = useCallback((row: CloudProject): boolean => {
    const local = dataRef.current;
    const attached = liveRef.current !== "off";
    const { text } = splitFiles(local.files);
    /** With the live document attached only images, title and chat come from the row. */
    const keepText = (project: ProjectData): ProjectData => ({
      ...project,
      files: { ...text, ...splitFiles(project.files).images },
    });
    const remote = attached ? { ...row, ...keepText(content(row)) } : row;
    const base = attached && synced.current ? keepText(synced.current) : synced.current;
    const { merged, conflicts, pending } = mergeProject(base, local, content(remote));
    if (attached && ownText.current) pending.files = true;
    // The saved state keeps the merged objects wherever they hold the same content as the cloud,
    // so an unchanged part is never saved back (two browsers would otherwise answer each other forever).
    synced.current = {
      title: remote.title,
      files: pending.files ? { ...remote.files } : merged.files,
      messages: pending.messages ? remote.messages : merged.messages,
      active: merged.active,
    };
    version.current = remote.updated_at;
    if (!same(local, merged)) {
      applyRef.current(merged, true);
      dataRef.current = merged;
    }
    setProjects((list) =>
      list.map((project) =>
        project.id === remote.id
          ? { ...project, title: remote.title, updated_at: remote.updated_at, user_id: remote.user_id }
          : project,
      ),
    );
    if (conflicts.length)
      toast.warning(
        t("Gleichzeitig geändert: {0}. Deine Fassung wurde behalten.", conflicts.join(", ")),
      );
    return liveRef.current !== "read" && (pending.files || pending.messages || pending.title);
  }, []);

  /** Writes the current state to its cloud project; calls are queued so saves never overlap. */
  const push = useCallback((): Promise<void> => {
    queue.current = queue.current.then(async () => {
      const id = idRef.current;
      const current = userRef.current;
      if (!id || !current || liveRef.current !== "edit") return;
      if (same(synced.current, dataRef.current)) {
        if (failing.current) {
          succeeded();
          setStatus("saved");
        }
        return;
      }
      let textIncluded = false;
      try {
        for (let attempt = 0; attempt < 4; attempt++) {
          const snapshot = dataRef.current;
          if (same(synced.current, snapshot)) {
            saveCloudLink({
              userId: current.id,
              projectId: id,
              syncedAt: version.current,
              dirty: false,
            });
            setStatus("saved");
            return;
          }
          textIncluded ||= ownText.current;
          ownText.current = false;
          const meta = await saveProject(id, snapshot, version.current || undefined);
          if (idRef.current !== id) return;
          if (meta) {
            synced.current = snapshot;
            version.current = meta.updated_at;
            touch(meta);
            succeeded();
            const clean = same(snapshot, dataRef.current);
            saveCloudLink({
              userId: current.id,
              projectId: id,
              syncedAt: meta.updated_at,
              dirty: !clean,
              ...(clean ? {} : { dirtyParts: changedParts(snapshot, dataRef.current) }),
            });
            if (clean) setStatus("saved");
            return;
          }
          // Someone else saved meanwhile (or the project is gone): take their changes in, then retry.
          const remote = await loadProject(id);
          if (idRef.current !== id) return;
          if (!remote) {
            gone(id);
            return;
          }
          ownText.current ||= textIncluded;
          absorb(remote);
        }
        throw new Error(t("Speichern in der Cloud fehlgeschlagen. Bitte erneut versuchen."));
      } catch (error) {
        ownText.current ||= textIncluded;
        failed(error, t("Speichern in der Cloud fehlgeschlagen."));
      }
    });
    return queue.current;
  }, [absorb, gone, succeeded, failed]);

  /** Looks whether someone else saved the open project and merges their changes in. */
  const checkRemote = useCallback(() => {
    queue.current = queue.current.then(async () => {
      const id = idRef.current;
      const current = userRef.current;
      if (!id || !current) return;
      try {
        const latest = await getProjectVersion(id);
        if (idRef.current !== id) return;
        if (latest === null) {
          gone(id);
          return;
        }
        if (latest === version.current) return;
        const remote = await loadProject(id);
        if (!remote || idRef.current !== id) return;
        const pending = absorb(remote);
        saveCloudLink({
          userId: current.id,
          projectId: id,
          syncedAt: remote.updated_at,
          dirty: pending,
          ...(pending && synced.current
            ? { dirtyParts: changedParts(synced.current, dataRef.current) }
            : {}),
        });
        if (!pending) setStatus("saved");
        else if (timer.current === null) {
          setStatus("saving");
          timer.current = window.setTimeout(() => {
            timer.current = null;
            void push();
          }, SAVE_DELAY);
        }
      } catch {
        /* The next signal or save tries again. */
      }
    });
  }, [absorb, gone, push]);

  const flush = useCallback(async () => {
    await leaveRef.current?.();
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    await push();
  }, [push]);

  // Session start (sign-in or page reload): load the list and decide what the local copy is.
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId) {
      idRef.current = null;
      synced.current = null;
      setProjectId(null);
      setProjects([]);
      setOffer(false);
      setStatus("local");
      setProfile({ display_name: "", avatar_url: null });
      setStarted(false);
      return;
    }
    let cancelled = false;
    // Without an answer the work goes on locally instead of waiting forever.
    const patience = window.setTimeout(() => setStarted(true), 6000);
    startFailed.current = false;
    void (async () => {
      try {
        const [list, own] = await Promise.all([listProjects(), getProfile(userId)]);
        if (cancelled) return;
        succeeded();
        setProjects(list);
        setProfile(own);
        const saved = loadCloudLink();
        const action = resumeAction(saved, userId, list);
        if (action === "offer" || !saved) {
          saveCloudLink(null);
          setOffer(true);
          return;
        }
        if (action === "pull") {
          const project = await loadProject(saved.projectId);
          if (cancelled) return;
          if (project) {
            const next = {
              title: project.title,
              files: project.files,
              active: project.active,
              messages: project.messages,
            };
            synced.current = next;
            applyRef.current(next);
            link(project.id, project.updated_at);
            setStatus("saved");
            return;
          }
        }
        // "push": keep the local copy. The effect below saves it once the project id is set.
        idRef.current = saved.projectId;
        version.current = saved.syncedAt;
        const meta = list.find((project) => project.id === saved.projectId);
        if (meta && meta.updated_at !== saved.syncedAt) {
          // Others saved while this browser had unsaved edits: keep those edits, take the rest.
          const project = await loadProject(saved.projectId);
          if (cancelled) return;
          if (project) {
            synced.current = baseFromDirtyParts(
              dataRef.current,
              content(project),
              saved.dirtyParts,
            );
            const pending = absorb(project);
            saveCloudLink({ ...saved, syncedAt: project.updated_at, dirty: pending });
            if (!pending) setStatus("saved");
          }
        } else if (!saved.dirty) {
          synced.current = dataRef.current;
          setStatus("saved");
        }
        setProjectId(saved.projectId);
      } catch (error) {
        if (!cancelled) {
          startFailed.current = true;
          failed(error, t("Cloud-Projekte konnten nicht geladen werden."));
        }
      } finally {
        window.clearTimeout(patience);
        if (!cancelled) setStarted(true);
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(patience);
    };
  }, [userId, link, absorb, startAttempt, succeeded, failed]);

  // Edits made before the cloud project is connected (offline start, expired sign-in) are noted in
  // the link, so the next connection merges them instead of replacing them with the cloud copy.
  const baseline = useRef<ProjectData | null>(null);
  useEffect(() => {
    if (!localReady || projectId) {
      baseline.current = null;
      return;
    }
    const saved = loadCloudLink();
    if (!saved || !baseline.current) {
      baseline.current = dataRef.current;
      return;
    }
    const parts = changedParts(baseline.current, dataRef.current);
    if (!parts.length || (saved.dirty && !saved.dirtyParts)) return;
    saveCloudLink({
      ...saved,
      dirty: true,
      dirtyParts: [...new Set([...(saved.dirtyParts ?? []), ...parts])],
    });
  }, [data.files, data.title, data.messages, projectId, localReady]);

  // Tries again after a pause and as soon as the browser is back online.
  useEffect(() => {
    if (!userId) return;
    const retry = () => {
      if (startFailed.current) setStartAttempt((count) => count + 1);
      else {
        void push();
        checkRemote();
      }
    };
    window.addEventListener("online", retry);
    const pause = failures ? RETRY_PAUSES[Math.min(failures, RETRY_PAUSES.length) - 1] : undefined;
    const waiting = pause ? window.setTimeout(retry, pause * 1000) : undefined;
    return () => {
      window.removeEventListener("online", retry);
      window.clearTimeout(waiting);
    };
  }, [userId, failures, push, checkRemote]);

  /** Whether the open cloud project has edits the cloud does not have yet. */
  const unsaved = () =>
    liveRef.current === "read"
      ? false
      : idRef.current && userRef.current
        ? !same(synced.current, dataRef.current)
        : Boolean(userRef.current || !navigator.onLine) && loadCloudLink()?.dirty === true;
  /** Saves pending edits before another project takes the place of the open one. */
  const settle = async () => {
    await flush();
    if (unsaved()) throw new Error(t(UNSAVED));
  };

  // Auto-save 1.5 s after the last change. Without the live document the change is only noted.
  useEffect(() => {
    if (!userId || !projectId || live === "read") return;
    const snapshot = dataRef.current;
    if (same(synced.current, snapshot)) return;
    if (live === "edit") setStatus("saving");
    const saved = loadCloudLink();
    if (saved) {
      const { dirtyParts: _previous, ...rest } = saved;
      saveCloudLink({
        ...rest,
        dirty: true,
        ...(synced.current
          ? { dirtyParts: changedParts(synced.current, snapshot) }
          : saved.dirtyParts
            ? { dirtyParts: saved.dirtyParts }
            : {}),
      });
    }
    if (live !== "edit") return;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      void push();
    }, SAVE_DELAY);
    return () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
    };
  }, [data.files, data.title, data.active, data.messages, projectId, userId, push, live]);

  // Live updates: every save rings a private channel of the project (no content is sent). The
  // browser then fetches the newer copy itself. Reconnects and returning to the tab check too.
  useEffect(() => {
    if (!userId || !projectId) return;
    const channel = supabase
      .channel(`project:${projectId}`, { config: { private: true } })
      .on("broadcast", { event: "saved" }, () => checkRemote())
      .on("broadcast", { event: "presence" }, (message) =>
        signalRef.current?.("presence", message["payload"]),
      )
      .on("broadcast", { event: "comment" }, () => signalRef.current?.("comment", null))
      .on("broadcast", { event: "suggestion" }, () => signalRef.current?.("suggestion", null))
      .on("broadcast", { event: "chat" }, () => signalRef.current?.("chat", null))
      .on("broadcast", { event: "update" }, (message) =>
        signalRef.current?.("update", message["payload"]),
      )
      .on("broadcast", { event: "access" }, () => {
        signalRef.current?.("access", null);
        checkRemote();
        void refresh();
      })
      .subscribe((state) => {
        if (state !== "SUBSCRIBED") return;
        signalRef.current?.("subscribed", null);
        checkRemote();
      });
    const visible = () => {
      if (document.visibilityState !== "visible") return;
      signalRef.current?.("visible", null);
      checkRemote();
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      void supabase.removeChannel(channel);
    };
  }, [userId, projectId, checkRemote, refresh]);

  /** True when the action went through; a failure is shown to the user. */
  const run = async (action: () => Promise<void>, fallback: string): Promise<boolean> => {
    setBusy(true);
    try {
      await action();
      return true;
    } catch (error) {
      toast.error(message(error, fallback));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const open = (id: string) =>
    run(async () => {
      await settle();
      const project = await loadProject(id);
      if (!project) {
        setProjects((list) => list.filter((item) => item.id !== id));
        throw new Error(t("Dieses Projekt existiert nicht mehr."));
      }
      await keepRef.current?.();
      const next = content(project);
      synced.current = next;
      applyRef.current(next);
      link(project.id, project.updated_at);
      setStatus("saved");
      setOffer(false);
    }, t("Projekt konnte nicht geöffnet werden."));

  const adopt = (project: ProjectData, replace: boolean) =>
    run(async () => {
      if (replace) await settle();
      else await flush();
      if (replace) await keepRef.current?.();
      const meta = await createProject(project);
      synced.current = project;
      if (replace) applyRef.current(project);
      touch(meta);
      link(meta.id, meta.updated_at);
      setStatus("saved");
      setOffer(false);
    }, t("Projekt konnte nicht angelegt werden."));

  return {
    status: user && projectId ? status : ("local" as CloudStatus),
    projects,
    projectId,
    /** True when the open cloud project belongs to the signed-in user (only owners invite). */
    owner: Boolean(
      user &&
      projectId &&
      projects.find((project) => project.id === projectId)?.user_id === user.id,
    ),
    /** The files as they were last saved to the cloud. */
    savedFiles: () => synced.current?.files ?? null,
    /** The live document took over the text files; `files` is what the workspace shows now. */
    attachLive: (files: Record<string, string>, canEdit: boolean) => {
      const saved = synced.current;
      if (saved) {
        const before = splitFiles(saved.files);
        const now = splitFiles(files);
        const sameText = JSON.stringify(sorted(before.text)) === JSON.stringify(sorted(now.text));
        const clean = imageSignature(before.images) === imageSignature(now.images);
        ownText.current = canEdit && !sameText;
        if (!canEdit || (sameText && clean)) synced.current = { ...saved, files };
      }
      dataRef.current = { ...dataRef.current, files };
      setLive(canEdit ? "edit" : "read");
      if (!canEdit) setStatus("saved");
    },
    detachLive: useCallback(() => setLive("off"), [setLive]),
    started,
    /** The live document changed the texts from `before` to `after`. */
    noteText: (before: Record<string, string>, after: Record<string, string>, mine: boolean) => {
      if (mine) ownText.current = true;
      // Whoever typed it also saves it, so what others wrote does not count as unsaved here.
      else if (!ownText.current && synced.current?.files === before)
        synced.current = { ...synced.current, files: after };
      dataRef.current = { ...dataRef.current, files: after };
    },
    offer,
    busy,
    profile,
    /** Saves the project that is open right now as a new cloud project. */
    saveCurrent: () => adopt(dataRef.current, false),
    /** Starts an empty project in the cloud and opens it. */
    create: () =>
      adopt(
        {
          title: freeTitle(
            t("Neues Projekt"),
            projects.map((project) => project.title),
          ),
          files: blankProject(),
          active: "main.tex",
          messages: [],
        },
        true,
      ),
    /** Saves a copy as a cloud project of its own and leaves the open project alone. */
    copy: (project: ProjectData) =>
      run(async () => {
        const title = freeTitle(
          t("{0} (Kopie)", project.title),
          projects.map((item) => item.title),
        );
        touch(await createProject({ ...project, title }));
        toast.success(t("„{0}“ angelegt", title));
      }, t("Projekt konnte nicht angelegt werden.")),
    /** Keeps a copy among the templates of the list. */
    saveTemplate: (project: ProjectData) =>
      run(async () => {
        const meta = await createProject(project);
        placeProject(meta.id, "template");
        touch(meta);
      }, t("Vorlage konnte nicht gespeichert werden.")),
    /** Offers to save the project that was just put into the workspace (after a ZIP import). */
    saveCurrentSoon: async () => setOffer(true),
    open,
    refresh,
    dismissOffer: () => setOffer(false),
    /**
     * Stops syncing the open project so another one can take its place. False, with a notice, when
     * edits could not be saved to the cloud: replacing the project now would lose them.
     */
    detach: async (): Promise<boolean> => {
      try {
        await settle();
      } catch (error) {
        toast.error(message(error, t(UNSAVED)));
        return false;
      }
      link(null);
      return true;
    },
    rename: (id: string, title: string) =>
      run(async () => {
        const renamed = await renameProject(id, title);
        if (!renamed) throw new Error(t("Du darfst dieses Projekt nicht umbenennen."));
        if (id === idRef.current) {
          version.current = renamed;
          const saved = loadCloudLink();
          if (saved) saveCloudLink({ ...saved, syncedAt: renamed });
        }
        setProjects((list) =>
          list.map((project) =>
            project.id === id ? { ...project, title: title.trim() || t("Neues Projekt") } : project,
          ),
        );
      }, t("Umbenennen fehlgeschlagen.")),
    remove: (id: string) =>
      run(async () => {
        if (id === idRef.current) {
          if (timer.current !== null) window.clearTimeout(timer.current);
          await queue.current;
          link(null);
        }
        const current = userRef.current;
        const shared =
          current && projects.find((project) => project.id === id)?.user_id !== current.id;
        if (shared) await leaveProject(id, current.email ?? "");
        else await deleteProject(id);
        setProjects((list) => list.filter((project) => project.id !== id));
        toast.success(shared ? t("Projekt verlassen") : t("Projekt gelöscht"));
      }, t("Löschen fehlgeschlagen.")),
    updateProfile: (next: Profile) =>
      run(async () => {
        if (!userRef.current) return;
        await saveProfile(userRef.current.id, next);
        setProfile({ ...next, display_name: next.display_name.trim().slice(0, 80) });
        toast.success(t("Profil gespeichert"));
      }, t("Profil konnte nicht gespeichert werden.")),
    /**
     * Deletes the account after checking the password; null when the person just signed in through
     * their provider, which the database checks. Rejects with a readable message, so the
     * dialog can show it; the open project stays in this browser.
     */
    deleteAccount: async (
      password: string | null,
      proof?: { captchaToken?: string; code?: string },
    ): Promise<void> => {
      const current = userRef.current;
      if (!current?.email) throw new Error(t("Bitte melde dich neu an."));
      setBusy(true);
      try {
        const client = password === null ? supabase : await confirmPassword(current.email, password, proof);
        // What was typed last in somebody else's project still belongs there.
        await flush().catch(() => undefined);
        const id = idRef.current;
        const before = { synced: synced.current, version: version.current };
        // Disconnected first, so the deletion is not reported as a project that disappeared.
        link(null);
        try {
          await deleteAccount(current.id, client);
        } catch (error) {
          if (id) {
            link(id, before.version, true);
            synced.current = before.synced;
          }
          throw error;
        }
        // The account no longer exists, so only this browser has to forget it.
        await supabase.auth.signOut({ scope: "local" });
        await clearLiveStores();
      } finally {
        setBusy(false);
      }
    },
    signOut: () =>
      run(async () => {
        await flush();
        saveCloudLink(null);
        await supabase.auth.signOut();
        await clearLiveStores();
        toast.success(t("Abgemeldet. Das geöffnete Projekt bleibt lokal in diesem Browser."));
      }, t("Abmelden fehlgeschlagen.")),
  };
}
