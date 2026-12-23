// Sends the invitation to a shared project by email. Does nothing ("off") until the project owner
// has a verified sender domain and set the secrets RESEND_API_KEY and INVITE_FROM in Supabase.
import { createClient } from "npm:@supabase/supabase-js@2";

const APP_URL = (Deno.env.get("APP_URL") ?? "https://latexmo5.lovable.app").replace(/\/+$/, "");
/** So many invitation emails one person can trigger per day, and how often to one address. */
const PER_DAY = 30;
const SAME_ADDRESS_MINUTES = 60;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Names and titles go into a subject line: one line, no links, not endless. */
const plain = (text: string, limit: number) =>
  text.replace(/\s+/g, " ").replace(/https?:\/\/|www\./gi, "").trim().slice(0, limit);

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  const key = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("INVITE_FROM");
  if (!key || !from) return answer({ status: "off" });

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: auth } = await admin.auth.getUser(token);
  const user = auth?.user;
  if (!user) return answer({ error: "Not signed in" }, 401);

  const { share_id } = await request.json().catch(() => ({}));
  if (typeof share_id !== "string") return answer({ error: "share_id is missing" }, 400);
  const { data: share } = await admin
    .from("project_shares")
    .select("email, role, projects!inner(title, user_id)")
    .eq("id", share_id)
    .maybeSingle();
  const project = share?.projects as unknown as { title: string; user_id: string } | undefined;
  if (!share || !project || project.user_id !== user.id) return answer({ error: "Not allowed" }, 403);

  const since = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const [{ count: today }, { count: recent }] = await Promise.all([
    admin
      .from("invite_emails")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gt("sent_at", since(24 * 60)),
    admin
      .from("invite_emails")
      .select("id", { count: "exact", head: true })
      .eq("email", share.email)
      .gt("sent_at", since(SAME_ADDRESS_MINUTES)),
  ]);
  if ((today ?? PER_DAY) >= PER_DAY || (recent ?? 1) > 0) return answer({ status: "limit" });

  const { data: profile } = await admin
    .from("profiles")
    .select("display_name")
    .eq("id", user.id)
    .maybeSingle();
  const name = plain(profile?.display_name || user.email || "Jemand", 80);
  const title = plain(project.title, 120);
  const can =
    share.role === "viewer"
      ? "Du kannst es lesen."
      : share.role === "commenter"
        ? "Du kannst es lesen, kommentieren und Änderungen vorschlagen."
        : "Ihr könnt es gemeinsam bearbeiten.";
  const link = `${APP_URL}/studio?einladung=1`;
  const how = `Melde dich mit genau dieser Adresse an oder registriere dich damit: ${share.email}`;

  // Noted before sending, so parallel calls cannot get around the limit.
  const { error: noted } = await admin
    .from("invite_emails")
    .insert({ user_id: user.id, email: share.email });
  if (noted) return answer({ error: "Could not send" }, 500);
  const sent = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [share.email],
      subject: `${name} lädt dich zu „${title}“ ein`,
      text: `${name} hat dich im LaTeX AI Studio zum Projekt „${title}“ eingeladen. ${can}\n\n${how}\n\n${link}\n\nWenn du die Person nicht kennst, kannst du diese E-Mail ignorieren.`,
      html: `<p><strong>${escape(name)}</strong> hat dich im LaTeX AI Studio zum Projekt „${escape(title)}“ eingeladen. ${can}</p><p>${escape(how)}</p><p><a href="${link}">Projekt öffnen</a></p><p style="color:#777">Wenn du die Person nicht kennst, kannst du diese E-Mail ignorieren.</p>`,
    }),
  });
  if (!sent.ok) {
    console.error("Resend", sent.status, await sent.text());
    return answer({ error: "Could not send" }, 502);
  }
  return answer({ status: "sent" });
});
