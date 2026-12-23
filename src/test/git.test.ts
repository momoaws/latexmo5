import { act, renderHook, waitFor } from "@testing-library/react";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGit } from "@/components/studio/useGit";
import { cleanFolder, openRemote, parseRepo, type GitHost, type GitTarget } from "@/services/git-remote";
import {
  LOCAL_PROJECT,
  blobSha,
  linkAfter,
  loadGitLink,
  loadGitToken,
  moveGitLink,
  planSync,
  resolvePlan,
  saveGitLink,
  saveGitToken,
  type Files,
} from "@/services/git-sync";
import { FakeGit } from "./fake-git";

if (!globalThis.crypto?.subtle) vi.stubGlobal("crypto", webcrypto);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const TEX = "\\documentclass{article}\n\\begin{document}\nEins\n\nZwei\n\nDrei\n\\end{document}\n";

let git: FakeGit;
beforeEach(() => {
  localStorage.clear();
  git = new FakeGit();
  vi.stubGlobal("fetch", vi.fn(git.fetch));
});
afterEach(() => vi.unstubAllGlobals());

const targetOf = (host: GitHost, folder = ""): GitTarget => ({
  host,
  server: host === "github" ? "https://github.com" : "https://gitlab.uni.example",
  repo: "mo/arbeit",
  branch: "main",
  folder,
});

/** The open project and its sync, as the window uses them. */
function setup(host: GitHost, files: Files, folder = "") {
  const target = targetOf(host, folder);
  saveGitToken(target.server, "geheim");
  const project = { files };
  const hook = renderHook(() =>
    useGit(
      {
        projectId: null,
        read: () => project.files,
        apply: (next) => {
          project.files = next;
          return true;
        },
        openProject: async (next, connect) => {
          project.files = next.files;
          connect();
          return true;
        },
      },
      true,
    ),
  );
  const git = () => hook.result.current;
  return {
    project,
    git,
    connect: () => act(() => git().connect(target)),
    open: () => act(() => git().openRepository(target, () => undefined)),
    sync: (push = true, message = "") => act(() => git().sync({ push, message }, () => undefined)),
    refresh: () => act(() => git().refresh()),
  };
}

describe("addresses", () => {
  it("reads what people paste", () => {
    const github = { host: "github", server: "https://github.com", repo: "mo/arbeit" };
    for (const text of ["mo/arbeit", "https://github.com/mo/arbeit", "https://github.com/mo/arbeit/tree/main/x", "git@github.com:mo/arbeit.git", "github.com/mo/arbeit"])
      expect(parseRepo(text, "github")).toEqual(github);
    expect(parseRepo("https://gitlab.uni.example/fb/gruppe/arbeit/-/tree/main", "github")).toEqual({
      host: "gitlab",
      server: "https://gitlab.uni.example",
      repo: "fb/gruppe/arbeit",
    });
    expect(parseRepo("fb/arbeit", "gitlab", "https://gitlab.uni.example/")?.server).toBe("https://gitlab.uni.example");
    for (const text of ["arbeit", "http://github.com/mo/arbeit", "", "https://"]) expect(parseRepo(text, "github")).toBeNull();
    expect(cleanFolder("/a/../b/")).toBe("a/b");
  });

  it("computes the same numbers as git", async () => {
    // git hash-object of a file that holds "hello\n"
    expect(await blobSha(new TextEncoder().encode("hello\n"))).toBe("ce013625030ba8dba906f756967f9e9ca394464a");
  });
});

describe.each(["github", "gitlab"] as const)("sync with %s", (host) => {
  it("opens a repository, sends an edit as a commit and leaves other files alone", async () => {
    git.push({ "main.tex": TEX, "kapitel/a.tex": "A\r\nB\r\n", "bild.png": PNG, "Makefile": "all:", "README.md": "x", ".github/w.yml": "y" });
    const app = setup(host, {});
    await app.open();
    expect(app.git().error).toBe("");
    expect(Object.keys(app.project.files).sort()).toEqual(["bild.png", "kapitel/a.tex", "main.tex"]);
    expect(app.project.files["kapitel/a.tex"]).toBe("A\nB\n");

    const link = loadGitLink(LOCAL_PROJECT);
    expect(link?.commit).toBe(git.head);
    app.project.files = { ...app.project.files, "main.tex": TEX.replace("Eins", "Eins neu"), "neu.tex": "Ä" };
    const again = setup(host, app.project.files);
    await waitFor(() => expect(again.git().plan).not.toBeNull());
    expect(again.git().plan?.outgoing).toEqual([
      { file: "main.tex", kind: "changed" },
      { file: "neu.tex", kind: "added" },
    ]);
    const before = git.head;
    await again.sync(true, "Einleitung");
    expect(again.git().error).toBe("");
    expect(git.commits.get(git.head ?? "")).toMatchObject({ parent: before, message: "Einleitung" });
    expect(git.files()).toMatchObject({ "neu.tex": "Ä", "Makefile": "all:", "README.md": "x", ".github/w.yml": "y", "kapitel/a.tex": "A\r\nB\r\n" });
    expect(git.files()["main.tex"]).toContain("Eins neu");
    expect(again.git().plan).toMatchObject({ incoming: [], outgoing: [], conflicts: [], skipped: ["Makefile"] });
  });

  it("merges edits of both sides in one file and keeps line breaks of the repository", async () => {
    git.push({ "main.tex": TEX.replace(/\n/g, "\r\n") });
    const app = setup(host, {});
    await app.open();
    const second = setup(host, { "main.tex": TEX.replace("Eins", "Eins von mir") });
    git.push({ "main.tex": TEX.replace("Drei", "Drei von dir").replace(/\n/g, "\r\n"), "neu.bib": "@book{a}" });
    await second.refresh();
    await second.sync();
    const merged = TEX.replace("Eins", "Eins von mir").replace("Drei", "Drei von dir");
    expect(second.project.files).toEqual({ "main.tex": merged, "neu.bib": "@book{a}" });
    expect(git.files()["main.tex"]).toBe(merged.replace(/\n/g, "\r\n"));
  });

  it("asks about a passage changed on both sides", async () => {
    git.push({ "main.tex": TEX });
    await setup(host, {}).open();
    const app = setup(host, { "main.tex": TEX.replace("Zwei", "Meins") });
    git.push({ "main.tex": TEX.replace("Zwei", "Deins").replace("Eins", "Anfang") });
    const head = git.head;
    await app.refresh();
    const item = app.git().plan?.conflicts[0];
    expect(item).toMatchObject({ file: "main.tex", mine: "Meins", theirs: "Deins" });
    await app.sync();
    expect(git.head).toBe(head); // nothing happens before the decision
    act(() => app.git().choose(item?.id ?? "", "both"));
    await app.sync();
    expect(app.project.files["main.tex"]).toBe(TEX.replace("Zwei", "Meins\nDeins").replace("Eins", "Anfang"));
    expect(git.files()["main.tex"]).toBe(app.project.files["main.tex"]);
  });

  it("shows the newer comparison when an older one ends later", async () => {
    git.push({ "main.tex": TEX });
    await setup(host, {}).open();
    let release = () => {};
    const slow = new Promise<void>((resolve) => (release = resolve));
    let held = false;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const answer = await git.fetch(input, init); // the state before the push below
      if (!held) {
        held = true;
        await slow;
      }
      return answer;
    });
    const app = setup(host, { "main.tex": TEX }); // compares on its own when it opens
    git.push({ "main.tex": TEX.replace("Zwei", "Neu") });
    await app.refresh();
    const incoming = [{ file: "main.tex", kind: "changed" }];
    expect(app.git().plan?.incoming).toEqual(incoming);
    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(app.git().plan?.incoming).toEqual(incoming);
  });

  it("passes deletions on, but asks when the other side changed the file", async () => {
    git.push({ "main.tex": TEX, "a.tex": "a", "b.tex": "b", "c.tex": "c" });
    await setup(host, {}).open();
    const app = setup(host, { "main.tex": TEX, "b.tex": "b" }); // a and c deleted here
    git.push({ "b.tex": null, "c.tex": "c neu" });
    await app.refresh();
    expect(app.git().plan).toMatchObject({
      incoming: [{ file: "b.tex", kind: "deleted" }],
      outgoing: [{ file: "a.tex", kind: "deleted" }],
      conflicts: [{ file: "c.tex", mine: null, theirs: "c neu" }],
    });
    act(() => app.git().choose(app.git().plan?.conflicts[0]?.id ?? "", "theirs"));
    await app.sync();
    expect(app.project.files).toEqual({ "main.tex": TEX, "c.tex": "c neu" });
    expect(Object.keys(git.files()).sort()).toEqual(["c.tex", "main.tex"]);
  });

  it("does not lose a commit that arrives at the same moment", async () => {
    git.push({ "main.tex": TEX, "a.tex": "a" });
    await setup(host, {}).open();
    const app = setup(host, { "main.tex": TEX.replace("Eins", "Neu"), "a.tex": "a" });
    await app.refresh();
    git.beforeMove = () => git.push({ "a.tex": "a von dir" });
    await app.sync();
    expect(app.git().error).toBe("");
    expect(git.files()).toEqual({ "main.tex": TEX.replace("Eins", "Neu"), "a.tex": "a von dir" });
    expect(app.project.files).toEqual(git.files());
  });

  it("fills an empty repository and works in a folder", async () => {
    const app = setup(host, { "main.tex": TEX, "a.tex": "a" }, "thesis");
    await app.connect();
    expect(git.head).toBeNull(); // connecting transfers nothing
    await app.sync();
    expect(app.git().error).toBe("");
    expect(git.files()).toEqual({ "thesis/main.tex": TEX, "thesis/a.tex": "a" });
    git.push({ "andere.tex": "x", "thesis/a.tex": "a2" });
    await app.sync();
    expect(app.project.files).toEqual({ "main.tex": TEX, "a.tex": "a2" });
    expect(git.files()["andere.tex"]).toBe("x");
  });

  it("only fetches when asked to", async () => {
    git.push({ "main.tex": TEX, "a.tex": "a" });
    await setup(host, {}).open();
    const app = setup(host, { "main.tex": TEX.replace("Eins", "Neu"), "a.tex": "a" });
    const head = git.push({ "a.tex": "a2" });
    await app.sync(false);
    expect(git.head).toBe(head);
    expect(app.project.files["a.tex"]).toBe("a2");
    expect(app.git().plan?.outgoing).toEqual([{ file: "main.tex", kind: "changed" }]);
  });

  it("explains a wrong key", async () => {
    git.push({ "main.tex": TEX });
    git.token = "anders";
    const app = setup(host, {});
    await app.open();
    expect(app.git().error).toMatch(/Zugangsschlüssel/);
  });
});

describe("connecting two finished projects", () => {
  it("treats equal files as equal and asks about the others", async () => {
    git.push({ "main.tex": TEX.replace(/\n/g, "\r\n"), "a.tex": "ihr" });
    const target = targetOf("github");
    const remote = openRemote(target, "geheim");
    const plan = await planSync(target, null, { "main.tex": TEX, "a.tex": "wir" }, await remote.state(), remote, new Map());
    expect(plan.outgoing).toEqual([]);
    expect(plan.conflicts.map((item) => item.file)).toEqual(["a.tex"]);
    expect(resolvePlan(plan, { [plan.conflicts[0]?.id ?? ""]: "theirs" })["a.tex"]).toBe("ihr");
    expect(() => resolvePlan(plan, {})).toThrow();
  });
});

describe("what the browser remembers", () => {
  it("moves the connection along when the project goes to the cloud and keeps tokens apart", async () => {
    git.push({ "main.tex": TEX });
    const target = targetOf("github");
    const remote = openRemote(target, "geheim");
    saveGitLink(LOCAL_PROJECT, linkAfter(target, await planSync(target, null, {}, await remote.state(), remote, new Map())));
    moveGitLink("p1");
    expect(loadGitLink(LOCAL_PROJECT)).toBeNull();
    expect(loadGitLink("p1")).toMatchObject({ repo: "mo/arbeit", commit: git.head });
    saveGitToken("https://github.com", "a");
    saveGitToken("https://gitlab.com", "b");
    expect(JSON.stringify(loadGitLink("p1"))).not.toContain("geheim");
    saveGitToken("https://github.com", "");
    expect([loadGitToken("https://github.com"), loadGitToken("https://gitlab.com")]).toEqual(["", "b"]);
  });
});
