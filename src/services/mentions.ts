import { supabase } from "@/integrations/supabase/client";
import type { Person } from "./project-people";

/**
 * A mention stands in a comment as `@[Name](id)`: people see "@Name", and the id says who is meant
 * when two members share a name or one changes it. So the comments alone tell who was mentioned.
 */
const MENTION = /@\[([^\]\n]{1,80})\]\(([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\)/g;
const SEEN_KEY = "latex-studio-mentions-seen";
const KEEP = 300;

export type MentionPart = { text: string; userId?: string };
export function mentionParts(body: string): MentionPart[] {
  const parts: MentionPart[] = [];
  let end = 0;
  for (const match of body.matchAll(MENTION)) {
    if (match.index > end) parts.push({ text: body.slice(end, match.index) });
    parts.push({ text: `@${match[1]}`, userId: match[2] ?? "" });
    end = match.index + match[0].length;
  }
  if (end < body.length) parts.push({ text: body.slice(end) });
  return parts;
}
/** A comment as people read it. */
export const plainMentions = (body: string) =>
  mentionParts(body)
    .map((part) => part.text)
    .join("");

/** How a name is written behind the @; brackets would end it too early. */
export const mentionName = (name: string) =>
  name
    .replace(/[[\]()\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * Turns "@Name" into mentions. `chosen` are the people picked from the list, in case a name is
 * there twice; a name only typed counts when it belongs to exactly one person.
 */
export function writeMentions(text: string, people: Person[], chosen: Person[] = []): string {
  const byName = new Map<string, string | null>();
  for (const { id, name } of people) {
    const written = mentionName(name);
    const known = byName.get(written);
    if (written) byName.set(written, known === undefined || known === id ? id : null);
  }
  for (const { id, name } of chosen) byName.set(mentionName(name), id);
  const names = [...byName.keys()].sort((a, b) => b.length - a.length);
  if (!names.length) return text;
  return text.replace(
    new RegExp(`(?<![\\p{L}\\p{N}.])@(${names.map(escape).join("|")})(?![\\p{L}\\p{N}])`, "gu"),
    (whole, name: string) => {
      const id = byName.get(name);
      return id ? `@[${name}](${id})` : whole;
    },
  );
}

/** What stands between an @ and the cursor, while a name is being typed there. */
export function mentionQuery(text: string, cursor: number): { from: number; query: string } | null {
  const match = /(?:^|[\s(,;:])@([^\s@]*(?: [^\s@]*)?)$/u.exec(text.slice(0, cursor));
  return match ? { from: cursor - (match[1] ?? "").length - 1, query: match[1] ?? "" } : null;
}
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export function matchPeople(people: Person[], query: string): Person[] {
  const wanted = fold(query);
  return people.filter(({ name }) => {
    const own = fold(name);
    return own.startsWith(wanted) || own.split(/\s+/).some((word) => word.startsWith(wanted));
  });
}

export type Mention = {
  id: string;
  /** The comment that starts the conversation. */
  threadId: string;
  projectId: string;
  author: string;
  body: string;
  createdAt: string;
};
/** Comments in all projects of this person that mention them, newest first. */
export async function listMentions(userId: string): Promise<Mention[]> {
  const { data, error } = await supabase
    .from("project_comments")
    .select("id, parent_id, project_id, author_name, body, created_at")
    .like("body", `%](${userId})%`)
    .neq("author_id", userId)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) throw new Error(error.message);
  return data.map((item) => ({
    id: item.id,
    threadId: item.parent_id ?? item.id,
    projectId: item.project_id,
    author: item.author_name,
    body: plainMentions(item.body),
    createdAt: item.created_at,
  }));
}

export function seenMentions(): Set<string> {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
    return new Set(Array.isArray(list) ? list.map(String) : []);
  } catch {
    return new Set();
  }
}
export function markSeen(ids: string[]): Set<string> {
  const all = new Set([...seenMentions(), ...ids]);
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...all].slice(-KEEP)));
  } catch {
    /* Without storage they count as new again next time. */
  }
  return all;
}
