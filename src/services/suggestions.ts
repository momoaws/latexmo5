import { t } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { notInDatabase } from "./database-ready";
import { hunks, type LiveDoc } from "./live-doc";

export type Suggestion = {
  id: string;
  author_id: string;
  author_name: string;
  file: string;
  anchor: unknown;
  original: string;
  replacement: string;
  created_at: string;
};
/** A suggestion with its place in the text right now; `at` is null when that text was changed. */
export type PlacedSuggestion = Suggestion & { at: { from: number; to: number } | null };

const COLUMNS = "id, author_id, author_name, file, anchor, original, replacement, created_at";
const LIMIT = 100_000;

function fail(action: string, error: { message: string }): Error {
  console.error(`${action}: ${error.message}`);
  return new Error(t("{0} fehlgeschlagen. Bitte Verbindung prüfen und erneut versuchen.", action));
}

/** Finds the place of every suggestion. Only an untouched original can still be replaced. */
export function placeSuggestions(live: LiveDoc, list: Suggestion[]): PlacedSuggestion[] {
  const files = live.files();
  return list.map((item) => {
    const text = files[item.file];
    const at = text === undefined ? null : live.resolve(item.file, item.anchor);
    return { ...item, at: at && text?.slice(at.from, at.to) === item.original ? at : null };
  });
}

/** Puts one suggestion into the text. False when the place was changed meanwhile. */
export function applySuggestion(live: LiveDoc, item: Suggestion, origin: unknown): boolean {
  const at = placeSuggestions(live, [item])[0]?.at;
  if (!at) return false;
  const text = live.text(item.file);
  live.doc.transact(() => {
    if (at.to > at.from) text.delete(at.from, at.to - at.from);
    if (item.replacement) text.insert(at.from, item.replacement);
  }, origin);
  return true;
}

export async function listSuggestions(projectId: string): Promise<Suggestion[]> {
  const { data, error } = await supabase
    .from("project_suggestions")
    .select(COLUMNS)
    .eq("project_id", projectId)
    .eq("status", "open")
    .order("created_at")
    .order("id")
    .limit(500);
  if (error) throw fail(t("Vorschläge laden"), error);
  return data;
}

export async function addSuggestions(
  projectId: string,
  list: Array<Pick<Suggestion, "file" | "anchor" | "original" | "replacement">>,
): Promise<void> {
  if (list.some((item) => item.original.length > LIMIT || item.replacement.length > LIMIT))
    throw new Error(t("Ein Vorschlag ist zu groß. Bitte teile ihn auf."));
  const { error } = await supabase.from("project_suggestions").insert(
    list.map((item) => ({
      project_id: projectId,
      file: item.file,
      anchor: item.anchor as Json & object,
      original: item.original,
      replacement: item.replacement,
    })),
  );
  if (error) throw fail(t("Vorschlagen"), error);
}

/** Closes a suggestion. False when someone else decided first. */
export async function decideSuggestion(
  id: string,
  status: "accepted" | "rejected",
): Promise<boolean> {
  const { data, error } = await supabase
    .from("project_suggestions")
    .update({ status })
    .eq("id", id)
    .eq("status", "open")
    .select("id");
  if (error) throw fail(t("Vorschlag bearbeiten"), error);
  return data.length > 0;
}

export async function withdrawSuggestion(id: string): Promise<void> {
  const { error } = await supabase.from("project_suggestions").delete().eq("id", id);
  if (error) throw fail(t("Vorschlag zurückziehen"), error);
}

/** Whether the database can take suggestions along when a file gets a new name. */
export async function canMoveSuggestions(projectId: string): Promise<boolean> {
  // Moves nothing: no file has an empty name.
  const { error } = await supabase.rpc("move_file_suggestions", {
    p_project: projectId,
    p_from: "",
    p_to: "",
    p_anchors: {},
  });
  if (error && !notInDatabase(error)) throw fail(t("Vorschläge mitnehmen"), error);
  return !error;
}

/**
 * The places of a file's suggestions in the same text under its new name. Renaming can change the
 * text a little (a file that mentions itself), so the places are carried over that difference; a
 * suggestion whose own text changed gets none and shows as outdated.
 */
export function movedAnchors(
  live: LiveDoc,
  to: string,
  before: string,
  placed: PlacedSuggestion[],
): Record<string, unknown> {
  const after = live.files()[to];
  if (after === undefined) return {};
  const changes = hunks(before, after);
  const anchors: Record<string, unknown> = {};
  for (const { id, at } of placed) {
    if (!at || changes.some((change) => change.from < at.to && change.to > at.from)) continue;
    const by = changes
      .filter((change) => change.to <= at.from)
      .reduce((sum, change) => sum + change.replacement.length - change.original.length, 0);
    anchors[id] = live.anchor(to, at.from + by, at.to + by);
  }
  return anchors;
}

/** Open suggestions follow their file to its new name, for everyone in the project. */
export async function moveFileSuggestions(
  projectId: string,
  from: string,
  to: string,
  anchors: Record<string, unknown>,
): Promise<void> {
  const { error } = await supabase.rpc("move_file_suggestions", {
    p_project: projectId,
    p_from: from,
    p_to: to,
    p_anchors: anchors as Json & object,
  });
  if (error) throw fail(t("Vorschläge mitnehmen"), error);
}
