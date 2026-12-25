import { t } from "@/lib/i18n";
import type { AuthError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { splitFiles } from "./assets";
import { notInDatabase } from "./database-ready";
import { deleteLargeImages, hasLargeImages, loadLargeImages, storeLargeImages } from "./cloud-images";
import type { Message } from "./gemini";
import { findMainFile } from "./migrate";
import { separateClient } from "./separate-client";
import { enterCode, hasSecondFactor } from "./sign-in";

export type ProjectData = {
  title: string;
  files: Record<string, string>;
  active: string;
  messages: Message[];
};
export type CloudProjectMeta = { id: string; title: string; updated_at: string; user_id: string };
export type CloudProject = ProjectData & { id: string; updated_at: string; user_id: string };
export type ShareRole = "editor" | "commenter" | "viewer";
export type ProjectShare = {
  id: string;
  email: string;
  role: ShareRole;
  created_at: string;
  /** The link this person came through; null for people the owner invited by name. */
  link_id: string | null;
};

const toShare = (
  row: Omit<ProjectShare, "role" | "link_id"> & { role: string; link_id?: string | null },
): ProjectShare => ({
  ...row,
  role: row.role === "commenter" || row.role === "viewer" ? row.role : "editor",
  link_id: row.link_id ?? null,
});
export type Profile = { display_name: string; avatar_url: string | null };
/** Which cloud project this browser's local copy belongs to, and whether it has unsaved edits. */
export type CloudLink = {
  userId: string;
  projectId: string;
  syncedAt: string;
  dirty: boolean;
  /** File names (and title/chat marks) changed since the last save; absent means "all of it". */
  dirtyParts?: string[];
};

const META = "id, title, updated_at, user_id";

function fail(action: string, error: { message: string }): Error {
  console.error(`${action}: ${error.message}`);
  return new Error(t("{0} fehlgeschlagen. Bitte Verbindung prüfen und erneut versuchen.", action));
}

function toFiles(value: unknown): Record<string, string> {
  const files: Record<string, string> = {};
  if (typeof value === "object" && value !== null && !Array.isArray(value))
    for (const [name, text] of Object.entries(value)) if (typeof text === "string") files[name] = text;
  return files;
}

function toMessages(value: unknown): Message[] {
  return Array.isArray(value)
    ? value.filter(
        (m): m is Message =>
          typeof m === "object" &&
          m !== null &&
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string",
      )
    : [];
}

export async function listProjects(): Promise<CloudProjectMeta[]> {
  const { data, error } = await supabase
    .from("projects")
    .select(META)
    .order("updated_at", { ascending: false })
    .order("id");
  if (error) throw fail(t("Projekte laden"), error);
  return data;
}

export async function loadProject(id: string): Promise<CloudProject | null> {
  const { data, error } = await supabase.from("projects").select("*").eq("id", id).maybeSingle();
  if (error) throw fail(t("Projekt laden"), error);
  if (!data) return null;
  const files = await loadLargeImages(id, toFiles(data.files));
  if (!Object.keys(files).length) files["main.tex"] = "";
  return {
    id: data.id,
    title: data.title,
    updated_at: data.updated_at,
    user_id: data.user_id,
    files,
    active: files[data.active_file] !== undefined ? data.active_file : findMainFile(files),
    messages: toMessages(data.messages),
  };
}

const row = (project: ProjectData) => ({
  title: project.title.trim() || t("Neues Projekt"),
  files: project.files as Json & object,
  active_file: project.active,
  messages: project.messages as unknown as Json & object,
});

export async function createProject(project: ProjectData): Promise<CloudProjectMeta> {
  const large = hasLargeImages(project.files);
  // The storage takes images only for a project that exists, so they follow in a second step.
  const first = large ? { ...project, files: splitFiles(project.files).text } : project;
  const { data, error } = await supabase.from("projects").insert(row(first)).select(META).single();
  if (error) throw fail(t("Projekt anlegen"), error);
  if (!large) return data;
  try {
    const complete = await saveProject(data.id, project);
    if (!complete) throw new Error(t("Projekt konnte nicht angelegt werden."));
    return complete;
  } catch (problem) {
    // Never leave a project behind that lacks its images.
    await deleteProject(data.id).catch(() => undefined);
    throw problem;
  }
}

/**
 * Saves only when the cloud copy is still the version this browser last saw (`expected`), so
 * nobody's changes are overwritten. Null when it changed meanwhile, was deleted or is no longer
 * shared with this user.
 */
export async function saveProject(
  id: string,
  project: ProjectData,
  expected?: string,
): Promise<CloudProjectMeta | null> {
  const files = await storeLargeImages(id, project.files);
  let query = supabase.from("projects").update(row({ ...project, files })).eq("id", id);
  if (expected) query = query.eq("updated_at", expected);
  const { data, error } = await query.select(META).maybeSingle();
  if (error) throw fail(t("Speichern in der Cloud"), error);
  return data;
}

/** The version (last save time) of the cloud copy, or null when it is gone or not shared anymore. */
export async function getProjectVersion(id: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("projects")
    .select("updated_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw fail(t("Projekt prüfen"), error);
  return data?.updated_at ?? null;
}

/** Returns the new version of the renamed project. */
export async function renameProject(id: string, title: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("projects")
    .update({ title: title.trim() || t("Neues Projekt") })
    .eq("id", id)
    .select("updated_at")
    .maybeSingle();
  if (error) throw fail(t("Umbenennen"), error);
  return data?.updated_at ?? null;
}

export async function deleteProject(id: string): Promise<void> {
  await deleteLargeImages(id);
  const { error } = await supabase.from("projects").delete().eq("id", id);
  if (error) throw fail(t("Löschen"), error);
}

/** Checks an address typed into the invite field. Invitations are matched by lower-case address. */
export function inviteEmail(
  value: string,
  ownEmail: string | undefined,
  invited: string[],
): { email: string } | { error: string } {
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return { error: t("Bitte gib eine gültige E-Mail-Adresse ein.") };
  if (email === ownEmail?.trim().toLowerCase())
    return { error: t("Das ist deine eigene Adresse – du hast bereits Zugriff.") };
  if (invited.includes(email)) return { error: t("Diese Person ist bereits eingeladen.") };
  return { email };
}

export async function listShares(projectId: string): Promise<ProjectShare[]> {
  // All columns: link_id exists only once docs/datenbank/0011 is applied.
  const { data, error } = await supabase
    .from("project_shares")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at")
    .order("id");
  if (error) throw fail(t("Einladungen laden"), error);
  return data.map(toShare);
}

/**
 * Gives the project to somebody who was invited; the previous owner stays as an editor. Only the
 * new owner can give it back.
 */
export async function transferProject(projectId: string, share: ProjectShare): Promise<void> {
  const { error } = await supabase.rpc("transfer_project", {
    p_project: projectId,
    p_share: share.id,
  });
  if (!error) return;
  if (error.code === "P0002")
    throw new Error(
      t("{0} hat noch kein Konto. Übergeben geht erst, wenn sich die Person angemeldet hat.", share.email),
    );
  if (notInDatabase(error)) throw new Error(t("Übergeben ist noch nicht eingerichtet."));
  throw fail(t("Übergeben"), error);
}

export async function addShare(
  projectId: string,
  email: string,
  role: ShareRole = "editor",
): Promise<ProjectShare> {
  const { data, error } = await supabase
    .from("project_shares")
    .insert({ project_id: projectId, email, role })
    .select("id, email, role, created_at")
    .single();
  if (error?.code === "23505") throw new Error(t("Diese Person ist bereits eingeladen."));
  if (error) throw fail(t("Einladen"), error);
  return toShare(data);
}

export async function changeShareRole(id: string, role: ShareRole): Promise<void> {
  const { error } = await supabase.from("project_shares").update({ role }).eq("id", id);
  if (error) throw fail(t("Zugriff ändern"), error);
}

/**
 * Asks the server to email the invitation. "off" while no sender domain is set up: then the
 * invitation has to be copied or sent from the person's own mail program.
 */
export async function sendInvite(shareId: string): Promise<"sent" | "off" | "limit"> {
  const { data, error } = await supabase.functions.invoke<{ status?: string }>("send-invite", {
    body: { share_id: shareId },
  });
  if (error) throw fail(t("Einladungs-E-Mail"), error);
  return data?.status === "sent" ? "sent" : data?.status === "limit" ? "limit" : "off";
}

export async function removeShare(id: string): Promise<void> {
  const { error } = await supabase.from("project_shares").delete().eq("id", id);
  if (error) throw fail(t("Entfernen"), error);
}

/** An invited person gives up their own access; the project stays for everyone else. */
export async function leaveProject(projectId: string, email: string): Promise<void> {
  const { error } = await supabase
    .from("project_shares")
    .delete()
    .eq("project_id", projectId)
    .eq("email", email.trim().toLowerCase());
  if (error) throw fail(t("Verlassen"), error);
}

export async function getProfile(userId: string): Promise<Profile> {
  const { data, error } = await supabase
    .from("profiles")
    .select("display_name, avatar_url")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw fail(t("Profil laden"), error);
  return data ?? { display_name: "", avatar_url: null };
}

export async function saveProfile(userId: string, profile: Profile): Promise<void> {
  const { error } = await supabase.from("profiles").upsert({
    id: userId,
    display_name: profile.display_name.trim().slice(0, 80),
    avatar_url: profile.avatar_url,
  });
  if (error) throw fail(t("Profil speichern"), error);
}

/** Asks for the password again; the database only deletes an account right after this. */
export async function confirmPassword(
  email: string,
  password: string,
  { code = "", ...proof }: { captchaToken?: string; code?: string } = {},
): Promise<Pick<typeof supabase, "auth" | "rpc">> {
  const client = separateClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password, options: proof });
  if (error) {
    const text = authErrorMessage(error);
    throw new Error(text === t("E-Mail oder Passwort ist falsch.") ? t("Das Passwort ist falsch.") : text);
  }
  if (hasSecondFactor(data.user))
    try {
      await enterCode(code, client);
    } catch (problem) {
      await client.auth.signOut({ scope: "local" });
      throw problem;
    }
  return client;
}

/**
 * Deletes the signed-in account with its profile, projects and invitations. What the person wrote
 * in other people's projects stays there without their name (docs/datenbank/0006).
 */
export async function deleteAccount(
  userId: string,
  client: Pick<typeof supabase, "rpc"> = supabase,
): Promise<void> {
  // Afterwards nobody would be allowed to remove the images of the own projects any more.
  for (const project of await listProjects())
    if (project.user_id === userId) await deleteLargeImages(project.id);
  const { error } = await client.rpc("delete_my_account");
  if (error) throw fail(t("Konto löschen"), error);
}

/**
 * What to do with the local copy when a signed-in session starts:
 * - "offer": the local project belongs to no cloud project of this user, so ask.
 * - "pull": the cloud copy changed elsewhere and there are no local edits to lose.
 * - "push": keep the local copy and save it to its cloud project.
 */
export function resumeAction(
  link: CloudLink | null,
  userId: string,
  projects: CloudProjectMeta[],
): "offer" | "pull" | "push" {
  if (!link || link.userId !== userId) return "offer";
  const remote = projects.find((project) => project.id === link.projectId);
  if (!remote) return "offer";
  return !link.dirty && Date.parse(remote.updated_at) > Date.parse(link.syncedAt) ? "pull" : "push";
}

export function authErrorMessage(error: {
  message: string;
  code?: AuthError["code"];
  status?: number | undefined;
}): string {
  const text = `${error.code ?? ""} ${error.message}`.toLowerCase();
  if (text.includes("invalid login credentials") || text.includes("invalid_credentials"))
    return t("E-Mail oder Passwort ist falsch.");
  if (text.includes("email not confirmed") || text.includes("email_not_confirmed"))
    return t("Bitte bestätige zuerst deine E-Mail-Adresse über den Link in der Bestätigungs-Mail.");
  if (text.includes("already registered") || text.includes("user_already_exists"))
    return t("Für diese E-Mail-Adresse gibt es bereits ein Konto. Bitte melde dich an.");
  if (text.includes("captcha"))
    return t("Die Prüfung gegen Bots ist fehlgeschlagen. Bitte lade die Seite neu und versuche es erneut.");
  const length = /at least (\d+) characters/.exec(text)?.[1];
  if (length) return t("Das Passwort muss mindestens {0} Zeichen lang sein.", length);
  if (text.includes("weak_password") || text.includes("pwned") || text.includes("weak"))
    return t("Dieses Passwort ist zu unsicher. Bitte wähle ein anderes.");
  if (error.status === 429 || text.includes("rate limit") || text.includes("too many"))
    return t("Zu viele Versuche. Bitte warte einen Moment und versuche es erneut.");
  if (text.includes("validate email") || text.includes("invalid email") || text.includes("email_address_invalid"))
    return t("Bitte gib eine gültige E-Mail-Adresse ein.");
  if (text.includes("signup") && text.includes("disabled"))
    return t("Die Registrierung ist derzeit deaktiviert.");
  if (text.includes("failed to fetch") || text.includes("network"))
    return t("Keine Verbindung zum Server. Bitte Internetverbindung prüfen.");
  return t("Anmeldung fehlgeschlagen. Bitte versuche es erneut.");
}
