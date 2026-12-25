/**
 * Protects sign-up, sign-in and password reset against bots with Cloudflare Turnstile. Switched
 * off, and never loaded, while `siteKey` is empty. To switch it on, in this order:
 * 1. The owner creates a Turnstile widget for the app's domain and puts its public site key here.
 * 2. This version is published, so that the forms send the proof.
 * 3. The secret key goes into Supabase under Authentication > Attack Protection. From then on
 *    Supabase refuses every sign-in without the proof, so never do this before step 2.
 */
export const BOT_CHECK = {
  siteKey: "",
  script: "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit",
};

type Turnstile = {
  render: (
    target: HTMLElement,
    options: {
      sitekey: string;
      theme: "light" | "dark";
      language: string;
      size: "flexible";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let loading: Promise<Turnstile> | undefined;

/** Fetches Cloudflare's script, only once somebody opens a form that needs it. */
export function loadBotCheck(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = BOT_CHECK.script;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile"));
    script.onerror = () => reject(new Error("Turnstile"));
    document.head.append(script);
  }).catch((error: unknown) => {
    loading = undefined; // offline or blocked: the next form tries again
    throw error;
  });
  return loading;
}
