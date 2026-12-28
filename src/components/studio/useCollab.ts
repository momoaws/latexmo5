import { t } from "@/lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { readableError } from "@/lib/readable-error";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  addComment,
  deleteComment,
  listComments,
  resolveComment,
  type ProjectComment,
} from "@/services/comments";
import {
  addSuggestions,
  decideSuggestion,
  listSuggestions,
  withdrawSuggestion,
  type Suggestion,
} from "@/services/suggestions";
import { prunePeers, updatePeers, type Cursor, type Peer } from "@/services/presence";
import { autoVersionDue, latestAutoVersion, saveVersion } from "@/services/versions";

export type CollabSignal = (event: "presence" | "comment" | "suggestion", payload: unknown) => void;

const CURSOR_PAUSE = 300;
const HEARTBEAT = 20_000;
const message = (error: unknown, fallback: string) => readableError(error, fallback);

/**
 * Everything people do together in an open cloud project besides saving: who is here and where
 * (presence), the comments, and the automatic versions. Without a project nothing runs.
 *
 * Presence costs a database call per message, so this tab says hello once and only keeps
 * talking (cursor moves, heartbeat) while at least one other tab is known to listen.
 */
export function useCollab(options: {
  projectId: string | null;
  title: string;
  files: Record<string, string>;
  /** Only people who may edit save automatic versions. */
  canEdit: boolean;
  userId: string;
}) {
  const { projectId, title, files, canEdit, userId } = options;
  const [peers, setPeers] = useState<Peer[]>([]);
  const [comments, setComments] = useState<ProjectComment[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);

  const client = useRef("");
  if (!client.current) client.current = crypto.randomUUID();
  const idRef = useRef(projectId);
  idRef.current = projectId;
  const peersRef = useRef<Peer[]>([]);
  peersRef.current = peers;
  const cursor = useRef<Cursor>({ file: "", line: 1, col: 0, toLine: 1, toCol: 0 });
  /** What is on the screen and who is followed go along with every message about the cursor. */
  const extra = useRef<Pick<Cursor, "top" | "bottom" | "follows">>({});
  const lastSent = useRef(0);
  const pending = useRef<number | null>(null);

  const say = useCallback((flags: Record<string, boolean> = {}) => {
    const id = idRef.current;
    if (!id) return;
    lastSent.current = Date.now();
    void supabase
      .rpc("announce_presence", {
        p_project: id,
        p_state: { client: client.current, ...cursor.current, ...extra.current, ...flags },
      })
      .then(({ error }) => {
        if (error) console.error(`announce_presence: ${error.message}`);
      });
  }, []);

  const saySoon = useCallback(() => {
    if (!idRef.current || !peersRef.current.length || pending.current !== null) return;
    const wait = Math.max(0, CURSOR_PAUSE - (Date.now() - lastSent.current));
    pending.current = window.setTimeout(() => {
      pending.current = null;
      if (peersRef.current.length) say();
    }, wait);
  }, [say]);
  /** Scrolling is only worth a message while somebody follows. */
  const showLines = useCallback(
    (file: string, top: number, bottom: number) => {
      const opened = cursor.current.file !== file;
      if (!opened && extra.current.top === top && extra.current.bottom === bottom) return;
      if (opened) cursor.current = { file, line: top, col: 0, toLine: top, toCol: 0 };
      extra.current = { ...extra.current, top, bottom };
      // Whoever follows somebody scrolls with them; two people following each other would never rest.
      if (opened || (!extra.current.follows && peersRef.current.some((peer) => peer.follows === userId)))
        saySoon();
    },
    [saySoon, userId],
  );
  const follow = useCallback(
    (person: string | null) => {
      const { top, bottom } = extra.current;
      extra.current = {
        ...(top !== undefined && bottom !== undefined ? { top, bottom } : {}),
        ...(person ? { follows: person } : {}),
      };
      saySoon();
    },
    [saySoon],
  );

  /** Tells the others where this tab's cursor is; at most one message per pause. */
  const announce = useCallback(
    (next: Cursor) => {
      const previous = cursor.current;
      if (
        previous.file === next.file &&
        previous.line === next.line &&
        previous.col === next.col &&
        previous.toLine === next.toLine &&
        previous.toCol === next.toCol &&
        JSON.stringify(previous.anchor) === JSON.stringify(next.anchor)
      )
        return;
      cursor.current = next;
      saySoon();
    },
    [saySoon],
  );

  const reloadComments = useCallback(async () => {
    const id = idRef.current;
    if (!id) return;
    try {
      const list = await listComments(id);
      if (idRef.current === id) setComments(list);
    } catch (error) {
      toast.error(message(error, t("Kommentare konnten nicht geladen werden.")));
    }
  }, []);

  const reloadSuggestions = useCallback(async () => {
    const id = idRef.current;
    if (!id) return;
    try {
      const list = await listSuggestions(id);
      if (idRef.current === id) setSuggestions(list);
    } catch (error) {
      toast.error(message(error, t("Vorschläge konnten nicht geladen werden.")));
    }
  }, []);

  /** Receives what the project's live channel reports. */
  const signal: CollabSignal = useCallback(
    (event, payload) => {
      if (event === "comment") {
        void reloadComments();
        return;
      }
      if (event === "suggestion") {
        void reloadSuggestions();
        return;
      }
      const before = peersRef.current;
      const followed = (list: Peer[]) => list.some((peer) => peer.follows === userId);
      const result = updatePeers(peersRef.current, payload, client.current, Date.now());
      if (result.peers !== peersRef.current) {
        peersRef.current = result.peers;
        setPeers(result.peers);
      }
      // Whoever starts to follow wants to know at once where this person is.
      if (result.hello || (followed(result.peers) && !followed(before))) say();
    },
    [reloadComments, reloadSuggestions, say, userId],
  );

  // Arriving, staying and leaving.
  useEffect(() => {
    setPeers([]);
    setComments([]);
    setSuggestions([]);
    if (!projectId) return;
    void reloadComments();
    void reloadSuggestions();
    // A moment later, so this tab already listens when the others answer.
    const hello = window.setTimeout(() => say({ hello: true }), 1500);
    const beat = window.setInterval(() => {
      const alive = prunePeers(peersRef.current, Date.now());
      if (alive !== peersRef.current) setPeers(alive);
      if (alive.length && Date.now() - lastSent.current >= HEARTBEAT - 1000) say();
    }, HEARTBEAT / 2);
    const leave = () => {
      if (peersRef.current.length) say({ bye: true });
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.clearTimeout(hello);
      window.clearInterval(beat);
      window.removeEventListener("pagehide", leave);
      if (pending.current !== null) {
        window.clearTimeout(pending.current);
        pending.current = null;
      }
      leave();
    };
  }, [projectId, reloadComments, reloadSuggestions, say]);

  // Automatic versions: while the project changes, at most one every 10 minutes.
  const lastAuto = useRef<string | null | undefined>(undefined);
  const baseline = useRef(files);
  const filesRef = useRef(files);
  filesRef.current = files;
  const titleRef = useRef(title);
  titleRef.current = title;
  useEffect(() => {
    lastAuto.current = undefined;
    baseline.current = filesRef.current;
    if (!projectId) return;
    let cancelled = false;
    void latestAutoVersion(projectId)
      .then((latest) => {
        if (!cancelled) lastAuto.current = latest;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId]);
  useEffect(() => {
    if (!projectId || !canEdit || files === baseline.current) return;
    const timer = window.setTimeout(() => {
      const latest = lastAuto.current;
      if (latest === undefined || !autoVersionDue(latest, Date.now())) return;
      lastAuto.current = new Date().toISOString();
      void saveVersion(projectId, titleRef.current, filesRef.current).catch(() => {
        lastAuto.current = latest;
      });
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [files, projectId, canEdit]);

  const act = async (action: () => Promise<void>, fallback: string): Promise<boolean> => {
    try {
      await action();
      await reloadComments();
      return true;
    } catch (error) {
      toast.error(message(error, fallback));
      return false;
    }
  };

  const suggest = async <T,>(action: () => Promise<T>, fallback: string): Promise<T | null> => {
    try {
      const result = await action();
      await reloadSuggestions();
      return result;
    } catch (error) {
      toast.error(message(error, fallback));
      return null;
    }
  };

  return {
    peers,
    comments,
    suggestions,
    /** True when the suggestions reached the others. */
    suggest: async (list: Parameters<typeof addSuggestions>[1]) => {
      const id = idRef.current;
      if (!id) return false;
      const done = await suggest(async () => {
        await addSuggestions(id, list);
        return true;
      }, t("Vorschlagen fehlgeschlagen."));
      return done === true;
    },
    /** True when this person decided; false when someone else was faster. */
    decide: (id: string, status: "accepted" | "rejected") =>
      suggest(() => decideSuggestion(id, status), t("Vorschlag konnte nicht bearbeitet werden.")),
    withdraw: (id: string) =>
      suggest(() => withdrawSuggestion(id), t("Vorschlag konnte nicht zurückgezogen werden.")),
    signal,
    announce,
    showLines,
    follow,
    comment: (input: Parameters<typeof addComment>[1]) => {
      const id = idRef.current;
      return id
        ? act(() => addComment(id, input), t("Kommentieren fehlgeschlagen."))
        : Promise.resolve(false);
    },
    resolve: (id: string, resolved: boolean) =>
      act(() => resolveComment(id, resolved), t("Kommentar konnte nicht geändert werden.")),
    remove: (id: string) => act(() => deleteComment(id), t("Kommentar konnte nicht gelöscht werden.")),
  };
}
