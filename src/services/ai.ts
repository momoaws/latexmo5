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

export type ProviderId = "gemini" | "groq" | "cerebras" | "openrouter" | "mistral" | "deepseek";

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
    note: "Viele Modelle verschiedener Hersteller; hier werden nur die kostenlosen gelistet.",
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

export const isProvider = (value: unknown): value is ProviderId =>
  typeof value === "string" && value in PROVIDERS;

/** Small, fast chat models first; within a group the newest name first. */
function speed(name: string): number {
  if (/reason|thinking/i.test(name)) return -1;
  if (/instant|flash-lite|-8b|:8b|nano|small|mini|20b/i.test(name)) return 2;
  if (/flash|-32b|medium|haiku/i.test(name)) return 1;
  return 0;
}

const NOT_CHAT = /whisper|tts|guard|embed|moderation|ocr|speech|transcribe|orpheus|playai|rerank/i;

type ModelEntry = {
  id?: unknown;
  pricing?: { prompt?: unknown; completion?: unknown };
  capabilities?: { completion_chat?: unknown };
};

/** Picks the chat models a provider lists. For OpenRouter only the ones that cost nothing. */
export function chatModels(provider: ProviderId, entries: ModelEntry[]): string[] {
  return entries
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
}

/** The model a new key starts with. */
export function firstModel(provider: ProviderId, models: string[]): string {
  const starter = PROVIDERS[provider].starter;
  return starter && models.includes(starter) ? starter : (models[0] ?? "");
}

export async function fetchModels(provider: ProviderId, apiKey: string): Promise<string[]> {
  const base = PROVIDERS[provider].base;
  if (!base) return fetchGeminiModels(apiKey);
  const response = await fetch(`${base}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!response.ok)
    throw new Error(t("Modelle konnten nicht geladen werden. API-Schlüssel und Berechtigung prüfen."));
  const data = (await response.json()) as { data?: ModelEntry[] };
  return chatModels(provider, Array.isArray(data.data) ? data.data : []);
}

export type ChatOptions = {
  provider: ProviderId;
  apiKey: string;
  model: string;
  mode: string;
  messages: Message[];
  files: Record<string, string>;
  image: ImageInput | null;
  signal: AbortSignal;
  onToken: (text: string) => void;
  /** Prepared project context; replaces the plain list of files. */
  context?: string;
  /** Replaces the whole system prompt, for single tasks outside the chat. */
  system?: string;
  maxTokens?: number;
};

/** Streams an answer from the chosen provider; `onToken` always receives the whole text so far. */
export async function streamChat(options: ChatOptions): Promise<void> {
  const provider = PROVIDERS[options.provider];
  if (!provider.base) return streamGemini(options);

  const recent = options.messages.slice(-8);
  const response = await fetch(`${provider.base}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${options.apiKey}` },
    body: JSON.stringify({
      model: options.model,
      stream: true,
      max_tokens: options.maxTokens ?? 2048,
      messages: [
        { role: "system", content: options.system ?? systemPrompt(options.mode, options.files, options.context) },
        ...recent.map((message, index) => ({
          role: message.role,
          content:
            options.image && index === recent.length - 1
              ? [
                  { type: "text", text: message.content },
                  {
                    type: "image_url",
                    image_url: {
                      url: `data:${options.image.mimeType};base64,${options.image.data}`,
                    },
                  },
                ]
              : message.content,
        })),
      ],
    }),
    signal: options.signal,
  });
  if (!response.ok || !response.body)
    throw await refused(provider.label, response, Boolean(options.image));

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
    maxTokens?: number;
  },
): Promise<string> {
  let answer = "";
  await streamChat({
    provider: options.provider,
    apiKey: options.apiKey,
    model: options.model,
    signal: options.signal,
    system: options.system,
    maxTokens: options.maxTokens ?? 4096,
    mode: "",
    files: {},
    image: options.image ?? null,
    messages: [{ role: "user", content: options.prompt }],
    onToken: (text) => {
      answer = text;
      options.onToken?.(text);
    },
  });
  return answer;
}
