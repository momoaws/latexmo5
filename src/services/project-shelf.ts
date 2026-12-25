import { useSyncExternalStore } from "react";

/**
 * How a person keeps their list of projects in order: tags, archive, trash and own
 * templates. This belongs to the person, not to the project, and is kept in this browser;
 * shelf-sync.ts carries the part about cloud projects to the other devices. A project in the trash is still stored; only deleting it there
 * removes it.
 */
export type ShelfPlace = "archive" | "trash" | "template";
export type ShelfEntry = { tags: string[]; place?: ShelfPlace };
export type Shelf = { tags: string[]; projects: Record<string, ShelfEntry> };
export type ProjectOrder = "newest" | "oldest" | "name" | "name-down";

const KEY = "latex-studio-shelf";
const EMPTY: Shelf = { tags: [], projects: {} };
const NAME_LENGTH = 40;
const words = (value: unknown): string[] =>
  Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === "string"))] : [];

/** Takes over what is valid, so a damaged entry never hides a project. */
export function readShelf(raw: string | null): Shelf {
  try {
    const saved: unknown = JSON.parse(raw ?? "{}");
    if (typeof saved !== "object" || saved === null) return EMPTY;
    const { tags, projects } = saved as { tags?: unknown; projects?: unknown };
    const known = words(tags);
    const entries = typeof projects === "object" && projects !== null ? Object.entries(projects) : [];
    return {
      tags: known,
      projects: Object.fromEntries(
        entries.flatMap(([id, value]) => {
          if (typeof value !== "object" || value === null) return [];
          const place = (value as ShelfEntry).place;
          return [
            [
              id,
              {
                tags: words((value as ShelfEntry).tags).filter((tag) => known.includes(tag)),
                ...(place === "archive" || place === "trash" || place === "template" ? { place } : {}),
              },
            ],
          ];
        }),
      ),
    };
  } catch {
    return EMPTY;
  }
}

let current: Shelf | null = null;
const listeners = new Set<() => void>();

function shelf(): Shelf {
  if (!current) {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch {
      /* Without storage the list is simply not sorted into places. */
    }
    current = readShelf(raw);
  }
  return current;
}

/** Hears what the person changes here, not what arrives from another device. */
type EditListener = (before: Shelf, after: Shelf) => void;
const editListeners = new Set<EditListener>();
export function onShelfEdit(listener: EditListener): () => void {
  editListeners.add(listener);
  return () => editListeners.delete(listener);
}
export const shelfNow = (): Shelf => shelf();

function save(next: Shelf): void {
  const before = shelf();
  replaceShelf(next);
  editListeners.forEach((listener) => listener(before, shelf()));
}

/** Takes over an order from elsewhere. */
export function replaceShelf(next: Shelf): void {
  // Projects without a note of their own take no room.
  const projects = Object.fromEntries(
    Object.entries(next.projects).filter(([, entry]) => entry.tags.length || entry.place),
  );
  current = { tags: next.tags, projects };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* Without storage the order lasts until the page closes. */
  }
  listeners.forEach((listener) => listener());
}

const entryOf = (id: string): ShelfEntry => shelf().projects[id] ?? { tags: [] };
const put = (id: string, entry: ShelfEntry) =>
  save({ ...shelf(), projects: { ...shelf().projects, [id]: entry } });

/** Puts a project into the archive, the trash or among the templates; null brings it back into the list. */
export function placeProject(id: string, place: ShelfPlace | null): void {
  const { tags } = entryOf(id);
  put(id, place ? { tags, place } : { tags });
}

export function tagProject(id: string, tag: string, on: boolean): void {
  const entry = entryOf(id);
  const others = entry.tags.filter((name) => name !== tag);
  put(id, { ...entry, tags: on ? [...others, tag].sort((a, b) => a.localeCompare(b)) : others });
}

/** Adds a tag and returns its name, or an empty text when there was none. */
export function addTag(typed: string): string {
  const name = typed.trim().replace(/\s+/g, " ").slice(0, NAME_LENGTH);
  if (!name) return "";
  const { tags } = shelf();
  const known = tags.find((tag) => tag.toLowerCase() === name.toLowerCase());
  if (known) return known;
  save({ ...shelf(), tags: [...tags, name].sort((a, b) => a.localeCompare(b)) });
  return name;
}

/** Renames a tag everywhere; null removes it. The projects themselves stay as they are. */
export function changeTag(tag: string, typed: string | null): string {
  const name = typed === null ? "" : typed.trim().replace(/\s+/g, " ").slice(0, NAME_LENGTH);
  if (typed !== null && !name) return tag;
  const next = (tags: string[]) => [
    ...new Set(tags.flatMap((item) => (item === tag ? (name ? [name] : []) : [item]))),
  ].sort((a, b) => a.localeCompare(b));
  const { tags, projects } = shelf();
  save({
    tags: next(tags),
    projects: Object.fromEntries(
      Object.entries(projects).map(([id, entry]) => [id, { ...entry, tags: next(entry.tags) }]),
    ),
  });
  return name;
}

/** The project was deleted for good. */
export function forgetProject(id: string): void {
  const projects = { ...shelf().projects };
  delete projects[id];
  save({ ...shelf(), projects });
}

/** The same project goes by another id from now on. */
export function moveProject(from: string, to: string): void {
  const entry = shelf().projects[from];
  if (!entry || from === to) return;
  const projects = { ...shelf().projects, [to]: entry };
  delete projects[from];
  save({ ...shelf(), projects });
}

export function useShelf(): Shelf {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    shelf,
    () => EMPTY,
  );
}

type Listed = { title: string; open: boolean; updatedAt?: string };

/** Sorts the list; the open project counts as the one changed last. */
export function orderProjects<P extends Listed>(projects: P[], order: ProjectOrder): P[] {
  const age = (a: P, b: P) =>
    Number(b.open) - Number(a.open) || (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "");
  const name = (a: P, b: P) => a.title.localeCompare(b.title, undefined, { numeric: true });
  const compare = {
    newest: age,
    oldest: (a: P, b: P) => age(b, a),
    name,
    "name-down": (a: P, b: P) => name(b, a),
  }[order];
  return [...projects].sort(compare);
}
