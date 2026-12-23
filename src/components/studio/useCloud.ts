import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  createProject,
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
import { baseFromDirtyParts, changedParts, mergeProject } from "@/services/collab";
import { imageSignature, splitFiles } from "@/services/assets";
import { clearLiveStores } from "@/services/live-store";
import { starterFiles } from "@/services/starter";
import { loadCloudLink, saveCloudLink } from "@/services/workspace-storage";

export type CloudStatus = "local" | "saving" | "saved" | "error";
export type ChannelEvent =
  | "presence"
  | "comment"
  | "suggestion"
  | "update"
  | "access"
  | "subscribed"
  | "visible";
/**
 * How the shared live document (see useLive) relates to this cloud project: "off" while it is not
 * there yet (nothing is saved, edits wait), "edit" or "read" once it holds the text files. Then
 * the row's text files are only a copy of it, written for the project list, versions and exports.
 */
type LiveMode = "off" | "edit" | "read";
const SAVE_DELAY = 1500;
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

const message = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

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
}) {
  const { user, data, apply } = options;
  const signalRef = useRef(options.onSignal);
  signalRef.current = options.onSignal;
  const leaveRef = useRef(options.beforeLeave);
  leaveRef.current = options.beforeLeave;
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

  const link = useCallback((id: string | null, syncedAt = "", dirty = false) => {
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
  }, [setLive]);

  const touch = (meta: CloudProjectMeta) =>
    setProjects((list) => [meta, ...list.filter((project) => project.id !== meta.id)]);

  const gone = useCallback(
    (id: string) => {
      link(null);
      setProjects((list) => list.filter((project) => project.id !== id));
      toast.warning(GONE);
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
          ? { ...project, title: remote.title, updated_at: remote.updated_at }
          : project,
      ),
    );
    if (conflicts.length)
      toast.warning(
        `Gleichzeitig geändert: ${conflicts.join(", ")}. Deine Fassung wurde behalten.`,
      );
    return liveRef.current !== "read" && (pending.files || pending.messages || pending.title);
  }, []);

  /** Writes the current state to its cloud project; calls are queued so saves never overlap. */
  const push = useCallback((): Promise<void> => {
    queue.current = queue.current.then(async () => {
      const id = idRef.current;
      const current = userRef.current;
      if (!id || !current || liveRef.current !== "edit" || same(synced.current, dataRef.current))
        return;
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
        throw new Error("Speichern in der Cloud fehlgeschlagen. Bitte erneut versuchen.");
      } catch (error) {
        ownText.current ||= textIncluded;
        setStatus("error");
        toast.error(message(error, "Speichern in der Cloud fehlgeschlagen."));
      }
    });
    return queue.current;
  }, [absorb, gone]);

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
    void (async () => {
      try {
        const [list, own] = await Promise.all([listProjects(), getProfile(userId)]);
        if (cancelled) return;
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
          setStatus("error");
          toast.error(message(error, "Cloud-Projekte konnten nicht geladen werden."));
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
  }, [userId, link, absorb]);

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
      .on("broadcast", { event: "update" }, (message) =>
        signalRef.current?.("update", message["payload"]),
      )
      .on("broadcast", { event: "access" }, () => {
        signalRef.current?.("access", null);
        checkRemote();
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
  }, [userId, projectId, checkRemote]);

  const run = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toast.error(message(error, fallback));
    } finally {
      setBusy(false);
    }
  };

  const open = (id: string) =>
    run(async () => {
      await flush();
      const project = await loadProject(id);
      if (!project) {
        setProjects((list) => list.filter((item) => item.id !== id));
        throw new Error("Dieses Projekt existiert nicht mehr.");
      }
      const next = content(project);
      synced.current = next;
      applyRef.current(next);
      link(project.id, project.updated_at);
      setStatus("saved");
      setOffer(false);
    }, "Projekt konnte nicht geöffnet werden.");

  const adopt = (project: ProjectData, replace: boolean) =>
    run(async () => {
      await flush();
      const meta = await createProject(project);
      synced.current = project;
      if (replace) applyRef.current(project);
      touch(meta);
      link(meta.id, meta.updated_at);
      setStatus("saved");
      setOffer(false);
    }, "Projekt konnte nicht angelegt werden.");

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
    /** Files changed while the cloud project was not reachable yet: note them for the next merge. */
    noteLocal: (names: string[]) => {
      const saved = loadCloudLink();
      if (idRef.current || !saved) return;
      const known = saved.dirty ? saved.dirtyParts : [];
      saveCloudLink({
        ...saved,
        dirty: true,
        ...(known ? { dirtyParts: [...new Set([...known, ...names])] } : {}),
      });
    },
    /** The live document changed the texts from `before` to `after`. */
    noteText: (
      before: Record<string, string>,
      after: Record<string, string>,
      mine: boolean,
    ) => {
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
    /** Starts an empty example project in the cloud and opens it. */
    create: () =>
      adopt(
        { title: "Neues Projekt", files: { ...starterFiles }, active: "main.tex", messages: [] },
        true,
      ),
    /** Offers to save the project that was just put into the workspace (after a ZIP import). */
    saveCurrentSoon: async () => setOffer(true),
    open,
    dismissOffer: () => setOffer(false),
    /** Stops syncing the open project (after saving pending edits); its content stays local. */
    detach: async () => {
      await flush();
      link(null);
    },
    rename: (id: string, title: string) =>
      run(async () => {
        const renamed = await renameProject(id, title);
        if (!renamed) throw new Error("Du darfst dieses Projekt nicht umbenennen.");
        if (id === idRef.current) {
          version.current = renamed;
          const saved = loadCloudLink();
          if (saved) saveCloudLink({ ...saved, syncedAt: renamed });
        }
        setProjects((list) =>
          list.map((project) =>
            project.id === id ? { ...project, title: title.trim() || "Neues Projekt" } : project,
          ),
        );
      }, "Umbenennen fehlgeschlagen."),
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
        toast.success(shared ? "Projekt verlassen" : "Projekt gelöscht");
      }, "Löschen fehlgeschlagen."),
    updateProfile: (next: Profile) =>
      run(async () => {
        if (!userRef.current) return;
        await saveProfile(userRef.current.id, next);
        setProfile({ ...next, display_name: next.display_name.trim().slice(0, 80) });
        toast.success("Profil gespeichert");
      }, "Profil konnte nicht gespeichert werden."),
    signOut: () =>
      run(async () => {
        await flush();
        saveCloudLink(null);
        await supabase.auth.signOut();
        await clearLiveStores();
        toast.success("Abgemeldet. Das geöffnete Projekt bleibt lokal in diesem Browser.");
      }, "Abmelden fehlgeschlagen."),
  };
}
