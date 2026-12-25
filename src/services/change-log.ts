import * as Y from "yjs";
import { t } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { notInDatabase } from "./database-ready";
import { AcceptedFrom, REMOTE, type LiveDoc } from "./live-doc";

/** One place a person changed, or a file they added or removed. */
export type NotedChange =
  | {
      file: string;
      line: number;
      original: string;
      replacement: string;
      /** Written by somebody else, whose suggestion this person accepted. */
      by?: string;
    }
  | { file: string; kind: "added" | "removed" }
  | { file: string; kind: "renamed"; from: string };
export type ChangeEntry = {
  id: string;
  author_id: string;
  author_name: string;
  created_at: string;
  changes: NotedChange[];
};

/** Longer passages are noted by their beginning; versions hold the whole text. */
const LONGEST = 1500;
/** So many changes go into one entry; the database takes up to 200 KB. */
const MOST = 30;
/** A person's changes are written down after this pause, or after the longest wait. */
const PAUSE = 60_000;
const LONGEST_WAIT = 5 * 60_000;
const PAGE = 100;

const short = (text: string) => (text.length > LONGEST ? `${text.slice(0, LONGEST)}…` : text);
const lineAt = (text: string, position: number) => text.slice(0, position).split("\n").length;

/** A passage of the present text that this person wrote, and what stood there before. */
type Region = { from: number; to: number; original: string };

/**
 * Collects what this browser changes in the live document, apart from what others write at the
 * same time. Typing on in one place stays one change.
 */
export class ChangeLog {
  private texts: Record<string, string>;
  private readonly regions = new Map<string, Region[]>();
  private done: NotedChange[] = [];
  private pause: ReturnType<typeof setTimeout> | null = null;
  private latest: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly live: LiveDoc,
    private readonly write: (changes: NotedChange[]) => void,
  ) {
    this.texts = live.files();
    live.doc.on("afterTransaction", this.look);
  }

  private readonly look = (transaction: Y.Transaction) => {
    const before = this.texts;
    const after = this.live.files();
    if (before === after) return;
    const local = transaction.origin !== REMOTE;
    const accepted = transaction.origin instanceof AcceptedFrom ? transaction.origin.name : null;
    const mine = local && accepted === null;
    this.texts = after;
    const names = new Set([...Object.keys(before), ...Object.keys(after)]);
    const added = [...names].filter((file) => before[file] === undefined);
    const removed = [...names].filter((file) => after[file] === undefined);
    if (mine) {
      for (const file of removed) this.closeAll(file, before[file] ?? "");
      const [to] = added;
      const [from] = removed;
      if (to !== undefined && from !== undefined && added.length === 1 && removed.length === 1)
        this.done.push({ file: to, kind: "renamed", from });
      else {
        for (const file of added) this.done.push({ file, kind: "added" });
        for (const file of removed) this.done.push({ file, kind: "removed" });
      }
    }
    for (const file of names) {
      const old = before[file];
      const now = after[file];
      if (old === now) continue;
      if (old === undefined || now === undefined) {
        // The passages of a removed file went with it.
        this.regions.delete(file);
        continue;
      }
      const events = transaction.changedParentTypes.get(
        this.live.text(file) as unknown as Y.AbstractType<Y.YEvent<Y.AbstractType<unknown>>>,
      );
      let text = old;
      let first = -1;
      let original = "";
      let replacement = "";
      for (const event of events ?? []) {
        let at = 0;
        for (const step of event.delta) {
          if (step.retain) at += step.retain;
          else if (step.delete) {
            if (first < 0) first = at;
            original += text.slice(at, at + step.delete);
            text = this.edit(file, text, at, at + step.delete, "", mine);
          }
          else if (typeof step.insert === "string") {
            if (first < 0) first = at;
            replacement += step.insert;
            text = this.edit(file, text, at, at, step.insert, mine);
            at += step.insert.length;
          }
        }
      }
      if (accepted !== null && first >= 0)
        this.done.push({
          file,
          line: lineAt(old, first),
          original: short(original),
          replacement: short(replacement),
          by: accepted,
        });
    }
    if (local) this.schedule();
  };

  /** Replaces a passage of `text`, keeps the regions in step and returns the new text. */
  private edit(file: string, text: string, from: number, to: number, insert: string, mine: boolean): string {
    const all = this.regions.get(file) ?? [];
    const shift = insert.length - (to - from);
    const next: Region[] = [];
    let own: Region = { from, to, original: "" };
    const touched: Region[] = [];
    for (const region of all) {
      const apart = mine
        ? region.to < from || region.from > to
        : region.to <= from || region.from >= to;
      if (!apart) touched.push(region);
      else next.push(region.from >= to && region.to > from ? move(region, shift) : region);
    }
    if (mine) {
      const start = Math.min(from, ...touched.map((region) => region.from));
      const end = Math.max(to, ...touched.map((region) => region.to));
      let original = "";
      let at = start;
      for (const region of touched) {
        original += text.slice(at, region.from) + region.original;
        at = region.to;
      }
      original += text.slice(at, end);
      own = { from: start, to: end + shift, original };
      next.push(own);
      next.sort((a, b) => a.from - b.from);
    } else for (const region of touched) this.close(file, text, region);
    this.regions.set(file, next);
    return text.slice(0, from) + insert + text.slice(to);
  }

  private close(file: string, text: string, region: Region) {
    const replacement = text.slice(region.from, region.to);
    if (replacement === region.original) return;
    this.done.push({
      file,
      line: lineAt(text, region.from),
      original: short(region.original),
      replacement: short(replacement),
    });
  }

  private closeAll(file: string, text: string) {
    for (const region of this.regions.get(file) ?? []) this.close(file, text, region);
    this.regions.delete(file);
  }

  private schedule() {
    if (this.pause) clearTimeout(this.pause);
    this.pause = setTimeout(() => this.flush(), PAUSE);
    this.latest ??= setTimeout(() => this.flush(), LONGEST_WAIT);
  }

  /** Hands over what was collected so far. */
  flush(): void {
    for (const timer of [this.pause, this.latest]) if (timer) clearTimeout(timer);
    this.pause = this.latest = null;
    for (const file of [...this.regions.keys()]) this.closeAll(file, this.texts[file] ?? "");
    const changes = this.done;
    this.done = [];
    for (let at = 0; at < changes.length; at += MOST) this.write(changes.slice(at, at + MOST));
  }

  destroy(): void {
    this.flush();
    this.live.doc.off("afterTransaction", this.look);
  }
}
const move = (region: Region, by: number): Region => ({
  ...region,
  from: region.from + by,
  to: region.to + by,
});

/** Noting is a service on the side: when it fails, writing goes on. */
export async function noteChanges(projectId: string, changes: NotedChange[]): Promise<void> {
  const { error } = await supabase
    .from("project_changes")
    .insert({ project_id: projectId, changes: changes as unknown as Json & object });
  if (error && !notInDatabase(error)) console.error(`project_changes: ${error.message}`);
}

/** Damaged entries are left out, they never hide the others. */
export function readChanges(value: unknown): NotedChange[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is NotedChange => {
    if (typeof item !== "object" || item === null || typeof item.file !== "string") return false;
    return (
      item.kind === "added" ||
      item.kind === "removed" ||
      (item.kind === "renamed" && typeof item.from === "string") ||
      (typeof item.line === "number" &&
        typeof item.original === "string" &&
        typeof item.replacement === "string" &&
        (item.by === undefined || typeof item.by === "string"))
    );
  });
}

/** Newest first. Null while the database does not keep changes. */
export async function listChanges(projectId: string, before?: string): Promise<ChangeEntry[] | null> {
  let query = supabase
    .from("project_changes")
    .select("id, author_id, author_name, created_at, changes")
    .eq("project_id", projectId);
  if (before) query = query.lt("created_at", before);
  const { data, error } = await query.order("created_at", { ascending: false }).order("id").limit(PAGE);
  if (error) {
    if (notInDatabase(error)) return null;
    console.error(`project_changes: ${error.message}`);
    throw new Error(
      t("{0} fehlgeschlagen. Bitte Verbindung prüfen und erneut versuchen.", t("Änderungen laden")),
    );
  }
  return data.map((entry) => ({ ...entry, changes: readChanges(entry.changes) }));
}
export const CHANGES_PAGE = PAGE;
