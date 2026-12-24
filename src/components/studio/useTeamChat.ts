import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { readableError } from "@/lib/readable-error";
import {
  PAGE,
  deleteMessage,
  editMessage,
  listMessages,
  markRead,
  readUntil,
  sendMessage,
  unread,
  type TeamMessage,
} from "@/services/team-chat";

/** The conversation of the open cloud project. Without a project nothing runs. */
export function useTeamChat(options: { projectId: string | null; userId: string; open: boolean }) {
  const { projectId, userId, open } = options;
  const [messages, setMessages] = useState<TeamMessage[]>([]);
  const [available, setAvailable] = useState(false);
  const [more, setMore] = useState(false);
  const [until, setUntil] = useState("");
  const idRef = useRef(projectId);
  idRef.current = projectId;
  const known = useRef<TeamMessage[]>([]);
  known.current = messages;
  /** Answers can overtake each other; only the latest request counts. */
  const request = useRef(0);

  const reload = useCallback(async () => {
    const id = idRef.current;
    if (!id) return;
    const turn = ++request.current;
    const from = known.current[0]?.created_at;
    try {
      const list = await listMessages(id, from ? { from } : {});
      if (idRef.current !== id || turn !== request.current) return;
      setAvailable(list !== null);
      if (!list) return;
      setMessages(list);
      if (!from) setMore(list.length === PAGE);
    } catch (error) {
      // The next ring or return to the tab asks again.
      console.error(error);
    }
  }, []);

  useEffect(() => {
    request.current++;
    known.current = [];
    setMessages([]);
    setMore(false);
    setAvailable(false);
    setUntil(projectId ? readUntil(projectId) : "");
    if (projectId) void reload();
  }, [projectId, reload]);

  // Seen means: the chat is open and so is the browser tab.
  const last = messages.at(-1)?.created_at ?? "";
  useEffect(() => {
    if (!open || !projectId || last <= until) return;
    const seen = () => {
      if (document.visibilityState !== "visible") return;
      markRead(projectId, last);
      setUntil(last);
    };
    seen();
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [open, projectId, last, until]);

  const act = async (action: () => Promise<void>): Promise<boolean> => {
    try {
      await action();
      await reload();
      return true;
    } catch (error) {
      toast.error(readableError(error, t("Das hat nicht geklappt.")));
      return false;
    }
  };

  return {
    /** False while the database does not offer the chat. */
    available,
    messages,
    more,
    unread: unread(messages, userId, until),
    /** Something changed for somebody, or this browser may have missed it. */
    signal: reload,
    send: (body: string) => (projectId ? act(() => sendMessage(projectId, body)) : Promise.resolve(false)),
    edit: (id: string, body: string) => act(() => editMessage(id, body)),
    remove: (id: string) => act(() => deleteMessage(id)),
    older: async () => {
      const first = known.current[0];
      if (!projectId || !first) return;
      try {
        const list = (await listMessages(projectId, { before: first.created_at })) ?? [];
        if (idRef.current !== projectId) return;
        known.current = [...list, ...known.current];
        setMessages(known.current);
        setMore(list.length === PAGE);
        // A reload that was under way does not know the older ones, so a fresh one takes its place.
        await reload();
      } catch (error) {
        toast.error(readableError(error, t("Das hat nicht geklappt.")));
      }
    },
  };
}
export type TeamChatState = ReturnType<typeof useTeamChat>;
