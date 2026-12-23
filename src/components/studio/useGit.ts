import { t } from "@/lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { GitMoved, openRemote, type GitTarget } from "@/services/git-remote";
import {
  LOCAL_PROJECT,
  changesFor,
  linkAfter,
  linkAfterCommit,
  loadGitLink,
  loadGitToken,
  planSync,
  resolvePlan,
  saveGitLink,
  saveGitToken,
  type BlobCache,
  type Choice,
  type Files,
  type GitLink,
  type Plan,
} from "@/services/git-sync";
import { findMainFile } from "@/services/migrate";
import { readableError } from "@/lib/readable-error";

export type GitProject = {
  /** The cloud project's id, or null for the local one. */
  projectId: string | null;
  /** The files as they are at this moment. */
  read: () => Files;
  /** Puts files into the open project. False when it cannot be changed right now. */
  apply: (files: Files) => boolean;
  /** Opens files as a project of its own; `connect` runs once it is in place. */
  openProject: (project: { title: string; files: Files; active: string }, connect: () => void) => Promise<boolean>;
};

const sameFiles = (a: Files, b: Files) => {
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => a[name] === b[name]);
};

const defaultMessage = (files: string[]) =>
  files.length === 1
    ? `${files[0]} bearbeitet`
    : t("{0} bearbeitet", `${files.slice(0, 3).join(", ")}${files.length > 3 ? t(" und {0} weitere", files.length - 3) : ""}`);

/** The connection of the open project to its repository. Nothing is transferred without a click. */
export function useGit(project: GitProject, open: boolean) {
  const key = project.projectId ?? LOCAL_PROJECT;
  const [link, setLink] = useState<GitLink | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [commit, setCommit] = useState("");
  const cache = useRef<BlobCache>(new Map());
  /** Counts comparisons: one that started earlier but ends later must not replace a newer one. */
  const latest = useRef(0);
  const current = useRef(project);
  current.current = project;
  const keyRef = useRef(key);
  keyRef.current = key;

  const keep = useCallback((next: GitLink | null) => {
    saveGitLink(keyRef.current, next);
    setLink(next);
  }, []);

  const run = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (reason) {
      setError(readableError(reason, t("Der Abgleich ist fehlgeschlagen.")));
    } finally {
      setBusy(false);
    }
  }, []);

  const compare = useCallback(async (to: GitLink): Promise<Plan> => {
    const remote = openRemote(to, loadGitToken(to.server));
    return planSync(to, to, current.current.read(), await remote.state(), remote, cache.current);
  }, []);

  const refresh = useCallback(
    (to: GitLink) =>
      run(async () => {
        const turn = ++latest.current;
        const next = await compare(to);
        if (turn === latest.current) setPlan(next);
      }),
    [run, compare],
  );

  // Opening the window shows where both sides stand; it only reads.
  useEffect(() => {
    if (!open) return;
    const saved = loadGitLink(key);
    setLink(saved);
    setPlan(null);
    setChoices({});
    setCommit("");
    setError("");
    if (saved && loadGitToken(saved.server)) void refresh(saved);
  }, [open, key, refresh]);

  /** Connects the open project; the comparison then shows what a sync would do. */
  const connect = (target: GitTarget) => {
    const next: GitLink = { ...target, commit: null, files: {}, syncedAt: "" };
    keep(next);
    setPlan(null);
    return refresh(next);
  };

  /** Opens the repository as a project of its own. */
  const openRepository = (target: GitTarget, done: () => void) =>
    run(async () => {
      const remote = openRemote(target, loadGitToken(target.server));
      const fetched = await planSync(target, null, {}, await remote.state(), remote, cache.current);
      const files = fetched.settled;
      if (!Object.keys(files).some((name) => /\.tex$/i.test(name)))
        throw new Error(t("In diesem Repository oder Ordner liegen keine LaTeX-Dateien (.tex)."));
      const title = (target.folder || target.repo).split("/").pop() ?? target.repo;
      const opened = await current.current.openProject({ title, files, active: findMainFile(files) }, () =>
        saveGitLink(LOCAL_PROJECT, linkAfter(target, fetched)),
      );
      if (opened) done();
    });

  /**
   * Brings the project and the branch together. The project is changed first and remembered as in
   * step with the branch, so a failed upload loses nothing and simply stays to be sent.
   */
  const sync = (options: { push: boolean; message: string }, done: (sent: number, received: number) => void) =>
    run(async () => {
      if (!link) return;
      latest.current++;
      const project = keyRef.current;
      const remote = openRemote(link, loadGitToken(link.server));
      let from = link;
      let received = 0;
      for (let attempt = 0; attempt < 6; attempt++) {
        const files = current.current.read();
        const next = await planSync(from, from, files, await remote.state(), remote, cache.current);
        if (next.conflicts.some((item) => !choices[item.id])) {
          setPlan(next);
          return;
        }
        const result = resolvePlan(next, choices);
        const changes = options.push ? await changesFor(from, next, result) : [];
        if (keyRef.current !== project) return;
        // Someone typed while the files were on their way: compare again with the newer text.
        if (!sameFiles(files, current.current.read())) continue;
        if (!sameFiles(files, result)) {
          if (!current.current.apply(result)) return;
          // Whatever the project did not take over would otherwise count as deleted next time.
          if (!sameFiles(current.current.read(), result))
            throw new Error(t("Das Projekt konnte nicht alle Dateien übernehmen. Es wurde nichts übertragen."));
          received += Object.keys({ ...files, ...result }).filter((name) => files[name] !== result[name]).length;
        }
        from = linkAfter(from, next);
        keep(from);
        let sent = 0;
        if (changes.length) {
          const names = changes.map((item) => (from.folder ? item.path.slice(from.folder.length + 1) : item.path));
          try {
            const sha = await remote.commit(next.remote.commit, options.message.trim() || defaultMessage(names), changes);
            if (keyRef.current !== project) return;
            from = await linkAfterCommit(from, next, result, sha);
            keep(from);
            setCommit(sha);
            sent = changes.length;
          } catch (reason) {
            if (reason instanceof GitMoved && attempt < 5) continue;
            throw reason;
          }
        }
        setChoices({});
        setPlan(await compare(from));
        done(sent, received);
        return;
      }
      throw new GitMoved();
    });

  return {
    link,
    plan,
    choices,
    choose: (id: string, choice: Choice) => setChoices((all) => ({ ...all, [id]: choice })),
    busy,
    error,
    commit,
    connect,
    openRepository,
    sync,
    refresh: () => (link ? refresh(link) : Promise.resolve()),
    disconnect: () => {
      keep(null);
      setPlan(null);
      setCommit("");
      setError("");
    },
    setToken: (server: string, token: string) => saveGitToken(server, token),
  };
}
