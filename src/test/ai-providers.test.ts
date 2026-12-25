import { afterEach, describe, expect, it, vi } from "vitest";
import { FREE_START, PROVIDERS, chatModels, fetchModels, firstModel, retrySeconds, streamChat } from "../services/ai";
import { AiError, refused, thinkingOrder } from "../services/gemini";
import { FREE_MODELS, explain, minuteLimit } from "../services/openrouter";

describe("AI providers", () => {
  const original = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = original;
  });

  it("lists only free OpenRouter models", () => {
    expect(
      chatModels("openrouter", [
        { id: "a/paid", pricing: { prompt: "0.000001", completion: "0.000002" } },
        { id: "b/free:free", pricing: { prompt: "0", completion: "0" } },
      ]),
    ).toEqual(["b/free:free"]);
    const tested = FREE_MODELS[0]!.id;
    const free = { prompt: "0", completion: "0" };
    const listed = chatModels("openrouter", [
      { id: "z/overloaded:free", pricing: free },
      { id: tested, pricing: free },
    ]);
    expect(listed).toEqual([tested]);
  });

  const refusal = (message: string, metadata: object) =>
    new Response(JSON.stringify({ error: { message, metadata } }), { status: 429 });

  it("asks an overloaded OpenRouter model again, with limited thinking and enough room", async () => {
    vi.useFakeTimers();
    try {
      const bodies: Array<Record<string, unknown>> = [];
      const waits: unknown[] = [];
      const model = FREE_MODELS[0]!.id;
      globalThis.fetch = async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return bodies.length === 1
          ? refusal("Provider returned error", { limit_source: "upstream_provider_shared_pool" })
          : new Response(answer);
      };
      const done = streamChat({
        ...request,
        provider: "openrouter",
        model,
        onWait: (seconds, busy) => waits.push([seconds, busy]),
      });
      await vi.runAllTimersAsync();
      await done;
      expect(waits).toEqual([[3, true]]);
      expect(bodies.map((body) => body["model"])).toEqual([model, model]);
      expect(bodies[0]).toMatchObject({ reasoning: { effort: "low" }, max_tokens: 8192 });
      const single = streamChat({ ...request, provider: "openrouter", model, system: "x" });
      await vi.runAllTimersAsync();
      await single;
      expect(bodies[2]).toMatchObject({ reasoning: { effort: "none" } });
    } finally {
      vi.useRealTimers();
    }
  });

  it("names the real reason when OpenRouter refuses", async () => {
    const error = (status: number, message: string, metadata = {}) =>
      new AiError("", status, JSON.stringify({ error: { message, metadata } }));
    const overloaded = error(429, "Provider returned error", { limit_source: "upstream_provider_shared_pool" });
    expect(explain(overloaded, FREE_MODELS[0]!.id).message).toContain("nicht betroffen");
    expect(explain(overloaded, "other:free").message).toContain("getestete Modell");
    expect(explain(error(404, "No endpoints found matching your data policy"), "x").message).toContain("trainieren");
    const daily = error(429, "Rate limit exceeded: free-models-per-day. ");
    expect(explain(daily, "x").message).toContain("aufgebraucht");
    expect(minuteLimit(daily)).toBeNull();
    const headers = { "X-RateLimit-Reset": "31000" };
    expect(minuteLimit(error(429, "Rate limit exceeded: free-models-per-min. ", { headers }), 1000)).toBe(30);
    // Anyone may list the models, so the key is checked on its own.
    globalThis.fetch = async (url) => new Response("{}", { status: String(url).endsWith("/key") ? 401 : 200 });
    await expect(fetchModels("openrouter", "wrong")).rejects.toThrow("kennt diesen Schlüssel nicht");
  });

  it("drops speech and safety models and lists small fast models first", () => {
    expect(
      chatModels("groq", [
        { id: "whisper-large-v3" },
        { id: "llama-guard-4-12b" },
        { id: "llama-3.3-70b-versatile" },
        { id: "llama-3.1-8b-instant" },
      ]),
    ).toEqual(["llama-3.1-8b-instant", "llama-3.3-70b-versatile"]);
  });

  it("starts newcomers with the stronger free model, or the fastest when it is gone", () => {
    const starter = PROVIDERS[FREE_START].starter ?? "";
    expect(firstModel(FREE_START, ["openai/gpt-oss-20b", starter])).toBe(starter);
    expect(firstModel(FREE_START, ["openai/gpt-oss-20b"])).toBe("openai/gpt-oss-20b");
    expect(firstModel(FREE_START, [])).toBe("");
  });

  it("explains a used-up allowance", async () => {
    const error = await refused("Groq", new Response("", { status: 429 }), false);
    expect(error.message).toContain("ausgeschöpft");
  });

  it("lists the DeepSeek chat model before the slower reasoning model", () => {
    expect(chatModels("deepseek", [{ id: "deepseek-reasoner" }, { id: "deepseek-chat" }])).toEqual([
      "deepseek-chat",
      "deepseek-reasoner",
    ]);
  });

  it("sends one streaming request with the last 8 messages and a 2048 token cap", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown>; auth: string | null }> = [];
    globalThis.fetch = async (url, init) => {
      calls.push({
        url: String(url),
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
        auth: new Headers(init?.headers).get("Authorization"),
      });
      return new Response(
        'data: {"choices":[{"delta":{"content":"Hal"}}]}\n\ndata: {"choices":[{"delta":{"content":"lo"}}]}\n\ndata: [DONE]\n\n',
      );
    };
    const seen: string[] = [];
    await streamChat({
      provider: "groq",
      apiKey: "test-only",
      model: "fast",
      mode: "Co-Autor",
      messages: Array.from({ length: 12 }, (_, i) => ({
        role: i % 2 ? ("assistant" as const) : ("user" as const),
        content: `m${i}`,
      })),
      files: {},
      images: [],
      signal: new AbortController().signal,
      onToken: (text) => seen.push(text),
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(calls[0]?.auth).toBe("Bearer test-only");
    expect(calls[0]?.body["stream"]).toBe(true);
    expect(calls[0]?.body["max_tokens"]).toBe(2048);
    expect(calls[0]?.body["messages"]).toHaveLength(9); // system + last 8
    expect(seen).toEqual(["Hal", "Hallo"]);
  });

  const answer = 'data: {"choices":[{"delta":{"content":"ok"}}]}\n\n';
  const request = {
    provider: "groq" as const,
    apiKey: "test-only",
    model: "openai/gpt-oss-120b",
    mode: "",
    messages: [{ role: "user" as const, content: "x" }],
    files: {},
    images: [],
    signal: new AbortController().signal,
    onToken: () => undefined,
  };

  it("waits for a limit per minute and asks again, but not for a limit per day", async () => {
    expect(retrySeconds("38", "Please try again in 37.62s.")).toBe(37.62);
    expect(retrySeconds(null, "try again in 14m24.5s")).toBe(864.5);
    expect(retrySeconds(null, "try again in 420ms")).toBe(0.42);
    expect(retrySeconds("2", "")).toBe(2);
    expect(retrySeconds(null, "")).toBeNull();
    let calls = 0;
    const waits: number[] = [];
    globalThis.fetch = async () =>
      ++calls === 1 ? new Response("Please try again in 10ms.", { status: 429 }) : new Response(answer);
    await streamChat({ ...request, onWait: (seconds) => waits.push(seconds) });
    expect(calls).toBe(2);
    expect(waits).toEqual([2]);
    calls = 0;
    globalThis.fetch = async () => {
      calls++;
      return new Response("Please try again in 3h2m1s.", { status: 429 });
    };
    await expect(streamChat(request)).rejects.toThrow("ausgeschöpft");
    expect(calls).toBe(1);
  });

  it("stops waiting when the visitor stops", async () => {
    globalThis.fetch = async () => new Response("Please try again in 30s.", { status: 429 });
    const controller = new AbortController();
    await expect(
      streamChat({ ...request, signal: controller.signal, onWait: () => controller.abort() }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("hands an image to the model that reads images when the chosen one does not", async () => {
    const models: unknown[] = [];
    globalThis.fetch = async (_url, init) => {
      const { model } = JSON.parse(String(init?.body)) as { model: string };
      models.push(model);
      return model === request.model
        ? new Response("messages[1].content must be a string", { status: 400 })
        : new Response(answer);
    };
    await streamChat({ ...request, images: [{ mimeType: "image/png", data: "" }] });
    expect(models).toEqual([request.model, PROVIDERS.groq.vision]);
    await expect(streamChat(request)).rejects.toThrow("400");
  });

  it("starts Gemini with the thinking setting the model accepts, so no request is wasted", () => {
    expect(thinkingOrder("gemini-2.5-flash")[0]).toEqual({ thinkingBudget: 0 });
    expect(thinkingOrder("gemini-3-flash-preview")[0]).toEqual({ thinkingLevel: "minimal" });
    expect(thinkingOrder("gemini-2.0-flash")).toEqual([null]);
    expect(thinkingOrder("gemini-2.5-pro")[0]).toEqual({ thinkingBudget: 128 });
  });

  it("starts with the setting that worked last time", () => {
    expect(thinkingOrder("gemini-flash-latest", { thinkingBudget: 0 })).toEqual([
      { thinkingBudget: 0 },
      { thinkingLevel: "minimal" },
      null,
    ]);
  });
});
