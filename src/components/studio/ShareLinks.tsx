import { useEffect, useState } from "react";
import { Copy, Link2, Link2Off, LoaderCircle, LogIn } from "lucide-react";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { readableError } from "@/lib/readable-error";
import type { ProjectShare, ShareRole } from "@/services/cloud";
import {
  createLink,
  linkAddress,
  listLinks,
  revokeLink,
  type LinkInfo,
  type ProjectLink,
} from "@/services/project-links";

const LINKS: Array<{ role: ShareRole; label: string }> = [
  { role: "viewer", label: "Nur lesen" },
  { role: "commenter", label: "Nur kommentieren" },
  { role: "editor", label: "Darf bearbeiten" },
];

/** One link per kind of access, for the owner. Nothing shows while the database has no links. */
export function ShareLinks(p: {
  projectId: string;
  shares: ProjectShare[];
  /** People who came through a link may have been removed with it. */
  onChanged: () => void;
}) {
  const { projectId } = p;
  const [links, setLinks] = useState<ProjectLink[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** The link that is about to be switched off while people have come through it. */
  const [ending, setEnding] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setLinks(null);
    setEnding(null);
    setError("");
    listLinks(projectId)
      .then((list) => !cancelled && setLinks(list))
      .catch((e: unknown) => {
        if (!cancelled) setError(readableError(e, t("Links konnten nicht geladen werden.")));
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(readableError(e, t("Das hat nicht geklappt.")));
    } finally {
      setBusy(false);
    }
  };
  const copy = (link: ProjectLink, asked = true) =>
    navigator.clipboard
      .writeText(linkAddress(window.location.origin, link.token))
      .then(() => toast.success(t("Link kopiert")))
      // A new link stands in its field anyway.
      .catch(() => asked && toast.error(t("Kopieren nicht möglich. Bitte den Link markieren und kopieren.")));
  const end = (link: ProjectLink, remove: boolean) =>
    run(async () => {
      await revokeLink(link.id, remove);
      setLinks((list) => (list ?? []).filter((item) => item.id !== link.id));
      setEnding(null);
      p.onChanged();
      toast.success(t("Der Link ist abgeschaltet"));
    });

  if (!links) return error ? <p className="error-text" role="alert">{error}</p> : null;
  return (
    <>
      <div className="sidebar-section-label offer-label">{t("PER LINK TEILEN")}</div>
      <ul className="project-list share-links">
        {LINKS.map(({ role, label }) => {
          const link = links.find((item) => item.role === role);
          const through = link ? p.shares.filter((share) => share.link_id === link.id).length : 0;
          return (
            <li key={role}>
              <span className="share-link-role">{t(label)}</span>
              {link ? (
                <>
                  <input
                    className="field"
                    readOnly
                    aria-label={t("Link: {0}", t(label))}
                    value={linkAddress(window.location.origin, link.token)}
                    onFocus={(event) => event.target.select()}
                  />
                  <button
                    className="icon-button"
                    aria-label={t("Link kopieren: {0}", t(label))}
                    title={t("Link kopieren")}
                    onClick={() => void copy(link)}
                  >
                    <Copy size={13} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label={t("Link abschalten: {0}", t(label))}
                    title={t("Link abschalten")}
                    disabled={busy}
                    onClick={() => (through ? setEnding(link.id) : void end(link, false))}
                  >
                    <Link2Off size={13} />
                  </button>
                </>
              ) : (
                <button
                  className="secondary-button"
                  aria-label={t("Link erstellen: {0}", t(label))}
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const next = await createLink(projectId, role);
                      setLinks((list) => [...(list ?? []), next]);
                      await copy(next, false);
                    })
                  }
                >
                  <Link2 size={13} />
                  {t("Link erstellen")}
                </button>
              )}
              {link && ending === link.id && (
                <div className="share-question" role="alertdialog" aria-label={t("Link abschalten")}>
                  <p>
                    {through === 1
                      ? t("Über diesen Link ist eine Person dazugekommen. Soll sie Zugriff behalten?")
                      : t("Über diesen Link sind {0} Personen dazugekommen. Sollen sie Zugriff behalten?", through)}
                  </p>
                  <div className="dialog-actions">
                    <button className="text-button" disabled={busy} onClick={() => setEnding(null)}>
                      {t("Abbrechen")}
                    </button>
                    <button className="secondary-button" disabled={busy} onClick={() => void end(link, true)}>
                      {t("Zugriff entziehen")}
                    </button>
                    <button className="primary-button" autoFocus disabled={busy} onClick={() => void end(link, false)}>
                      {t("Zugriff behalten")}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p className="error-text" role="alert">{error}</p>}
      <p className="field-hint">
        {t("Wer einen Link hat und ein Konto besitzt oder anlegt, kommt damit ohne Einladung ins Projekt. Ein abgeschalteter Link öffnet nichts mehr.")}
      </p>
    </>
  );
}

const ALLOWED: Record<ShareRole, string> = {
  editor: "Du kannst den Text bearbeiten.",
  commenter: "Du kannst lesen, kommentieren und Änderungen vorschlagen.",
  viewer: "Du kannst den Text lesen.",
};

/** Asks before joining, because the owner sees the address afterwards. */
export function JoinForm(p: { info: LinkInfo; busy: boolean; onJoin: () => void; onCancel: () => void }) {
  return (
    <>
      <p className="join-title">
        <strong>{p.info.title}</strong>
        {p.info.owner && <span>{t("von {0}", p.info.owner)}</span>}
      </p>
      <p className="field-hint">
        {t(ALLOWED[p.info.role])}{" "}
        {t("Wem das Projekt gehört und wer dazu eingeladen wurde, sieht danach deine E-Mail-Adresse.")}
      </p>
      <button className="primary-button full-width" autoFocus disabled={p.busy} onClick={p.onJoin}>
        {p.busy ? <LoaderCircle size={14} className="animate-spin" /> : <LogIn size={14} />}
        {t("Beitreten und öffnen")}
      </button>
      <button className="secondary-button full-width" disabled={p.busy} onClick={p.onCancel}>
        {t("Nicht beitreten")}
      </button>
    </>
  );
}
