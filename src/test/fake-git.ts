import { createHash } from "node:crypto";

/** A small stand-in for the parts of GitHub's and GitLab's interfaces that the app uses. */
type Tree = Record<string, { sha: string; mode: string }>;
type Commit = { tree: Tree; parent: string | null; message: string };

const hash = (kind: string, data: Buffer) =>
  createHash("sha1").update(`${kind} ${data.length}\0`).update(data).digest("hex");

export class FakeGit {
  blobs = new Map<string, Buffer>();
  commits = new Map<string, Commit>();
  trees = new Map<string, Tree>();
  head: string | null = null;
  calls: string[] = [];
  token = "geheim";
  /** Runs once right before the branch moves, to play a second person. */
  beforeMove: (() => void) | null = null;

  blob(data: Buffer | string): string {
    const bytes = Buffer.from(data);
    const sha = hash("blob", bytes);
    this.blobs.set(sha, bytes);
    return sha;
  }
  tree(tree: Tree): string {
    const sha = hash("tree", Buffer.from(JSON.stringify(Object.entries(tree).sort())));
    this.trees.set(sha, tree);
    return sha;
  }
  /** A commit made outside the app; null deletes a file. */
  push(files: Record<string, string | Buffer | null>, message = "von außen"): string {
    const tree: Tree = { ...(this.head ? this.commits.get(this.head)?.tree : {}) };
    for (const [path, content] of Object.entries(files))
      if (content === null) delete tree[path];
      else tree[path] = { sha: this.blob(content), mode: tree[path]?.mode ?? "100644" };
    return this.add(tree, this.head, message);
  }
  add(tree: Tree, parent: string | null, message: string, move = true): string {
    const sha = hash("commit", Buffer.from(JSON.stringify([tree, parent, message, this.commits.size])));
    this.commits.set(sha, { tree, parent, message });
    if (move) this.head = sha;
    return sha;
  }
  /** The files on the branch as text. */
  files(): Record<string, string> {
    const tree = (this.head && this.commits.get(this.head)?.tree) || {};
    return Object.fromEntries(Object.entries(tree).map(([path, item]) => [path, String(this.blobs.get(item.sha))]));
  }

  fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, never>) : ({} as Record<string, never>);
    this.calls.push(`${method} ${url.hostname}${url.pathname}`);
    const headers = new Headers(init?.headers);
    const answer = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
      new Response(JSON.stringify(data), { status, headers: extra });
    if ((headers.get("authorization") ?? `Bearer ${headers.get("private-token")}`) !== `Bearer ${this.token}`)
      return answer({ message: "Bad credentials" }, 401);
    return url.hostname === "api.github.com"
      ? this.github(url.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, ""), method, body, answer)
      : this.gitlab(url, method, body, answer);
  };

  private github(
    path: string,
    method: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    body: any,
    answer: (data: unknown, status?: number) => Response,
  ): Response {
    const last = path.split("/").pop() ?? "";
    if (path === "") return answer({ default_branch: "main", private: true, permissions: { push: true } });
    if (path === "/branches") return answer(this.head ? [{ name: "main" }] : []);
    if (path.startsWith("/contents/")) {
      if (this.head) return answer({ message: "sha wasn't supplied" }, 422);
      const name = decodeURIComponent(path.slice(10));
      const sha = this.add({ [name]: { sha: this.blob(Buffer.from(body.content, "base64")), mode: "100644" } }, null, body.message);
      return answer({ commit: { sha } }, 201);
    }
    if (!this.head) return answer({ message: "Git Repository is empty." }, 409);
    if (path.startsWith("/git/ref/heads/"))
      return last === "main" ? answer({ object: { sha: this.head } }) : answer({ message: "Not Found" }, 404);
    if (path.startsWith("/git/commits/"))
      return answer({ tree: { sha: this.tree(this.commits.get(last)?.tree ?? {}) } });
    if (path.startsWith("/git/trees/"))
      return answer({
        truncated: false,
        tree: Object.entries(this.trees.get(last) ?? {}).map(([name, item]) => ({
          path: name,
          mode: item.mode,
          sha: item.sha,
          type: item.mode === "160000" ? "commit" : "blob",
          size: this.blobs.get(item.sha)?.length ?? 0,
        })),
      });
    if (path.startsWith("/git/blobs/")) return answer({ content: this.blobs.get(last)?.toString("base64").replace(/(.{60})/g, "$1\n") });
    if (method === "POST" && path === "/git/blobs") return answer({ sha: this.blob(Buffer.from(body.content, body.encoding)) }, 201);
    if (method === "POST" && path === "/git/trees") {
      const tree: Tree = { ...this.trees.get(body.base_tree) };
      for (const item of body.tree) {
        if (item.sha === null) {
          if (!tree[item.path]) return answer({ message: "GitRPC::BadObjectState" }, 422);
          delete tree[item.path];
        } else tree[item.path] = { sha: item.sha, mode: item.mode };
      }
      return answer({ sha: this.tree(tree) }, 201);
    }
    if (method === "POST" && path === "/git/commits")
      return answer({ sha: this.add(this.trees.get(body.tree) ?? {}, body.parents[0], body.message, false) }, 201);
    if (method === "PATCH") {
      this.beforeMove?.();
      this.beforeMove = null;
      if (this.commits.get(body.sha)?.parent !== this.head) return answer({ message: "Update is not a fast forward" }, 422);
      this.head = body.sha;
      return answer({ object: { sha: body.sha } });
    }
    return answer({ message: "Not Found" }, 404);
  }

  private gitlab(
    url: URL,
    method: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    body: any,
    answer: (data: unknown, status?: number, headers?: Record<string, string>) => Response,
  ): Response {
    const path = url.pathname.replace(/^\/api\/v4\/projects\/[^/]+/, "");
    if (path === "") return answer({ default_branch: this.head ? "main" : null, visibility: "private", empty_repo: !this.head });
    if (path === "/repository/branches") return answer(this.head ? [{ name: "main" }] : []);
    if (path.startsWith("/repository/branches/"))
      return this.head && path.endsWith("/main") ? answer({ commit: { id: this.head } }) : answer({ message: "404" }, 404);
    if (path === "/repository/tree") {
      const all = Object.entries(this.commits.get(url.searchParams.get("ref") ?? "")?.tree ?? {});
      const page = Number(url.searchParams.get("page"));
      // Two entries a page, so paging is really used.
      return answer(
        all.slice((page - 1) * 2, page * 2).map(([name, item]) => ({ id: item.sha, path: name, type: "blob", mode: item.mode })),
        200,
        { "x-next-page": all.length > page * 2 ? String(page + 1) : "" },
      );
    }
    const raw = /^\/repository\/blobs\/(\w+)\/raw$/.exec(path)?.[1];
    if (raw) return new Response(new Uint8Array(this.blobs.get(raw) ?? []));
    if (method === "POST" && path === "/repository/commits") {
      this.beforeMove?.();
      this.beforeMove = null;
      const tree: Tree = { ...(this.head ? this.commits.get(this.head)?.tree : {}) };
      for (const action of body.actions) {
        const there = tree[action.file_path];
        if (action.action === "create" ? there : !there) return answer({ message: "A file with this name doesn't exist" }, 400);
        if (action.action === "delete") delete tree[action.file_path];
        else tree[action.file_path] = { sha: this.blob(Buffer.from(action.content, action.encoding)), mode: there?.mode ?? "100644" };
      }
      const parent = this.head;
      const id = this.add(tree, parent, body.commit_message);
      return answer({ id, parent_ids: parent ? [parent] : [] }, 201);
    }
    return answer({ message: "404" }, 404);
  }
}
