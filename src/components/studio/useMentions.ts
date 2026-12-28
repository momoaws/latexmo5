import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listMentions, markSeen, seenMentions, type Mention } from "@/services/mentions";

const AGAIN = 5 * 60_000;

/** Comments that mention this person, in all their projects. */
export function useMentions(userId: string | null, onNew: (mention: Mention) => void) {
  const [list, setList] = useState<Mention[]>([]);
  const [seen, setSeen] = useState<Set<string>>(seenMentions);
  const known = useRef<Set<string> | null>(null);
  const tell = useRef(onNew);
  tell.current = onNew;
  const user = useRef(userId);
  user.current = userId;

  const reload = useCallback(async () => {
    const id = user.current;
    if (!id) return;
    try {
      const next = await listMentions(id);
      if (user.current !== id) return;
      const before = known.current;
      known.current = new Set(next.map((item) => item.id));
      setList(next);
      // What was already there when the studio opened is counted, not announced.
      const fresh =
        before && next.find((item) => !before.has(item.id) && !seenMentions().has(item.id));
      if (fresh) tell.current(fresh);
    } catch (error) {
      // The next look asks again.
      console.error("project_comments", error);
    }
  }, []);

  useEffect(() => {
    known.current = null;
    setList([]);
    if (!userId) return;
    void reload();
    const look = () => {
      if (document.visibilityState === "visible") void reload();
    };
    const timer = window.setInterval(look, AGAIN);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [userId, reload]);

  return {
    list,
    unread: useMemo(
      () => new Set(list.filter((item) => !seen.has(item.id)).map((item) => item.id)),
      [list, seen],
    ),
    reload,
    read: useCallback((ids: string[]) => setSeen(markSeen(ids)), []),
  };
}
