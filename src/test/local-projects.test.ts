import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import type { ProjectData } from "@/services/cloud";

const db = vi.hoisted(() => ({
  rows: new Map<string, { project: unknown; at: number }>(),
  clock: 0,
  broken: false,
}));
vi.mock("@/services/local-projects", async (original) => ({
  ...(await original<typeof import("@/services/local-projects")>()),
  listLocalProjects: async () =>
    [...db.rows]
      .sort(([, a], [, b]) => b.at - a.at)
      .map(([id, row]) => ({
        id,
        title: (row.project as ProjectData).title,
        updated_at: String(row.at),
      })),
  readLocalProject: async (id: string) => db.rows.get(id)?.project ?? null,
  writeLocalProject: async (id: string, project: ProjectData) => {
    if (db.broken) throw new Error("no database");
    db.rows.set(id, { project, at: ++db.clock });
  },
  removeLocalProject: async (id: string) => void db.rows.delete(id),
}));

import { useLocalProjects } from "@/components/studio/useLocalProjects";
import { LOCAL_PROJECT, loadGitLink, saveGitLink, type GitLink } from "@/services/git-sync";
import { freeTitle } from "@/services/local-projects";
import { readShelf } from "@/services/project-shelf";
import { readProjectFiles } from "@/services/load-files";
import { blankProject, isStarter, starterProject } from "@/services/starter";
import { loadWorkspace, saveCloudLink, saveWorkspace } from "@/services/workspace-storage";

const thesis: ProjectData = {
  title: "Neues Projekt",
  files: { "main.tex": "Mein Text" },
  active: "main.tex",
  messages: [],
};

/** Stands in for the workspace: holds the open project and its place in the list. */
function setup(start: ProjectData, options: { inCloud?: boolean; free?: boolean } = {}) {
  return renderHook(
    ({ inCloud }) => {
      const [open, setOpen] = useState({ project: start, id: null as string | null });
      const local = useLocalProjects({
        openId: open.id,
        inCloud,
        ready: true,
        read: () => open.project,
        show: (project, id) => {
          saveGitLink(LOCAL_PROJECT, null);
          setOpen({ project, id });
        },
        onStored: (id) => setOpen((now) => ({ ...now, id })),
        detach: async () => options.free !== false,
      });
      return { open, local };
    },
    { initialProps: { inCloud: options.inCloud ?? false } },
  );
}

beforeEach(() => {
  localStorage.clear();
  db.rows.clear();
  db.broken = false;
});

describe("projects without an account", () => {
  it("creates a project, keeps the open one and switches back to it", async () => {
    const { result } = setup(thesis);
    await act(async () => void (await result.current.local.create()));
    expect(result.current.open.project.title).toBe("Neues Projekt 2");
    expect(isStarter(result.current.open.project.files)).toBe(false);
    expect(result.current.local.projects.map((project) => project.title)).toEqual([
      "Neues Projekt",
    ]);

    const before = result.current.local.projects[0]!.id;
    await act(async () => void (await result.current.local.open(before)));
    expect(result.current.open).toEqual({ project: thesis, id: before });
    expect(result.current.local.projects.map((project) => project.title)).toEqual([
      "Neues Projekt 2",
    ]);
    expect(db.rows.size).toBe(2);
  });

  it("leaves the open project alone when the browser cannot store it", async () => {
    const { result } = setup(thesis);
    db.broken = true;
    await act(async () => void (await result.current.local.create()));
    expect(result.current.open.project).toBe(thesis);
  });

  it("does not open another project while a cloud project has unsaved edits", async () => {
    db.rows.set("a", { project: { ...thesis, title: "A" }, at: 1 });
    const { result } = setup(thesis, { free: false });
    await act(async () => void (await result.current.local.open("a")));
    expect(result.current.open.project).toBe(thesis);
  });

  it("keeps neither cloud projects nor the untouched example", async () => {
    const example = setup({ ...thesis, files: starterProject() });
    await act(() => example.result.current.local.keep());
    saveCloudLink({ userId: "u", projectId: "p", syncedAt: "", dirty: false });
    const cloud = setup(thesis);
    await act(() => cloud.result.current.local.keep());
    expect(db.rows.size).toBe(0);
  });

  it("does not count the empty frame of a first start as a project", async () => {
    const { result } = setup({ ...thesis, files: blankProject() });
    await act(async () => void (await result.current.local.create()));
    expect(result.current.open.project.title).toBe("Neues Projekt");
    expect(result.current.open.id).not.toBeNull();
    expect(db.rows.size).toBe(1);
    // Written in or named, it is the visitor's own and stays.
    for (const own of [
      { ...thesis, files: { ...blankProject(), "main.tex": "x" } },
      { ...thesis, title: "Bachelorarbeit", files: blankProject() },
    ]) {
      db.rows.clear();
      const other = setup(own);
      await act(async () => void (await other.result.current.local.create()));
      expect(db.rows.size).toBe(2);
    }
  });

  it("reports a stored project that moved to the cloud", async () => {
    const { result, rerender } = setup(thesis);
    await act(() => result.current.local.keep());
    const id = result.current.open.id!;
    rerender({ inCloud: true });
    expect(result.current.local.adopted).toBe(id);
    await act(() => result.current.local.forget(id));
    expect(db.rows.size).toBe(0);
  });

  it("gives each project its own repository", async () => {
    const link = {
      host: "github",
      server: "s",
      repo: "a/b",
      branch: "main",
      folder: "",
      commit: null,
      files: {},
      syncedAt: "",
    } as GitLink;
    saveGitLink(LOCAL_PROJECT, link);
    const { result } = setup(thesis);
    await act(async () => void (await result.current.local.create()));
    expect(loadGitLink(LOCAL_PROJECT)).toBeNull();
    await waitFor(() => expect(result.current.local.projects).toHaveLength(1));
    await act(
      async () => void (await result.current.local.open(result.current.local.projects[0]!.id)),
    );
    expect(loadGitLink(LOCAL_PROJECT)?.repo).toBe("a/b");
  });

  it("copies a project without leaving the open one", async () => {
    const { result } = setup(thesis);
    await act(async () => void (await result.current.local.copy(thesis)));
    expect(result.current.open.project).toBe(thesis);
    expect(result.current.local.projects.map((project) => project.title)).toEqual([
      "Neues Projekt (Kopie)",
    ]);
  });

  it("deletes the open project and shows the next one, or an empty one", async () => {
    const { result } = setup(thesis);
    await act(async () => void (await result.current.local.create()));
    await act(async () => void (await result.current.local.replaceDeleted()));
    expect(result.current.open.project).toEqual(thesis);
    expect(db.rows.size).toBe(1);
    await act(async () => void (await result.current.local.replaceDeleted()));
    expect(result.current.open.project.files).toEqual(blankProject());
    expect(result.current.local.projects).toEqual([]);
    expect(db.rows.size).toBe(1);
  });

  it("loads files without replacing anything somebody wrote", async () => {
    const file = (name: string, text: string) =>
      Object.assign(new File([text], name), {
        // Missing in the test environment.
        arrayBuffer: async () => new TextEncoder().encode(text).buffer,
      });
    const { added, problems } = await readProjectFiles(
      [file("main.tex", "neu"), file("Einführung.tex", "a"), file("x.exe", "b")],
      { "main.tex": "Mein Text" },
    );
    expect(added).toEqual({ "main-2.tex": "neu", "Einführung.tex": "a" });
    expect(problems).toHaveLength(1);
    const blank = await readProjectFiles([file("main.tex", "neu")], blankProject());
    expect(blank.added).toEqual({ "main.tex": "neu" });
  });

  it("numbers names that are taken and saves the list entry with the files", () => {
    expect(freeTitle("Neu", ["Neu", "Neu 2"])).toBe("Neu 3");
    saveWorkspace({ ...thesis, mode: "M", localId: "x" });
    expect(loadWorkspace()?.localId).toBe("x");
  });

  it("keeps a copy as a template and leaves the open project alone", async () => {
    const { result } = setup(thesis);
    await act(async () => {
      expect(await result.current.local.saveTemplate({ ...thesis, title: "Muster" })).toBe(true);
    });
    const [template] = result.current.local.projects;
    expect(template?.title).toBe("Muster");
    expect(result.current.open.project).toBe(thesis);
    const { projects } = readShelf(localStorage.getItem("latex-studio-shelf"));
    expect(projects[template?.id ?? ""]?.place).toBe("template");
  });
});
