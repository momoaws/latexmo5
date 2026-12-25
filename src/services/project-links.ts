import { t } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import type { ShareRole } from "./cloud";
import { notInDatabase } from "./database-ready";

/** Lets anybody who has it and an account into the project (docs/datenbank/0011). */
export type ProjectLink = { id: string; role: ShareRole; token: string };
export type LinkInfo = {
  projectId: string;
  title: string;
  role: ShareRole;
  owner: string;
  /** Has access already, with or without this link. */
  member: boolean;
};

const PENDING_KEY = "latex-studio-join";
/** So long a link waits for somebody who still has to create an account. */
const PATIENCE = 24 * 60 * 60_000;
const ROLES: readonly string[] = ["editor", "commenter", "viewer"];
const roleOf = (value: unknown): ShareRole =>
  typeof value === "string" && ROLES.includes(value) ? (value as ShareRole) : "viewer";

function fail(action: string, error: { message: string }): Error {
  console.error(`${action}: ${error.message}`);
  return new Error(t("{0} fehlgeschlagen. Bitte Verbindung prüfen und erneut versuchen.", action));
}

/** Null while the database does not know links. */
export async function listLinks(projectId: string): Promise<ProjectLink[] | null> {
  const { data, error } = await supabase
    .from("project_links")
    .select("id, role, token")
    .eq("project_id", projectId);
  if (error) {
    if (notInDatabase(error)) return null;
    throw fail(t("Links laden"), error);
  }
  return data.map((link) => ({ ...link, role: roleOf(link.role) }));
}

export async function createLink(projectId: string, role: ShareRole): Promise<ProjectLink> {
  const { data, error } = await supabase
    .from("project_links")
    .insert({ project_id: projectId, role })
    .select("id, role, token")
    .single();
  if (error) throw fail(t("Link erstellen"), error);
  return { ...data, role: roleOf(data.role) };
}

/** Switches a link off; with `remove` everybody who came through it loses access too. */
export async function revokeLink(id: string, remove: boolean): Promise<void> {
  const { error } = await supabase.rpc("revoke_project_link", { p_link: id, p_remove: remove });
  if (error) throw fail(t("Link abschalten"), error);
}

/** What a link leads to; `join` makes the signed-in person a member. Null when it was switched off. */
export async function openLink(token: string, join: boolean): Promise<LinkInfo | null> {
  const { data, error } = await supabase.rpc("open_project_link", { p_token: token, p_join: join });
  if (error) throw fail(t("Link öffnen"), error);
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  return {
    projectId: String(data["project_id"]),
    title: String(data["title"] ?? ""),
    role: roleOf(data["role"]),
    owner: typeof data["owner"] === "string" ? data["owner"] : "",
    member: data["member"] !== null,
  };
}

/** The token stands behind the "#", so it never reaches a server or its records. */
export const linkAddress = (origin: string, token: string) => `${origin}/studio#link=${token}`;

/**
 * Takes a link out of the address and remembers it, because creating an account leads through an
 * email and back in another tab. True when there was one.
 */
export function takeLink(): boolean {
  const token = /^#link=([0-9a-f]{64})$/.exec(window.location.hash)?.[1];
  if (!token) return false;
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify({ token, at: Date.now() }));
  } catch {
    pendingHere = token;
  }
  return true;
}
/** Without storage the link lasts as long as this page. */
let pendingHere: string | null = null;

export function pendingLink(): string | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null");
    if (typeof saved === "object" && saved !== null) {
      const { token, at } = saved as { token?: unknown; at?: unknown };
      if (typeof token === "string" && typeof at === "number" && Date.now() - at < PATIENCE) return token;
      localStorage.removeItem(PENDING_KEY);
    }
  } catch {
    /* Without storage only this page knows it. */
  }
  return pendingHere;
}

export function forgetLink(): void {
  pendingHere = null;
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {
    /* Nothing was kept. */
  }
}
