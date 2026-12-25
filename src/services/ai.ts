import { t } from "@/lib/i18n";
import { contextBudget, type AiContext } from "./ai-context";
import {
  AiError,
  fetchModels as fetchGeminiModels,
  readEvents,
  refused,
  streamGemini,
  systemPrompt,
  type ImageInput,
  type Message,
} from "./gemini";
import { FREE_AI, askFree, explainFree } from "./free-ai";
import { FREE_MODELS, busy, explain, freeModel, minuteLimit } from "./openrouter";

export type ProviderId = "gemini" | "groq" | "cerebras" | "openrouter" | "mistral" | "deepseek";

/** Who answers: a provider with the visitor's key, or the app's own free AI. */
export type AiSource = ProviderId | "studio";

type Provider = {
  label: string;
  /** Who receives the context when this provider is used. */
  company: string;
  /** Where a visitor creates their own key. */
  keyUrl: string;
  note: string;
  /** What a key costs and which terms matter before using it; only what the provider states. */
  access?: string;
  /** Model picked for a new key when the provider lists it; otherwise the fastest one. */
  starter?: string;
  /** Model that reads images, asked when the chosen one turns an image down. */
  vision?: string;
  /** OpenAI-compatible endpoint; Gemini uses its own API. */
  base?: string;
};

export const PROVIDER_IDS: ProviderId[] = ["groq", "cerebras", "gemini", "openrouter", "mistral", "deepseek"];

/**
 * The provider the guide for newcomers leads to. Not Gemini: Google's terms allow apps for people
 * in the EU, Switzerland and the UK only with paid access. Checked on 23 December 2026.
 */
export const FREE_START: ProviderId = "groq";

export const PROVIDERS: Record<ProviderId, Provider> = {
  groq: {
    label: "Groq",
    company: "Groq",
    keyUrl: "https://console.groq.com/keys",
    note: "Sehr schnelle Antworten mit offenen Modellen.",
    access: "Kostenloser Zugang mit Tageslimit.",
    starter: "openai/gpt-oss-120b",
    vision: "qwen/qwen3.8-27b",
    base: "https://api.groq.com/openai/v1",
  },
  cerebras: {
    label: "Cerebras",
    company: "Cerebras",
    keyUrl: "https://cloud.cerebras.ai",
    note: "Sehr schnelle Antworten mit offenen Modellen.",
    access: "Nur Startguthaben für 30 Tage, Zahlungsmittel nötig.",
    base: "https://api.cerebras.ai/v1",
  },
  gemini: {
    label: "Gemini",
    company: "Google Gemini",
    keyUrl: "https://aistudio.google.com/apikey",
    note: "Googles Modelle, auch für angehängte Bilder.",
    access:
      "In der EU, der Schweiz und Großbritannien erlaubt Google die Nutzung in Apps wie dieser nur mit bezahltem Zugang.",
  },
  openrouter: {
    label: "OpenRouter",
    company: "OpenRouter",
    keyUrl: "https://openrouter.ai/settings/keys",
    note: "Zeigt nur kostenlose Modelle, die mit dieser App getestet sind. Deren Anbieter dürfen mit deinen Texten trainieren. Für vertrauliche Arbeiten nimm Groq.",
    access: "Ohne Guthaben 50 Anfragen am Tag.",
    base: "https://openrouter.ai/api/v1",
  },
  mistral: {
    label: "Mistral",
    company: "Mistral AI",
    keyUrl: "https://console.mistral.ai/api-keys",
    note: "Europäische Modelle von Mistral.",
    access:
      "Kostenloser Testzugang mit bestätigter Telefonnummer. Mistral darf mit diesen Anfragen trainieren.",
    base: "https://api.mistral.ai/v1",
  },
  deepseek: {
    label: "DeepSeek",
    company: "DeepSeek",
    keyUrl: "https://platform.deepseek.com/api_keys",
    note: "DeepSeeks eigene Modelle; das Chat-Modell steht vor dem langsameren Denkmodell.",
    base: "https://api.deepseek.com",
  },
};

export const companyOf = (source: AiSource): string =>
  source === "studio" ? FREE_AI.company : PROVIDERS[source].company;

export const isProvider = (value: unknown): value is ProviderId =>
  typeof value === "string" && value in PROVIDERS;

/** Small, fast chat models first; within a group the newest name first. */
function speed(name: string): number {
  if (/reason|thinking/i.test(name)) return -1;
  if (/instant|flash-lite|-8b|:8b|nano|small|mini|20b/i.test(name)) return 2;
  if (/flash|-32b|medium|haiku/i.test(name)) return 1;
  return 0;
}

const NOT_CHAT = /lyria|whisper|tts|guard|embed|moderation|ocr|speech|transcribe|orpheus|playai|rerank/i;

type ModelEntry = {
  id?: unknown;
  pricing?: { prompt?: unknown; completion?: unknown };
  capabilities?: { completion_chat?: unknown };
};

/**
 * Picks the chat models a provider lists. For OpenRouter only free ones, and of these the ones
 * tested with this app, best first; without any of them all free ones that answer in text.
 */
export function chatModels(provider: ProviderId, entries: ModelEntry[]): string[] {
  const models = entries
    .filter((entry): entry is ModelEntry & { id: string } => typeof entry.id === "string")
    .filter((entry) => !NOT_CHAT.test(entry.id))
    .filter(
      (entry) =>
        provider !== "openrouter" ||
        (Number(entry.pricing?.prompt) === 0 && Number(entry.pricing?.completion) === 0),
    )
    .filter((entry) => provider !== "mistral" || entry.capabilities?.completion_chat !== false)
    .map((entry) => entry.id)
    .filter((id, index, list) => list.indexOf(id) === index)
    .sort((a, b) => speed(b) - speed(a) || b.localeCompare(a, undefined, { numeric: true }));
  if (provider !== "openrouter") return models;
  const tested = FREE_MODELS.map((model) => model.id).filter((id) => models.includes(id));
  return tested.length ? tested : models;
}

/** The model a new key starts with. */
export function firstModel(provider: ProviderId, models: string[]): string {
  const starter = PROVIDERS[provider].starter;
  return starter && models.includes(starter) ? starter : (models[0] ?? "");
}

export async function fetchModels(provider: ProviderId, apiKey: string): Promise<string[]> {
  const base = PROVIDERS[provider].base;
  if (!base) return fetchGeminiModels(apiKey);
  const headers = { Authorization: `Bearer ${apiKey}` };
  // OpenRouter lists its models for anyone, so only this shows whether the key works.
  if (provider === "openrouter" && !(await fetch(`${base}/key`, { headers })).ok)
    throw new Error(t("OpenRouter kennt diesen Schlüssel nicht. Vielleicht wurde er gelöscht."));
  const response = await fetch(`${base}/models`, { headers });
  if (!response.ok)
    throw new Error(t("Modelle konnten nicht geladen werden. API-Schlüssel und Berechtigung prüfen."));
  const data = (await response.json()) as { data?: ModelEntry[] };
  return chatModels(provider, Array.isArray(data.data) ? data.data : []);
}

export type ChatOptions = {
  provider: AiSource;
  apiKey: string;
  model: string;
  mode: string;
  messages: Message[];
  files: Record<string, string>;
  /** Go out with the last message. */
  images: ImageInput[];
  signal: AbortSignal;
  onToken: (text: string) => void;
  /** Prepared project context; replaces the plain list of files. */
  context?: string;
  /** Replaces the whole system prompt, for single tasks outside the chat. */
  system?: string;
  maxTokens?: number;
  /**
   * A limit per minute is used up, or with `busy` the model is overloaded for everybody; the
   * request goes out again by itself after these seconds.
   */
  onWait?: (seconds: number, busy?: boolean) => void;
};

/** Longest wait for a limit per minute; whatever takes longer is a limit per day. */
const MAX_WAIT = 65;
const MAX_WAITS = 3;
/** Pauses before an overloaded model of OpenRouter is asked again. */
const BUSY_WAITS = [3, 6, 12, 20];
/** Room for thinking and the answer; free models cost nothing by the token. */
const OPENROUTER_TOKENS = 8192;

/** Seconds until a provider takes requests again, or null when it does not say. */
export function retrySeconds(header: string | null, detail: string): number | null {
  const told = /try again in (?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)(ms|s))?/i.exec(detail);
  if (told && (told[1] || told[2] || told[3]))
    return (
      Number(told[1] ?? 0) * 3600 +
      Number(told[2] ?? 0) * 60 +
      Number(told[3] ?? 0) / (told[4]?.toLowerCase() === "ms" ? 1000 : 1)
    );
  const seconds = Number(header);
  return header?.trim() && Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

function pause(seconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, seconds * 1000);
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
  });
}

/** Streams an answer from the chosen provider; `onToken` always receives the whole text so far. */
export async function streamChat(options: ChatOptions): Promise<void> {
  const provider: Pick<Provider, "label" | "base" | "vision"> =
    options.provider === "studio" ? { label: FREE_AI.label, base: "studio" } : PROVIDERS[options.provider];
  if (!provider.base) return streamGemini(options);

  const recent = options.messages.slice(-8);
  const ask = (model: string) => {
    const known = options.provider === "openrouter" ? freeModel(model) : undefined;
    const body = {
        model,
        stream: true,
        max_tokens: known ? OPENROUTER_TOKENS : (options.maxTokens ?? 2048),
        ...(known
          ? { reasoning: { effort: options.system ? known.effort.task : known.effort.chat } }
          : {}),
        messages: [
          { role: "system", content: options.system ?? systemPrompt(options.mode, options.files, options.context) },
          ...recent.map((message, index) => ({
            role: message.role,
            content:
              options.images.length && index === recent.length - 1
                ? [
                    { type: "text", text: message.content },
                    ...options.images.map((image) => ({
                      type: "image_url",
                      image_url: { url: `data:${image.mimeType};base64,${image.data}` },
                    })),
                  ]
                : message.content,
          })),
        ],
    };
    if (options.provider === "studio") return askFree(body, options.images.length > 0, options.signal);
    return fetch(`${provider.base}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${options.apiKey}` },
      body: JSON.stringify(body),
      signal: options.signal,
    });
  };

  let model = options.model;
  let response = await ask(model);
  for (let waits = 0; !response.ok; ) {
    const retryAfter = response.headers.get("retry-after");
    const error = await refused(provider.label, response, options.images.length > 0);
    if (options.provider === "openrouter") {
      const limit = minuteLimit(error);
      const seconds = limit !== null ? Math.ceil(limit) + 1 : busy(error) ? BUSY_WAITS[waits] : undefined;
      if (seconds === undefined || waits >= BUSY_WAITS.length) throw explain(error, model);
      waits++;
      options.onWait?.(seconds, limit === null);
      await pause(seconds, options.signal);
    } else if (options.images.length && error.status === 400 && provider.vision && model !== provider.vision)
      model = provider.vision;
    else {
      const seconds = error.status === 429 && !tooLong(error) ? retrySeconds(retryAfter, error.detail) : null;
      if (seconds === null || seconds > MAX_WAIT || waits >= MAX_WAITS)
        throw options.provider === "studio" ? explainFree(error.status, error.detail) : error;
      waits++;
      const wait = Math.ceil(seconds) + 1;
      options.onWait?.(wait);
      await pause(wait, options.signal);
    }
    response = await ask(model);
  }
  if (!response.body) throw await refused(provider.label, response, options.images.length > 0);

  let full = "";
  await readEvents(response.body, (event) => {
    for (const line of event.split("\n"))
      if (line.startsWith("data:")) {
        const value = line.slice(5).trim();
        if (!value || value === "[DONE]") continue;
        const data = JSON.parse(value) as {
          choices?: Array<{ delta?: { content?: string | null } }>;
          error?: unknown;
        };
        if (data.error) throw new Error(t("{0} konnte die Anfrage nicht verarbeiten.", provider.label));
        const token = data.choices?.[0]?.delta?.content ?? "";
        if (token) {
          full += token;
          options.onToken(full);
        }
      }
  });
  if (!full)
    throw new Error(
      t("{0} hat keinen Text zurückgegeben. Bitte die Anfrage neu formulieren.", provider.label),
    );
}


/** Whether the provider turned a request down only because it was too long. */
export function tooLong(error: unknown): boolean {
  return (
    error instanceof AiError &&
    (error.status === 413 ||
      ([400, 422, 429].includes(error.status) &&
        /context.{0,12}(length|window)|too (long|large)|reduce (the length|your message)|maximum context|exceeds the maximum number of tokens/i.test(
          error.detail,
        )))
  );
}

/** Asks with the full context first and with half of it each time the provider finds it too long. */
export async function streamWithContext(
  options: Omit<ChatOptions, "files" | "context">,
  build: (budget: number) => AiContext,
): Promise<AiContext> {
  let budget = contextBudget(options.provider);
  for (let attempt = 0; ; attempt++) {
    const context = build(budget);
    try {
      await streamChat({
        ...options,
        files: {},
        context: context.text,
        maxTokens: attempt ? 2048 : 4096,
      });
      return context;
    } catch (error) {
      if (attempt >= 3 || !tooLong(error)) throw error;
      budget = Math.floor(budget / 2);
    }
  }
}

/** One question outside the chat, answered in full. */
export async function askOnce(
  options: Pick<ChatOptions, "provider" | "apiKey" | "model" | "signal"> & {
    system: string;
    prompt: string;
    image?: ImageInput | null;
    onToken?: (text: string) => void;
    onWait?: (seconds: number, busy?: boolean) => void;
    maxTokens?: number;
  },
): Promise<string> {
  let answer = "";
  await streamChat({
    provider: options.provider,
    apiKey: options.apiKey,
    model: options.model,
    signal: options.signal,
    ...(options.onWait ? { onWait: options.onWait } : {}),
    system: options.system,
    maxTokens: options.maxTokens ?? 4096,
    mode: "",
    files: {},
    images: options.image ? [options.image] : [],
    messages: [{ role: "user", content: options.prompt }],
    onToken: (text) => {
      answer = text;
      options.onToken?.(text);
    },
  });
  return answer;
}
