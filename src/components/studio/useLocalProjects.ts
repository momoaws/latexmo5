import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import type { ProjectData } from "@/services/cloud";
import { LOCAL_PROJECT, loadGitLink, saveGitLink } from "@/services/git-sync";
import {
  freeTitle,
  listLocalProjects,
  readLocalProject,
  removeLocalProject,
  writeLocalProject,
  type LocalProjectMeta,
} from "@/services/local-projects";
import { placeProject } from "@/services/project-shelf";
import { blankProject, isBlankStart, isStarter } from "@/services/starter";
import { loadCloudLink } from "@/services/workspace-storage";

/**
 * The project list of this browser, for work without an account. `openId` belongs to the open
 * project and is saved together with its files, so a reload can never mix two projects up. The
 * stored copy of an open project is old; it is written again before another one takes its place.
 */
export function useLocalProjects(options: {
  openId: string | null;
  /** The open project is a cloud project and therefore not part of this list. */
  inCloud: boolean;
  /** False while the images of the open project are still being read. */
  ready: boolean;
  read: () => ProjectData;
  /** Puts a project into the workspace. */
  show: (project: ProjectData, id: string) => void;
  /** The open project now has this id in the list. */
  onStored: (id: string) => void;
  /** Lets go of an open cloud project. False when it has edits that are not saved yet. */
  detach: () => Promise<boolean>;
}) {
  const { openId, inCloud, ready, read, show, onStored, detach } = options;
  const [stored, setStored] = useState<LocalProjectMeta[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(
    () =>
      listLocalProjects()
        .then(setStored)
        .catch(() => undefined) // no database (private window): only the open project is listed
        .finally(() => setLoaded(true)),
    [],
  );
  useEffect(() => void refresh(), [refresh]);

  // A local project that was saved to the cloud lives there from now on.
  const adopted = inCloud ? openId : null;
  const forget = useCallback(
    async (id: string) => {
      await removeLocalProject(id);
      saveGitLink(id, null);
      await refresh();
    },
    [refresh],
  );

  /** Stores the open local project before another one takes its place. Rejects when it cannot. */
  const keep = async (evenExample = false): Promise<void> => {
    if (inCloud || loadCloudLink()) return;
    if (!ready)
      throw new Error(t("Die Bilder werden noch geladen. Bitte gleich noch einmal versuchen."));
    const project = read();
    if (!openId && (isBlankStart(project) || (!evenExample && isStarter(project.files)))) return;
    const id = openId ?? crypto.randomUUID();
    try {
      await writeLocalProject(id, project);
    } catch {
      throw new Error(
        t(
          "Der Browser konnte das geöffnete Projekt nicht aufbewahren. Bitte sichere es zuerst über „Exportieren“ als ZIP.",
        ),
      );
    }
    if (!openId) onStored(id);
    saveGitLink(id, loadGitLink(LOCAL_PROJECT));
    await refresh();
  };

  /** Makes room for another project. False, with a notice, when the open one would be lost. */
  const release = async (evenExample = false): Promise<boolean> => {
    try {
      await keep(evenExample);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("Projekt konnte nicht geöffnet werden."),
      );
      return false;
    }
    return detach();
  };

  const run = async (action: () => Promise<boolean>, fallback: string): Promise<boolean> => {
    setBusy(true);
    try {
      return await action();
    } catch {
      toast.error(fallback);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const titles = () => [
    ...stored.map((project) => project.title),
    ...(!openId && !inCloud && isBlankStart(read()) ? [] : [read().title]),
  ];

  return {
    /** The other local projects; the open one is shown from the workspace itself. */
    projects: stored.filter((project) => project.id !== openId),
    /** The list was read, so an empty one really means that there is nothing. */
    loaded,
    busy,
    adopted,
    forget,
    keep,
    release,
    create: () =>
      run(async () => {
        const project: ProjectData = {
          title: freeTitle(t("Neues Projekt"), titles()),
          files: blankProject(),
          active: "main.tex",
          messages: [],
        };
        if (!(await release(true))) return false;
        const id = crypto.randomUUID();
        await writeLocalProject(id, project);
        show(project, id);
        await refresh();
        toast.success(t("„{0}“ angelegt", project.title));
        return true;
      }, t("Projekt konnte nicht angelegt werden.")),
    open: (id: string) =>
      run(async () => {
        const project = await readLocalProject(id);
        if (!project) {
          await refresh();
          toast.error(t("Dieses Projekt existiert nicht mehr."));
          return false;
        }
        if (!(await release(true))) return false;
        const git = loadGitLink(id);
        show(project, id);
        saveGitLink(LOCAL_PROJECT, git);
        return true;
      }, t("Projekt konnte nicht geöffnet werden.")),
    /** Adds a copy to the list and leaves the open project alone. */
    copy: (project: ProjectData) =>
      run(async () => {
        const title = freeTitle(t("{0} (Kopie)", project.title), titles());
        await writeLocalProject(crypto.randomUUID(), { ...project, title });
        await refresh();
        toast.success(t("„{0}“ angelegt", title));
        return true;
      }, t("Projekt konnte nicht angelegt werden.")),
    /** Keeps a copy among the templates of the list. */
    saveTemplate: (project: ProjectData) =>
      run(async () => {
        const id = crypto.randomUUID();
        await writeLocalProject(id, project);
        placeProject(id, "template");
        await refresh();
        return true;
      }, t("Vorlage konnte nicht gespeichert werden.")),
    /**
     * Shows another project after the open one was deleted, without keeping the deleted one: the
     * newest stored project, or an empty one. The stored copy of the open project goes as well.
     */
    replaceDeleted: () =>
      run(async () => {
        const next = stored.find((project) => project.id !== openId);
        const found = next && (await readLocalProject(next.id));
        const id = found ? next.id : crypto.randomUUID();
        const project = found || {
          title: t("Neues Projekt"),
          files: blankProject(),
          active: "main.tex",
          messages: [],
        };
        if (!found) await writeLocalProject(id, project);
        if (openId) await removeLocalProject(openId);
        const git = loadGitLink(id);
        show(project, id);
        saveGitLink(LOCAL_PROJECT, git);
        if (openId) saveGitLink(openId, null);
        await refresh();
        return true;
      }, t("Löschen fehlgeschlagen.")),
    rename: (id: string, title: string) =>
      run(async () => {
        const project = await readLocalProject(id);
        if (project)
          await writeLocalProject(id, { ...project, title: title.trim() || t("Neues Projekt") });
        await refresh();
        return true;
      }, t("Umbenennen fehlgeschlagen.")),
    remove: (id: string) =>
      run(async () => {
        await forget(id);
        toast.success(t("Projekt gelöscht"));
        return true;
      }, t("Löschen fehlgeschlagen.")),
  };
}
