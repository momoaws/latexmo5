import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import katex from "katex";
import { Check, LoaderCircle, MessagesSquare, Pencil, SendHorizontal, Trash2, UserPlus, X } from "lucide-react";
import { locale, t } from "@/lib/i18n";
import { peerColor, peerInitials } from "@/services/presence";
import { MESSAGE_LIMIT, messageParts, type TeamMessage } from "@/services/team-chat";
import type { TeamChatState } from "./useTeamChat";

/** Messages of one person within this time stand under one name. */
const TOGETHER = 5 * 60_000;

function Body({ text }: { text: string }) {
  const parts = useMemo(() => messageParts(text), [text]);
  return (
    <p className="team-body">
      {parts.map((part, index) =>
        part.kind === "link" ? (
          <a key={index} href={part.text} target="_blank" rel="noreferrer noopener">
            {part.text}
          </a>
        ) : part.kind === "math" ? (
          <span
            key={index}
            dangerouslySetInnerHTML={{
              __html: katex.renderToString(part.text, {
                displayMode: part.display,
                throwOnError: false,
                trust: false,
                maxExpand: 200,
                maxSize: 20,
              }),
            }}
          />
        ) : (
          part.text
        ),
      )}
    </p>
  );
}

const enterSends = (event: React.KeyboardEvent) =>
  event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing;

function Message(p: {
  item: TeamMessage;
  first: boolean;
  own: boolean;
  owner: boolean;
  onEdit: (body: string) => Promise<boolean>;
  onDelete: () => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<boolean>) => {
    setBusy(true);
    const done = await action();
    setBusy(false);
    return done;
  };
  const save = async () => {
    if (busy || !draft?.trim()) return;
    if (draft.trim() === p.item.body || (await run(() => p.onEdit(draft)))) setDraft(null);
  };
  const time = new Date(p.item.created_at);
  return (
    <article className={`team-message${p.own ? " own" : ""}${p.first ? " first" : ""}`}>
      {p.first && (
        <header>
          {!p.own && (
            <span
              className="peer-dot"
              style={{ backgroundColor: peerColor(p.item.author_id) }}
              aria-hidden="true"
            >
              {peerInitials(p.item.author_name)}
            </span>
          )}
          <strong>{p.own ? t("Du") : p.item.author_name}</strong>
          <time dateTime={p.item.created_at} title={time.toLocaleString(locale())}>
            {time.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}
          </time>
        </header>
      )}
      {draft !== null ? (
        <div className="team-edit">
          <textarea
            className="field"
            aria-label={t("Nachricht bearbeiten")}
            value={draft}
            maxLength={MESSAGE_LIMIT}
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                setDraft(null);
              } else if (enterSends(event)) {
                event.preventDefault();
                void save();
              }
            }}
          />
          <button className="icon-button" aria-label={t("Abbrechen")} onClick={() => setDraft(null)}>
            <X size={13} />
          </button>
          <button
            className="icon-button"
            aria-label={t("Speichern")}
            disabled={busy || !draft.trim()}
            onClick={() => void save()}
          >
            <Check size={13} />
          </button>
        </div>
      ) : (
        <div className="team-bubble">
          <Body text={p.item.body} />
          {p.item.edited_at && <small>{t("bearbeitet")}</small>}
        </div>
      )}
      {asking ? (
        <div className="team-ask">
          <span>{t("Für alle löschen?")}</span>
          <button className="text-button" disabled={busy} onClick={() => void run(p.onDelete)}>
            {t("Löschen")}
          </button>
          <button className="text-button" onClick={() => setAsking(false)}>
            {t("Abbrechen")}
          </button>
        </div>
      ) : (
        draft === null &&
        (p.own || p.owner) && (
          <div className="team-tools">
            {p.own && (
              <button
                className="icon-button"
                aria-label={t("Nachricht bearbeiten")}
                title={t("Nachricht bearbeiten")}
                onClick={() => setDraft(p.item.body)}
              >
                <Pencil size={12} />
              </button>
            )}
            <button
              className="icon-button"
              aria-label={t("Nachricht löschen")}
              title={t("Nachricht löschen")}
              onClick={() => setAsking(true)}
            >
              <Trash2 size={12} />
            </button>
          </div>
        )
      )}
    </article>
  );
}

/** The conversation of a project. It stays open beside the text while people write. */
export function TeamChat(p: {
  chat: TeamChatState;
  userId: string;
  owner: boolean;
  onShare: () => void;
  onClose: () => void;
}) {
  const { chat, userId } = p;
  const { messages } = chat;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  /** Whoever reads further up is not pulled down by a new message. */
  const atEnd = useRef(true);
  const before = useRef({ first: "", height: 0 });
  useEffect(() => field.current?.focus(), []);
  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    const first = messages[0]?.id ?? "";
    if (atEnd.current) box.scrollTop = box.scrollHeight;
    // Older messages came in above: what was being read stays in place.
    else if (before.current.first && before.current.first !== first)
      box.scrollTop += box.scrollHeight - before.current.height;
    before.current = { first, height: box.scrollHeight };
  }, [messages]);
  const send = async () => {
    if (busy || !text.trim()) return;
    setBusy(true);
    atEnd.current = true;
    if (await chat.send(text)) setText("");
    setBusy(false);
    field.current?.focus();
  };
  const day = (item: TeamMessage) =>
    new Date(item.created_at).toLocaleDateString(locale(), {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
  return (
    <aside
      className="team-chat"
      aria-label={t("Team-Chat")}
      onKeyDown={(event) => event.key === "Escape" && p.onClose()}
    >
      <header className="team-head">
        <MessagesSquare size={14} />
        <strong>{t("Team-Chat")}</strong>
        <button className="icon-button" aria-label={t("Team-Chat schließen")} onClick={p.onClose}>
          <X size={14} />
        </button>
      </header>
      <div
        className="team-list"
        ref={list}
        role="log"
        tabIndex={0}
        aria-label={t("Nachrichten")}
        onScroll={({ currentTarget: box }) => {
          atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
        }}
      >
        {chat.more && (
          <button className="text-button team-older" onClick={() => void chat.older()}>
            {t("Ältere Nachrichten laden")}
          </button>
        )}
        {!messages.length && (
          <div className="team-empty">
            <p>{t("Noch keine Nachrichten. Alle, die dieses Projekt öffnen können, lesen hier mit.")}</p>
            {p.owner && (
              <button className="secondary-button" onClick={p.onShare}>
                <UserPlus size={13} />
                {t("Personen einladen")}
              </button>
            )}
          </div>
        )}
        {messages.map((item, index) => {
          const last = messages[index - 1];
          const newDay = !last || day(last) !== day(item);
          const first =
            newDay ||
            last.author_id !== item.author_id ||
            Date.parse(item.created_at) - Date.parse(last.created_at) > TOGETHER;
          return (
            <div key={item.id}>
              {newDay && <p className="team-day">{day(item)}</p>}
              <Message
                item={item}
                first={first}
                own={item.author_id === userId}
                owner={p.owner}
                onEdit={(body) => chat.edit(item.id, body)}
                onDelete={() => chat.remove(item.id)}
              />
            </div>
          );
        })}
      </div>
      <form
        className="team-form"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <textarea
          ref={field}
          className="field"
          rows={2}
          aria-label={t("Nachricht an alle im Projekt")}
          placeholder={t("Nachricht an alle, Formeln mit $…$")}
          title={t("Enter sendet, Umschalt+Enter beginnt eine neue Zeile.")}
          value={text}
          maxLength={MESSAGE_LIMIT}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (!enterSends(event)) return;
            event.preventDefault();
            void send();
          }}
        />
        <button className="primary-button" aria-label={t("Senden")} disabled={busy || !text.trim()}>
          {busy ? <LoaderCircle size={14} className="animate-spin" /> : <SendHorizontal size={14} />}
        </button>
      </form>
    </aside>
  );
}
