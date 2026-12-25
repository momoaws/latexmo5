import { useEffect, useMemo, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { readableError } from "@/lib/readable-error";
import { CHANGES_PAGE, listChanges, type ChangeEntry, type NotedChange } from "@/services/change-log";
import { locateComment } from "@/services/comments";
import { Change, when } from "./CollabPanel";

/** Where a change is today: at the first line of what was written, or near its old line. */
function lineNow(text: string, change: Extract<NotedChange, { line: number }>): number {
  const written = change.replacement.split("\n").find((line) => line.trim()) ?? "";
  return locateComment(text, change.line, written.replace(/…$/, "").trim());
}

/** What everybody changed, newest first, to be narrowed down to one person or one file. */
export function ChangesByPerson(p: {
  projectId: string;
  files: Record<string, string>;
  userId: string;
  /** Writes down what this browser still holds back, so the list is complete. */
  beforeLoad: () => Promise<void>;
  onJump: (file: string, line: number) => void;
}) {
  const [entries, setEntries] = useState<ChangeEntry[] | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const [more, setMore] = useState(false);
  const [person, setPerson] = useState("");
  const [file, setFile] = useState("");
  const load = async (before?: string) => {
    setState("loading");
    try {
      if (!before) await p.beforeLoad();
      const list = await listChanges(p.projectId, before);
      if (!list) {
        setState("missing");
        return;
      }
      setEntries((known) => (before ? [...(known ?? []), ...list] : list));
      setMore(list.length === CHANGES_PAGE);
    } catch (error) {
      toast.error(readableError(error, t("Änderungen konnten nicht geladen werden.")));
    }
    setState("ready");
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.projectId]);

  const people = useMemo(() => {
    const names = new Map<string, string>();
    for (const entry of entries ?? [])
      if (!names.has(entry.author_id)) names.set(entry.author_id, entry.author_name);
    return [...names];
  }, [entries]);
  const names = useMemo(
    () => [...new Set((entries ?? []).flatMap((entry) => entry.changes.map((item) => item.file)))].sort(),
    [entries],
  );
  const shown = (entries ?? [])
    .filter((entry) => !person || entry.author_id === person)
    .map((entry) => ({ ...entry, changes: entry.changes.filter((item) => !file || item.file === file) }))
    .filter((entry) => entry.changes.length);

  if (state === "missing")
    return (
      <p className="px-4 text-muted-foreground">
        {t("Änderungen je Person sind noch nicht eingerichtet.")}
      </p>
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
      <p className="field-hint">
        {t("Was jede Person geschrieben und gelöscht hat, kommt nach einer kurzen Pause dazu. Aufgehoben werden die letzten 90 Tage.")}
      </p>
      {entries !== null && entries.length > 0 && (
        <div className="collab-filters">
          <select className="field" aria-label={t("Person")} value={person} onChange={(event) => setPerson(event.target.value)}>
            <option value="">{t("Alle Personen")}</option>
            {people.map(([id, name]) => (
              <option key={id} value={id}>
                {id === p.userId ? t("{0} (du)", name) : name}
              </option>
            ))}
          </select>
          <select className="field" aria-label={t("Datei")} value={file} onChange={(event) => setFile(event.target.value)}>
            <option value="">{t("Alle Dateien")}</option>
            {names.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </div>
      )}
      {state === "ready" && !shown.length && (
        <p className="text-muted-foreground">
          {entries?.length ? t("Dazu gibt es keine Änderungen.") : t("Noch keine Änderungen aufgezeichnet.")}
        </p>
      )}
      {shown.map((entry) => (
        <article key={entry.id} className="rounded-md border border-border bg-card p-3">
          <p className="mb-1 text-[11px] text-muted-foreground">
            <strong className="text-foreground">{entry.author_name}</strong> · {when(entry.created_at)}
          </p>
          {entry.changes.map((change, index) =>
            "kind" in change ? (
              <p key={index} className="mt-2">
                {change.kind === "renamed"
                  ? t("{0} in {1} umbenannt", change.from, change.file)
                  : change.kind === "added"
                    ? t("{0} angelegt", change.file)
                    : t("{0} gelöscht", change.file)}
              </p>
            ) : (
              <div key={index} className="mt-2">
                <button
                  className="block w-full truncate text-left text-[11px] text-muted-foreground hover:text-foreground"
                  title={t("Zur Stelle springen")}
                  disabled={p.files[change.file] === undefined}
                  onClick={() => p.onJump(change.file, lineNow(p.files[change.file] ?? "", change))}
                >
                  {t("{0} · Zeile {1}", change.file, change.line)}
                </button>
                {change.by && (
                  <p className="text-[11px] text-muted-foreground">
                    {t("Vorschlag von {0} angenommen", change.by)}
                  </p>
                )}
                <Change original={change.original} replacement={change.replacement} />
              </div>
            ),
          )}
        </article>
      ))}
      {state === "loading" && <LoaderCircle size={16} className="animate-spin" />}
      {more && state === "ready" && (
        <button
          className="secondary-button self-start"
          onClick={() => void load(entries?.[entries.length - 1]?.created_at)}
        >
          {t("Ältere Änderungen laden")}
        </button>
      )}
    </div>
  );
}
