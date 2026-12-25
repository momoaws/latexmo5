import { afterEach, describe, expect, it, vi } from "vitest";
import { handle, MAX_CHARS, type Claim, type Deps } from "../../supabase/functions/free-ai/handler";
import { streamChat } from "../services/ai";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { access_token: "token" } } }) },
  },
}));

const settings = {
  key: "secret",
  url: "https://ai.test/chat",
  models: ["big", "small"],
  person: 5,
  everyone: 100,
};
const ok = () =>
  new Response('data: {"choices":[{"delta":{"content":"Hallo"}}]}\n\ndata: [DONE]\n\n');
const full = (seconds: string) =>
  new Response("limit", { status: 429, headers: { "retry-after": seconds } });

function deps(claim: Partial<Claim> = {}, upstream: () => Response | Promise<Response> = ok) {
  return {
    settings,
    user: vi.fn(async (token: string) => (token === "token" ? "ada" : null)),
    claim: vi.fn(async () => ({ state: "ok", left: 4, day: "2026-12-24", ...claim }) as Claim),
    refund: vi.fn(async () => undefined),
    fetch: vi.fn(async (_url: unknown, _init?: RequestInit) => upstream()),
  };
}
const post = (body: unknown, token = "token") =>
  new Request("https://app.test/free-ai", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
const question = {
  messages: [{ role: "user", content: "Frage" }],
  max_tokens: 99_999,
  model: "expensive",
};
const run = (request: Request, with_: ReturnType<typeof deps>) =>
  handle(request, with_ as unknown as Deps);
const models = (d: ReturnType<typeof deps>) =>
  d.fetch.mock.calls.map((call) => (JSON.parse(String(call[1]?.body)) as { model: string }).model);

describe("free AI on the server", () => {
  afterEach(() => vi.restoreAllMocks());

  it("is off without a stored key", async () => {
    const off = { ...deps(), settings: null } as unknown as Deps;
    expect(await (await handle(new Request("https://app.test"), off)).json()).toEqual({
      on: false,
    });
    expect((await handle(post(question), off)).status).toBe(503);
  });

  it("answers signed-in people only and lets nobody choose model or length", async () => {
    const guest = deps();
    expect((await run(post(question, "wrong"), guest)).status).toBe(401);
    expect(guest.fetch).not.toHaveBeenCalled();
    const d = deps();
    const response = await run(post(question), d);
    expect(await response.text()).toContain("Hallo");
    expect(response.headers.get("x-free-left")).toBe("4");
    const sent = JSON.parse(String(d.fetch.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(sent).toMatchObject({ model: "big", max_tokens: 4096 });
    expect(d.refund).not.toHaveBeenCalled();
  });

  it("asks nobody once a limit is reached", async () => {
    for (const state of ["person", "everyone"] as const) {
      const d = deps({ state });
      const response = await run(post(question), d);
      expect([response.status, await response.json()]).toEqual([429, { error: state }]);
      expect(d.fetch).not.toHaveBeenCalled();
    }
  });

  it("refuses images and overlong requests before counting them", async () => {
    const d = deps();
    const image = { messages: [{ role: "user", content: [{ type: "image_url" }] }] };
    expect((await run(post(image), d)).status).toBe(400);
    const long = { messages: [{ role: "user", content: "x".repeat(MAX_CHARS + 1) }] };
    expect((await run(post(long), d)).status).toBe(413);
    expect(d.claim).not.toHaveBeenCalled();
  });

  it("takes the next model when one is full", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const replies = [full("3000"), ok()];
    const d = deps({}, () => replies.shift() ?? ok());
    expect((await run(post(question), d)).status).toBe(200);
    expect(models(d)).toEqual(["big", "small"]);
  });

  it("gives unanswered requests back and says what to do", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const cases: Array<[() => Response, number, string, string | null]> = [
      [() => full("7"), 429, "wait", "7"],
      [() => full("3000"), 429, "everyone", null],
      [() => new Response("", { status: 413 }), 413, "long", null],
      [() => new Response("", { status: 500 }), 503, "busy", null],
    ];
    for (const [upstream, status, error, wait] of cases) {
      const d = deps({}, upstream);
      const response = await run(post(question), d);
      expect([response.status, await response.json(), response.headers.get("retry-after")]).toEqual(
        [status, { error }, wait],
      );
      expect(d.refund).toHaveBeenCalledWith("ada", "2026-12-24");
    }
  });
});

describe("free AI in the studio", () => {
  afterEach(() => vi.unstubAllGlobals());
  const ask = (extra: Partial<Parameters<typeof streamChat>[0]> = {}) => {
    let text = "";
    return streamChat({
      provider: "studio",
      apiKey: "",
      model: "",
      mode: "Co-Autor",
      messages: [{ role: "user", content: "Hi" }],
      files: {},
      images: [],
      signal: new AbortController().signal,
      onToken: (now) => (text = now),
      ...extra,
    }).then(() => text);
  };

  it("streams the answer with the session of the signed-in person", async () => {
    const call = vi.fn(async (_url: string, _init: RequestInit) => ok());
    vi.stubGlobal("fetch", call);
    expect(await ask()).toBe("Hallo");
    expect(call.mock.calls[0]?.[0]).toContain("/functions/v1/free-ai");
    expect(call.mock.calls[0]?.[1].headers).toMatchObject({ Authorization: "Bearer token" });
  });

  it("explains a used-up day and does not send images", async () => {
    const call = vi.fn(async () => new Response('{"error":"person"}', { status: 429 }));
    vi.stubGlobal("fetch", call);
    await expect(ask()).rejects.toThrow("für heute sind aufgebraucht");
    call.mockClear();
    await expect(ask({ images: [{ mimeType: "image/png", data: "" }] })).rejects.toThrow(
      "liest keine Bilder",
    );
    expect(call).not.toHaveBeenCalled();
  });
});
