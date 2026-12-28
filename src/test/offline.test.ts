import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@supabase/supabase-js";
import type { CloudProject, ProjectData } from "@/services/cloud";

const store = vi.hoisted(() => ({
  images: undefined as unknown,
  workspace: undefined as unknown,
  wait: undefined as Promise<void> | undefined,
  broken: false,
}));
vi.mock("@/services/asset-store", () => ({
  writeImages: async (images: unknown) => {
    if (store.broken) throw new Error("no database");
    store.images = images;
  },
  readImages: async () => store.images,
  removeImages: async () => void (store.images = undefined),
  writeLargeWorkspace: async (workspace: unknown) => {
    await store.wait;
    if (store.broken) throw new Error("no database");
    store.workspace = workspace;
  },
  readLargeWorkspace: async () => store.workspace,
  removeLargeWorkspace: async () => void (store.workspace = undefined),
}));
const cloud = vi.hoisted(() => ({
  listProjects: vi.fn(),
  loadProject: vi.fn(),
  saveProject: vi.fn(),
  getProfile: vi.fn(),
  getProjectVersion: vi.fn(),
}));
vi.mock("@/services/cloud", async (original) => ({
  ...(await original<typeof import("@/services/cloud")>()),
  ...cloud,
}));
vi.mock("@/integrations/supabase/client", () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabase: { channel: () => channel, removeChannel: async () => undefined } };
});

import { useCloud } from "@/components/studio/useCloud";
import { NO_CONNECTION, readableError } from "@/lib/readable-error";
import { PLAIN_SEARCH, replaceInFiles, searchFiles } from "@/services/search";
import {
  ASSETS_STORAGE_KEY,
  WORKSPACE_STORAGE_KEY,
  assetsElsewhere,
  distrustCloudLink,
  loadCloudLink,
  loadStoredAssets,
  loadWorkspace,
  saveCloudLink,
  saveWorkspace,
  storeAssets,
  storeWorkspace,
} from "@/services/workspace-storage";

const small = "data:image/png;base64,AAAA";
const large = `data:image/png;base64,${"A".repeat(2_500_000)}`;

beforeEach(() => {
  localStorage.clear();
  store.images = undefined;
  store.workspace = undefined;
  store.wait = undefined;
  store.broken = false;
  vi.resetAllMocks();
});

describe("projects with very much text", () => {
  const keep = (text: string, title: string) =>
    storeWorkspace({ files: { "main.tex": text }, active: "main.tex", title, messages: [], mode: "M" });
  const huge = "x".repeat(6_000_000);

  it("move to the database and back when they shrink", async () => {
    expect(await keep(huge, "Groß")).toBe(true);
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)?.length).toBeLessThan(100);
    expect(loadWorkspace()).toMatchObject({ title: "Groß", files: { "main.tex": huge } });
    expect(await keep("klein", "Klein")).toBe(true);
    await Promise.resolve();
    expect(loadWorkspace()).toMatchObject({ title: "Klein", files: { "main.tex": "klein" } });
    await vi.waitFor(() => expect(store.workspace).toBeUndefined());
  });

  it("are read again after the page was closed", async () => {
    await keep(huge, "Groß");
    vi.resetModules();
    const fresh = await import("@/services/workspace-storage");
    expect(fresh.loadWorkspace()).toBeNull();
    expect(await fresh.prepareWorkspace()).toBe(true);
    expect(fresh.loadWorkspace()?.files).toEqual({ "main.tex": huge });
  });

  it("never replace a newer project when the database is slow", async () => {
    let go = () => undefined as void;
    store.wait = new Promise<void>((resolve) => (go = resolve));
    const slow = keep(huge, "Groß");
    await Promise.resolve();
    await keep("neu", "Neu");
    go();
    await slow;
    expect(loadWorkspace()?.title).toBe("Neu");
  });

  it("say so when the browser keeps them nowhere", async () => {
    store.broken = true;
    expect(await keep(huge, "Groß")).toBe(false);
  });
});

describe("local images", () => {
  const save = (files: Record<string, string>) =>
    saveWorkspace({ files, active: "main.tex", title: "T", messages: [], mode: "M" });

  it("keeps small images where the next start reads them at once", async () => {
    const files = { "main.tex": "x", "a.png": small };
    save(files);
    expect(await storeAssets(files)).toBe(true);
    expect(assetsElsewhere()).toBe(false);
    expect(loadWorkspace()?.files).toEqual(files);
  });

  it("moves large images to the database and back when they shrink", async () => {
    await storeAssets({ "a.png": large });
    expect(localStorage.getItem(ASSETS_STORAGE_KEY)).toBeNull();
    expect(assetsElsewhere()).toBe(true);
    expect(await loadStoredAssets()).toEqual({ "a.png": large });
    await storeAssets({ "a.png": small });
    expect(assetsElsewhere()).toBe(false);
    expect(store.images).toBeUndefined();
  });

  it("remembers lost images and lets the cloud copy fill them in", async () => {
    store.broken = true;
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === ASSETS_STORAGE_KEY) throw new DOMException("full", "QuotaExceededError");
      (this as unknown as Record<string, string>)[key] = value;
    });
    expect(await storeAssets({ "a.png": large })).toBe(false);
    full.mockRestore();
    expect(assetsElsewhere()).toBe(true);
    expect(await loadStoredAssets()).toBeNull();
    saveCloudLink({ userId: "u", projectId: "p", syncedAt: "2026-12-20T10:00:00Z", dirty: false });
    distrustCloudLink();
    expect(Date.parse(loadCloudLink()?.syncedAt ?? "")).toBe(0);
  });
});

describe("cloud project without a connection", () => {
  const user = { id: "u", email: "a@b.de" } as User;
  const base: ProjectData = {
    title: "T",
    files: { "main.tex": "alt", "b.tex": "b" },
    active: "main.tex",
    messages: [],
  };
  const link = { userId: "u", projectId: "p", syncedAt: "2026-12-20T10:00:00Z", dirty: false };
  const remote: CloudProject = {
    ...base,
    files: { "main.tex": "alt", "b.tex": "neu von anderen" },
    id: "p",
    user_id: "u",
    updated_at: "2026-12-21T10:00:00Z",
  };
  const setup = (initialUser: User | null) => {
    let data = base;
    const hook = renderHook(
      (props: { user: User | null; data: ProjectData }) =>
        useCloud({ ...props, apply: (project) => void (data = project) }),
      { initialProps: { user: initialUser, data } },
    );
    return {
      hook,
      current: () => data,
      show: (next: User | null, project: ProjectData) => {
        data = project;
        hook.rerender({ user: next, data: project });
      },
    };
  };
  const edited = { ...base, files: { ...base.files, "main.tex": "offline geschrieben" } };

  it("notes edits made while signed out by a missing connection", () => {
    saveCloudLink(link);
    const { show } = setup(null);
    expect(loadCloudLink()?.dirty).toBe(false);
    show(null, edited);
    expect(loadCloudLink()).toMatchObject({ dirty: true, dirtyParts: ["main.tex"] });
  });

  it("merges offline edits with newer cloud changes once the connection is back", async () => {
    saveCloudLink(link);
    cloud.listProjects.mockRejectedValueOnce(new Error("offline")).mockResolvedValue([remote]);
    cloud.getProfile.mockResolvedValue({ display_name: "", avatar_url: null });
    cloud.loadProject.mockResolvedValue(remote);
    cloud.getProjectVersion.mockResolvedValue(remote.updated_at);
    const { hook, show, current } = setup(user);
    await waitFor(() => expect(cloud.listProjects).toHaveBeenCalledTimes(1));
    show(user, edited);
    await act(async () => void window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(hook.result.current.projectId).toBe("p"));
    expect(current().files).toEqual({
      "main.tex": "offline geschrieben",
      "b.tex": "neu von anderen",
    });
  });

  it("does not give up a project whose edits are not saved yet", async () => {
    saveCloudLink({ ...link, dirty: true, dirtyParts: ["main.tex"] });
    cloud.listProjects.mockRejectedValue(new Error("offline"));
    const { hook } = setup(user);
    await waitFor(() => expect(cloud.listProjects).toHaveBeenCalled());
    let free = true;
    await act(async () => void (free = await hook.result.current.detach()));
    expect(free).toBe(false);
    expect(loadCloudLink()?.projectId).toBe("p");
  });
});

describe("search in all files", () => {
  const files = {
    "main.tex": "Erste Zeile\n  Die Größe zählt.\nGRÖSSE und größe",
    "kapitel/a.tex": "nichts\n\\cite{a+b}",
    "bild.png": "data:image/png;base64,groesse",
  };

  it("returns file, line and the surrounding text, ignoring case", () => {
    const result = searchFiles(files, "größe");
    expect(result).toMatchObject({ total: 2, files: 1 });
    expect(result.hits[0]).toEqual({
      file: "main.tex",
      line: 2,
      index: 18,
      before: "Die ",
      match: "Größe",
      after: " zählt.",
    });
    expect(result.hits[1]?.line).toBe(3);
  });

  it("takes special characters literally and skips images", () => {
    expect(searchFiles(files, "a+b").hits[0]).toMatchObject({ file: "kapitel/a.tex", line: 2 });
    expect(searchFiles(files, "groesse").total).toBe(0);
    expect(searchFiles(files, "a").total).toBe(0);
  });

  it("replaces in all files, in one, or at one place", () => {
    const all = { "a.tex": "ab $1 ab", "b.tex": "ab", "bild.png": "data:image/png;base64,abab" };
    expect(replaceInFiles(all, "ab", "$&\\neu")).toEqual({
      files: { ...all, "a.tex": "$&\\neu $1 $&\\neu", "b.tex": "$&\\neu" },
      count: 3,
      changed: 2,
    });
    const replace = (scope: object) => replaceInFiles(all, "ab", "x", PLAIN_SEARCH, scope).files;
    expect(replace({ file: "b.tex" })).toEqual({ ...all, "b.tex": "x" });
    expect(replace({ file: "a.tex", index: 6 })).toEqual({ ...all, "a.tex": "ab $1 x" });
    // A place that has changed since the search is left alone.
    expect(replace({ file: "a.tex", index: 5 })).toEqual(all);
  });

  it("fills in the groups of an expression and knows words", () => {
    const regex = { ...PLAIN_SEARCH, regex: true };
    const text = { "a.tex": "\\textbf{A} und \\textbf{B}" };
    expect(
      replaceInFiles(text, "\\\\textbf\\{(.*?)\\}", "\\emph{$1}$$$9", regex).files["a.tex"],
    ).toBe("\\emph{A}$$9 und \\emph{B}$$9");
    expect(replaceInFiles(text, "(", "x", regex).count).toBe(0);
    const words = { matchCase: true, wholeWord: true, regex: false };
    expect(replaceInFiles({ "a.tex": "Art Arten art" }, "Art", "X", words).files["a.tex"]).toBe(
      "X Arten art",
    );
  });

  it("counts everything but limits the list", () => {
    const result = searchFiles({ "a.tex": "ab\n".repeat(500) }, "ab", 50);
    expect(result.total).toBe(500);
    expect(result.hits).toHaveLength(50);
    expect(result.hits[49]?.line).toBe(50);
  });
});

describe("error messages", () => {
  it("replaces the browser's English wording", () => {
    expect(readableError(new TypeError("Failed to fetch"), "x")).toBe(NO_CONNECTION);
    expect(readableError(new TypeError("Load failed"), "x")).toBe(NO_CONNECTION);
    expect(readableError(new TypeError("a is undefined"), "Suche fehlgeschlagen.")).toBe(
      "Suche fehlgeschlagen.",
    );
    expect(readableError(new Error("Eigene Meldung"), "x")).toBe("Eigene Meldung");
  });
});
