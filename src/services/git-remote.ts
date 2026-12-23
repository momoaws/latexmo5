import { t } from "@/lib/i18n";
/**
 * Reads and writes a repository on GitHub or GitLab straight from the browser, with the visitor's
 * own access token. Nothing goes through a server of this app.
 */
export type GitHost = "github" | "gitlab";
export type GitTarget = {
  host: GitHost;
  /** Address of the GitLab server without a trailing slash; always https://github.com for GitHub. */
  server: string;
  /** "owner/name", on GitLab with every group. */
  repo: string;
  branch: string;
  /** Folder of the project inside the repository, "" for all of it. */
  folder: string;
};
export type RemoteFile = { sha: string; mode: string; size?: number };
/** The state of a branch; `commit` is null while the repository is still empty. */
export type RemoteState = { commit: string | null; files: Record<string, RemoteFile> };
/** `content` is base64, or null to delete the file. */
export type GitChange = { path: string; content: string | null; exists: boolean; mode?: string };
export type Branches = { names: string[]; main: string; canWrite: boolean; isPublic: boolean };

export type GitRemote = {
  branches: () => Promise<Branches>;
  state: () => Promise<RemoteState>;
  read: (sha: string) => Promise<Uint8Array>;
  /** Adds one commit on top of `parent`. Throws GitMoved when someone else was faster. */
  commit: (parent: string | null, message: string, changes: GitChange[]) => Promise<string>;
};

export class GitError extends Error {}
export class GitMoved extends GitError {
  constructor() {
    super(t("Im Repository ist gerade eine neuere Fassung angekommen. Bitte noch einmal abgleichen."));
  }
}

const GITHUB = "https://github.com";
export const GITLAB = "https://gitlab.com";
/** Where a visitor creates a token; the form opens filled in. */
export const GITHUB_TOKEN_URL =
  "https://github.com/settings/personal-access-tokens/new?name=LaTeX+AI+Studio&description=Projekt+abgleichen&contents=write";
/** The narrow tokens above do not reach repositories of other people's accounts. */
export const GITHUB_CLASSIC_TOKEN_URL = "https://github.com/settings/tokens/new?scopes=repo&description=LaTeX+AI+Studio";
export const gitlabTokenUrl = (server: string) =>
  `${server}/-/user_settings/personal_access_tokens?name=LaTeX+AI+Studio&scopes=api`;

/** Reads what people paste: an address from the browser, a clone address or just owner/name. */
export function parseRepo(input: string, host: GitHost, server = GITLAB): { host: GitHost; server: string; repo: string } | null {
  let text = input.trim().replace(/^git@([^:/]+):/, "https://$1/");
  if (/^(github\.com|gitlab\.[^/]+)\//i.test(text)) text = `https://${text}`;
  let from = host === "github" ? GITHUB : server.trim().replace(/\/+$/, "");
  let kind = host;
  if (/^https?:\/\//i.test(text)) {
    let url: URL;
    try {
      url = new URL(text);
    } catch {
      return null;
    }
    // A token must never travel unencrypted.
    if (url.protocol !== "https:") return null;
    kind = /^(www\.)?github\.com$/i.test(url.hostname) ? "github" : "gitlab";
    from = kind === "github" ? GITHUB : url.origin;
    text = url.pathname;
  }
  let parts = text
    .replace(/\/-\/.*$/, "")
    .split("/")
    .filter(Boolean)
    .map((part) => decodeURIComponent(part));
  if (kind === "github") parts = parts.slice(0, 2);
  const repo = parts.join("/").replace(/\.git$/, "");
  if (parts.length < 2 || !/^[\w.-]+(\/[\w.-]+)+$/.test(repo) || !/^https:\/\/[^/\s]+/.test(from)) return null;
  return { host: kind, server: from, repo };
}

export function cleanFolder(folder: string): string {
  return folder
    .trim()
    .split("/")
    .filter((part) => part && part !== "." && part !== "..")
    .join("/");
}

export const repoUrl = (target: Pick<GitTarget, "server" | "repo">) => `${target.server}/${target.repo}`;
export const commitUrl = (target: GitTarget, sha: string) =>
  `${repoUrl(target)}/${target.host === "github" ? "" : "-/"}commit/${sha}`;

type Call = { method?: string; body?: unknown };

/** One request; answers with the response, or throws with an explanation in plain words. */
async function request(address: string, headers: Record<string, string>, host: string, call: Call = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(address, {
      method: call.method ?? "GET",
      // The browser may otherwise answer with a branch state that is a minute old.
      cache: "no-store",
      headers: { ...headers, ...(call.body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(call.body === undefined ? {} : { body: JSON.stringify(call.body) }),
    });
  } catch {
    throw new GitError(t("{0} ist gerade nicht erreichbar. Prüfe die Adresse und deine Verbindung.", host));
  }
  if (response.ok) return response;
  const detail = await response.text().catch(() => "");
  if (response.status === 429 || (response.status === 403 && /rate limit/i.test(detail)))
    throw new GitError(t("{0} nimmt gerade keine weiteren Anfragen an. Bitte in einigen Minuten erneut versuchen.", host));
  if (response.status === 401)
    throw new GitError(t("{0} erkennt den Zugangsschlüssel nicht an. Er ist falsch oder abgelaufen.", host));
  if (response.status === 403)
    throw new GitError(
      /protected/i.test(detail)
        ? t("Dieser Branch ist geschützt. Wähle einen anderen Branch.")
        : t("Der Zugangsschlüssel darf das nicht. Er braucht Schreibrechte für dieses Repository."),
    );
  throw new GitHttpError(response.status, detail, host);
}

class GitHttpError extends GitError {
  constructor(
    readonly status: number,
    readonly detail: string,
    host: string,
  ) {
    super(
      status === 404
        ? t("Repository oder Branch nicht gefunden. Prüfe die Adresse und ob der Zugangsschlüssel dafür gilt.")
        : t("{0} hat die Anfrage abgelehnt ({1}).", host, status),
    );
  }
}

const isStatus = (error: unknown, ...codes: number[]): error is GitHttpError =>
  error instanceof GitHttpError && codes.includes(error.status);

export function fromBase64(text: string): Uint8Array {
  const binary = atob(text.replace(/\s/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Submodules and links are left alone: only ordinary files belong to a project. */
const ordinary = (mode: string) => mode.startsWith("100");

/** Runs tasks a few at a time, so a project with many images does not flood the server. */
export async function inTurns<T, R>(items: T[], task: (item: T) => Promise<R>, width = 6): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(width, items.length) }, async () => {
      while (next < items.length) {
        const at = next++;
        results[at] = await task(items[at] as T);
      }
    }),
  );
  return results;
}

function github(target: GitTarget, token: string): GitRemote {
  const base = `https://api.github.com/repos/${target.repo.split("/").map(encodeURIComponent).join("/")}`;
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const json = async <T>(path: string, call?: Call) =>
    (await request(`${base}${path}`, headers, "GitHub", call)).json() as Promise<T>;
  const branchPath = target.branch.split("/").map(encodeURIComponent).join("/");
  const treeOf = async (commit: string) => (await json<{ tree: { sha: string } }>(`/git/commits/${commit}`)).tree.sha;

  return {
    async branches() {
      const info = await json<{ default_branch: string; private?: boolean; permissions?: { push?: boolean } }>("");
      const names: string[] = [];
      for (let page = 1; page <= 5; page++) {
        const list = await json<Array<{ name: string }>>(`/branches?per_page=100&page=${page}`);
        names.push(...list.map((item) => item.name));
        if (list.length < 100) break;
      }
      return {
        names,
        main: info.default_branch || "main",
        canWrite: info.permissions?.push !== false,
        isPublic: info.private === false,
      };
    },
    async state() {
      let commit: string;
      try {
        commit = (await json<{ object: { sha: string } }>(`/git/ref/heads/${branchPath}`)).object.sha;
      } catch (error) {
        if (isStatus(error, 409)) return { commit: null, files: {} }; // GitHub's answer for an empty repository
        throw error;
      }
      const tree = await json<{
        truncated: boolean;
        tree: Array<{ path: string; mode: string; type: string; sha: string; size?: number }>;
      }>(`/git/trees/${await treeOf(commit)}?recursive=1`);
      if (tree.truncated) throw new GitError(t("Dieses Repository hat zu viele Dateien."));
      const files: Record<string, RemoteFile> = {};
      for (const item of tree.tree)
        if (item.type === "blob" && ordinary(item.mode))
          files[item.path] = { sha: item.sha, mode: item.mode, ...(item.size === undefined ? {} : { size: item.size }) };
      return { commit, files };
    },
    read: async (sha) => fromBase64((await json<{ content: string }>(`/git/blobs/${sha}`)).content),
    async commit(parent, message, changes) {
      if (parent === null) {
        // An empty repository takes its first file only this way; the rest follows as one commit.
        const [first, ...rest] = changes.filter((change) => change.content !== null);
        if (!first) throw new GitError(t("Es gibt nichts zu übertragen."));
        const made = await json<{ commit: { sha: string } }>(
          `/contents/${first.path.split("/").map(encodeURIComponent).join("/")}`,
          { method: "PUT", body: { message, content: first.content, branch: target.branch } },
        );
        return rest.length ? this.commit(made.commit.sha, message, rest) : made.commit.sha;
      }
      const tree = await inTurns(changes, async (change) => ({
        path: change.path,
        mode: change.mode ?? "100644",
        type: "blob",
        sha:
          change.content === null
            ? null
            : (
                await json<{ sha: string }>("/git/blobs", {
                  method: "POST",
                  body: { content: change.content, encoding: "base64" },
                })
              ).sha,
      }));
      const made = await json<{ sha: string }>("/git/trees", {
        method: "POST",
        body: { base_tree: await treeOf(parent), tree },
      });
      const commit = await json<{ sha: string }>("/git/commits", {
        method: "POST",
        body: { message, tree: made.sha, parents: [parent] },
      });
      try {
        // Without `force` GitHub only moves the branch when nobody else has moved it since.
        await json(`/git/refs/heads/${branchPath}`, { method: "PATCH", body: { sha: commit.sha, force: false } });
      } catch (error) {
        if (isStatus(error, 409, 422)) {
          if (/protected|rule/i.test(error.detail))
            throw new GitError(t("Dieser Branch ist geschützt. Wähle einen anderen Branch."));
          throw new GitMoved();
        }
        throw error;
      }
      return commit.sha;
    },
  };
}

function gitlab(target: GitTarget, token: string): GitRemote {
  const base = `${target.server}/api/v4/projects/${encodeURIComponent(target.repo)}`;
  const name = new URL(target.server).hostname === "gitlab.com" ? "GitLab" : new URL(target.server).hostname;
  const headers = { "PRIVATE-TOKEN": token };
  const call = (path: string, options?: Call) => request(`${base}${path}`, headers, name, options);
  const json = async <T>(path: string, options?: Call) => (await call(path, options)).json() as Promise<T>;
  const branch = encodeURIComponent(target.branch);

  const head = async (): Promise<string | null> => {
    try {
      return (await json<{ commit: { id: string } }>(`/repository/branches/${branch}`)).commit.id;
    } catch (error) {
      if (!isStatus(error, 404)) throw error;
      if ((await json<{ empty_repo?: boolean }>("")).empty_repo) return null;
      throw error;
    }
  };

  return {
    async branches() {
      const info = await json<{
        default_branch: string | null;
        visibility?: string;
        permissions?: { project_access: { access_level: number } | null; group_access: { access_level: number } | null };
      }>("");
      const names: string[] = [];
      for (let page = 1; page <= 5; page++) {
        const list = await json<Array<{ name: string }>>(`/repository/branches?per_page=100&page=${page}`);
        names.push(...list.map((item) => item.name));
        if (list.length < 100) break;
      }
      const levels = [info.permissions?.project_access?.access_level, info.permissions?.group_access?.access_level].filter(
        (level): level is number => typeof level === "number",
      );
      // From "Developer" (30) on a member may write.
      return {
        names,
        main: info.default_branch || "main",
        canWrite: !levels.length || Math.max(...levels) >= 30,
        isPublic: info.visibility === "public",
      };
    },
    async state() {
      const commit = await head();
      if (commit === null) return { commit, files: {} };
      const files: Record<string, RemoteFile> = {};
      for (let page = "1"; page; ) {
        const response = await call(`/repository/tree?ref=${commit}&recursive=true&per_page=100&page=${page}`);
        const list = (await response.json()) as Array<{ id: string; path: string; type: string; mode: string }>;
        for (const item of list)
          if (item.type === "blob" && ordinary(item.mode)) files[item.path] = { sha: item.id, mode: item.mode };
        page = response.headers.get("x-next-page") ?? "";
        if (Number(page) > 100) throw new GitError(t("Dieses Repository hat zu viele Dateien."));
      }
      return { commit, files };
    },
    read: async (sha) => new Uint8Array(await (await call(`/repository/blobs/${sha}/raw`)).arrayBuffer()),
    async commit(parent, message, changes) {
      if ((await head()) !== parent) throw new GitMoved();
      try {
        const made = await json<{ id: string; parent_ids?: string[] }>("/repository/commits", {
          method: "POST",
          body: {
            branch: target.branch,
            commit_message: message,
            actions: changes.map((change) =>
              change.content === null
                ? { action: "delete", file_path: change.path }
                : {
                    action: change.exists ? "update" : "create",
                    file_path: change.path,
                    content: change.content,
                    encoding: "base64",
                  },
            ),
          },
        });
        // GitLab offers no check against the parent. If a commit slipped in between, the next
        // comparison starts from the older state and fetches it.
        if (parent !== null && made.parent_ids && made.parent_ids[0] !== parent) throw new GitMoved();
        return made.id;
      } catch (error) {
        if (isStatus(error, 400) && /already exists|doesn't exist|does not exist|changed/i.test(error.detail))
          throw new GitMoved();
        if (isStatus(error, 400) && /not allowed to push|protected/i.test(error.detail))
          throw new GitError(t("Dieser Branch ist geschützt. Wähle einen anderen Branch."));
        throw error;
      }
    },
  };
}

export function openRemote(target: GitTarget, token: string): GitRemote {
  return target.host === "github" ? github(target, token) : gitlab(target, token);
}
