import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { t } from "@/lib/i18n";
import { AiError } from "./gemini";

/**
 * AI without a key of one's own: signed-in people get a few requests a day through the Supabase
 * Edge Function `supabase/functions/free-ai`, which keeps the app's key and counts. It answers
 * "off" until the owner has stored that key, and then the studio does not mention it.
 */
export const FREE_AI = {
  label: "Scriptandria",
  /** Who runs the model; the function's address and model must belong to the same provider. */
  company: "Groq",
  /** Characters of context; the provider allows 8,000 tokens a minute for question and answer. */
  budget: 16_000,
};

const functionUrl = () =>
  `${import.meta.env["VITE_SUPABASE_URL"] || process.env["SUPABASE_URL"]}/functions/v1/free-ai`;
const publicKey = () =>
  String(
    import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ||
      process.env["SUPABASE_PUBLISHABLE_KEY"] ||
      "",
  );

async function headers(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return { apikey: publicKey(), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

export type FreeAi = { on: boolean; limit: number; left: number | null };
const OFF: FreeAi = { on: false, limit: 0, left: null };

/** Whether there is a free AI and what is left today; anything unexpected counts as off. */
export async function freeAiStatus(): Promise<FreeAi> {
  try {
    const response = await fetch(functionUrl(), { headers: await headers() });
    const data = (await response.json()) as Partial<FreeAi>;
    if (!response.ok || data.on !== true) return OFF;
    return {
      on: true,
      limit: Number(data.limit) || 0,
      left: typeof data.left === "number" ? data.left : null,
    };
  } catch {
    return OFF;
  }
}

const listeners = new Set<(left: number) => void>();
const tell = (left: number) => listeners.forEach((listener) => listener(left));

/** Why the function said no, in the visitor's words. */
export function explainFree(status: number, detail: string): AiError {
  const reason = /"error":"([^"]+)"/.exec(detail)?.[1] ?? "";
  const own = t("Mit einem eigenen API-Schlüssel kannst du sofort weitermachen.");
  const text =
    reason === "person"
      ? `${t("Deine kostenlosen Anfragen für heute sind aufgebraucht. Morgen gibt es neue.")} ${own}`
      : reason === "everyone"
        ? `${t("Die kostenlosen Anfragen aller Nutzer sind gerade aufgebraucht. Versuche es später oder morgen wieder.")} ${own}`
        : status === 401
          ? t("Melde dich an, um die kostenlose KI zu benutzen.")
          : status === 413
            ? t("Die Anfrage ist für die kostenlose KI zu lang.")
            : t(
                "Die kostenlose KI ist gerade überlastet. Diese Anfrage zählt nicht. Bitte versuche es gleich noch einmal.",
              );
  return new AiError(text, status, detail);
}

/** Sends a conversation to the free AI; the answer streams like that of every other provider. */
export async function askFree(
  body: Record<string, unknown>,
  image: boolean,
  signal: AbortSignal,
): Promise<Response> {
  if (image)
    throw new AiError(
      t("Die kostenlose KI liest keine Bilder. Dafür brauchst du einen eigenen API-Schlüssel."),
      415,
      "",
    );
  const response = await fetch(functionUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await headers()) },
    body: JSON.stringify(body),
    signal,
  });
  // Too many requests this minute: streamChat waits and asks again.
  if (response.status === 429 && response.headers.has("retry-after")) return response;
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    if (detail.includes('"person"')) tell(0);
    throw explainFree(response.status, detail);
  }
  const left = response.headers.get("x-free-left");
  if (left !== null) tell(Number(left));
  return response;
}

const CHOICE_KEY = "latex-studio-free-ai";

/** The free AI for the studio. `active` only after the person agreed to where the texts go. */
export function useFreeAi(userId: string | null) {
  const [status, setStatus] = useState<FreeAi>(OFF);
  const [agreed, setAgreed] = useState(() => {
    try {
      return localStorage.getItem(CHOICE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const refresh = useCallback(() => void freeAiStatus().then(setStatus), []);
  useEffect(() => {
    let current = true;
    void freeAiStatus().then((next) => {
      if (current) setStatus(next);
    });
    const listener = (left: number) => setStatus((now) => ({ ...now, left }));
    listeners.add(listener);
    return () => {
      current = false;
      listeners.delete(listener);
    };
  }, [userId]);
  const agree = useCallback((yes: boolean) => {
    setAgreed(yes);
    try {
      if (yes) localStorage.setItem(CHOICE_KEY, "1");
      else localStorage.removeItem(CHOICE_KEY);
    } catch {
      /* The choice still holds for this visit. */
    }
  }, []);
  return {
    ...status,
    signedIn: userId !== null,
    agreed,
    active: status.on && agreed && userId !== null,
    agree,
    refresh,
  };
}
export type FreeAiState = ReturnType<typeof useFreeAi>;
