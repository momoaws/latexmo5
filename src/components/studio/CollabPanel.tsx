import { locale, t } from "@/lib/i18n";
import { Fragment, useEffect, useMemo, useState } from "react";
import {
  Check,
  CornerDownRight,
  Download,
  History,
  ListChecks,
  LoaderCircle,
  MessageSquare,
  PencilLine,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Undo2,
  X,
  GitCompare,
} from "lucide-react";
import { readableError } from "@/lib/readable-error";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { deliverFile } from "@/services/project";
import { zipSubmission } from "@/services/submission";
import {
  filterThreads,
  threads,
  type CommentFilter,
  type ProjectComment,
  type Thread,
} from "@/services/comments";
import type { ProposedDiff } from "@/services/gemini";
import type { TrackedChange } from "@/services/track-changes";
import { writeMentions } from "@/services/mentions";
import { peerColor } from "@/services/presence";
import type { Person } from "@/services/project-people";
import type { PlacedSuggestion } from "@/services/suggestions";
import { ChangesByPerson } from "./ChangesByPerson";
import { CommentText, MentionField } from "./MentionField";
import {
  diffLines,
  listVersions,
  loadVersion,
  restoreFile,
  restoredFiles,
  restoreVersion,
  saveVersion,
  textFiles,
  type VersionMeta,
} from "@/services/versions";

export type CollabView = "comments" | "suggestions" | "versions" | "changes" | null;
export type CommentDraft = { file: string; line: number; quote: string };

export const when = (iso: string) =>
  new Date(iso).toLocaleString(locale(), {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Old text struck through in red, new text in green. */
export function Change(p: { original: string; replacement: string }) {
  return (
    <p className="change-text">
      {p.original && <del>{p.original}</del>}
      {p.replacement && <ins>{p.replacement}</ins>}
    </p>
  );
}

export type Tracking = {
  changes: TrackedChange[];
  everyone: boolean;
  /** Null for people who may not change that. */
  onEveryone: ((on: boolean) => void) | null;
  onDecide: (changes: TrackedChange[], accept: boolean) => void;
  name: (userId: string) => string;
};

/** What people wrote while their changes were tracked. It is already in the text. */
function Tracked(p: {
  tracking: Tracking;
  files: Record<string, string>;
  canEdit: boolean;
  onJump: (file: string, line: number) => void;
}) {
  const { changes, everyone, onEveryone, onDecide, name } = p.tracking;
  const [asking, setAsking] = useState(false);
  return (
    <>
      {onEveryone && (
        <label className="track-everyone">
          <input
            type="checkbox"
            checked={everyone}
            onChange={(event) => onEveryone(event.target.checked)}
          />
          {t("Änderungen von allen im Projekt verfolgen")}
        </label>
      )}
      {changes.length > 0 && <h3 className="collab-file">{t("Verfolgte Änderungen")}<span>{changes.length}</span></h3>}
      {p.canEdit && changes.length > 1 && (
        <div className="flex flex-wrap gap-2">
          <button className="secondary-button" onClick={() => onDecide(changes, true)}>
            <Check size={13} />
            {t("Alle {0} annehmen", changes.length)}
          </button>
          <button
            className="secondary-button"
            onBlur={() => setAsking(false)}
            onClick={() => {
              if (asking) onDecide(changes, false);
              setAsking(!asking);
            }}
          >
            <X size={13} />
            {asking ? t("Wirklich alle ablehnen?") : t("Alle {0} ablehnen", changes.length)}
          </button>
        </div>
      )}
      {changes.map((change) => {
        const line = (p.files[change.file] ?? "").slice(0, change.from).split("\n").length;
        return (
          <article
            key={`${change.file}:${change.id}`}
            className="tracked-change rounded-md border border-border bg-card p-3"
            style={{ borderLeftColor: peerColor(change.userId) }}
          >
            <button
              className="mb-1 block w-full truncate text-left text-[11px] text-muted-foreground hover:text-foreground"
              title={t("Zur Stelle springen")}
              onClick={() => p.onJump(change.file, line)}
            >
              <strong className="text-foreground">{name(change.userId)}</strong> ·{" "}
              {when(new Date(change.time).toISOString())} · {change.file}
              {t(" · Zeile {0}", line)}
            </button>
            <Change original={change.original} replacement={change.replacement} />
            {p.canEdit && (
              <div className="mt-2 flex gap-3">
                <button className="text-button" onClick={() => onDecide([change], true)}>
                  <Check size={12} />
                  {t("Annehmen")}
                </button>
                <button className="text-button" onClick={() => onDecide([change], false)}>
                  <X size={12} />
                  {t("Ablehnen")}
                </button>
              </div>
            )}
          </article>
        );
      })}
    </>
  );
}

function Suggestions(p: {
  tracking: Tracking;
  suggestions: PlacedSuggestion[];
  files: Record<string, string>;
  userId: string;
  owner: boolean;
  canEdit: boolean;
  onDecide: (item: PlacedSuggestion, accept: boolean) => Promise<void>;
  onWithdraw: (id: string) => Promise<void>;
  onJump: (file: string, line: number) => void;
}) {
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    await action();
    setBusy(false);
  };
  const fitting = p.suggestions.filter((item) => item.at);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
      <p className="field-hint">
        {p.canEdit
          ? t(
              "Stell im Editor oben von „Bearbeiten“ auf „Änderungen verfolgen“ um, damit alle sehen, was du änderst. Mit „Vorschlagen“ bleibt es bei dir, bis du es einreichst.",
            )
          : t(
              "Was du im Editor änderst, wird erst mit „einreichen“ für die anderen sichtbar. Wer bearbeiten darf, entscheidet darüber.",
            )}
      </p>
      <Tracked tracking={p.tracking} files={p.files} canEdit={p.canEdit} onJump={p.onJump} />
      {p.suggestions.length > 0 && p.tracking.changes.length > 0 && (
        <h3 className="collab-file">{t("Eingereichte Vorschläge")}<span>{p.suggestions.length}</span></h3>
      )}
      {p.canEdit && fitting.length > 1 && (
        <button
          className="secondary-button self-start"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              for (const item of fitting) await p.onDecide(item, true);
            })
          }
        >
          <Check size={13} />
          {t("Alle {0} annehmen", fitting.length)}
        </button>
      )}
      {!p.suggestions.length && !p.tracking.changes.length && (
        <p className="text-muted-foreground">{t("Keine offenen Änderungen.")}</p>
      )}
      {p.suggestions.map((item) => {
        const line = item.at
          ? (p.files[item.file] ?? "").slice(0, item.at.from).split("\n").length
          : null;
        return (
          <article key={item.id} className="rounded-md border border-border bg-card p-3">
            <button
              className="mb-1 block w-full truncate text-left text-[11px] text-muted-foreground hover:text-foreground"
              title={t("Zur Stelle springen")}
              disabled={!line}
              onClick={() => line && p.onJump(item.file, line)}
            >
              <strong className="text-foreground">{item.author_name}</strong> ·{" "}
              {when(item.created_at)} · {item.file}
              {line ? t(" · Zeile {0}", line) : ""}
            </button>
            <Change original={item.original} replacement={item.replacement} />
            {!item.at && (
              <p className="field-hint">
                {t(
                  "Diese Stelle wurde inzwischen geändert. Der Vorschlag lässt sich nicht mehr automatisch übernehmen.",
                )}
              </p>
            )}
            <div className="mt-2 flex gap-3">
              {p.canEdit && (
                <>
                  <button
                    className="text-button"
                    disabled={busy || !item.at}
                    onClick={() => void run(() => p.onDecide(item, true))}
                  >
                    <Check size={12} />
                    {t("Annehmen")}
                  </button>
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() => void run(() => p.onDecide(item, false))}
                  >
                    <X size={12} />
                    {t("Ablehnen")}
                  </button>
                </>
              )}
              {!p.canEdit && item.author_id === p.userId && (
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => void run(() => p.onWithdraw(item.id))}
                >
                  <Undo2 size={12} />
                  {t("Zurückziehen")}
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function Comments(p: {
  comments: ProjectComment[];
  files: Record<string, string>;
  userId: string;
  owner: boolean;
  draft: CommentDraft | null;
  onDraftDone: () => void;
  onAdd: (
    input:
      | { body: string; file: string; line: number; quote: string }
      | { body: string; parentId: string },
  ) => Promise<boolean>;
  onResolve: (id: string, resolved: boolean) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
  /** Goes to a comment and walks through the others from there. */
  onVisit: (thread: Thread) => void;
  filter: CommentFilter;
  onFilter: (filter: CommentFilter) => void;
  canEdit: boolean;
  canComment: boolean;
  suggesting: boolean;
  onSolve?: ((thread: Thread) => Promise<ProposedDiff[] | null>) | undefined;
  onRevert: (diff: ProposedDiff) => boolean;
  /** Who can be mentioned. */
  people: Person[];
}) {
  const [picked, setPicked] = useState<Person[]>([]);
  const pick = (person: Person) => setPicked((all) => [...all, person]);
  /** The text as it is stored, with the mentions in it. */
  const written = (text: string) => writeMentions(text, p.people, picked);
  const [solving, setSolving] = useState<string | null>(null);
  const [solved, setSolved] = useState<Record<string, ProposedDiff[]>>({});
  const forget = (id: string) =>
    setSolved((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id)));
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const all = useMemo(() => threads(p.comments), [p.comments]);
  const { filter } = p;
  const shown = useMemo(
    () => filterThreads(all, filter, p.userId, p.files),
    [all, filter, p.userId, p.files],
  );
  const names = useMemo(() => [...new Set(all.map((thread) => thread.file))].sort(), [all]);
  const first = shown[0];
  const run = async (action: () => Promise<boolean>, done?: () => void) => {
    setBusy(true);
    if (await action()) done?.();
    setBusy(false);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
      {p.draft ? (
        <form
          className="rounded-md border border-border bg-card p-3"
          onSubmit={(e) => {
            e.preventDefault();
            const draft = p.draft;
            if (!draft) return;
            void run(
              () => p.onAdd({ body: written(text), ...draft }),
              () => {
                setText("");
                p.onDraftDone();
              },
            );
          }}
        >
          <p className="mb-2 text-[11px] text-muted-foreground">
            {t("{0} · Zeile {1}", p.draft.file, p.draft.line)}
          </p>
          {p.draft.quote && (
            <p className="mb-2 border-l-2 border-warning pl-2 font-mono text-[11px] text-muted-foreground">
              {p.draft.quote}
            </p>
          )}
          <MentionField
            className="field min-h-20 w-full"
            label={t("Kommentar")}
            placeholder={t("Kommentar schreiben, mit @ jemanden erwähnen …")}
            value={text}
            people={p.people}
            onPick={pick}
            onChange={setText}
          />
          <div className="dialog-actions">
            <button type="button" className="secondary-button" onClick={p.onDraftDone}>
              {t("Abbrechen")}
            </button>
            <button className="primary-button" disabled={busy || !text.trim()}>
              <MessageSquare size={13} />
              {t("Kommentieren")}
            </button>
          </div>
        </form>
      ) : (
        <p className="field-hint">
          {p.canComment
            ? t(
                "Text im Editor markieren und „Kommentieren“ wählen. Der Kommentar bleibt an seiner Stelle, auch wenn darüber Zeilen dazukommen.",
              )
            : t("Du kannst Kommentare lesen, aber keine schreiben.")}
        </p>
      )}
      {all.length > 0 && (
        <div className="collab-filters">
          <select
            className="field"
            aria-label={t("Stand der Kommentare")}
            value={filter.state}
            onChange={(event) =>
              p.onFilter({ ...filter, state: event.target.value as CommentFilter["state"] })
            }
          >
            <option value="open">{t("Nur offene")}</option>
            <option value="resolved">{t("Nur erledigte")}</option>
            <option value="all">{t("Offene und erledigte")}</option>
          </select>
          <select
            className="field"
            aria-label={t("Datei")}
            value={filter.file}
            onChange={(event) => p.onFilter({ ...filter, file: event.target.value })}
          >
            <option value="">{t("Alle Dateien")}</option>
            {[...new Set([...names, ...(filter.file ? [filter.file] : [])])].map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <label title={t("Selbst geschrieben oder beantwortet")}>
            <input
              type="checkbox"
              checked={filter.mine}
              onChange={(event) => p.onFilter({ ...filter, mine: event.target.checked })}
            />
            {t("Meine")}
          </label>
        </div>
      )}
      {first && (
        <button className="secondary-button self-start" onClick={() => p.onVisit(first.thread)}>
          <ListChecks size={13} />
          {shown.length === 1
            ? t("Kommentar im Text zeigen")
            : t("{0} Kommentare nacheinander durchgehen", shown.length)}
        </button>
      )}
      {!shown.length && !p.draft && (
        <p className="text-muted-foreground">
          {all.length ? t("Dazu gibt es keine Kommentare.") : t("Noch keine Kommentare.")}
        </p>
      )}
      {shown.map(({ thread, line }, position) => {
        const heading = shown[position - 1]?.thread.file !== thread.file;
        const changes = solved[thread.id];
        const canResolve = p.canEdit || (p.canComment && thread.author_id === p.userId);
        return (
          <Fragment key={thread.id}>
          {heading && (
            <h3 className="collab-file">
              {thread.file}
              <span>{shown.filter((item) => item.thread.file === thread.file).length}</span>
            </h3>
          )}
          <article
            className={`rounded-md border border-border bg-card p-3 ${thread.resolved_at ? "opacity-60" : ""}`}
          >
            <button
              className="mb-1 block w-full truncate text-left text-[11px] text-muted-foreground hover:text-foreground"
              title={t("Zur Stelle springen")}
              onClick={() => p.onVisit(thread)}
            >
              {t("Zeile {0}{1}", line, thread.quote ? ` · „${thread.quote}“` : "")}
            </button>
            {[thread, ...thread.replies].map((item, index) => (
              <div
                key={item.id}
                className={index ? "mt-2 flex gap-2 border-t border-border pt-2" : "flex gap-2"}
              >
                {index > 0 && (
                  <CornerDownRight size={12} className="mt-1 shrink-0 text-muted-foreground" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] text-muted-foreground">
                    <strong className="text-foreground">{item.author_name}</strong> ·{" "}
                    {when(item.created_at)}
                  </p>
                  <p className="whitespace-pre-wrap break-words">
                    <CommentText body={item.body} userId={p.userId} />
                  </p>
                </div>
                {(p.owner || item.author_id === p.userId) && (
                  <button
                    className="icon-button shrink-0"
                    aria-label={t("Kommentar löschen")}
                    disabled={busy}
                    onClick={() => void run(() => p.onDelete(item.id))}
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            ))}
            {changes && (
              <div className="solved-comment">
                <p className="text-[11px] text-muted-foreground">
                  {p.suggesting
                    ? t("Die KI hat das in deinen Vorschlag eingearbeitet:")
                    : t("Die KI hat das in den Text eingearbeitet:")}
                </p>
                {changes.map((diff, index) => (
                  <Change key={index} original={diff.original} replacement={diff.replacement} />
                ))}
                <div className="mt-2 flex gap-3">
                  {canResolve && !p.suggesting && (
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => p.onResolve(thread.id, true),
                          () => forget(thread.id),
                        )
                      }
                    >
                      <Check size={12} />
                      {t("Passt, erledigt")}
                    </button>
                  )}
                  <button
                    className="text-button"
                    onClick={() => {
                      const left = [...changes].reverse().filter((diff) => !p.onRevert(diff));
                      if (left.length)
                        setSolved((all) => ({ ...all, [thread.id]: left.reverse() }));
                      else forget(thread.id);
                    }}
                  >
                    <Undo2 size={12} />
                    {t("Rückgängig")}
                  </button>
                </div>
              </div>
            )}
            {replyTo === thread.id ? (
              <form
                className="mt-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(
                    () => p.onAdd({ body: written(reply), parentId: thread.id }),
                    () => {
                      setReply("");
                      setReplyTo(null);
                    },
                  );
                }}
              >
                <MentionField
                  className="field min-h-14 w-full"
                  label={t("Antwort")}
                  placeholder={t("Antworten …")}
                  value={reply}
                  people={p.people}
                  onPick={pick}
                  onChange={setReply}
                />
                <div className="dialog-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setReplyTo(null)}
                  >
                    {t("Abbrechen")}
                  </button>
                  <button className="primary-button" disabled={busy || !reply.trim()}>
                    {t("Antworten")}
                  </button>
                </div>
              </form>
            ) : (
              <div className="mt-2 flex flex-wrap gap-3">
                {p.onSolve && p.canComment && !thread.resolved_at && !changes && (
                  <button
                    className="text-button"
                    title={t(
                      "Die KI arbeitet die Anmerkung in den Text ein. Dafür gehen der Kommentar und die Datei an deinen KI-Anbieter.",
                    )}
                    disabled={solving !== null}
                    onClick={() => {
                      setSolving(thread.id);
                      void p.onSolve?.(thread).then((done) => {
                        setSolving(null);
                        if (done) setSolved((all) => ({ ...all, [thread.id]: done }));
                      });
                    }}
                  >
                    {solving === thread.id ? (
                      <LoaderCircle size={12} className="animate-spin" />
                    ) : (
                      <Sparkles size={12} />
                    )}
                    {solving === thread.id ? t("Wird umgesetzt …") : t("Kommentar umsetzen")}
                  </button>
                )}
                {p.canComment && (
                  <button
                    className="text-button"
                    onClick={() => {
                      setReplyTo(thread.id);
                      setReply("");
                    }}
                  >
                    {t("Antworten")}
                  </button>
                )}
                {canResolve && (
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() => void run(() => p.onResolve(thread.id, !thread.resolved_at))}
                  >
                    {thread.resolved_at ? <Undo2 size={12} /> : <Check size={12} />}
                    {thread.resolved_at ? t("Wieder öffnen") : t("Erledigt")}
                  </button>
                )}
              </div>
            )}
          </article>
          </Fragment>
        );
      })}
    </div>
  );
}

function Versions(p: {
  projectId: string;
  title: string;
  files: Record<string, string>;
  canEdit: boolean;
  canRestore: boolean;
  onRestore: (files: Record<string, string>) => void;
  onCompare: (version: string) => void;
}) {
  const [list, setList] = useState<VersionMeta[] | null>(null);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<{
    meta: VersionMeta;
    files: Record<string, string>;
  } | null>(null);
  const [file, setFile] = useState("");
  const load = () =>
    listVersions(p.projectId)
      .then(setList)
      .catch((error: unknown) => {
        setList([]);
        toast.error(readableError(error, t("Versionen konnten nicht geladen werden.")));
      });
  useEffect(() => {
    setSelected(null);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.projectId]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toast.error(readableError(error, t("Das hat nicht geklappt.")));
    } finally {
      setBusy(false);
    }
  };

  if (selected) {
    const current = textFiles(p.files);
    const names = [...new Set([...Object.keys(selected.files), ...Object.keys(current)])].sort();
    const changed = names.filter((name) => (selected.files[name] ?? "") !== (current[name] ?? ""));
    const shownFile = changed.includes(file) ? file : (changed[0] ?? "");
    const lines = shownFile
      ? diffLines(selected.files[shownFile] ?? "", current[shownFile] ?? "")
      : [];
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4">
        <button className="text-button self-start" onClick={() => setSelected(null)}>
          {t("← Alle Versionen")}
        </button>
        <p>
          <strong>{t(selected.meta.label) || t("Automatisch gesichert")}</strong>
          <span className="text-muted-foreground">
            {" "}
            · {when(selected.meta.created_at)} · {selected.meta.author_name}
          </span>
        </p>
        {changed.length ? (
          <>
            <div className="flex flex-wrap gap-1">
              {changed.map((name) => (
                <button
                  key={name}
                  className={name === shownFile ? "secondary-button" : "text-button"}
                  onClick={() => setFile(name)}
                >
                  {name}
                </button>
              ))}
            </div>
            <p className="field-hint">
              <span className="removed">{t("Rot")}</span>
              {t(": stand damals dort, fehlt heute ·")} <span className="added">{t("Grün")}</span>
              {t(": heute neu")}
            </p>
            <pre className="min-h-0 flex-1 overflow-auto rounded-md border border-border bg-card p-2 font-mono text-[11px] leading-5">
              {lines.map((line, index) => (
                <div
                  key={index}
                  className={
                    line.type === "add"
                      ? "added"
                      : line.type === "del"
                        ? "removed"
                        : "text-muted-foreground"
                  }
                >
                  {line.type === "add" ? "+ " : line.type === "del" ? "− " : "  "}
                  {line.text || " "}
                </div>
              ))}
            </pre>
          </>
        ) : (
          <p className="text-muted-foreground">
            {t("Diese Version entspricht dem aktuellen Stand.")}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {shownFile && selected.files[shownFile] !== undefined && (
            <button
              className="secondary-button"
              disabled={busy || !p.canRestore}
              onClick={() =>
                void run(async () => {
                  const restored = await restoreFile({
                    projectId: p.projectId,
                    title: p.title,
                    current: p.files,
                    version: selected.files,
                    file: shownFile,
                  });
                  p.onRestore(restored);
                  toast.success(t("{0} wiederhergestellt. Der vorherige Stand wurde gesichert.", shownFile));
                  setSelected(null);
                  await load();
                })
              }
            >
              <RotateCcw size={14} />
              {t("Nur {0} wiederherstellen", shownFile)}
            </button>
          )}
          <button
            className="secondary-button"
            onClick={() => p.onCompare(selected.meta.id)}
          >
            <GitCompare size={14} />
            {t("Als Dokument vergleichen")}
          </button>
          <button
            className="secondary-button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const name = `${p.title} ${selected.meta.created_at.slice(0, 16).replace(/[T:]/g, "-")}`;
                await deliverFile(
                  await zipSubmission(restoredFiles(p.files, selected.files)),
                  `${name.replace(/[^\p{L}\p{N}_-]+/gu, "-")}.zip`,
                );
              })
            }
          >
            <Download size={14} />
            {t("Version als ZIP herunterladen")}
          </button>
        </div>
        <button
          className="primary-button full-width"
          disabled={busy || !changed.length || !p.canRestore}
          onClick={() =>
            void run(async () => {
              const restored = await restoreVersion({
                projectId: p.projectId,
                title: p.title,
                current: p.files,
                versionId: selected.meta.id,
              });
              p.onRestore(restored);
              toast.success(t("Version wiederhergestellt. Der vorherige Stand wurde gesichert."));
              setSelected(null);
              await load();
            })
          }
        >
          {busy ? <LoaderCircle size={14} className="animate-spin" /> : <RotateCcw size={14} />}
          {t("Diese Version wiederherstellen")}
        </button>
        <p className="field-hint">
          {t("Vorher wird der aktuelle Stand automatisch gesichert. Bilder bleiben unverändert.")}
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
      {p.canEdit && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await saveVersion(
                p.projectId,
                p.title,
                p.files,
                label.trim() || t("Gesicherte Version"),
              );
              setLabel("");
              toast.success(t("Version gesichert"));
              await load();
            });
          }}
        >
          <input
            className="field min-w-0 flex-1"
            aria-label={t("Name der Version")}
            placeholder={t("Name, z. B. „Vor Einreichung“")}
            maxLength={80}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <button className="primary-button shrink-0" disabled={busy}>
            <Save size={13} />
            {t("Version sichern")}
          </button>
        </form>
      )}
      <p className="field-hint">
        {t(
          "Während du schreibst, entsteht automatisch höchstens alle 10 Minuten ein Stand. Die letzten 50 automatischen Stände bleiben, benannte Versionen immer.",
        )}
      </p>
      {list === null && <LoaderCircle size={16} className="animate-spin" />}
      {list?.length === 0 && <p className="text-muted-foreground">{t("Noch keine Versionen.")}</p>}
      {list?.map((meta) => (
        <button
          key={meta.id}
          className="rounded-md border border-border bg-card p-3 text-left hover:bg-accent"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              setSelected({ meta, files: await loadVersion(meta.id) });
            })
          }
        >
          <strong>{t(meta.label) || t("Automatisch gesichert")}</strong>
          <span className="block text-[11px] text-muted-foreground">
            {when(meta.created_at)} · {meta.author_name}
          </span>
        </button>
      ))}
    </div>
  );
}

export function CollabPanel(p: {
  view: CollabView;
  onClose: () => void;
  projectId: string | null;
  title: string;
  files: Record<string, string>;
  userId: string;
  owner: boolean;
  comments: ProjectComment[];
  draft: CommentDraft | null;
  onDraftDone: () => void;
  onAdd: React.ComponentProps<typeof Comments>["onAdd"];
  onResolve: (id: string, resolved: boolean) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
  onJump: (file: string, line: number) => void;
  /** Shows a version and today's state as one marked document. */
  onCompare: (version: string) => void;
  onRestore: (files: Record<string, string>) => void;
  canEdit: boolean;
  canComment: boolean;
  canRestore: boolean;
  suggesting: boolean;
  suggestions: PlacedSuggestion[];
  tracking: Tracking;
  people: Person[];
  onDecide: React.ComponentProps<typeof Suggestions>["onDecide"];
  onWithdraw: (id: string) => Promise<void>;
  onSolve?: React.ComponentProps<typeof Comments>["onSolve"];
  onRevert: (diff: ProposedDiff) => boolean;
  onView: (view: CollabView) => void;
  onVisit: (thread: Thread) => void;
  filter: CommentFilter;
  onFilter: (filter: CommentFilter) => void;
  /** Writes down this person's own latest changes. */
  noteChanges: () => Promise<void>;
}) {
  const history = p.view === "versions" || p.view === "changes";
  return (
    <Sheet open={Boolean(p.view && p.projectId)} onOpenChange={(open) => !open && p.onClose()}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 bg-background p-0 text-xs sm:max-w-md"
        onEscapeKeyDown={(event) => {
          // The first Escape closes the list of names.
          if (document.activeElement?.getAttribute("aria-expanded") === "true") event.preventDefault();
        }}
      >
        <SheetHeader className="px-4 pt-4 pb-3 text-left">
          <SheetTitle className="flex items-center gap-2 text-sm">
            {history ? (
              <History size={15} />
            ) : p.view === "suggestions" ? (
              <PencilLine size={15} />
            ) : (
              <MessageSquare size={15} />
            )}
            {history
              ? t("Versionsverlauf")
              : p.view === "suggestions"
                ? t("Vorgeschlagene Änderungen")
                : t("Kommentare")}
          </SheetTitle>
          <SheetDescription className="text-xs">
            {p.view === "changes"
              ? t("Sehen, wer was wann geändert hat.")
              : p.view === "versions"
              ? t("Frühere Stände ansehen, vergleichen und zurückholen.")
              : p.view === "suggestions"
                ? t("Einzeln annehmen oder ablehnen.")
                : t("Am Text diskutieren – sichtbar für alle im Projekt.")}
          </SheetDescription>
        </SheetHeader>
        {history && (
          <div className="collab-tabs" role="group" aria-label={t("Versionsverlauf")}>
            <button aria-pressed={p.view === "versions"} onClick={() => p.onView("versions")}>
              {t("Gesicherte Stände")}
            </button>
            <button aria-pressed={p.view === "changes"} onClick={() => p.onView("changes")}>
              {t("Änderungen je Person")}
            </button>
          </div>
        )}
        {p.projectId && p.view === "changes" && (
          <ChangesByPerson
            projectId={p.projectId}
            files={p.files}
            userId={p.userId}
            beforeLoad={p.noteChanges}
            onJump={p.onJump}
          />
        )}
        {p.projectId && p.view === "versions" && (
          <Versions
            projectId={p.projectId}
            title={p.title}
            files={p.files}
            canEdit={p.canEdit}
            canRestore={p.canRestore}
            onRestore={p.onRestore}
            onCompare={p.onCompare}
          />
        )}
        {p.projectId && p.view === "suggestions" && <Suggestions {...p} />}
        {p.projectId && p.view === "comments" && <Comments {...p} />}
      </SheetContent>
    </Sheet>
  );
}
