import { t } from "@/lib/i18n";
import { AiError } from "./gemini";

/**
 * What the app knows about OpenRouter. All users of a free model share the capacity of the one
 * company behind it, so it is often busy for a few seconds while the visitor's own allowance is
 * untouched. The app then asks again instead of reporting a used-up quota.
 */
type Effort = "none" | "low";
export type FreeModel = {
  id: string;
  /**
   * Thinking for questions in the chat and for single tasks at the text. Without a setting a model
   * can think until no room for the answer is left. In the test the chat needed a little of it to
   * get a formula right, while single tasks went well without and started ten seconds sooner.
   */
  effort: { chat: Effort; task: Effort };
};

/**
 * Free models that passed the app's own tasks, best first: edits in the app's format that fit the
 * file, German text, images, no invented measurements. Tested on 23 December 2026. Nvidia's
 * Nemotron models failed (invented values, or only thinking and no answer); GLM 5.3, Intellect 4
 * and Gemma 4 were overloaded throughout and could not be judged.
 */
export const FREE_MODELS: FreeModel[] = [
  { id: "particle-ai/particle-1:free", effort: { chat: "low", task: "none" } },
];

export const freeModel = (id: string): FreeModel | undefined =>
  FREE_MODELS.find((model) => model.id === id);

type Detail = {
  error?: {
    message?: unknown;
    metadata?: { limit_source?: unknown; headers?: Record<string, unknown> };
  };
};

function detailOf(error: AiError): Detail["error"] {
  try {
    return (JSON.parse(error.detail) as Detail).error;
  } catch {
    return undefined;
  }
}

/** Whether the company behind the model is overloaded, so that asking again soon can help. */
export function busy(error: AiError): boolean {
  if ([502, 503, 504].includes(error.status)) return true;
  const source = detailOf(error)?.metadata?.limit_source;
  return error.status === 429 && typeof source === "string" && source.startsWith("upstream");
}

/** Seconds until OpenRouter's own limit per minute ends; null for any other refusal. */
export function minuteLimit(error: AiError, now = Date.now()): number | null {
  const detail = detailOf(error);
  if (error.status !== 429 || !/per-min/.test(String(detail?.message))) return null;
  const reset = Number(detail?.metadata?.headers?.["X-RateLimit-Reset"]);
  return Number.isFinite(reset) ? Math.max(0, (reset - now) / 1000) : 60;
}

/** The refusal in words that say what to do; the general message names the wrong cause here. */
export function explain(error: AiError, model: string): AiError {
  const text = busy(error)
    ? !freeModel(model)
      ? t(
          "Dieses Modell ist bei OpenRouter gerade überlastet. Dein Kontingent ist davon nicht betroffen. Unter „KI & Datenschutz“ kannst du „Modelle laden“ und das getestete Modell wählen.",
        )
      : t(
          "Das kostenlose Modell bei OpenRouter ist gerade überlastet. Dein Kontingent ist davon nicht betroffen. Bitte in ein paar Minuten noch einmal versuchen oder unter „KI & Datenschutz“ zu Groq wechseln.",
        )
    : /data policy/i.test(error.detail)
      ? t(
          "Dein OpenRouter-Konto schließt Anbieter aus, die mit Anfragen trainieren dürfen, und dieses Modell gibt es nur bei solchen. Ändern kannst du das unter openrouter.ai/settings/privacy, oder du wählst ein anderes Modell.",
        )
      : error.status === 401
        ? t("OpenRouter kennt diesen Schlüssel nicht. Vielleicht wurde er gelöscht.")
        : error.status === 429 && /per-day/.test(error.detail)
          ? t(
              "Deine kostenlosen Anfragen bei OpenRouter sind für heute aufgebraucht. Um 0 Uhr UTC gibt es neue.",
            )
          : "";
  return text ? new AiError(text, error.status, error.detail) : error;
}
