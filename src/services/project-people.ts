import { supabase } from "@/integrations/supabase/client";
import { notInDatabase } from "./database-ready";

export type Person = { id: string; name: string };

/** Everybody who works on the project. Null while the database cannot say (docs/datenbank/0018). */
export async function listPeople(projectId: string): Promise<Person[] | null> {
  const { data, error } = await supabase.rpc("project_people", { p_project: projectId });
  if (!error) return data.map(({ id, name }) => ({ id, name }));
  if (!notInDatabase(error)) throw new Error(error.message);
  return null;
}

/** People who left their name in the project: also those who are no members any more. */
export async function listAuthors(projectId: string): Promise<Person[]> {
  const { data, error } = await supabase
    .from("project_changes")
    .select("author_id, author_name")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return [];
  return data.map((entry) => ({ id: entry.author_id, name: entry.author_name }));
}

/** The first name that is known for each person. */
export function namesOf(...lists: Person[][]): Map<string, string> {
  const names = new Map<string, string>();
  for (const { id, name } of lists.flat()) if (name && !names.has(id)) names.set(id, name);
  return names;
}
