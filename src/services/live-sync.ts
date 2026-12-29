import { t } from "@/lib/i18n";
import * as Y from "yjs";
import { supabase } from "@/integrations/supabase/client";
import { LiveDoc, REMOTE, type Files } from "./live-doc";

export type ProjectRole = "owner" | "editor" | "commenter" | "viewer";
export type Pulled = { seq: number; state_seq: number; state: string | null; updates: string[] };
export type LiveIo = {
  /** Everything after change `after`; -1 for the whole document. Null when there is none yet. */
  pull: (after: number) => Promise<Pulled | null>;
  seed: (state: string) => Promise<void>;
  push: (data: string) => Promise<number>;
  compact: (state: string, upto: number) => Promise<void>;
};
/** The server refuses changes from this person (any more). */
export class DeniedError extends Error {}

/** So many single changes are kept before they are folded into the snapshot. */
export const COMPACT_AFTER = 100;
const SEND_PAUSE = 120;
const RETRY = [1000, 2000, 5000, 15_000, 30_000];

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Keeps one LiveDoc and the server's copy equal. Changes of this browser are bundled for a moment
 * and numbered by the server; a ring on the project's channel tells the others to fetch what they
 * miss. Nothing is lost offline: unsent changes wait and are sent when the server answers again.
 */
export class LiveSync {
  private last = -1;
  private stateSeq = 0;
  private pending: Uint8Array[] = [];
  private sending: Promise<void> | null = null;
  private pulling: Promise<void> | null = null;
  private pullAgain = false;
  /** Highest change number heard of on the channel. */
  private heard = -1;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private failures = 0;
  private stopped = false;
  connected = false;

  constructor(
    readonly live: LiveDoc,
    private readonly io: LiveIo,
    private readonly options: {
      canEdit: boolean;
      /** False while the server cannot be reached; the work goes on locally. */
      onOnline?: (online: boolean) => void;
      onDenied?: () => void;
      sendPause?: number;
    },
  ) {
    live.doc.on("update", this.queue);
  }

  private readonly queue = (update: Uint8Array, origin: unknown) => {
    if (origin === REMOTE || !this.options.canEdit || this.stopped) return;
    this.pending.push(update);
    if (this.connected) this.schedule(this.options.sendPause ?? SEND_PAUSE);
  };

  get unsent(): boolean {
    return this.pending.length > 0 || this.sending !== null;
  }

  private schedule(wait: number) {
    if (this.timer !== null || this.stopped) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, wait);
  }

  private take(pulled: Pulled) {
    // One damaged change must not keep the rest of the document from arriving.
    for (const data of [...(pulled.state ? [pulled.state] : []), ...pulled.updates])
      try {
        this.live.apply(fromBase64(data));
      } catch (error) {
        console.error(t("Live-Änderung nicht lesbar"), error);
      }
    this.last = Math.max(this.last, pulled.seq);
    this.stateSeq = pulled.state_seq;
  }

  /**
   * Joins the server's document, or starts it with `seed` if there is none. What this browser
   * already had and the server does not know is sent afterwards. False when there is no document
   * and this person may not start one.
   */
  async connect(seed: () => Files): Promise<boolean> {
    let pulled = await this.io.pull(-1);
    if (!pulled) {
      if (!this.options.canEdit) return false;
      const first = new LiveDoc();
      if (this.live.empty) first.setFiles(seed());
      else first.apply(this.live.state());
      await this.io.seed(toBase64(first.state()));
      first.destroy();
      pulled = await this.io.pull(-1);
      if (!pulled) throw new Error(t("Das Live-Dokument konnte nicht angelegt werden."));
    }
    if (this.stopped) return false;
    const server = new Y.Doc();
    for (const data of [...(pulled.state ? [pulled.state] : []), ...pulled.updates])
      try {
        Y.applyUpdate(server, fromBase64(data));
      } catch {
        /* Reported by take(). */
      }
    this.take(pulled);
    if (this.options.canEdit) {
      // Only what really changes the server's copy counts as missing there.
      const missing: Uint8Array[] = [];
      server.on("update", (update: Uint8Array) => missing.push(update));
      Y.applyUpdate(server, this.live.state());
      this.pending = missing;
    }
    server.destroy();
    this.connected = true;
    this.failures = 0;
    this.options.onOnline?.(true);
    if (this.pending.length) this.schedule(0);
    else void this.compact();
    return true;
  }

  /** The channel reported change number `seq`. */
  ring(seq: number) {
    this.heard = Math.max(this.heard, seq);
    // While a change of our own is on its way the ring is most likely that one.
    if (this.connected && !this.sending && seq > this.last) void this.pull();
  }

  /** Fetches what others changed. Calls during a running fetch lead to one more afterwards. */
  pull(): Promise<void> {
    if (!this.connected || this.stopped) return Promise.resolve();
    if (this.pulling) {
      this.pullAgain = true;
      return this.pulling;
    }
    this.pulling = (async () => {
      do {
        this.pullAgain = false;
        try {
          const pulled = await this.io.pull(this.last);
          if (this.stopped || !pulled) return;
          this.take(pulled);
        } catch (error) {
          console.error(t("Live-Änderungen holen"), error);
          return;
        }
      } while (this.pullAgain);
    })().finally(() => {
      this.pulling = null;
    });
    return this.pulling;
  }

  /** Sends what is waiting. Resolves when it arrived or the attempt failed (it is then kept). */
  flush(): Promise<void> {
    if (this.sending) return this.sending;
    if (this.options.canEdit && !this.stopped) this.live.beforeSend?.();
    if (!this.connected || this.stopped || !this.pending.length) return Promise.resolve();
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.sending = (async () => {
      while (this.pending.length && !this.stopped) {
        this.live.beforeSend?.();
        const batch = this.pending;
        this.pending = [];
        try {
          const seq = await this.io.push(toBase64(Y.mergeUpdates(batch)));
          if (this.failures) this.options.onOnline?.(true);
          this.failures = 0;
          if (seq === this.last + 1) this.last = seq;
          else if (seq > this.last) void this.pull();
          if (seq % COMPACT_AFTER === 0) void this.compact();
        } catch (error) {
          this.pending = [...batch, ...this.pending];
          if (error instanceof DeniedError) {
            this.options.onDenied?.();
            return;
          }
          this.options.onOnline?.(false);
          this.schedule(RETRY[Math.min(this.failures++, RETRY.length - 1)] ?? 30_000);
          return;
        }
      }
    })().finally(() => {
      this.sending = null;
      if (this.heard > this.last) void this.pull();
      if (this.pending.length && this.timer === null) this.schedule(SEND_PAUSE);
    });
    return this.sending;
  }

  private async compact(): Promise<void> {
    if (!this.options.canEdit || this.last - this.stateSeq < COMPACT_AFTER) return;
    const upto = this.last;
    try {
      await this.io.compact(toBase64(this.live.state()), upto);
      this.stateSeq = Math.max(this.stateSeq, upto);
    } catch (error) {
      console.error(t("Live-Dokument zusammenfassen"), error);
    }
  }

  stop() {
    this.stopped = true;
    this.connected = false;
    if (this.timer !== null) clearTimeout(this.timer);
    this.live.doc.off("update", this.queue);
  }
}

function check(action: string, error: { message: string; code?: string } | null) {
  if (!error) return;
  console.error(`${action}: ${error.message}`);
  if (error.code === "42501") throw new DeniedError(action);
  throw new Error(t("{0} fehlgeschlagen. Bitte Verbindung prüfen.", action));
}

export function supabaseIo(projectId: string): LiveIo {
  return {
    pull: async (after) => {
      const { data, error } = await supabase.rpc("pull_project_doc", {
        p_project: projectId,
        p_after: after,
      });
      check(t("Live-Dokument laden"), error);
      return data as Pulled | null;
    },
    seed: async (state) => {
      const { error } = await supabase.rpc("seed_project_doc", {
        p_project: projectId,
        p_state: state,
      });
      check(t("Live-Dokument anlegen"), error);
    },
    push: async (update) => {
      const { data, error } = await supabase.rpc("push_project_update", {
        p_project: projectId,
        p_data: update,
      });
      check(t("Live-Änderung senden"), error);
      return Number(data);
    },
    compact: async (state, upto) => {
      const { error } = await supabase.rpc("compact_project_doc", {
        p_project: projectId,
        p_state: state,
        p_upto: upto,
      });
      check(t("Live-Dokument zusammenfassen"), error);
    },
  };
}

/** What the signed-in person may do in the project; null when they have no access. */
export async function fetchRole(projectId: string): Promise<ProjectRole | null> {
  const { data, error } = await supabase.rpc("project_role", { p_project: projectId });
  check(t("Zugriff prüfen"), error);
  return (data as ProjectRole | null) ?? null;
}
