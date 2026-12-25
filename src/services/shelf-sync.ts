import { supabase } from "@/integrations/supabase/client";
import { notInDatabase } from "./database-ready";
import {
  onShelfEdit,
  readShelf,
  replaceShelf,
  shelfNow,
  type Shelf,
  type ShelfEntry,
} from "./project-shelf";

/**
 * Keeps tags, archive and trash of the cloud projects the same on all devices of a person
 * (docs/datenbank/0011). This browser works on its own copy and never waits for the server: what
 * was changed here is sent and until then wins, everything else is taken from the server. Projects
 * that are only in this browser stay out of it.
 */
type SyncState = {
  user: string;
  /** Projects whose tags or place the server does not have yet. */
  dirty: string[];
  tagsDirty: boolean;
  /** Cloud projects this browser holds an order for; they leave with the account. */
  known: string[];
};
export type ShelfRow = { project_id: string; tags: string[]; place: string | null };

const KEY = "latex-studio-shelf-sync";
const PAUSE = 800;
const NOTHING: ShelfEntry = { tags: [] };
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
const byName = (list: string[]) => [...new Set(list)].sort((a, b) => a.localeCompare(b));
const sameEntry = (a: ShelfEntry = NOTHING, b: ShelfEntry = NOTHING) =>
  a.place === b.place && a.tags.join("\n") === b.tags.join("\n");

function loadState(): SyncState | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (typeof saved !== "object" || saved === null) return null;
    const { user, dirty, tagsDirty, known } = saved as Record<string, unknown>;
    if (typeof user !== "string") return null;
    return { user, dirty: strings(dirty), tagsDirty: tagsDirty === true, known: strings(known) };
  } catch {
    return null;
  }
}
function saveState(state: SyncState | null): void {
  try {
    if (state) localStorage.setItem(KEY, JSON.stringify(state));
    else localStorage.removeItem(KEY);
  } catch {
    /* Without storage the next visit compares everything again. */
  }
}

/** What this browser shows from now on, and what the server still has to hear. */
export function mergeShelf(input: {
  local: Shelf;
  rows: ShelfRow[];
  serverTags: string[];
  cloudIds: string[];
  dirty: string[];
  tagsDirty: boolean;
  /** This browser meets the account for the first time: nothing it holds may get lost. */
  first: boolean;
}): { shelf: Shelf; push: string[]; pushTags: boolean } {
  const { local, dirty } = input;
  const rows = new Map(input.rows.map((row) => [row.project_id, row]));
  const projects = { ...local.projects };
  const push: string[] = [];
  for (const id of input.cloudIds) {
    const row = rows.get(id);
    if (dirty.includes(id) || (!row && projects[id])) push.push(id);
    else if (row) projects[id] = { tags: row.tags, place: row.place } as ShelfEntry;
  }
  const used = Object.values(projects).flatMap((entry) => entry.tags);
  const own = input.tagsDirty
    ? local.tags
    : input.first
      ? [...input.serverTags, ...local.tags]
      : input.serverTags;
  const tags = byName([...own, ...used]);
  return {
    // Read like stored data, so a value this version does not know cannot do harm.
    shelf: readShelf(JSON.stringify({ tags, projects })),
    push,
    pushTags: tags.join("\n") !== byName(input.serverTags).join("\n"),
  };
}

/** Takes the order of cloud projects off this browser when the person signs out. */
export function forgetShelf(shelf: Shelf, known: string[]): Shelf {
  const projects = Object.fromEntries(
    Object.entries(shelf.projects).filter(([id]) => !known.includes(id)),
  );
  const used = new Set(Object.values(projects).flatMap((entry) => entry.tags));
  return { tags: shelf.tags.filter((tag) => used.has(tag)), projects };
}
export function leaveShelfSync(): void {
  const state = loadState();
  if (!state) return;
  replaceShelf(forgetShelf(shelfNow(), state.known));
  saveState(null);
}

export class ShelfSync {
  private cloudIds: string[] = [];
  private missing = false;
  private stopped = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: Promise<void> = Promise.resolve();
  private readonly unhear: () => void;

  constructor(private readonly user: string) {
    const state = loadState();
    // Somebody else was signed in here and did not sign out.
    if (state && state.user !== user) leaveShelfSync();
    this.unhear = onShelfEdit((before, after) => this.note(before, after));
  }

  stop(): void {
    this.stopped = true;
    this.unhear();
    if (this.timer) clearTimeout(this.timer);
  }

  /** Fetches the order kept on the server and sends what is new here. */
  sync(cloudIds: string[]): Promise<void> {
    this.cloudIds = cloudIds;
    this.queue = this.queue.then(() => this.run()).catch((error: unknown) => console.error(error));
    return this.queue;
  }

  private note(before: Shelf, after: Shelf): void {
    const state = loadState();
    // Before the first exchange everything here counts as new anyway.
    if (!state || state.user !== this.user) return;
    const ids = new Set([...Object.keys(before.projects), ...Object.keys(after.projects)]);
    const changed = [...ids].filter((id) => !sameEntry(before.projects[id], after.projects[id]));
    saveState({
      ...state,
      dirty: [...new Set([...state.dirty, ...changed])],
      tagsDirty: state.tagsDirty || before.tags.join("\n") !== after.tags.join("\n"),
    });
    if (this.missing) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.sync(this.cloudIds), PAUSE);
  }

  private async run(): Promise<void> {
    if (this.stopped || this.missing || !navigator.onLine) return;
    const [order, profile] = await Promise.all([
      supabase.from("project_shelf").select("project_id, tags, place"),
      supabase.from("profiles").select("project_tags").eq("id", this.user).maybeSingle(),
    ]);
    const error = order.error ?? profile.error;
    if (error) {
      // Without the table everything stays in this browser, as before.
      if (notInDatabase(error)) this.missing = true;
      else console.error(`project_shelf: ${error.message}`);
      return;
    }
    if (this.stopped) return;
    const { cloudIds } = this;
    const state = loadState();
    const local = shelfNow();
    const { shelf, push, pushTags } = mergeShelf({
      local,
      rows: order.data ?? [],
      serverTags: profile.data?.project_tags ?? [],
      cloudIds,
      dirty: state?.dirty ?? [],
      tagsDirty: state?.tagsDirty ?? false,
      first: !state,
    });
    // Another device may have changed nothing: then nobody has to draw the list again.
    if (JSON.stringify(shelf) !== JSON.stringify(local)) replaceShelf(shelf);
    saveState({ user: this.user, dirty: push, tagsDirty: pushTags, known: cloudIds });
    const row = (id: string) => {
      const entry = shelf.projects[id] ?? NOTHING;
      return { user_id: this.user, project_id: id, tags: entry.tags, place: entry.place ?? null };
    };
    const sent: string[] = [];
    if (push.length) {
      const { error: refused } = await supabase.from("project_shelf").upsert(push.map(row));
      if (!refused) sent.push(...push);
      else
        // One project that is gone meanwhile must not hold back the others.
        for (const id of push) {
          const { error: single } = await supabase.from("project_shelf").upsert(row(id));
          if (!single || ["23503", "42501"].includes(single.code)) sent.push(id);
        }
    }
    let tagsSent = false;
    if (pushTags) {
      const { error: refused } = await supabase
        .from("profiles")
        .upsert({ id: this.user, project_tags: shelf.tags });
      tagsSent = !refused;
    }
    // What was changed here during the exchange goes out with the next one.
    const now = shelfNow();
    const latest = loadState();
    if (!latest || latest.user !== this.user) return;
    saveState({
      ...latest,
      dirty: latest.dirty.filter(
        (id) => !sent.includes(id) || !sameEntry(now.projects[id], shelf.projects[id]),
      ),
      tagsDirty: latest.tagsDirty && !(tagsSent && now.tags.join("\n") === shelf.tags.join("\n")),
    });
  }
}
