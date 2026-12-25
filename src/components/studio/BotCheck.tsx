import { useEffect, useRef, useState } from "react";
import { language, t } from "@/lib/i18n";
import { BOT_CHECK, loadBotCheck } from "@/services/bot-check";

/**
 * The bot check inside a form. `onToken` gets the proof to send along, or null while there is none.
 * A proof works once: change `round` after every attempt to ask for a new one.
 */
export function BotCheck({
  round,
  onToken,
}: {
  round: number;
  onToken: (token: string | null) => void;
}) {
  const place = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const report = useRef(onToken);
  report.current = onToken;
  useEffect(() => {
    if (!BOT_CHECK.siteKey) return;
    let id: string | undefined;
    let gone = false;
    report.current(null);
    setFailed(false);
    loadBotCheck()
      .then((turnstile) => {
        if (gone || !place.current) return;
        id = turnstile.render(place.current, {
          sitekey: BOT_CHECK.siteKey,
          theme: document.documentElement.dataset["theme"] === "light" ? "light" : "dark",
          language: language(),
          size: "flexible",
          callback: (token) => report.current(token),
          "expired-callback": () => report.current(null),
          "error-callback": () => setFailed(true),
        });
      })
      .catch(() => {
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
      if (id) window.turnstile?.remove(id);
    };
  }, [round]);
  if (!BOT_CHECK.siteKey) return null;
  return (
    <>
      <div ref={place} className="bot-check" />
      {failed && (
        <p className="error-text" role="alert">
          {t(
            "Die Prüfung gegen Bots konnte nicht geladen werden. Bitte Werbeblocker für diese Seite ausschalten oder später erneut versuchen.",
          )}
        </p>
      )}
    </>
  );
}

/** Token and round for one form. `waiting` is true while the form has to wait for the proof. */
export function useBotCheck() {
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  return {
    waiting: BOT_CHECK.siteKey !== "" && token === null,
    /** To be spread into the options of a sign-in call. */
    proof: token ? { captchaToken: token } : {},
    renew: () => {
      setToken(null);
      setRound((value) => value + 1);
    },
    field: <BotCheck round={round} onToken={setToken} />,
  };
}
