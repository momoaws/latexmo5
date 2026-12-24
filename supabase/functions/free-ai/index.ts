// Free AI requests for signed-in people without a key of their own. Switched off until the owner
// has set the secret FREE_AI_KEY (or FREE_API_KEY) in Supabase. Needs docs/datenbank/0008. Texts are passed on and
// neither stored nor logged.
import { createClient } from "npm:@supabase/supabase-js@2";
import { handle, type Claim, type Settings } from "./handler.ts";

const env = (name: string, fallback: string) => Deno.env.get(name) || fallback;
// The owner stored the key as FREE_API_KEY; both names work.
const key = Deno.env.get("FREE_AI_KEY") || Deno.env.get("FREE_API_KEY");
const settings: Settings | null = key
  ? {
      key,
      url: env("FREE_AI_URL", "https://api.groq.com/openai/v1/chat/completions"),
      models: env("FREE_AI_MODELS", "openai/gpt-oss-120b,qwen/qwen3.8-27b").split(","),
      person: Number(env("FREE_AI_PER_PERSON", "5")),
      everyone: Number(env("FREE_AI_PER_DAY", "100")),
    }
  : null;

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

Deno.serve((request) =>
  handle(request, {
    settings,
    user: async (token) => (await admin.auth.getUser(token)).data.user?.id ?? null,
    claim: async (user, limits, count) => {
      const { data, error } = await admin.rpc("claim_free_ai", {
        p_user: user,
        p_person: limits.person,
        p_everyone: limits.everyone,
        p_count: count,
      });
      // Without a working count nothing may be sent.
      if (error) throw new Error(`claim_free_ai: ${error.message}`);
      return data as Claim;
    },
    refund: async (user, day) => {
      const { error } = await admin.rpc("refund_free_ai", { p_user: user, p_day: day });
      if (error) console.error("refund_free_ai", error.message);
    },
    fetch,
  }).catch((error: unknown) => {
    console.error("free-ai", error instanceof Error ? error.message : "failed");
    return new Response(JSON.stringify({ error: "busy" }), {
      status: 503,
      headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" },
    });
  }),
);
