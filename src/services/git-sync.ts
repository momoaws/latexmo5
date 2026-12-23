import { t } from "@/lib/i18n";
import { diff3Merge } from "node-diff3";
import { dataUrlBase64, imageMime, isImageDataUrl, isImageFile, MAX_IMAGE_BYTES } from "./assets";
import {
  fromBase64,
  inTurns,
  type GitChange,
  type GitRemote,
  type GitTarget,
  type RemoteFile,
  type RemoteState,
} from "./git-remote";
import { decodeSource, findMainFile, MAX_PROJECT_CHARS, NOISE, TEXT_FILE, toBase64 } from "./migrate";
import { usedFiles } from "./tex-refs";

/** How a text file is written in the repository; the editor itself only knows plain line breaks. */
type Form = { crlf?: true; bom?: true };
/** A file as it was at the last sync. */
export type BaseFile = Form & { sha: string };
/** The connection of one project to a branch, with the state both sides last agreed on. */
export type GitLink = GitTarget & { commit: string | null; files: Record<string, BaseFile>; syncedAt: string };

export type Files = Record<string, string>;
export type Choice = "mine" | "theirs" | "both";
export type Conflict = {
  id: string;
  file: string;
  /** "text": one passage; "file": the whole file, because it is an image or one side deleted it. */
  kind: "text" | "file";
  /** What stands on each side; null where the file is gone. */
  mine: string | null;
  theirs: string | null;
};
export type FileChange = { file: string; kind: "added" | "changed" | "deleted" };
/** Pieces of a merged text: settled lines, or the number of a conflict. */
type Piece = string[] | number;

export type Plan = {
  remote: RemoteState;
  /** The project's files this plan was made for. */
  local: Files;
  incoming: FileChange[];
  outgoing: FileChange[];
  conflicts: Conflict[];
  /** Files of the repository that stay there but do not fit into the project. */
  skipped: string[];
  settled: Files;
  open: Array<{ file: string; pieces: Piece[] } | { file: string; conflict: number }>;
  /** Files of the branch that belong to the project, by their name in the project. */
  held: Record<string, RemoteFile>;
  forms: Record<string, Form>;
};

const encoder = new TextEncoder();

/** The number git gives a file: equal numbers mean equal content, without downloading it. */
export async function blobSha(bytes: Uint8Array): Promise<string> {
  const head = encoder.encode(`blob ${bytes.length}\0`);
  const all = new Uint8Array(head.length + bytes.length);
  all.set(head);
  all.set(bytes, head.length);
  const digest = await crypto.subtle.digest("SHA-1", all);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function toBytes(name: string, content: string, form: Form = {}): Uint8Array {
  if (isImageFile(name) && isImageDataUrl(content)) return fromBase64(dataUrlBase64(content));
  const text = form.crlf ? content.replace(/\r?\n/g, "\r\n") : content;
  return encoder.encode(form.bom ? `\uFEFF${text}` : text);
}

function fromBytes(name: string, bytes: Uint8Array): { content: string; form: Form } {
  if (isImageFile(name)) return { content: `data:${imageMime(name)};base64,${toBase64(bytes)}`, form: {} };
  const text = decodeSource(bytes).replace(/^\uFEFF/, "");
  const form: Form = {};
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) form.bom = true;
  // Only a file that uses them throughout keeps its Windows line breaks.
  if (/\r\n/.test(text) && !/(^|[^\r])\n/.test(text)) form.crlf = true;
  return { content: text.replace(/\r\n?/g, "\n"), form };
}

const inFolder = (target: GitTarget, path: string) =>
  !target.folder ? path : path.startsWith(`${target.folder}/`) ? path.slice(target.folder.length + 1) : null;
const withFolder = (target: GitTarget, name: string) => (target.folder ? `${target.folder}/${name}` : name);

/** Loaded files, so planning again after an edit does not download anything twice. */
export type BlobCache = Map<string, Uint8Array>;

async function load(remote: GitRemote, shas: string[], cache: BlobCache): Promise<void> {
  const missing = [...new Set(shas)].filter((sha) => !cache.has(sha));
  await inTurns(missing, async (sha) => void cache.set(sha, await remote.read(sha)));
}

/**
 * Compares three states: the project, the branch and what both agreed on last time. A side that did
 * not change a file takes the other side's version; texts changed on both sides are merged by
 * lines, and only passages changed on both sides are left for the person to decide.
 */
export async function planSync(
  target: GitTarget,
  link: GitLink | null,
  local: Files,
  state: RemoteState,
  remote: GitRemote,
  cache: BlobCache,
): Promise<Plan> {
  const base = link?.files ?? {};
  const held: Record<string, RemoteFile> = {};
  const skipped: string[] = [];
  for (const [path, file] of Object.entries(state.files)) {
    const name = inFolder(target, path);
    if (name === null) continue;
    const ours = local[name] !== undefined || base[name] !== undefined;
    if (ours) held[name] = file;
    else if (NOISE.test(name) || name.split("/").some((part) => part.startsWith("."))) continue;
    else if (!isImageFile(name) && !TEXT_FILE.test(name)) skipped.push(name);
    else if ((file.size ?? 0) > MAX_IMAGE_BYTES) skipped.push(name);
    else held[name] = file;
  }

  const forms: Record<string, Form> = {};
  // A file both sides have without a common past: its form shows only in the file itself.
  const unknown = Object.keys(held).filter((name) => local[name] !== undefined && !base[name]);
  await load(remote, unknown.map((name) => held[name]?.sha ?? ""), cache);
  const bytesOf = (sha: string) => cache.get(sha) ?? new Uint8Array();
  for (const name of Object.keys(local)) {
    const known = base[name];
    const there = held[name];
    if (known) forms[name] = { ...(known.crlf ? { crlf: true } : {}), ...(known.bom ? { bom: true } : {}) };
    else if (there) forms[name] = fromBytes(name, bytesOf(there.sha)).form;
  }
  const shas: Record<string, string> = {};
  await inTurns(Object.keys(local), async (name) => {
    shas[name] = await blobSha(toBytes(name, local[name] ?? "", forms[name]));
  });

  const names = [...new Set([...Object.keys(local), ...Object.keys(base), ...Object.keys(held)])].sort((a, b) =>
    a.localeCompare(b),
  );
  const take: string[] = [];
  const both: string[] = [];
  for (const name of names) {
    const mine = shas[name];
    const before = base[name]?.sha;
    const theirs = held[name]?.sha;
    if (mine === theirs || theirs === before) continue;
    if (mine === before) take.push(name);
    else both.push(name);
  }
  await load(
    remote,
    [...take, ...both].flatMap((name) => {
      const sha = held[name]?.sha;
      const old = both.includes(name) && !isImageFile(name) && sha ? base[name]?.sha : undefined;
      return [sha, old].filter((item): item is string => item !== undefined);
    }),
    cache,
  );

  const settled: Files = { ...local };
  const incoming: FileChange[] = [];
  const conflicts: Conflict[] = [];
  const open: Plan["open"] = [];
  for (const name of take) {
    const there = held[name];
    if (!there) {
      delete settled[name];
      incoming.push({ file: name, kind: "deleted" });
      continue;
    }
    const bytes = bytesOf(there.sha);
    if (local[name] === undefined && isImageFile(name) && bytes.length > MAX_IMAGE_BYTES) {
      skipped.push(name);
      delete held[name];
      continue;
    }
    const { content, form } = fromBytes(name, bytes);
    settled[name] = content;
    forms[name] = form;
    incoming.push({ file: name, kind: local[name] === undefined ? "added" : "changed" });
  }
  const conflict = (item: Omit<Conflict, "id">) => {
    // Named after its content: a decision stays with its passage when the plan is made again.
    const id = JSON.stringify([item.file, item.mine, item.theirs]);
    const same = conflicts.filter((other) => other.id.startsWith(id)).length;
    return conflicts.push({ ...item, id: `${id}${same}` }) - 1;
  };
  for (const name of both) {
    const mine = local[name];
    const there = held[name];
    const theirs = there ? fromBytes(name, bytesOf(there.sha)) : null;
    if (theirs) forms[name] = theirs.form;
    if (mine === theirs?.content) continue;
    if (mine === undefined || !theirs || isImageFile(name)) {
      open.push({
        file: name,
        conflict: conflict({ file: name, kind: "file", mine: mine ?? null, theirs: theirs?.content ?? null }),
      });
      continue;
    }
    const old = base[name] ? fromBytes(name, bytesOf(base[name].sha)).content : "";
    const pieces: Piece[] = diff3Merge(mine.split("\n"), old.split("\n"), theirs.content.split("\n"), {
      excludeFalseConflicts: true,
    }).map((part) =>
      part.conflict
        ? conflict({
            file: name,
            kind: "text",
            mine: part.conflict.a.join("\n"),
            theirs: part.conflict.b.join("\n"),
          })
        : (part.ok ?? []),
    );
    if (pieces.every((piece) => typeof piece !== "number")) {
      settled[name] = pieces.flat().join("\n");
      incoming.push({ file: name, kind: "changed" });
    } else open.push({ file: name, pieces });
  }

  // On the first contact the PDF made from the document is a result, not a figure.
  const main = findMainFile(settled);
  const result = main.replace(/\.[^./]+$/, ".pdf");
  if (settled[result] !== undefined && local[result] === undefined) {
    const { used, uncertain } = usedFiles(settled, main);
    if (!used.has(result) && !uncertain) {
      delete settled[result];
      delete held[result];
      skipped.push(result);
      incoming.splice(incoming.findIndex((item) => item.file === result), 1);
    }
  }
  if (incoming.length && Object.values(settled).reduce((sum, text) => sum + text.length, 0) > MAX_PROJECT_CHARS)
    throw new Error(t("Das Projekt im Repository ist zu groß (max. 10 MB)."));

  const undecided = new Set(open.map((item) => item.file));
  const outgoing: FileChange[] = [];
  for (const name of names) {
    if (undecided.has(name)) continue;
    const mine = settled[name];
    if (mine === local[name] && shas[name] === held[name]?.sha) continue;
    if (mine === undefined) {
      if (held[name]) outgoing.push({ file: name, kind: "deleted" });
    } else if (!held[name]) outgoing.push({ file: name, kind: "added" });
    else if ((await blobSha(toBytes(name, mine, forms[name]))) !== held[name]?.sha)
      outgoing.push({ file: name, kind: "changed" });
  }
  return { remote: state, local, incoming, outgoing, conflicts, skipped: skipped.sort(), settled, open, held, forms };
}

/** The project after the sync, with the person's decisions put in. */
export function resolvePlan(plan: Plan, choices: Record<string, Choice>): Files {
  const files = { ...plan.settled };
  const chosen = (index: number) => {
    const item = plan.conflicts[index];
    const choice = item && choices[item.id];
    if (!item || !choice) throw new Error(t("Es sind noch nicht alle Stellen entschieden."));
    return { item, choice };
  };
  for (const entry of plan.open) {
    if ("conflict" in entry) {
      const { item, choice } = chosen(entry.conflict);
      const content = choice === "theirs" ? item.theirs : item.mine;
      if (content === null) delete files[entry.file];
      else files[entry.file] = content;
      continue;
    }
    files[entry.file] = entry.pieces
      .flatMap((piece) => {
        if (typeof piece !== "number") return piece;
        const { item, choice } = chosen(piece);
        const lines = (text: string | null) => (text ? text.split("\n") : []);
        const mine = choice === "theirs" ? [] : lines(item.mine);
        const theirs = choice === "mine" ? [] : lines(item.theirs);
        return [...mine, ...theirs];
      })
      .join("\n");
  }
  return files;
}

/** What still has to go into the repository so that it holds exactly `files`. */
export async function changesFor(target: GitTarget, plan: Plan, files: Files): Promise<GitChange[]> {
  const changes: GitChange[] = [];
  for (const [name, content] of Object.entries(files)) {
    const bytes = toBytes(name, content, plan.forms[name]);
    const there = plan.held[name];
    if (there && there.sha === (await blobSha(bytes))) continue;
    changes.push({
      path: withFolder(target, name),
      content: toBase64(bytes),
      exists: there !== undefined,
      ...(there ? { mode: there.mode } : {}),
    });
  }
  for (const [name, there] of Object.entries(plan.held))
    if (files[name] === undefined)
      changes.push({ path: withFolder(target, name), content: null, exists: true, mode: there.mode });
  return changes;
}

/** The new common state: what the branch holds of the project after `commit`. */
export function linkAfter(target: GitTarget, plan: Plan): GitLink {
  const { host, server, repo, branch, folder } = target;
  return {
    host,
    server,
    repo,
    branch,
    folder,
    commit: plan.remote.commit,
    files: Object.fromEntries(
      Object.entries(plan.held).map(([name, file]) => [name, { sha: file.sha, ...plan.forms[name] }]),
    ),
    syncedAt: new Date().toISOString(),
  };
}

export async function linkAfterCommit(link: GitLink, plan: Plan, files: Files, commit: string): Promise<GitLink> {
  const next: Record<string, BaseFile> = {};
  for (const [name, content] of Object.entries(files)) {
    const form = plan.forms[name] ?? {};
    next[name] = { sha: await blobSha(toBytes(name, content, form)), ...form };
  }
  return { ...link, commit, files: next, syncedAt: new Date().toISOString() };
}

// What this browser remembers ------------------------------------------------------------------

const LINKS_KEY = "latex-studio-git-links";
const TOKENS_KEY = "latex-studio-git-tokens";
/** The project that is not in the cloud; there is only one at a time. */
export const LOCAL_PROJECT = "local";

function readRecord(key: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function writeRecord(key: string, record: Record<string, unknown>): void {
  try {
    if (Object.keys(record).length) localStorage.setItem(key, JSON.stringify(record));
    else localStorage.removeItem(key);
  } catch {
    /* Without storage the connection holds for this visit only. */
  }
}

export function loadGitLink(project: string): GitLink | null {
  const link = readRecord(LINKS_KEY)[project] as Partial<GitLink> | undefined;
  return link && typeof link.repo === "string" && typeof link.server === "string" && typeof link.branch === "string" &&
    (link.host === "github" || link.host === "gitlab") && typeof link.files === "object" && link.files !== null
    ? { ...link, folder: link.folder ?? "", commit: link.commit ?? null, syncedAt: link.syncedAt ?? "" } as GitLink
    : null;
}

export function saveGitLink(project: string, link: GitLink | null): void {
  const { [project]: _previous, ...links } = readRecord(LINKS_KEY);
  writeRecord(LINKS_KEY, link ? { ...links, [project]: link } : links);
}

/** The local project was saved to the cloud: its connection goes along. */
export function moveGitLink(to: string): void {
  const link = loadGitLink(LOCAL_PROJECT);
  if (!link) return;
  saveGitLink(LOCAL_PROJECT, null);
  if (!loadGitLink(to)) saveGitLink(to, link);
}

export function loadGitToken(server: string): string {
  const token = readRecord(TOKENS_KEY)[server];
  return typeof token === "string" ? token : "";
}

/** Tokens stay in this browser and only ever go to the server they belong to. */
export function saveGitToken(server: string, token: string): void {
  const { [server]: _previous, ...tokens } = readRecord(TOKENS_KEY);
  writeRecord(TOKENS_KEY, token ? { ...tokens, [server]: token } : tokens);
}
