// The logic of the free AI, apart from index.ts so that src/test/free-ai.test.ts can run it.

/** Most characters of one request, instructions and context included. */
export const MAX_CHARS = 60_000;
export const MAX_ANSWER = 4096;
/** A provider asking for a longer pause (seconds) has reached its limit for the day. */
const MINUTE = 65;

export type Settings = {
  key: string;
  url: string;
  /** Asked in this order; each has limits of its own at the provider. */
  models: string[];
  /** Requests a day for one person and for everyone together. */
  person: number;
  everyone: number;
};
export type Claim = { state: "ok" | "person" | "everyone"; left: number; day: string };
export type Deps = {
  /** Null until the owner has stored a key: then the free AI is switched off. */
  settings: Settings | null;
  /** The signed-in person behind a token. */
  user: (token: string) => Promise<string | null>;
  /** Counts a request, or with `count` false only looks at the limits. */
  claim: (user: string, settings: Settings, count: boolean) => Promise<Claim>;
  refund: (user: string, day: string) => Promise<void>;
  fetch: typeof fetch;
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Expose-Headers": "x-free-left, retry-after",
};
const answer = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json", ...headers },
  });

type Message = { role: string; content: string };

/** The request's messages, or null when it is not a plain text conversation. */
function readMessages(body: unknown): Message[] | null {
  const list = (body as { messages?: unknown } | null)?.messages;
  if (!Array.isArray(list) || !list.length || list.length > 20) return null;
  const messages: Message[] = [];
  for (const item of list as Array<Partial<Message> | null>) {
    if (
      !item ||
      !["system", "user", "assistant"].includes(item.role ?? "") ||
      typeof item.content !== "string"
    )
      return null;
    messages.push({ role: item.role as string, content: item.content });
  }
  return messages;
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  const { settings } = deps;
  if (!settings)
    return request.method === "GET" ? answer({ on: false }) : answer({ error: "off" }, 503);

  const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const user = token ? await deps.user(token) : null;
  if (request.method === "GET") {
    const left = user ? (await deps.claim(user, settings, false)).left : null;
    return answer({ on: true, limit: settings.person, left });
  }
  if (request.method !== "POST") return answer({ error: "method" }, 405);
  if (!user) return answer({ error: "signin" }, 401);

  const body: unknown = await request.json().catch(() => null);
  const messages = readMessages(body);
  if (!messages) return answer({ error: "invalid" }, 400);
  if (messages.reduce((sum, message) => sum + message.content.length, 0) > MAX_CHARS)
    return answer({ error: "long" }, 413);
  const wanted = Number((body as { max_tokens?: unknown }).max_tokens);
  const maxTokens = wanted >= 1 ? Math.min(Math.floor(wanted), MAX_ANSWER) : 2048;

  const claim = await deps.claim(user, settings, true);
  if (claim.state !== "ok") return answer({ error: claim.state }, 429);

  /** The shortest pause a full model asked for; Infinity once all have used up their day. */
  let wait: number | null = null;
  let long = false;
  for (const model of settings.models) {
    let upstream: Response;
    try {
      upstream = await deps.fetch(settings.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.key}` },
        body: JSON.stringify({ model, stream: true, max_tokens: maxTokens, messages }),
        signal: request.signal,
      });
    } catch {
      break;
    }
    if (upstream.ok && upstream.body)
      return new Response(upstream.body, {
        headers: {
          ...cors,
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-store",
          "x-free-left": String(claim.left),
        },
      });
    // The provider's text can repeat the request, so only model and number are logged.
    console.error("free-ai", model, upstream.status);
    const pause = Number(upstream.headers.get("retry-after") ?? NaN);
    await upstream.body?.cancel();
    if (upstream.status === 413) long = true;
    else if (upstream.status === 429) {
      const seconds = Number.isNaN(pause) || pause > MINUTE ? Infinity : pause;
      wait = Math.min(wait ?? Infinity, seconds);
    }
  }
  await deps.refund(user, claim.day);
  // A shorter request fits at once, so that comes before waiting.
  if (long) return answer({ error: "long" }, 413);
  if (wait === null) return answer({ error: "busy" }, 503);
  if (wait === Infinity) return answer({ error: "everyone" }, 429);
  return answer({ error: "wait" }, 429, { "Retry-After": String(Math.ceil(wait)) });
}
