import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { t } from "@/lib/i18n";
import { authErrorMessage } from "./cloud";

/**
 * Ways to sign in besides email and password, and the second factor. Nothing here needs a switch
 * in the code: the app asks Supabase what the owner has turned on (Authentication > Sign In /
 * Providers and > Passkeys) and offers exactly that. The second factor appears once the database
 * enforces it (docs/datenbank/0016), because without that it would only look safe.
 */
export type SignInProvider = "google" | "github";
export const PROVIDER_NAMES: Record<SignInProvider, string> = { google: "Google", github: "GitHub" };
export type SignInMethods = { providers: SignInProvider[]; passkeys: boolean };
const NONE: SignInMethods = { providers: [], passkeys: false };

const isProvider = (value: unknown): value is SignInProvider =>
  value === "google" || value === "github";

let methods: Promise<SignInMethods> | undefined;
let secondFactor: Promise<boolean> | undefined;

/** What the owner has turned on. Without an answer the forms simply stay with the password. */
export function signInMethods(): Promise<SignInMethods> {
  methods ??= (async () => {
    const response = await fetch(`${import.meta.env["VITE_SUPABASE_URL"]}/auth/v1/settings`, {
      headers: { apikey: import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] },
    });
    if (!response.ok) throw new Error(String(response.status));
    const settings = (await response.json()) as {
      external?: Partial<Record<string, boolean>>;
      passkeys_enabled?: boolean;
    };
    return {
      providers: (["google", "github"] as const).filter((id) => settings.external?.[id] === true),
      passkeys: settings.passkeys_enabled === true && "PublicKeyCredential" in window,
    };
  })().catch(() => {
    methods = undefined; // offline: the next form asks again
    return NONE;
  });
  return methods;
}

/** True once the database refuses sessions that still owe their code. */
export function secondFactorReady(): Promise<boolean> {
  secondFactor ??= (async () => {
    const { data, error } = await supabase.rpc("second_factor_done");
    if (error) secondFactor = undefined;
    return !error && data;
  })().catch(() => {
    secondFactor = undefined;
    return false;
  });
  return secondFactor;
}

type Claims = { aal?: string; amr?: Array<{ method: string; timestamp: number }> };

function claims(session: Session): Claims {
  try {
    const part = session.access_token.split(".")[1] ?? "";
    return JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/"))) as Claims;
  } catch {
    return {};
  }
}

export const hasSecondFactor = (user: User): boolean =>
  user.factors?.some((factor) => factor.status === "verified") ?? false;

/** Signed in, but the code of the second factor is still missing. */
export const needsCode = (session: Session): boolean =>
  hasSecondFactor(session.user) && claims(session).aal !== "aal2";

/** The provider an account depends on, or null when it has a password. */
export function onlyProvider(user: User): SignInProvider | null {
  const known = [user.app_metadata.provider, ...((user.app_metadata["providers"] as unknown[]) ?? [])];
  return known.includes("email") ? null : (known.find(isProvider) ?? null);
}

/** Signed in through a provider so lately that the database accepts it as proof (ten minutes). */
export const providerProof = (session: Session): boolean =>
  claims(session).amr?.some(
    (entry) => entry.method === "oauth" && entry.timestamp > Date.now() / 1000 - 540,
  ) ?? false;

/** Leaves the page for the provider; the way back leads to the studio. */
export async function signInWithProvider(provider: SignInProvider): Promise<void> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: `${window.location.origin}/studio`,
      // Otherwise Google silently takes the account used last.
      ...(provider === "google" ? { queryParams: { prompt: "select_account" } } : {}),
    },
  });
  if (error) throw new Error(authErrorMessage(error));
}

/** False when the person closed the browser's window, which needs no message. */
export async function signInWithPasskey(proof: { captchaToken?: string }): Promise<boolean> {
  const { error } = await supabase.auth.signInWithPasskey({ options: proof });
  return passkeyDone(error);
}

export async function addPasskey(): Promise<boolean> {
  const { error } = await supabase.auth.registerPasskey();
  return passkeyDone(error);
}

function passkeyDone(error: { message: string; name?: string; code?: unknown } | null): boolean {
  if (!error) return true;
  const text = `${String(error.code ?? "")} ${error.name ?? ""} ${error.message}`.toLowerCase();
  if (/notallowed|not allowed|abort|cancel|timed out/.test(text)) return false;
  if (/credential_exists|previously_registered|invalidstate/.test(text))
    throw new Error(t("Auf diesem Gerät gibt es schon einen Passkey für dein Konto."));
  if (/credential_not_found/.test(text))
    throw new Error(t("Dieser Passkey gehört zu keinem Konto. Bitte melde dich anders an."));
  if (/too_many_passkeys/.test(text))
    throw new Error(t("Mehr Passkeys sind nicht möglich. Entferne zuerst einen alten."));
  if (/failed to fetch|network|rate limit|not confirmed|not_confirmed|captcha/.test(text))
    throw new Error(authErrorMessage(error as { message: string }));
  throw new Error(t("Der Passkey hat nicht funktioniert. Bitte versuche es erneut."));
}

/** Codes are six digits; people paste them with a space in the middle. */
export const cleanCode = (value: string): string => value.replace(/\D/g, "").slice(0, 6);

function codeError(error: { message: string; code?: string | undefined; status?: number | undefined }): Error {
  const text = `${error.code ?? ""} ${error.message}`.toLowerCase();
  if (/mfa_verification_failed|invalid totp|challenge_expired/.test(text))
    return new Error(t("Der Code stimmt nicht oder ist abgelaufen. Bitte gib den aktuellen Code ein."));
  if (error.status === 429 || /rate limit|too many|failed to fetch|network/.test(text))
    return new Error(authErrorMessage({ message: error.message, status: error.status }));
  return new Error(t("Der Code konnte nicht geprüft werden. Bitte versuche es erneut."));
}

/**
 * Enters the code of the second factor. It may come from any of the person's devices, so each one
 * is tried; a wrong code is only reported when none accepts it.
 */
export async function enterCode(
  code: string,
  client: Pick<typeof supabase, "auth"> = supabase,
): Promise<void> {
  const { data, error } = await client.auth.mfa.listFactors();
  if (error) throw codeError(error);
  let last: Error | undefined;
  for (const factor of data.totp) {
    const result = await client.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    if (!result.error) return;
    last = codeError(result.error);
    if (result.error.code !== "mfa_verification_failed") break;
  }
  throw last ?? new Error(t("Der Code konnte nicht geprüft werden. Bitte versuche es erneut."));
}

export type CodeDevice = { id: string; name: string; since: string };

export async function listCodeDevices(): Promise<CodeDevice[]> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw new Error(authErrorMessage(error));
  return data.totp.map((factor) => ({
    id: factor.id,
    name: factor.friendly_name ?? "",
    since: factor.created_at,
  }));
}

/** Starts to add an authenticator app: `image` is the QR code, `secret` the same to type in. */
export async function startCodeDevice(): Promise<{ id: string; image: string; secret: string }> {
  const { data: known, error: failed } = await supabase.auth.mfa.listFactors();
  if (failed) throw new Error(authErrorMessage(failed));
  // Attempts given up halfway would block their name and count towards the limit.
  for (const factor of known.all)
    if (factor.factor_type === "totp" && factor.status !== "verified")
      await supabase.auth.mfa.unenroll({ factorId: factor.id });
  const names = new Set(known.totp.map((factor) => factor.friendly_name));
  let number = 1;
  while (names.has(t("Gerät {0}", number))) number += 1;
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: "Scriptandria",
    friendlyName: t("Gerät {0}", number),
  });
  if (error) throw new Error(t("Die Einrichtung konnte nicht gestartet werden. Bitte versuche es später erneut."));
  return { id: data.id, image: data.totp.qr_code, secret: data.totp.secret };
}

export async function confirmCodeDevice(id: string, code: string): Promise<void> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: id, code });
  if (error) throw codeError(error);
}

export async function removeCodeDevice(id: string): Promise<void> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
  if (error) throw new Error(t("Entfernen fehlgeschlagen."));
  // The saved session still names the removed device until it is renewed.
  await supabase.auth.refreshSession();
}

export type Passkey = { id: string; name: string; since: string };

export async function listPasskeys(): Promise<Passkey[]> {
  const { data, error } = await supabase.auth.passkey.list();
  if (error) throw new Error(authErrorMessage(error));
  return data.map((key) => ({ id: key.id, name: key.friendly_name ?? "Passkey", since: key.created_at }));
}

export async function removePasskey(id: string): Promise<void> {
  const { error } = await supabase.auth.passkey.delete({ passkeyId: id });
  if (error) throw new Error(t("Entfernen fehlgeschlagen."));
}

/**
 * Why a sign-in through a provider or a link from an email failed, read from the address Supabase
 * sent the person back to, and removed from it. Null when there is nothing to report.
 */
export function takeSignInError(): string | null {
  const { search, hash, pathname } = window.location;
  const query = new URLSearchParams(search);
  const values = [new URLSearchParams(hash.slice(1)), query].find((part) => part.has("error_description"));
  if (!values) return null;
  const code = `${values.get("error_code") ?? ""} ${values.get("error") ?? ""} ${values.get("error_description") ?? ""}`;
  for (const name of ["error", "error_code", "error_description"]) query.delete(name);
  const rest = query.toString();
  window.history.replaceState(window.history.state, "", pathname + (rest ? `?${rest}` : ""));
  if (/otp_expired|link is invalid/i.test(code))
    // Some mail programs open links before the person does, which uses up a confirmation.
    return t("Dieser Link ist abgelaufen oder wurde schon benutzt. Hast du deine E-Mail-Adresse bereits bestätigt, melde dich einfach an.");
  if (/access_denied/i.test(code)) return t("Die Anmeldung wurde abgebrochen.");
  if (/email/i.test(code))
    return t("Der Anbieter hat keine bestätigte E-Mail-Adresse übermittelt. Bitte bestätige sie dort oder melde dich mit E-Mail und Passwort an.");
  return t("Anmeldung fehlgeschlagen. Bitte versuche es erneut.");
}

/**
 * True when the page was opened by the link that confirms a new account. To be read before the
 * session is, because Supabase then removes the sign-in from the address.
 */
export function cameFromConfirmation(): boolean {
  const values = new URLSearchParams(window.location.hash.slice(1));
  return values.has("access_token") && values.get("type") === "signup";
}

const DELETE_MARK = "latex-studio-delete-account";

/** Before leaving for the provider to confirm a deletion: remembers whose account it is about. */
export const markDeletion = (userId: string): void => sessionStorage.setItem(DELETE_MARK, userId);

/** True once, when the same person is back; somebody may have picked another account there. */
export function takeDeletion(userId: string): boolean {
  const marked = sessionStorage.getItem(DELETE_MARK);
  sessionStorage.removeItem(DELETE_MARK);
  return marked === userId;
}
