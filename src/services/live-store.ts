import { IndexeddbPersistence } from "y-indexeddb";
import type { LiveDoc } from "./live-doc";
import type { ProjectRole } from "./live-sync";

/** Live documents this browser keeps, so work done without a connection survives a reload. */
const PREFIX = "latex-studio-live:";
const MARKER_KEY = "latex-studio-live";
const WAIT = 1500;

export const liveStoreName = (userId: string, projectId: string, kind = "doc") =>
  `${PREFIX}${kind}:${userId}:${projectId}`;

/** Loads what this browser stored for the document and keeps storing every change. */
export async function persist(
  live: LiveDoc,
  name: string,
): Promise<{ clear: () => Promise<void> }> {
  if (typeof indexedDB === "undefined") return { clear: async () => undefined };
  const store = new IndexeddbPersistence(name, live.doc);
  // Private windows can refuse storage: then the document simply lives without it.
  await Promise.race([
    store.whenSynced.catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, WAIT)),
  ]);
  return {
    clear: async () => {
      await store.clearData().catch(() => undefined);
    },
  };
}

/**
 * Remembers that the project text in this browser's storage is fully contained in the stored live
 * document. Editing without the live document removes the mark, and the edits are merged in later.
 */
export type LiveMarker = { projectId: string; role: ProjectRole };

export function loadLiveMarker(): LiveMarker | null {
  try {
    const value = JSON.parse(localStorage.getItem(MARKER_KEY) ?? "null") as LiveMarker | null;
    return value && typeof value.projectId === "string" ? value : null;
  } catch {
    return null;
  }
}

export function saveLiveMarker(marker: LiveMarker | null): void {
  try {
    if (marker) localStorage.setItem(MARKER_KEY, JSON.stringify(marker));
    else localStorage.removeItem(MARKER_KEY);
  } catch {
    /* Without storage every start compares the texts instead. */
  }
}

/** Signing out leaves no project copies behind for the next person at this computer. */
export async function clearLiveStores(): Promise<void> {
  saveLiveMarker(null);
  if (typeof indexedDB === "undefined" || !indexedDB.databases) return;
  try {
    for (const { name } of await indexedDB.databases())
      if (name?.startsWith(PREFIX)) indexedDB.deleteDatabase(name);
  } catch {
    /* Nothing stored, or storage is not available. */
  }
}
