import type { ProjectData } from "./cloud";

/**
 * The projects kept in this browser without an account. The open one lives in localStorage (see
 * workspace-storage); every other one waits here, in IndexedDB, which has room for images.
 * Titles and dates have a store of their own, so listing projects never reads their images.
 */
const DATABASE = "latex-studio-projects";
const LIST = "list";
const CONTENT = "content";

export type LocalProjectMeta = { id: string; title: string; updated_at: string };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(LIST, { keyPath: "id" });
      request.result.createObjectStore(CONTENT);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("blocked"));
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (list: IDBObjectStore, content: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction([LIST, CONTENT], mode);
      const request = action(transaction.objectStore(LIST), transaction.objectStore(CONTENT));
      // Only a completed transaction is really on disk.
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

/** Newest first. */
export async function listLocalProjects(): Promise<LocalProjectMeta[]> {
  const list = await run<LocalProjectMeta[]>("readonly", (metas) => metas.getAll());
  return list.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export async function readLocalProject(id: string): Promise<ProjectData | null> {
  return (await run<ProjectData | undefined>("readonly", (_, content) => content.get(id))) ?? null;
}

export async function writeLocalProject(id: string, project: ProjectData): Promise<void> {
  const meta: LocalProjectMeta = {
    id,
    title: project.title,
    updated_at: new Date().toISOString(),
  };
  await run("readwrite", (list, content) => {
    list.put(meta);
    return content.put(project, id);
  });
}

export async function removeLocalProject(id: string): Promise<void> {
  await run("readwrite", (list, content) => {
    list.delete(id);
    return content.delete(id);
  });
}

/** "Neues Projekt", or "Neues Projekt 2" when that name is taken, so the list stays readable. */
export function freeTitle(wanted: string, taken: string[]): string {
  if (!taken.includes(wanted)) return wanted;
  let number = 2;
  while (taken.includes(`${wanted} ${number}`)) number++;
  return `${wanted} ${number}`;
}

export function clearLocalProjects(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve();
    const request = indexedDB.deleteDatabase(DATABASE);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}
