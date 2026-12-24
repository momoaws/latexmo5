import { locale, t } from "@/lib/i18n";
import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  Check,
  Cloud,
  CloudUpload,
  Copy,
  FolderInput,
  FolderOpen,
  LoaderCircle,
  LogIn,
  LogOut,
  Mail,
  MailCheck,
  Pencil,
  Plus,
  Trash2,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { readableError } from "@/lib/readable-error";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { resizeAvatar } from "@/services/assets";
import type { LocalProjectMeta } from "@/services/local-projects";
import {
  addShare,
  changeShareRole,
  authErrorMessage,
  inviteEmail,
  listShares,
  removeShare,
  sendInvite,
  type CloudProjectMeta,
  type Profile,
  type ProjectShare,
  type ShareRole,
} from "@/services/cloud";

export type AccountDialog = "auth" | "projects" | "profile" | "share" | "delete" | null;

export function initials(profile: Profile, user: User): string {
  const source = profile.display_name.trim() || user.email || "?";
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return (
    (parts[0]?.[0] ?? "?") + (profile.display_name.trim() ? (parts[1]?.[0] ?? "") : "")
  ).toUpperCase();
}

export function Avatar({ profile, user }: { profile: Profile; user: User }) {
  return profile.avatar_url ? (
    <img className="account-avatar" src={profile.avatar_url} alt="" />
  ) : (
    <span className="account-avatar">{initials(profile, user)}</span>
  );
}

export function AccountMenu(p: {
  user: User | null;
  ready: boolean;
  profile: Profile;
  onOpen: (dialog: Exclude<AccountDialog, null>) => void;
  onSignOut: () => void;
}) {
  if (!p.ready) return <span className="account-placeholder" aria-hidden="true" />;
  if (!p.user)
    return (
      <button className="header-login" onClick={() => p.onOpen("auth")}>
        <LogIn size={12} />{t("Anmelden")}</button>
    );
  const user = p.user;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="account-button" aria-label={t("Konto")}>
          <Avatar profile={p.profile} user={user} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="account-label">
          {p.profile.display_name.trim() && <strong>{p.profile.display_name}</strong>}
          <span>{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => p.onOpen("projects")}>
          <FolderOpen />{t("Meine Projekte")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => p.onOpen("share")}>
          <Users />{t("Projekt teilen")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => p.onOpen("profile")}>
          <UserRound />{t("Profil bearbeiten")}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={p.onSignOut}>
          <LogOut />{t("Abmelden")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AuthForm({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [resetSent, setResetSent] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const submit = async () => {
    setError("");
    if (mode === "signup" && password.length < 8) {
      setError(t("Das Passwort muss mindestens 8 Zeichen lang sein."));
      return;
    }
    setLoading(true);
    try {
      if (mode === "forgot") {
        const result = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (result.error) setError(authErrorMessage(result.error));
        else setResetSent(true);
      } else if (mode === "login") {
        const result = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (result.error) setError(authErrorMessage(result.error));
        else onDone();
      } else {
        const result = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (result.error) setError(authErrorMessage(result.error));
        else if (result.data.user?.identities?.length === 0)
          setError(t("Für diese E-Mail-Adresse gibt es bereits ein Konto. Bitte melde dich an."));
        else if (result.data.session) onDone();
        else setSent(true); // not signed in until the link in the confirmation email is opened
      }
    } catch {
      setError(t("Keine Verbindung zum Server. Bitte Internetverbindung prüfen."));
    } finally {
      setLoading(false);
    }
  };

  if (resetSent)
    return (
      <div className="auth-sent" role="status">
        <MailCheck size={26} />
        <strong>{t("Schau in dein Postfach.")}</strong>
        <p>{t("Falls es ein Konto für")}{" "}<b>{email.trim()}</b>{" "}{t("gibt, haben wir einen Link zum Zurücksetzen des Passworts geschickt.")}</p>
        <button
          className="secondary-button full-width"
          onClick={() => {
            setResetSent(false);
            setMode("login");
            setPassword("");
          }}
        >{t("Zur Anmeldung")}</button>
      </div>
    );

  if (sent)
    return (
      <div className="auth-sent" role="status">
        <MailCheck size={26} />
        <strong>{t("Fast geschafft – bitte bestätige deine E-Mail.")}</strong>
        <p>{t("Wir haben einen Bestätigungslink an")}{" "}<b>{email.trim()}</b>{" "}{t("geschickt. Öffne ihn, danach bist du angemeldet.")}</p>
        <button
          className="secondary-button full-width"
          onClick={() => {
            setSent(false);
            setMode("login");
            setPassword("");
          }}
        >{t("Zur Anmeldung")}</button>
      </div>
    );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="auth-tabs" role="tablist">
        {(["login", "signup"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={mode === tab || (tab === "login" && mode === "forgot")}
            className={mode === tab || (tab === "login" && mode === "forgot") ? "active" : ""}
            onClick={() => {
              setMode(tab);
              setError("");
            }}
          >
            {tab === "login" ? t("Anmelden") : t("Registrieren")}
          </button>
        ))}
      </div>
      <label className="form-label">{t("E-Mail")}<input
          className="field"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={t("name@beispiel.de")}
        />
      </label>
      {mode === "forgot" ? (
        <p className="field-hint">{t("Gib deine E-Mail-Adresse ein. Wir schicken dir einen Link, mit dem du ein neues Passwort festlegst.")}</p>
      ) : (
        <label className="form-label">{t("Passwort")}<input
            className="field"
            type="password"
            required
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === "signup" ? t("Mindestens 8 Zeichen") : t("Dein Passwort")}
          />
        </label>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <button
        className="primary-button full-width"
        disabled={loading || !email || (mode !== "forgot" && !password)}
      >
        {loading ? <LoaderCircle size={14} className="animate-spin" /> : <LogIn size={14} />}
        {mode === "login" ? t("Anmelden") : mode === "signup" ? t("Konto erstellen") : t("Link zum Zurücksetzen senden")}
      </button>
      {mode !== "signup" && (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setMode(mode === "forgot" ? "login" : "forgot");
            setError("");
          }}
        >
          {mode === "forgot" ? t("Zurück zur Anmeldung") : t("Passwort vergessen?")}
        </button>
      )}
      <p className="field-hint">{t("Ohne Konto bleibt alles wie bisher: Dein Projekt wird lokal in diesem Browser gespeichert.")}{mode === "signup" && (
          <>{" "}{t("Was mit deinen Daten passiert, steht in der")}{" "}<Link to="/datenschutz">{t("Datenschutzerklärung")}</Link>.
          </>
        )}
      </p>
    </form>
  );
}

/** Stands for the open local project, which the workspace itself holds. */
export const OPEN_PROJECT = "open";

type LocalProjects = {
  /** The projects of this browser that are not open. */
  projects: LocalProjectMeta[];
  /** The title of the open project, or null when it is a cloud project. */
  openTitle: string | null;
  busy: boolean;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
};

function ProjectList(p: {
  userId: string;
  projects: CloudProjectMeta[];
  activeId: string | null;
  busy: boolean;
  onOpen: (id: string) => void;
  /** Without it the list has no button for a new project. */
  onCreate?: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const date = (value: string) =>
    new Date(value).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" });
  return (
    <>
      <ul className="project-list">
        {p.projects.map((project) => {
          const shared = project.user_id !== p.userId;
          return (
            <li key={project.id} className={project.id === p.activeId ? "active" : ""}>
              {editing === project.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    p.onRename(project.id, title);
                    setEditing(null);
                  }}
                >
                  <input
                    className="field"
                    autoFocus
                    aria-label={t("Neuer Projektname")}
                    value={title}
                    maxLength={120}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                  <button className="icon-button" aria-label={t("Namen speichern")}>
                    <Check size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={t("Umbenennen abbrechen")}
                    onClick={() => setEditing(null)}
                  >
                    <X size={14} />
                  </button>
                </form>
              ) : confirm === project.id ? (
                <div className="project-confirm">
                  <span>
                    {shared
                      ? t("„{0}“ verlassen? Für die anderen bleibt es erhalten.", project.title)
                      : t("„{0}“ endgültig löschen?", project.title)}
                  </span>
                  <button className="secondary-button" onClick={() => setConfirm(null)}>{t("Abbrechen")}</button>
                  <button
                    className="danger-button"
                    disabled={p.busy}
                    onClick={() => {
                      p.onDelete(project.id);
                      setConfirm(null);
                    }}
                  >
                    {shared ? t("Verlassen") : t("Löschen")}
                  </button>
                </div>
              ) : (
                <>
                  <button
                    className="project-open"
                    disabled={p.busy || project.id === p.activeId}
                    onClick={() => p.onOpen(project.id)}
                  >
                    <strong>{project.title}</strong>
                    <span>
                      {project.id === p.activeId && (project.id === OPEN_PROJECT ? t("Geöffnet") : t("Geöffnet · "))}
                      {shared ? t("Mit dir geteilt · ") : ""}
                      {project.updated_at && date(project.updated_at)}
                    </span>
                  </button>
                  <button
                    className="icon-button"
                    aria-label={t("{0} umbenennen", project.title)}
                    onClick={() => {
                      setTitle(project.title);
                      setEditing(project.id);
                    }}
                  >
                    <Pencil size={13} />
                  </button>
                  {project.id !== OPEN_PROJECT && (
                    <button
                      className="icon-button"
                      aria-label={shared ? t("{0} verlassen", project.title) : t("{0} löschen", project.title)}
                      onClick={() => setConfirm(project.id)}
                    >
                      {shared ? <LogOut size={13} /> : <Trash2 size={13} />}
                    </button>
                  )}
                </>
              )}
            </li>
          );
        })}
        {!p.projects.length && <li className="project-empty">{t("Noch keine Projekte in der Cloud.")}</li>}
      </ul>
      {p.onCreate && (
        <button className="primary-button full-width" disabled={p.busy} onClick={p.onCreate}>
          {p.busy ? <LoaderCircle size={14} className="animate-spin" /> : <Plus size={14} />}{t("Neues Projekt")}</button>
      )}
    </>
  );
}

function LocalProjectList(p: { local: LocalProjects; create: boolean }) {
  const { projects, openTitle, onCreate, ...rest } = p.local;
  const rows = projects.map((project) => ({ ...project, user_id: "" }));
  return (
    <ProjectList
      {...rest}
      userId=""
      projects={
        openTitle === null
          ? rows
          : [{ id: OPEN_PROJECT, title: openTitle, updated_at: "", user_id: "" }, ...rows]
      }
      activeId={OPEN_PROJECT}
      {...(p.create ? { onCreate } : {})}
    />
  );
}

/** The text an owner sends to an invited person, by link or from their own mail program. */
export function invitationText(
  inviter: string,
  title: string,
  email: string,
  link: string,
): string {
  return t("{0} lädt dich ein, am LaTeX-Projekt „{1}“ mitzuarbeiten.\n\nÖffne {2} und melde dich mit der Adresse {3} an oder registriere dich damit. Das Projekt findest du danach unter „Meine Projekte“.", inviter, title, link, email);
}

const ROLES: Array<{ value: ShareRole; label: string }> = [
  { value: "editor", label: "Darf bearbeiten" },
  { value: "commenter", label: "Nur kommentieren" },
  { value: "viewer", label: "Nur lesen" },
];

function RoleSelect(p: { label: string; value: ShareRole; onChange: (role: ShareRole) => void }) {
  return (
    <select
      className="field role-select"
      aria-label={p.label}
      value={p.value}
      onChange={(e) => p.onChange(e.target.value as ShareRole)}
    >
      {ROLES.map((role) => (
        <option key={role.value} value={role.value}>
          {t(role.label)}
        </option>
      ))}
    </select>
  );
}

function ShareForm(p: {
  user: User | null;
  profile: Profile;
  projectId: string | null;
  owner: boolean;
  title: string;
  busy: boolean;
  onSignIn: () => void;
  onSaveToCloud: () => void;
}) {
  const [shares, setShares] = useState<ProjectShare[] | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareRole>("editor");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const { user, projectId } = p;
  useEffect(() => {
    setShares(null);
    setError("");
    if (!user || !projectId) return;
    let cancelled = false;
    listShares(projectId)
      .then((list) => !cancelled && setShares(list))
      .catch((e: unknown) => {
        if (cancelled) return;
        setShares([]);
        setError(readableError(e, t("Einladungen konnten nicht geladen werden.")));
      });
    return () => {
      cancelled = true;
    };
  }, [user, projectId]);

  if (!user)
    return (
      <>
        <p className="field-hint">{t("Zum Teilen brauchst du ein Konto. Danach lädst du andere per E-Mail-Adresse ein und ihr arbeitet am selben Projekt.")}</p>
        <button className="primary-button full-width" onClick={p.onSignIn}>
          <LogIn size={14} />{t("Anmelden oder registrieren")}</button>
      </>
    );
  if (!projectId)
    return (
      <>
        <p className="field-hint">{t("Dieses Projekt liegt bisher nur in diesem Browser. Speichere es zuerst in der Cloud, dann kannst du andere dazu einladen.")}</p>
        <button className="primary-button full-width" disabled={p.busy} onClick={p.onSaveToCloud}>
          {p.busy ? <LoaderCircle size={14} className="animate-spin" /> : <CloudUpload size={14} />}{t("„{0}“ in der Cloud speichern", p.title)}</button>
      </>
    );

  const text = (address: string) =>
    invitationText(
      p.profile.display_name.trim() || user.email || t("Jemand"),
      p.title,
      address,
      `${window.location.origin}/studio?einladung=1`,
    );
  const invite = async () => {
    const checked = inviteEmail(
      email,
      user.email,
      (shares ?? []).map((share) => share.email),
    );
    if ("error" in checked) {
      setError(checked.error);
      return;
    }
    setError("");
    setWorking(true);
    try {
      const share = await addShare(projectId, checked.email, role);
      setShares((list) => [...(list ?? []), share]);
      setEmail("");
      // Until a sender domain is set up the server says "off" and the invitation is sent by hand.
      const mail = await sendInvite(share.id).catch(() => "off" as const);
      if (mail === "sent") toast.success(t("Eingeladen. Die E-Mail an {0} ist unterwegs.", share.email));
      else toast.success(t("Eingeladen. Schicke der Person jetzt die Einladung."));
    } catch (e) {
      setError(readableError(e, t("Einladen fehlgeschlagen.")));
    } finally {
      setWorking(false);
    }
  };

  return (
    <>
      {p.owner ? (
        <form
          className="share-invite"
          onSubmit={(e) => {
            e.preventDefault();
            void invite();
          }}
        >
          <input
            className="field"
            type="email"
            required
            aria-label={t("E-Mail-Adresse der Person")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t("name@beispiel.de")}
          />
          <RoleSelect label={t("Zugriff der Person")} value={role} onChange={setRole} />
          <button className="primary-button" disabled={working || !email.trim()}>
            {working ? <LoaderCircle size={14} className="animate-spin" /> : <Plus size={14} />}{t("Einladen")}</button>
        </form>
      ) : (
        <p className="field-hint">{t("Du bist zu diesem Projekt eingeladen. Nur die Person, der es gehört, kann weitere einladen.")}</p>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <div className="sidebar-section-label offer-label">{t("MIT ZUGRIFF")}</div>
      <ul className="project-list share-list">
        {shares === null && <li className="project-empty">{t("Wird geladen …")}</li>}
        {shares?.length === 0 && <li className="project-empty">{t("Noch niemand eingeladen.")}</li>}
        {shares?.map((share) => (
          <li key={share.id}>
            <span className="share-email">{share.email}</span>
            {!p.owner && (
              <span className="share-role">
                {ROLES.find((item) => item.value === share.role)?.label}
              </span>
            )}
            {p.owner && (
              <>
                <RoleSelect
                  label={t("Zugriff von {0}", share.email)}
                  value={share.role}
                  onChange={(next) =>
                    void changeShareRole(share.id, next)
                      .then(() =>
                        setShares((list) =>
                          (list ?? []).map((s) => (s.id === share.id ? { ...s, role: next } : s)),
                        ),
                      )
                      .catch((e: unknown) =>
                        setError(e instanceof Error ? e.message : t("Zugriff ändern fehlgeschlagen.")),
                      )
                  }
                />
                <button
                  className="icon-button"
                  aria-label={t("Einladung für {0} kopieren", share.email)}
                  title={t("Einladungstext kopieren")}
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(text(share.email))
                      .then(() => toast.success(t("Einladung kopiert")))
                      .catch(() => toast.error(t("Kopieren nicht möglich. Bitte per E-Mail senden.")))
                  }
                >
                  <Copy size={13} />
                </button>
                <a
                  className="icon-button"
                  aria-label={t("Einladung an {0} per E-Mail senden", share.email)}
                  title={t("Im Mailprogramm öffnen")}
                  href={`mailto:${share.email}?subject=${encodeURIComponent(
                    t("Einladung zum Projekt „{0}“", p.title),
                  )}&body=${encodeURIComponent(text(share.email))}`}
                >
                  <Mail size={13} />
                </a>
                <button
                  className="icon-button"
                  aria-label={t("{0} entfernen", share.email)}
                  title={t("Zugriff entfernen")}
                  onClick={() =>
                    void removeShare(share.id)
                      .then(() =>
                        setShares((list) => (list ?? []).filter((s) => s.id !== share.id)),
                      )
                      .catch((e: unknown) =>
                        setError(readableError(e, t("Entfernen fehlgeschlagen."))),
                      )
                  }
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="field-hint">{t("Eingeladene melden sich mit genau dieser E-Mail-Adresse an oder registrieren sich damit. Danach finden sie das Projekt unter „Meine Projekte“. Wer kommentieren darf, kann auch Änderungen vorschlagen, über die du entscheidest.")}</p>
    </>
  );
}

function ProfileForm(p: {
  user: User;
  profile: Profile;
  busy: boolean;
  onSave: (profile: Profile) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(p.profile.display_name);
  const [avatar, setAvatar] = useState(p.profile.avatar_url);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setName(p.profile.display_name);
    setAvatar(p.profile.avatar_url);
  }, [p.profile]);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        p.onSave({ display_name: name, avatar_url: avatar });
      }}
    >
      <div className="profile-avatar-row">
        <Avatar profile={{ display_name: name, avatar_url: avatar }} user={p.user} />
        <div>
          <button type="button" className="secondary-button" onClick={() => input.current?.click()}>{t("Profilbild wählen")}</button>
          {avatar && (
            <button type="button" className="text-button" onClick={() => setAvatar(null)}>{t("Entfernen")}</button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          aria-label={t("Profilbild auswählen")}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            setError("");
            resizeAvatar(file)
              .then(setAvatar)
              .catch(() => setError(t("Dieses Bild konnte nicht gelesen werden.")));
          }}
        />
      </div>
      <label className="form-label">{t("Anzeigename")}<input
          className="field"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("Wie sollen wir dich nennen?")}
        />
      </label>
      <label className="form-label">{t("E-Mail")}<input className="field" value={p.user.email ?? ""} readOnly disabled />
      </label>
      {error && <p className="error-text">{error}</p>}
      <button className="primary-button full-width" disabled={p.busy}>
        {p.busy ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}{t("Profil speichern")}</button>
      <button type="button" className="text-button" disabled={p.busy} onClick={p.onDelete}>
        <Trash2 size={12} />{t("Konto löschen")}</button>
    </form>
  );
}

function DeleteAccountForm(p: {
  user: User;
  projects: CloudProjectMeta[];
  busy: boolean;
  onDelete: (password: string, wipe: boolean) => Promise<void>;
  onCancel: () => void;
}) {
  const [password, setPassword] = useState("");
  const [wipe, setWipe] = useState(false);
  const [error, setError] = useState("");
  const own = p.projects.filter((project) => project.user_id === p.user.id);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        p.onDelete(password, wipe).catch((problem: unknown) =>
          setError(readableError(problem, t("Das Konto konnte nicht gelöscht werden."))),
        );
      }}
    >
      <ul className="delete-facts">
        <li>
          {own.length === 0
            ? t("Du hast keine eigenen Projekte in der Cloud.")
            : own.length === 1
              ? t("Dein Projekt „{0}“ wird gelöscht, auch für alle, die du eingeladen hast.", own[0]?.title)
              : t("Deine {0} Projekte werden gelöscht, auch für alle, die du eingeladen hast.", own.length)}
        </li>
        <li>{t("In Projekten anderer bleiben deine Beiträge stehen, Kommentare und Vorschläge ohne deinen Namen.")}</li>
        {own.length > 0 && (
          <li>{t("Was du behalten willst, exportiere vorher über „Exportieren“ als ZIP.")}</li>
        )}
      </ul>
      <label className="form-label">{t("Passwort zur Bestätigung")}<input
          className="field"
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <label className="delete-wipe">
        <input type="checkbox" checked={wipe} onChange={(e) => setWipe(e.target.checked)} />
        <span>{t("Auch alles in diesem Browser löschen: alle lokalen Projekte, API-Schlüssel und Einstellungen")}</span>
      </label>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <button className="danger-button full-width" disabled={p.busy || !password}>
        {p.busy ? <LoaderCircle size={14} className="animate-spin" /> : <Trash2 size={14} />}{t("Konto endgültig löschen")}</button>
      <button
        type="button"
        className="secondary-button full-width"
        disabled={p.busy}
        onClick={p.onCancel}
      >{t("Abbrechen")}</button>
    </form>
  );
}

export function AccountDialogs(p: {
  dialog: AccountDialog;
  onClose: () => void;
  user: User | null;
  profile: Profile;
  projects: CloudProjectMeta[];
  activeId: string | null;
  owner: boolean;
  onOpen: (dialog: Exclude<AccountDialog, null>) => void;
  busy: boolean;
  offer: boolean;
  localTitle: string;
  onSaveLocal: () => void;
  onDismissOffer: () => void;
  onOpenProject: (id: string) => void;
  onCreateProject: () => void;
  onImportProject: () => void;
  onRenameProject: (id: string, title: string) => void;
  onDeleteProject: (id: string) => void;
  local: LocalProjects;
  onSaveProfile: (profile: Profile) => void;
  /** Rejects with a message to show when the account could not be deleted. */
  onDeleteAccount: (password: string, wipe: boolean) => Promise<void>;
}) {
  // The offer appears by itself after sign-in and gives way to any dialog the user opens.
  const kind = p.dialog ?? (p.offer && p.user ? "offer" : null);
  const titles = {
    auth: [
      t("Anmelden"),
      t("Mit einem Konto liegen deine Projekte in der Cloud und auf jedem Gerät bereit."),
    ],
    offer: [
      t("Lokales Projekt in die Cloud?"),
      t("Du bist angemeldet. Was soll mit dem Projekt passieren, das gerade in diesem Browser geöffnet ist?"),
    ],
    projects: [
      t("Meine Projekte"),
      p.user
        ? t("Wechsle zwischen deinen Cloud-Projekten, lege neue an oder räume auf.")
        : t("Diese Projekte liegen nur in diesem Browser. Mit einem Konto hast du sie auf jedem Gerät."),
    ],
    profile: [t("Profil"), t("Dein Name und Bild erscheinen oben rechts in der Kopfzeile.")],
    delete: [t("Konto löschen"), t("Das lässt sich nicht rückgängig machen.")],
    share: [t("Projekt teilen"), t("Lade andere ein und arbeitet gemeinsam an diesem Projekt.")],
  } as const;
  return (
    <Dialog
      open={kind !== null}
      onOpenChange={(open) => {
        if (open) return;
        if (p.dialog) p.onClose();
        else p.onDismissOffer();
      }}
    >
      <DialogContent className="studio-dialog">
        <DialogHeader>
          <div className="dialog-symbol">
            {kind === "auth" ? (
              <LogIn size={22} />
            ) : kind === "profile" ? (
              <UserRound size={22} />
            ) : kind === "delete" ? (
              <Trash2 size={22} />
            ) : kind === "share" ? (
              <Users size={22} />
            ) : kind === "offer" ? (
              <CloudUpload size={22} />
            ) : (
              <Cloud size={22} />
            )}
          </div>
          <DialogTitle>{kind ? titles[kind][0] : ""}</DialogTitle>
          <DialogDescription>{kind ? titles[kind][1] : ""}</DialogDescription>
        </DialogHeader>
        {kind === "auth" && <AuthForm onDone={p.onClose} />}
        {kind === "offer" && (
          <>
            <button className="primary-button full-width" disabled={p.busy} onClick={p.onSaveLocal}>
              {p.busy ? (
                <LoaderCircle size={14} className="animate-spin" />
              ) : (
                <CloudUpload size={14} />
              )}{t("„{0}“ in der Cloud speichern", p.localTitle)}</button>
            {p.projects.length > 0 && (
              <>
                <div className="sidebar-section-label offer-label">{t("ODER EIN CLOUD-PROJEKT ÖFFNEN")}</div>
                <ul className="project-list">
                  {p.projects.slice(0, 5).map((project) => (
                    <li key={project.id}>
                      <button
                        className="project-open"
                        disabled={p.busy}
                        onClick={() => p.onOpenProject(project.id)}
                      >
                        <strong>{project.title}</strong>
                        <span>
                          {project.user_id !== p.user?.id ? t("Mit dir geteilt · ") : ""}
                          {new Date(project.updated_at).toLocaleString(locale(), {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="field-hint">{t("Das lokale Projekt bleibt in diesem Browser und steht danach unter „Meine Projekte“.")}</p>
              </>
            )}
            <button className="secondary-button full-width" onClick={p.onDismissOffer}>{t("Später – vorerst nur lokal weiterarbeiten")}</button>
          </>
        )}
        {kind === "projects" && p.user && (
          <ProjectList
            userId={p.user.id}
            projects={p.projects}
            activeId={p.activeId}
            busy={p.busy}
            onOpen={p.onOpenProject}
            onCreate={p.onCreateProject}
            onRename={p.onRenameProject}
            onDelete={p.onDeleteProject}
          />
        )}
        {kind === "projects" && p.user && (p.local.projects.length > 0 || p.local.openTitle !== null) && (
          <>
            <div className="sidebar-section-label offer-label">{t("NUR IN DIESEM BROWSER")}</div>
            <LocalProjectList local={p.local} create={false} />
          </>
        )}
        {kind === "projects" && !p.user && (
          <>
            <LocalProjectList local={p.local} create />
            <button className="text-button" onClick={() => p.onOpen("auth")}>
              <LogIn size={12} />{t("Anmelden oder Konto erstellen")}</button>
          </>
        )}
        {kind === "projects" && (
          <>
            <button
              className="secondary-button full-width"
              disabled={p.busy || p.local.busy}
              onClick={p.onImportProject}
            >
              <FolderInput size={14} />{t("Projekt importieren")}</button>
            <p className="field-hint">{t("Eine ZIP-Datei, zum Beispiel aus Overleaf oder Prism, oder einzelne LaTeX-Dateien. Der Import öffnet sich als eigenes Projekt.")}</p>
          </>
        )}
        {kind === "share" && (
          <ShareForm
            user={p.user}
            profile={p.profile}
            projectId={p.activeId}
            owner={p.owner}
            title={p.localTitle}
            busy={p.busy}
            onSignIn={() => p.onOpen("auth")}
            onSaveToCloud={p.onSaveLocal}
          />
        )}
        {kind === "profile" && p.user && (
          <ProfileForm
            user={p.user}
            profile={p.profile}
            busy={p.busy}
            onSave={p.onSaveProfile}
            onDelete={() => p.onOpen("delete")}
          />
        )}
        {kind === "delete" && p.user && (
          <DeleteAccountForm
            user={p.user}
            projects={p.projects}
            busy={p.busy}
            onDelete={p.onDeleteAccount}
            onCancel={() => p.onOpen("profile")}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
