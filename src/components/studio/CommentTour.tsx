import { Check, ChevronLeft, ChevronRight, List, X } from "lucide-react";
import { t } from "@/lib/i18n";
import type { PlacedThread } from "@/services/comments";
import { CommentText } from "./MentionField";

/** Walks through the comments of all files, one after the other, without covering the text. */
export function CommentTour(p: {
  items: PlacedThread[];
  current: string;
  userId: string;
  canResolve: (item: PlacedThread) => boolean;
  onGo: (item: PlacedThread) => void;
  onResolve: (id: string) => Promise<boolean>;
  onList: () => void;
  onClose: () => void;
}) {
  const at = Math.max(0, p.items.findIndex((item) => item.thread.id === p.current));
  const item = p.items[at];
  if (!item) return null;
  const { thread } = item;
  const step = (by: number) => {
    const next = p.items[(at + by + p.items.length) % p.items.length];
    if (next) p.onGo(next);
  };
  const last = thread.replies[thread.replies.length - 1];
  return (
    <section className="comment-tour" aria-label={t("Kommentare durchgehen")}>
      <div className="comment-tour-bar">
        <button className="icon-button" aria-label={t("Voriger Kommentar")} title={t("Voriger Kommentar")} disabled={p.items.length < 2} onClick={() => step(-1)}>
          <ChevronLeft size={14} />
        </button>
        <span aria-live="polite">{t("Kommentar {0} von {1}", at + 1, p.items.length)}</span>
        <button className="icon-button" aria-label={t("Nächster Kommentar")} title={t("Nächster Kommentar")} disabled={p.items.length < 2} onClick={() => step(1)}>
          <ChevronRight size={14} />
        </button>
        <span className="comment-tour-place">{t("{0} · Zeile {1}", thread.file, item.line)}</span>
        {!thread.resolved_at && p.canResolve(item) && (
          <button
            className="icon-button"
            aria-label={t("Erledigt")}
            title={t("Erledigt")}
            onClick={() => {
              // The next one takes its place; after the last one the walk is over.
              const next = p.items[at + 1] ?? p.items[at - 1];
              void p.onResolve(thread.id).then((done) => {
                if (!done) return;
                if (next) p.onGo(next);
                else p.onClose();
              });
            }}
          >
            <Check size={14} />
          </button>
        )}
        <button className="icon-button" aria-label={t("Alle Kommentare als Liste")} title={t("Alle Kommentare als Liste")} onClick={p.onList}>
          <List size={14} />
        </button>
        <button className="icon-button" aria-label={t("Durchgehen beenden")} title={t("Durchgehen beenden")} onClick={p.onClose}>
          <X size={14} />
        </button>
      </div>
      <p>
        <strong>{thread.author_name}:</strong> <CommentText body={thread.body} userId={p.userId} />
      </p>
      {last && (
        <p className="comment-tour-reply">
          <strong>{last.author_name}:</strong> <CommentText body={last.body} userId={p.userId} />
        </p>
      )}
    </section>
  );
}
