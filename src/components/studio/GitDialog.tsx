import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpRight, FolderGit2, GitBranch, LoaderCircle, RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { readableError } from "@/lib/readable-error";
import {
  GITHUB_CLASSIC_TOKEN_URL,
  GITHUB_TOKEN_URL,
  GITLAB,
  cleanFolder,
  commitUrl,
  gitlabTokenUrl,
  openRemote,
  parseRepo,
  repoUrl,
  type Branches,
  type GitHost,
  type GitTarget,
} from "@/services/git-remote";
import { loadGitToken, type Choice, type Conflict, type FileChange } from "@/services/git-sync";
import { isImageFile } from "@/services/assets";
import { useGit, type GitProject } from "./useGit";

const count = (number: number) => `${number} ${number === 1 ? "Datei" : "Dateien"}`;

export function GitDialog(p: {
  open: boolean;
  onClose: () => void;
  project: GitProject;
  /** Why the project cannot be synced right now, or "". */
  blocked: string;
}) {
  const git = useGit(p.project, p.open);
  return (
    <Dialog open={p.open} onOpenChange={(open) => !open && p.onClose()}>
      <DialogContent className="studio-dialog git-dialog">
        <DialogHeader>
          <DialogTitle>GitHub und GitLab</DialogTitle>
          <DialogDescription>
            {git.link
              ? "Änderungen gehen erst mit deinem Klick ins Repository, als normaler Commit."
              : "Verbinde das Projekt mit einem Repository. Es wird direkt aus deinem Browser abgeglichen."}
          </DialogDescription>
        </DialogHeader>
        {git.link ? (
          <Linked key={`${git.link.server}/${git.link.repo}`} git={git} blocked={p.blocked} />
        ) : (
          <Connect git={git} blocked={p.blocked} inCloud={p.project.projectId !== null} onClose={p.onClose} />
        )}
        {git.error && (
          <p className="error-text" role="alert">
            {git.error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

type Git = ReturnType<typeof useGit>;

function TokenHint({ host, server }: { host: GitHost; server: string }) {
  return (
    <p className="field-hint">
      {host === "github" ? (
        <>
          Den Schlüssel erstellst du{" "}
          <a href={GITHUB_TOKEN_URL} target="_blank" rel="noreferrer">
            bei GitHub
          </a>
          : dort unter „Repository access“ nur dieses Repository auswählen; das Recht „Contents: Read and write“ ist
          schon eingetragen. Gehört das Repository jemand anderem, der dich eingeladen hat, brauchst du einen{" "}
          <a href={GITHUB_CLASSIC_TOKEN_URL} target="_blank" rel="noreferrer">
            klassischen Schlüssel
          </a>
          .
        </>
      ) : (
        <>
          Den Schlüssel erstellst du{" "}
          <a href={gitlabTokenUrl(server)} target="_blank" rel="noreferrer">
            bei {server.replace(/^https:\/\//, "")}
          </a>{" "}
          mit dem Bereich „api“. Er gilt für alle deine Projekte dort. Enger geht es mit einem Projekt-Schlüssel aus den
          Einstellungen des Repositorys, falls dein GitLab das anbietet.
        </>
      )}{" "}
      Er bleibt in diesem Browser und geht nur an diesen Dienst.
    </p>
  );
}

function Connect({ git, blocked, inCloud, onClose }: { git: Git; blocked: string; inCloud: boolean; onClose: () => void }) {
  const [host, setHost] = useState<GitHost>("github");
  const [server, setServer] = useState(GITLAB);
  const [address, setAddress] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [found, setFound] = useState<(Branches & { target: GitTarget }) | null>(null);
  const [branch, setBranch] = useState("");
  const [folder, setFolder] = useState("");
  const [confirming, setConfirming] = useState(false);
  const place = parseRepo(address, host, server);
  const origin = place?.server ?? (host === "github" ? "https://github.com" : server.trim().replace(/\/+$/, ""));
  const saved = loadGitToken(origin);

  const look = async () => {
    if (!place) {
      setError("Diese Adresse passt nicht. Beispiel: name/repository oder die Adresse aus dem Browser (https://…).");
      return;
    }
    const key = token.trim() || saved;
    setBusy(true);
    setError("");
    try {
      const target: GitTarget = { ...place, branch: "", folder: "" };
      const branches = await openRemote(target, key).branches();
      git.setToken(place.server, key);
      setToken("");
      setFound({ ...branches, target });
      setBranch(branches.main);
    } catch (reason) {
      setError(readableError(reason, "Verbindung fehlgeschlagen."));
    } finally {
      setBusy(false);
    }
  };

  if (found) {
    const target = { ...found.target, branch, folder: cleanFolder(folder) };
    const working = git.busy;
    return (
      <div className="git-panel">
        <p className="git-repo">
          <FolderGit2 size={15} />
          <strong>{found.target.repo}</strong>
          <button className="text-button" onClick={() => setFound(null)}>
            Ändern
          </button>
        </p>
        {found.isPublic && (
          <p className="git-warning">Dieses Repository ist öffentlich. Alles, was du überträgst, kann jeder lesen.</p>
        )}
        {!found.canWrite && (
          <p className="git-warning">Du darfst hier nur lesen. Änderungen lassen sich holen, aber nicht übertragen.</p>
        )}
        <label>
          Branch
          <select className="field" value={branch} onChange={(e) => setBranch(e.target.value)}>
            {(found.names.length ? found.names : [found.main]).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Ordner im Repository (optional)
          <input className="field" placeholder="z. B. thesis" value={folder} onChange={(e) => setFolder(e.target.value)} />
        </label>
        {found.names.length > 0 && (
          <button
            className={confirming ? "danger-button full-width" : "primary-button full-width"}
            disabled={working}
            onClick={() => {
              // A local project exists only in this browser and would be replaced.
              if (!inCloud && !confirming) setConfirming(true);
              else void git.openRepository(target, () => {
                toast.success("Repository als Projekt geöffnet");
                onClose();
              });
            }}
          >
            {working ? <LoaderCircle size={13} className="animate-spin" /> : <ArrowDownToLine size={13} />}
            {confirming ? "Ja, das lokale Projekt ersetzen" : "Repository als Projekt öffnen"}
          </button>
        )}
        {confirming && (
          <p className="git-warning">
            Das jetzt offene Projekt liegt nur in diesem Browser und wird ersetzt. Exportiere es vorher, wenn du es
            behalten möchtest.
          </p>
        )}
        <button className="secondary-button full-width" disabled={working || Boolean(blocked)} onClick={() => void git.connect(target)}>
          <GitBranch size={13} />
          Offenes Projekt mit diesem Repository verbinden
        </button>
        <p className="field-hint">
          {blocked || "Beim Verbinden wird noch nichts übertragen. Du siehst zuerst, was sich auf welcher Seite ändert."}
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void look();
      }}
    >
      <div className="auth-tabs" role="tablist" aria-label="Anbieter">
        {(["github", "gitlab"] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={host === id}
            className={host === id ? "active" : ""}
            onClick={() => {
              setHost(id);
              setError("");
            }}
          >
            {id === "github" ? "GitHub" : "GitLab"}
          </button>
        ))}
      </div>
      {host === "gitlab" && (
        <label>
          GitLab-Server
          <input className="field" value={server} onChange={(e) => setServer(e.target.value)} />
          <span className="field-hint">Viele Hochschulen haben einen eigenen. Trag dann dessen Adresse ein.</span>
        </label>
      )}
      <label>
        Repository
        <input
          className="field"
          autoComplete="off"
          placeholder="name/repository oder https://…"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
      </label>
      <label>
        Zugangsschlüssel (Personal Access Token)
        <input
          className="field"
          type="password"
          autoComplete="off"
          placeholder={saved ? "Gespeicherter Schlüssel wird benutzt" : ""}
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
      </label>
      <TokenHint host={place?.host ?? host} server={origin} />
      <button className="primary-button full-width" disabled={busy || !address.trim() || !(token.trim() || saved)}>
        {busy && <LoaderCircle size={13} className="animate-spin" />}
        Weiter
      </button>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

const KIND: Record<FileChange["kind"], string> = { added: "neu", changed: "geändert", deleted: "gelöscht" };

function ChangeList({ title, list }: { title: string; list: FileChange[] }) {
  if (!list.length) return null;
  return (
    <section className="git-changes" aria-label={title}>
      <h4>
        {title} <span>{count(list.length)}</span>
      </h4>
      <ul>
        {list.map((item) => (
          <li key={item.file}>
            <span>{item.file}</span>
            <small data-kind={item.kind}>{KIND[item.kind]}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ConflictCard({ item, choice, onChoose }: { item: Conflict; choice: Choice | undefined; onChoose: (choice: Choice) => void }) {
  const image = isImageFile(item.file);
  const side = (label: string, id: Choice, text: string | null) => (
    <button type="button" className="git-side" aria-pressed={choice === id} onClick={() => onChoose(id)}>
      <strong>{label}</strong>
      {text === null ? (
        <em>{item.kind === "file" ? "Datei gelöscht" : "Stelle gelöscht"}</em>
      ) : image ? (
        /^data:image/.test(text) ? <img src={text} alt="" /> : <em>Abbildung</em>
      ) : (
        <code>{text.length > 1200 ? `${text.slice(0, 1200)} …` : text || "(leer)"}</code>
      )}
    </button>
  );
  return (
    <div className="git-conflict" role="group" aria-label={`Entscheidung für ${item.file}`}>
      <p>{item.file}</p>
      <div>
        {side("Deine Fassung", "mine", item.mine)}
        {side("Aus dem Repository", "theirs", item.theirs)}
      </div>
      {item.kind === "text" && item.mine && item.theirs && (
        <button type="button" className="text-button" aria-pressed={choice === "both"} onClick={() => onChoose("both")}>
          {choice === "both" ? "✓ " : ""}Beide behalten, deine zuerst
        </button>
      )}
    </div>
  );
}

function Linked({ git, blocked }: { git: Git; blocked: string }) {
  const link = git.link as NonNullable<Git["link"]>;
  const { plan } = git;
  const [message, setMessage] = useState("");
  const [token, setToken] = useState("");
  const [renewing, setRenewing] = useState(false);
  const missing = !loadGitToken(link.server);
  useEffect(() => {
    if (/Zugangsschlüssel/.test(git.error)) setRenewing(true);
  }, [git.error]);
  const open = plan?.conflicts.filter((item) => !git.choices[item.id]).length ?? 0;
  const inStep = plan && !plan.incoming.length && !plan.outgoing.length && !plan.conflicts.length;
  const report = (sent: number, received: number) => {
    setMessage("");
    toast.success(
      [received ? `${count(received)} geholt` : "", sent ? `${count(sent)} übertragen` : ""].filter(Boolean).join(", ") ||
        "Alles ist auf demselben Stand",
    );
  };

  return (
    <div className="git-panel">
      <p className="git-repo">
        <FolderGit2 size={15} />
        <a href={repoUrl(link)} target="_blank" rel="noreferrer">
          <strong>{link.repo}</strong>
          <ArrowUpRight size={11} />
        </a>
        <span>
          <GitBranch size={11} />
          {link.branch}
          {link.folder ? ` · ${link.folder}/` : ""}
        </span>
      </p>

      {(missing || renewing) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            git.setToken(link.server, token.trim());
            setToken("");
            setRenewing(false);
            void git.refresh();
          }}
        >
          <label>
            Neuer Zugangsschlüssel
            <input className="field" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
          </label>
          <TokenHint host={link.host} server={link.server} />
          <button className="secondary-button full-width" disabled={!token.trim() || git.busy}>
            Schlüssel speichern
          </button>
        </form>
      )}

      {!plan && git.busy && (
        <p className="git-state" role="status">
          <LoaderCircle size={13} className="animate-spin" />
          Vergleiche mit dem Repository …
        </p>
      )}
      {plan && (
        <>
          {inStep && (
            <p className="git-state" role="status">
              Projekt und Repository sind auf demselben Stand.
              {git.commit && (
                <a href={commitUrl(link, git.commit)} target="_blank" rel="noreferrer">
                  Letzten Commit ansehen
                  <ArrowUpRight size={11} />
                </a>
              )}
            </p>
          )}
          <ChangeList title="Aus dem Repository" list={plan.incoming} />
          <ChangeList title="Von dir" list={plan.outgoing} />
          {plan.conflicts.length > 0 && (
            <section aria-label="Auf beiden Seiten geändert">
              <h4 className="git-conflict-title">Auf beiden Seiten geändert: Was soll gelten?</h4>
              {plan.conflicts.map((item) => (
                <ConflictCard
                  key={item.id}
                  item={item}
                  choice={git.choices[item.id]}
                  onChoose={(choice) => git.choose(item.id, choice)}
                />
              ))}
            </section>
          )}
          {plan.skipped.length > 0 && (
            <details className="field-hint">
              <summary>Nicht Teil des Projekts, bleibt im Repository unverändert: {count(plan.skipped.length)}</summary>
              {plan.skipped.slice(0, 50).join(", ")}
            </details>
          )}
          {!inStep && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void git.sync({ push: true, message }, report);
              }}
            >
              {(plan.outgoing.length > 0 || plan.conflicts.length > 0) && (
                <label>
                  Was hast du geändert? (optional)
                  <input className="field" maxLength={200} value={message} onChange={(e) => setMessage(e.target.value)} />
                </label>
              )}
              <button className="primary-button full-width" disabled={git.busy || open > 0 || Boolean(blocked)}>
                <RefreshCw size={13} className={git.busy ? "animate-spin" : ""} />
                {open > 0 ? `Noch ${open} ${open === 1 ? "Stelle" : "Stellen"} zu entscheiden` : git.busy ? "Abgleich läuft …" : "Abgleichen"}
              </button>
              {(plan.incoming.length > 0 || plan.conflicts.length > 0) && plan.outgoing.length > 0 && (
                <button
                  type="button"
                  className="secondary-button full-width"
                  disabled={git.busy || open > 0 || Boolean(blocked)}
                  onClick={() => void git.sync({ push: false, message: "" }, report)}
                >
                  <ArrowDownToLine size={13} />
                  Nur holen, nichts übertragen
                </button>
              )}
            </form>
          )}
        </>
      )}
      {blocked && <p className="field-hint">{blocked}</p>}
      <div className="git-foot">
        <button className="text-button" disabled={git.busy || missing} onClick={() => void git.refresh()}>
          <RefreshCw size={11} />
          Neu vergleichen
        </button>
        <button className="text-button" onClick={() => setRenewing(!renewing)}>
          Schlüssel ändern
        </button>
        <button
          className="text-button"
          disabled={git.busy}
          onClick={() => {
            git.setToken(link.server, "");
            git.disconnect();
            toast.success("Verbindung getrennt und Schlüssel gelöscht. Projekt und Repository bleiben, wie sie sind.");
          }}
        >
          <Unplug size={11} />
          Trennen
        </button>
      </div>
    </div>
  );
}
