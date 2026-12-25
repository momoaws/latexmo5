import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { KeyRound, LoaderCircle, LogOut, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { t } from "@/lib/i18n";
import { readableError } from "@/lib/readable-error";
import {
  cleanCode,
  enterCode,
  PROVIDER_NAMES,
  signInMethods,
  signInWithPasskey,
  signInWithProvider,
  type SignInMethods,
  type SignInProvider,
} from "@/services/sign-in";

/** What the owner has turned on, or null until that is known. */
export function useSignInMethods(): SignInMethods | null {
  const [methods, setMethods] = useState<SignInMethods | null>(null);
  useEffect(() => {
    let gone = false;
    void signInMethods().then((found) => !gone && setMethods(found));
    return () => {
      gone = true;
    };
  }, []);
  return methods;
}

function ProviderLogo({ provider }: { provider: SignInProvider }) {
  return provider === "google" ? (
    <svg width="14" height="14" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

export function ProviderButton(p: {
  provider: SignInProvider;
  label: string;
  onError: (message: string) => void;
  /** Runs right before the page is left. */
  onLeave?: () => void;
}) {
  const [leaving, setLeaving] = useState(false);
  return (
    <button
      type="button"
      className="secondary-button full-width"
      disabled={leaving}
      onClick={() => {
        setLeaving(true);
        p.onLeave?.();
        signInWithProvider(p.provider).catch((error: unknown) => {
          setLeaving(false);
          p.onError(readableError(error, t("Anmeldung fehlgeschlagen. Bitte versuche es erneut.")));
        });
      }}
    >
      {leaving ? <LoaderCircle size={14} className="animate-spin" /> : <ProviderLogo provider={p.provider} />}
      {p.label}
    </button>
  );
}

/** The other ways to sign in, below the form with the password. Empty while none is turned on. */
export function OtherSignIn(p: {
  /** Passkeys exist only for accounts that exist. */
  signup: boolean;
  bot: { waiting: boolean; proof: { captchaToken?: string }; renew: () => void };
  onDone: () => void;
  onError: (message: string) => void;
}) {
  const methods = useSignInMethods();
  const [busy, setBusy] = useState(false);
  if (!methods) return null;
  const passkeys = methods.passkeys && !p.signup;
  if (!passkeys && !methods.providers.length) return null;
  const withPasskey = async () => {
    p.onError("");
    setBusy(true);
    try {
      if (await signInWithPasskey(p.bot.proof)) p.onDone();
    } catch (error) {
      p.onError(readableError(error, t("Der Passkey hat nicht funktioniert. Bitte versuche es erneut.")));
    } finally {
      setBusy(false);
      p.bot.renew();
    }
  };
  return (
    <div className="other-sign-in">
      <span className="or-line">{t("oder")}</span>
      {methods.providers.map((provider) => (
        <ProviderButton
          key={provider}
          provider={provider}
          label={t("Weiter mit {0}", PROVIDER_NAMES[provider])}
          onError={p.onError}
        />
      ))}
      {passkeys && (
        <button
          type="button"
          className="secondary-button full-width"
          disabled={busy || p.bot.waiting}
          onClick={() => void withPasskey()}
        >
          {busy ? <LoaderCircle size={14} className="animate-spin" /> : <KeyRound size={14} />}
          {t("Mit Passkey anmelden")}
        </button>
      )}
      {methods.providers.length > 0 && !p.signup && (
        <p className="field-hint">
          {t("Beim ersten Mal wird damit ein Konto angelegt. Was mit deinen Daten passiert, steht in der")}{" "}
          <Link to="/datenschutz">{t("Datenschutzerklärung")}</Link>.
        </p>
      )}
    </div>
  );
}

export function CodeField(p: { value: string; onChange: (value: string) => void; autoFocus?: boolean }) {
  return (
    <label className="form-label">
      {t("Code aus deiner Authenticator-App")}
      <input
        className="field code-field"
        inputMode="numeric"
        autoComplete="one-time-code"
        required
        autoFocus={p.autoFocus}
        placeholder="123456"
        value={p.value}
        onChange={(e) => p.onChange(cleanCode(e.target.value))}
      />
    </label>
  );
}

/** Asks for the code after the first step of signing in. The studio goes on by itself afterwards. */
export function CodeForm({ onDone }: { onDone?: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await enterCode(code);
      onDone?.();
    } catch (problem) {
      setCode("");
      setError(readableError(problem, t("Der Code konnte nicht geprüft werden. Bitte versuche es erneut.")));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={(e) => void submit(e)}>
      <CodeField value={code} onChange={setCode} autoFocus />
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <button className="primary-button full-width" disabled={busy || code.length !== 6}>
        {busy ? <LoaderCircle size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
        {t("Code bestätigen")}
      </button>
      <button
        type="button"
        className="text-button"
        disabled={busy}
        onClick={() => void supabase.auth.signOut({ scope: "local" })}
      >
        <LogOut size={12} />
        {t("Abbrechen und abmelden")}
      </button>
    </form>
  );
}
