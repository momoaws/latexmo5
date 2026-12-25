import { t, usePageLanguage } from "@/lib/i18n";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { CodeForm } from "@/components/studio/SignInMethods";
import { needsCode } from "@/services/sign-in";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: t("Neues Passwort festlegen — LaTeX AI Studio") },
      { name: "description", content: "Lege ein neues Passwort für dein Konto im LaTeX AI Studio fest." },
      { property: "og:title", content: "Neues Passwort festlegen — LaTeX AI Studio" },
      { property: "og:description", content: "Lege ein neues Passwort für dein Konto im LaTeX AI Studio fest." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  usePageLanguage();
  // The link in the email signs the person in; only then a new password can be set.
  const [state, setState] = useState<"checking" | "code" | "ready" | "invalid" | "done">("checking");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let settled = false;
    const ready = (session: Session) => {
      settled = true;
      // With a second factor, Supabase changes the password only after its code.
      const next = needsCode(session) ? "code" : "ready";
      setState((current) => (current === "done" ? current : next));
    };
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "MFA_CHALLENGE_VERIFIED")) ready(session);
      else if (event === "SIGNED_OUT") setState("invalid");
    });
    void supabase.auth.getSession().then(({ data: current }) => {
      if (current.session) ready(current.session);
    });
    const timer = window.setTimeout(() => {
      if (!settled) setState("invalid");
    }, 6000);
    return () => {
      window.clearTimeout(timer);
      data.subscription.unsubscribe();
    };
  }, []);

  const submit = async () => {
    setError("");
    if (password.length < 8) return setError(t("Das Passwort muss mindestens 8 Zeichen lang sein."));
    if (password !== repeat) return setError(t("Die beiden Passwörter stimmen nicht überein."));
    setBusy(true);
    const result = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (result.error)
      setError(
        /different from the old/i.test(result.error.message)
          ? t("Bitte wähle ein Passwort, das sich vom bisherigen unterscheidet.")
          : /weak|pwned|leaked/i.test(result.error.message)
            ? t("Dieses Passwort ist zu unsicher. Bitte wähle ein anderes.")
            : t("Das Passwort konnte nicht geändert werden. Bitte fordere einen neuen Link an."),
      );
    else setState("done");
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 text-sm text-foreground">
      <div className="w-full max-w-sm rounded-lg border border-border bg-card p-6">
        <h1 className="text-lg font-semibold">{t("Neues Passwort festlegen")}</h1>
        {state === "checking" && <p className="mt-3 text-muted-foreground">{t("Link wird geprüft …")}</p>}
        {state === "invalid" && (
          <>
            <p className="mt-3 text-muted-foreground">{t("Dieser Link ist ungültig oder abgelaufen. Fordere in der Anmeldung unter „Passwort vergessen?“ einen neuen an.")}</p>
            <Link to="/studio" className="primary-button full-width mt-4">{t("Zum Studio")}</Link>
          </>
        )}
        {state === "done" && (
          <>
            <p className="mt-3 text-muted-foreground" role="status">{t("Dein Passwort ist geändert und du bist angemeldet.")}</p>
            <Link to="/studio" className="primary-button full-width mt-4">{t("Weiter zum Studio")}</Link>
          </>
        )}
        {state === "code" && (
          <div className="mt-3">
            <CodeForm />
          </div>
        )}
        {state === "ready" && (
          <form
            className="mt-3"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <label className="form-label">{t("Neues Passwort")}<input
                className="field"
                type="password"
                required
                autoComplete="new-password"
                placeholder={t("Mindestens 8 Zeichen")}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <label className="form-label">{t("Passwort wiederholen")}<input
                className="field"
                type="password"
                required
                autoComplete="new-password"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
              />
            </label>
            {error && (
              <p className="error-text" role="alert">
                {error}
              </p>
            )}
            <button className="primary-button full-width" disabled={busy || !password || !repeat}>{t("Passwort speichern")}</button>
          </form>
        )}
      </div>
    </main>
  );
}
