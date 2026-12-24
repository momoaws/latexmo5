import { t } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";

export type TeamMessage = {
  id: string;
  author_id: string;
  author_name: string;
  body: string;
  edited_at: string | null;
  created_at: string;
};
/** So many messages are fetched at once; older ones on request. */
export const PAGE = 100;
export const MESSAGE_LIMIT = 4000;
const COLUMNS = "id, author_id, author_name, body, edited_at, created_at";
const READ_KEY = "latex-studio-chat-read";
/** The database has no table for messages yet (docs/datenbank/0009). */
const MISSING = ["42P01", "PGRST205"];

function fail(action: string, error: { message: string }): Error {
  console.error(`${action}: ${error.message}`);
  return new Error(t("{0} fehlgeschlagen. Bitte Verbindung prüfen und erneut versuchen.", action));
}

/**
 * Messages, oldest first: the newest page, everything since `from`, or the page before `before`.
 * Null while the database does not know the chat.
 */
export async function listMessages(
  projectId: string,
  range: { from?: string; before?: string } = {},
): Promise<TeamMessage[] | null> {
  let query = supabase.from("project_messages").select(COLUMNS).eq("project_id", projectId);
  if (range.from) query = query.gte("created_at", range.from);
  if (range.before) query = query.lt("created_at", range.before);
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id")
    .limit(range.from ? 1000 : PAGE);
  if (error) {
    if (MISSING.includes(error.code)) return null;
    throw fail(t("Nachrichten laden"), error);
  }
  return data.reverse();
}

export async function sendMessage(projectId: string, body: string): Promise<void> {
  const { error } = await supabase.from("project_messages").insert({ project_id: projectId, body: body.trim() });
  if (error) throw fail(t("Senden"), error);
}

export async function editMessage(id: string, body: string): Promise<void> {
  const { error } = await supabase.from("project_messages").update({ body: body.trim() }).eq("id", id);
  if (error) throw fail(t("Nachricht ändern"), error);
}

export async function deleteMessage(id: string): Promise<void> {
  const { error } = await supabase.from("project_messages").delete().eq("id", id);
  if (error) throw fail(t("Nachricht löschen"), error);
}

export type MessagePart =
  | { kind: "text"; text: string }
  | { kind: "math"; text: string; display: boolean }
  | { kind: "link"; text: string };

/** Splits a message into words, formulas ($…$, $$…$$, \(…\), \[…\]) and web addresses. */
export function messageParts(body: string): MessagePart[] {
  const parts: MessagePart[] = [];
  // As in LaTeX and Overleaf: "\$" is a sign, and "costs $5 or $6" is no formula.
  const special =
    /\$\$([^$]+)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\\w])\$(?!\s)((?:\\.|[^$\\\n])*[^\s$\\]|(?:\\.|[^$\\\n])*\\[^\s])\$(?!\d)|(https?:\/\/[^\s<>"]*[^\s<>".,;:!?'“”)\]])/g;
  let end = 0;
  for (const match of body.matchAll(special)) {
    if (match.index > end) parts.push({ kind: "text", text: body.slice(end, match.index) });
    const [whole, dollars, brackets, round, dollar, link] = match;
    if (link) parts.push({ kind: "link", text: link });
    else
      parts.push({
        kind: "math",
        text: dollars ?? brackets ?? round ?? dollar ?? "",
        display: dollars !== undefined || brackets !== undefined,
      });
    end = match.index + whole.length;
  }
  if (end < body.length) parts.push({ kind: "text", text: body.slice(end) });
  return parts;
}

/** Up to when this browser has shown the messages of each project. */
function readMarks(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(READ_KEY) ?? "{}");
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}
export const readUntil = (projectId: string): string => String(readMarks()[projectId] ?? "");
export function markRead(projectId: string, until: string): void {
  try {
    localStorage.setItem(READ_KEY, JSON.stringify({ ...readMarks(), [projectId]: until }));
  } catch {
    /* Without storage the messages count as new again next time. */
  }
}

/** Messages of others since the mark. The database writes all times alike, so text compares them. */
export const unread = (messages: TeamMessage[], userId: string, until: string): number =>
  messages.filter((item) => item.author_id !== userId && item.created_at > until).length;
