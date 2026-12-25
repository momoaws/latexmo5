import { BOT_CHECK } from "@/services/bot-check";
import { isPreviewHost } from "./offline";

/**
 * Lovable adds its "Edit with Lovable" badge behind the app's back, with a script of its own that
 * makes the badge closable. This is that script's SHA-256; once Lovable changes the script or the
 * badge is turned off, only the badge's close button is affected.
 */
const LOVABLE_BADGE = "'sha256-rMtRCeJ4Yk5jpztC+/jaFtDclFbMT/8S0iypUz9686Q='";

/**
 * What a page of this app may load and run. Its main job is `script-src`: the visitor's AI keys
 * and Git tokens lie in this browser, so no script may run that did not come from this app, even
 * if a shared document or an AI answer managed to smuggle one into the page.
 *
 * `connect-src` stays open to every https address, because people enter their university's own
 * GitLab server. Images only come from the app itself, so a document cannot call out by showing one.
 */
export function contentSecurityPolicy(
  nonce: string,
  botCheck: boolean = BOT_CHECK.siteKey !== "",
): string {
  const bot = botCheck ? ` ${new URL(BOT_CHECK.script).origin}` : "";
  return [
    "default-src 'self'",
    // The spelling checker and pdf.js run WebAssembly.
    `script-src 'self' 'nonce-${nonce}' ${LOVABLE_BADGE} 'wasm-unsafe-eval'${bot}`,
    "script-src-attr 'none'",
    // CodeMirror, KaTeX and the interface set styles while running.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' https: wss: data: blob:",
    "worker-src 'self' blob:",
    `frame-src ${bot.trim() || "'none'"}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join("; ");
}

/**
 * Adds the protection to a page. Lovable's editor shows the app in a frame with tools of its own,
 * and the development server needs inline scripts, so both stay without it.
 */
export function protectPage(headers: Headers, url: string, nonce: string): void {
  if (!import.meta.env.PROD || isPreviewHost(new URL(url).hostname)) return;
  if (!(headers.get("content-type") ?? "").includes("text/html")) return;
  headers.set("content-security-policy", contentSecurityPolicy(nonce));
  headers.set("x-frame-options", "SAMEORIGIN");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
}

/** A fresh, unguessable value for every page; only scripts carrying it may run inline. */
export function newNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))));
}
