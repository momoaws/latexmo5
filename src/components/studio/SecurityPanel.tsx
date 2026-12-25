import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { KeyRound, LoaderCircle, ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { locale, t } from "@/lib/i18n";
import { readableError } from "@/lib/readable-error";
import {
  addPasskey,
  confirmCodeDevice,
  listCodeDevices,
  listPasskeys,
  removeCodeDevice,
  removePasskey,
  secondFactorReady,
  signInMethods,
  startCodeDevice,
} from "@/services/sign-in";
import { CodeField } from "./SignInMethods";

export type SecurityOptions = { codes: boolean; passkeys: boolean };

/** What the person can set up for their account; null while there is nothing to offer. */
export function useSecurityOptions(user: User | null): SecurityOptions | null {
  const [options, setOptions] = useState<SecurityOptions | null>(null);
  useEffect(() => {
    setOptions(null);
    if (!user) return;
    let gone = false;
    void Promise.all([secondFactorReady(), signInMethods()]).then(([codes, { passkeys }]) => {
      if (!gone && (codes || passkeys)) setOptions({ codes, passkeys });
    });
    return () => {
      gone = true;
    };
  }, [user]);
  return options;
}

type Item = { id: string; name: string; since: string };

function Items(p: { items: Item[] | null; empty: string; onRemove: (id: string) => Promise<void> }) {
  // Removing weakens the account, so it takes a second click.
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <ul className="project-list security-list">
      {p.items === null && <li className="project-empty">{t("Wird geladen …")}</li>}
      {p.items?.length === 0 && <li className="project-empty">{p.empty}</li>}
      {p.items?.map((item) => (
        <li key={item.id}>
          <span className="project-open">
            <strong>{item.name}</strong>
            <span>{t("seit {0}", new Date(item.since).toLocaleDateString(locale()))}</span>
          </span>
          {asking === item.id ? (
            <button
              className="danger-button"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void p.onRemove(item.id).finally(() => {
                  setBusy(false);
                  setAsking(null);
                });
              }}
            >
              {t("Wirklich entfernen")}
            </button>
          ) : (
            <button
              className="icon-button"
              aria-label={t("{0} entfernen", item.name)}
              title={t("Entfernen")}
              onClick={() => setAsking(item.id)}
            >
              <Trash2 size={13} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Loads a list and reports what goes wrong with it or with changing it. */
function useItems(load: () => Promise<Item[]>, onError: (message: string) => void) {
  const [items, setItems] = useState<Item[] | null>(null);
  const reload = useCallback(
    () =>
      load().then(setItems, (error: unknown) => {
        setItems((current) => current ?? []);
        onError(readableError(error, t("Laden fehlgeschlagen.")));
      }),
    [load, onError],
  );
  useEffect(() => void reload(), [reload]);
  return { items, reload };
}

function CodeDevices() {
  const [error, setError] = useState("");
  const { items, reload } = useItems(listCodeDevices, setError);
  const [setup, setSetup] = useState<{ id: string; image: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>) => {
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (problem) {
      setError(readableError(problem, t("Das hat nicht geklappt. Bitte versuche es erneut.")));
    } finally {
      setBusy(false);
    }
  };
  const confirm = (event: FormEvent) => {
    event.preventDefault();
    if (!setup) return;
    void run(async () => {
      await confirmCodeDevice(setup.id, code);
      setSetup(null);
      await reload();
      toast.success(t("Zwei-Faktor-Anmeldung ist eingeschaltet. Auf anderen Geräten musst du dich neu anmelden."));
    });
  };
  return (
    <section className="security-part">
      <h3>{t("Zwei-Faktor-Anmeldung")}</h3>
      <p className="field-hint">
        {t("Nach dem Anmelden fragt das Studio zusätzlich nach einem Code aus einer Authenticator-App auf deinem Handy, etwa Google Authenticator, 2FAS oder Apple Passwörter.")}
      </p>
      {setup ? (
        <form onSubmit={confirm}>
          <p className="field-hint">{t("Scanne das Bild mit deiner Authenticator-App und gib danach den Code ein, den sie zeigt.")}</p>
          <img className="code-image" src={setup.image} alt={t("QR-Code für die Authenticator-App")} />
          <p className="field-hint">
            {t("Kein Scannen möglich? Gib in der App diesen Schlüssel ein:")} <code>{setup.secret}</code>
          </p>
          <CodeField value={code} onChange={setCode} />
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          <button className="primary-button full-width" disabled={busy || code.length !== 6}>
            {busy ? <LoaderCircle size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
            {t("Einschalten")}
          </button>
          <button type="button" className="text-button" onClick={() => setSetup(null)}>
            {t("Abbrechen")}
          </button>
        </form>
      ) : (
        <>
          <Items
            items={items}
            empty={t("Noch nicht eingeschaltet.")}
            onRemove={(id) =>
              run(async () => {
                await removeCodeDevice(id);
                await reload();
              })
            }
          />
          {items?.length === 1 && (
            <p className="field-hint">
              {t("Richte ein zweites Gerät ein. Verlierst du dein einziges, kommst du nicht mehr in dein Konto.")}
            </p>
          )}
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          <button
            className="secondary-button full-width"
            disabled={busy || items === null}
            onClick={() =>
              void run(async () => {
                setCode("");
                setSetup(await startCodeDevice());
              })
            }
          >
            {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Smartphone size={14} />}
            {items?.length ? t("Weiteres Gerät einrichten") : t("Authenticator-App einrichten")}
          </button>
        </>
      )}
    </section>
  );
}

function Passkeys() {
  const [error, setError] = useState("");
  const { items, reload } = useItems(listPasskeys, setError);
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<unknown>) => {
    setError("");
    setBusy(true);
    try {
      await action();
      await reload();
    } catch (problem) {
      setError(readableError(problem, t("Das hat nicht geklappt. Bitte versuche es erneut.")));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="security-part">
      <h3>{t("Passkeys")}</h3>
      <p className="field-hint">
        {t("Damit meldest du dich ohne Passwort an, mit Fingerabdruck, Gesicht oder der PIN deines Geräts.")}
      </p>
      <Items
        items={items}
        empty={t("Noch kein Passkey eingerichtet.")}
        onRemove={(id) => run(() => removePasskey(id))}
      />
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <button className="secondary-button full-width" disabled={busy} onClick={() => void run(addPasskey)}>
        {busy ? <LoaderCircle size={14} className="animate-spin" /> : <KeyRound size={14} />}
        {t("Passkey hinzufügen")}
      </button>
    </section>
  );
}

export function SecurityPanel({ options }: { options: SecurityOptions }) {
  return (
    <>
      {options.codes && <CodeDevices />}
      {options.passkeys && <Passkeys />}
    </>
  );
}
