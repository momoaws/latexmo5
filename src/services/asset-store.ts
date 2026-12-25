import { t } from "@/lib/i18n";
/**
 * Images that are too large for localStorage (about 5 MB for the whole site) live in IndexedDB,
 * which holds far more. One record keeps the open project's image set, another one the project
 * itself when its text is too large as well.
 */
const DATABASE = "latex-studio";
const STORE = "assets";
const KEY = "images";
const WORKSPACE = "workspace";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("blocked"));
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      // Only a completed transaction is really on disk.
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export async function writeImages(images: Record<string, string>): Promise<void> {
  await run("readwrite", (store) => store.put(images, KEY));
}

export function readImages(): Promise<unknown> {
  return run<unknown>("readonly", (store) => store.get(KEY));
}

export async function removeImages(): Promise<void> {
  await run("readwrite", (store) => store.delete(KEY));
}

export async function writeLargeWorkspace(workspace: unknown): Promise<void> {
  await run("readwrite", (store) => store.put(workspace, WORKSPACE));
}

export function readLargeWorkspace(): Promise<unknown> {
  return run<unknown>("readonly", (store) => store.get(WORKSPACE));
}

export async function removeLargeWorkspace(): Promise<void> {
  await run("readwrite", (store) => store.delete(WORKSPACE));
}
