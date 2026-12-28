import * as Y from "yjs";
import { AcceptedFrom, DECISION, TRACK, hunks, type LiveDoc } from "./live-doc";
import { WORDS_FILE } from "./project-words";

/**
 * Tracked changes: what a person writes goes into the shared text at once, and the document notes
 * which characters are theirs and what they deleted, until somebody accepts or rejects it.
 *
 * Every character of a Yjs text has an identity (client, clock) that never changes, so a note is a
 * list of identities instead of positions: it stays right however others write around it, and what
 * was deleted still has its place in the text. Notes are kept per file in a map beside the text.
 * They hold no name, only the person's id, so deleting an account leaves no name behind.
 */
type Range = [client: number, clock: number, length: number];
type Deleted = [client: number, clock: number, text: string];
type Note = { u: string; t: number; i?: Range[]; d?: Deleted[] };

/** One passage a person changed: what they deleted, what they wrote instead, or both. */
export type TrackedPart = { kind: "ins" | "del"; from: number; to: number; text: string };
export type TrackedChange = {
  id: string;
  file: string;
  userId: string;
  time: number;
  /** Where it is in the text as it is now. */
  from: number;
  to: number;
  original: string;
  replacement: string;
  parts: TrackedPart[];
  ids: Range[];
};

/** Tracking for everybody in the project, whoever they are. */
export const EVERYONE = "*";
/** So long, and so many passages, one note goes on before the next one begins. */
const NOTE_TIME = 60_000;
const NOTE_PARTS = 60;
const FLUSH = 400;
const FORGET = 24 * 60 * 60_000;

const notes = (live: LiveDoc, file: string) => live.notes(file) as Y.Map<Note>;
const setting = (live: LiveDoc) => live.doc.getMap<boolean>("tracking");
const isString = (item: Y.Item) => item.content instanceof Y.ContentString;
const textOf = (item: Y.Item) => (item.content as Y.ContentString).str;

export const tracksEveryone = (live: LiveDoc) => setting(live).get(EVERYONE) === true;
export const isTracking = (live: LiveDoc, userId: string) =>
  tracksEveryone(live) || setting(live).get(userId) === true;
export function setTracking(live: LiveDoc, who: string, on: boolean): void {
  if ((setting(live).get(who) === true) === on) return;
  live.doc.transact(() => {
    if (on) setting(live).set(who, true);
    else setting(live).delete(who);
  }, TRACK);
}

/** For an index that only says which characters are meant. */
const NOBODY: Note = { u: "", t: 0 };
type Span = { from: number; to: number; note: Note; text: string };
/** Which characters are noted, by client; the spans of a client are in order and do not overlap. */
class Index {
  private readonly clients = new Map<number, Span[]>();
  private sorted = true;

  add(client: number, from: number, length: number, note: Note, text = "") {
    let list = this.clients.get(client);
    if (!list) this.clients.set(client, (list = []));
    list.push({ from, to: from + length, note, text });
    this.sorted = false;
  }

  private sort() {
    this.sorted = true;
    for (const [client, list] of this.clients) {
      // The same order in every browser, whatever order the notes arrived in.
      list.sort(
        (a, b) =>
          a.from - b.from ||
          a.note.t - b.note.t ||
          a.note.u.localeCompare(b.note.u, "en") ||
          b.to - a.to,
      );
      let end = 0;
      const clean: Span[] = [];
      // Two people can delete the same words at the same time; the first note speaks for both.
      for (const span of list) {
        const cut = Math.max(0, end - span.from);
        if (span.from + cut >= span.to) continue;
        clean.push(cut ? { ...span, from: span.from + cut, text: span.text.slice(cut) } : span);
        end = span.to;
      }
      this.clients.set(client, clean);
    }
  }

  /** Cuts a run of characters where a note begins or ends; `span` is null in between. */
  split(
    client: number,
    clock: number,
    length: number,
  ): Array<{ from: number; to: number; span: Span | null }> {
    if (!this.sorted) this.sort();
    const list = this.clients.get(client) ?? [];
    const end = clock + length;
    let low = 0;
    let high = list.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((list[middle] as Span).to <= clock) low = middle + 1;
      else high = middle;
    }
    const result: Array<{ from: number; to: number; span: Span | null }> = [];
    let at = clock;
    for (; at < end && low < list.length; low++) {
      const span = list[low] as Span;
      if (span.from >= end) break;
      if (span.from > at) result.push({ from: at, to: span.from, span: null });
      const from = Math.max(at, span.from);
      at = Math.min(end, span.to);
      result.push({ from, to: at, span });
    }
    if (at < end) result.push({ from: at, to: end, span: null });
    return result;
  }
}

function indexOf(list: Iterable<Note>): { ins: Index; del: Index } {
  const ins = new Index();
  const del = new Index();
  for (const note of list) {
    if (typeof note !== "object" || note === null) continue;
    for (const [client, clock, length] of note.i ?? []) ins.add(client, clock, length, note);
    for (const [client, clock, text] of note.d ?? [])
      del.add(client, clock, text.length, note, text);
  }
  return { ins, del };
}

export const hasTracked = (live: LiveDoc, file: string) => notes(live, file).size > 0;

/** All open changes of a file, from top to bottom. */
export function trackedChanges(live: LiveDoc, file: string): TrackedChange[] {
  const map = notes(live, file);
  if (!map.size) return [];
  const { ins, del } = indexOf(map.values());
  const result: TrackedChange[] = [];
  let open: TrackedChange | null = null;
  let index = 0;
  const add = (kind: "ins" | "del", span: Span, id: Range, text: string) => {
    if (!open || open.userId !== span.note.u || open.to !== index) {
      open = {
        id: `${kind}:${id[0]}:${id[1]}`,
        file,
        userId: span.note.u,
        time: span.note.t,
        from: index,
        to: index,
        original: "",
        replacement: "",
        parts: [],
        ids: [],
      };
      result.push(open);
    }
    const length = kind === "ins" ? text.length : 0;
    const last = open.parts[open.parts.length - 1];
    if (last?.kind === kind) {
      last.text += text;
      last.to += length;
    } else open.parts.push({ kind, from: index, to: index + length, text });
    if (kind === "ins") open.replacement += text;
    else open.original += text;
    open.to += length;
    open.time = Math.max(open.time, span.note.t);
    open.ids.push(id);
  };
  for (let item = live.text(file)._start; item; item = item.right) {
    const { client, clock } = item.id;
    if (item.deleted) {
      for (const { from, to, span } of del.split(client, clock, item.length))
        if (span)
          add(
            "del",
            span,
            [client, from, to - from],
            span.text.slice(from - span.from, to - span.from),
          );
    } else if (item.countable) {
      const text = isString(item) ? textOf(item) : "";
      for (const { from, to, span } of ins.split(client, clock, item.length)) {
        if (span) add("ins", span, [client, from, to - from], text.slice(from - clock, to - clock));
        else open = null;
        index += to - from;
      }
    }
  }
  return result;
}

/** Takes characters out of the notes; a note without any is gone. */
function forget(map: Y.Map<Note>, gone: Index): void {
  for (const [key, note] of [...map.entries()]) {
    const i: Range[] = [];
    const d: Deleted[] = [];
    let changed = false;
    for (const [client, clock, length] of note.i ?? [])
      for (const { from, to, span } of gone.split(client, clock, length)) {
        if (span) changed = true;
        else i.push([client, from, to - from]);
      }
    for (const [client, clock, text] of note.d ?? [])
      for (const { from, to, span } of gone.split(client, clock, text.length)) {
        if (span) changed = true;
        else d.push([client, from, text.slice(from - clock, to - clock)]);
      }
    if (!changed) continue;
    if (i.length || d.length) map.set(key, noteOf(note.u, note.t, i, d));
    else map.delete(key);
  }
}
const noteOf = (u: string, t: number, i: Range[], d: Deleted[]): Note => ({
  u,
  t,
  ...(i.length ? { i } : {}),
  ...(d.length ? { d } : {}),
});

/** Yjs remembers where in a text it was last; what is changed by identity has to clear that. */
function forgetPlaces(text: Y.Text) {
  const { _searchMarker: markers } = text as unknown as { _searchMarker: unknown[] | null };
  if (markers) markers.length = 0;
}

function deleteById(transaction: Y.Transaction, [client, clock, length]: Range): void {
  const end = clock + length;
  for (let at = clock; at < end;) {
    const item = Y.getItemCleanStart(transaction, Y.createID(client, at));
    if (!(item instanceof Y.Item)) return;
    if (at + item.length > end)
      Y.getItemCleanEnd(transaction, transaction.doc.store, Y.createID(client, end - 1));
    at += item.length;
    item.delete(transaction);
  }
}

/** Puts text exactly where deleted characters stood, also between other deleted ones. */
function insertBehind(
  transaction: Y.Transaction,
  text: Y.Text,
  client: number,
  clock: number,
  value: string,
) {
  const { store, clientID } = transaction.doc;
  const left = Y.getItemCleanEnd(transaction, store, Y.createID(client, clock));
  if (!(left instanceof Y.Item)) return;
  const { right } = left;
  new Y.Item(
    Y.createID(clientID, Y.getState(store, clientID)),
    left,
    left.lastId,
    right,
    right?.id ?? null,
    text,
    null,
    new Y.ContentString(value),
  ).integrate(transaction, 0);
}

/**
 * Accepts or rejects changes of one file, as one step that can be undone. Decides on exactly the
 * characters that were shown; what was written since stays open. Returns false when others had
 * already decided about all of it.
 */
export function decideTracked(
  live: LiveDoc,
  file: string,
  list: TrackedChange[],
  accept: boolean,
): boolean {
  const map = notes(live, file);
  const text = live.text(file);
  const wanted = new Index();
  for (const { ids } of list)
    for (const [client, clock, length] of ids) wanted.add(client, clock, length, NOBODY);
  let found = false;
  live.doc.transact((transaction) => {
    const { ins, del } = indexOf(map.values());
    const remove: Range[] = [];
    const restore: Deleted[] = [];
    for (let item = text._start; item; item = item.right) {
      const { client, clock } = item.id;
      for (const part of wanted.split(client, clock, item.length)) {
        if (!part.span) continue;
        for (const { from, to, span } of (item.deleted ? del : ins).split(
          client,
          part.from,
          part.to - part.from,
        )) {
          if (!span) continue;
          found = true;
          if (item.deleted)
            restore.push([client, from, span.text.slice(from - span.from, to - span.from)]);
          else remove.push([client, from, to - from]);
        }
      }
    }
    if (!found) return;
    forget(map, wanted);
    if (accept) return;
    for (const range of remove) deleteById(transaction, range);
    for (const [client, clock, value] of restore)
      insertBehind(transaction, text, client, clock + value.length - 1, value);
    forgetPlaces(text);
  }, DECISION);
  return found;
}

function addRange(
  list: Range[],
  [client, clock, length]: Range,
  gap?: { from: number; to: number },
): void {
  const last = list[list.length - 1];
  const end = last && last[0] === client ? last[1] + last[2] : -1;
  // Between two bursts of typing lies nothing but the note about the first one.
  if (last && (end === clock || (gap?.from === end && gap.to === clock)))
    list[list.length - 1] = [client, last[1], clock + length - last[1]];
  else list.push([client, clock, length]);
}
function addDeleted(list: Deleted[], [client, clock, text]: Deleted): void {
  const last = list[list.length - 1];
  if (last && last[0] === client && last[1] + last[2].length === clock)
    list[list.length - 1] = [client, last[1], last[2] + text];
  else if (last && last[0] === client && clock + text.length === last[1])
    list[list.length - 1] = [client, clock, text + last[2]];
  else list.push([client, clock, text]);
}

/** Notes what this browser changes in the shared text while tracking is on for this person. */
export class TrackRecorder {
  private readonly pending = new Map<string, { i: Range[]; d: Deleted[] }>();
  /** The note this person is working on, per file. */
  private readonly current = new Map<string, { key: string; since: number }>();
  /** The clocks that writing the last notes took. */
  private gap = { from: -1, to: -1 };
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly live: LiveDoc,
    private readonly userId: string,
  ) {
    this.clean();
    live.doc.on("afterTransaction", this.look);
    live.beforeSend = () => this.flush();
  }

  /** Notes about text that was deleted long ago only take up room. */
  private clean() {
    this.live.doc.transact(() => {
      for (const file of Object.keys(this.live.files())) {
        const map = notes(this.live, file);
        if (!map.size) continue;
        const alive = new Index();
        for (let item = this.live.text(file)._start; item; item = item.right)
          if (!item.deleted) alive.add(item.id.client, item.id.clock, item.length, NOBODY);
        for (const [key, note] of [...map.entries()])
          if (
            !note.d?.length &&
            Date.now() - note.t > FORGET &&
            !(note.i ?? []).some(([client, clock, length]) =>
              alive.split(client, clock, length).some((part) => part.span),
            )
          )
            map.delete(key);
      }
    }, TRACK);
  }

  private index(file: string) {
    const waiting = this.pending.get(file);
    const map = notes(this.live, file);
    return indexOf([
      ...map.values(),
      ...(waiting ? [noteOf(this.userId, Date.now(), waiting.i, waiting.d)] : []),
    ]);
  }

  private readonly look = (transaction: Y.Transaction) => {
    const { origin, doc } = transaction;
    if (!transaction.local || origin === TRACK) return;
    const undo = origin instanceof Y.UndoManager ? origin : null;
    const on =
      isTracking(this.live, this.userId) &&
      !(origin instanceof AcceptedFrom) &&
      origin !== DECISION;
    if (!on && !undo) return;
    const names = transaction.changed.get(this.live.doc.getMap("names") as never);
    const me = doc.clientID;
    const start = transaction.beforeState.get(me) ?? 0;
    for (const type of transaction.changed.keys()) {
      const file = this.live.nameOf(type);
      // The project's dictionary is a tool of the studio, not text somebody has to agree with.
      if (file === undefined || file === WORDS_FILE) continue;
      // A file that was just added or removed is not a change of its text.
      if (names?.has(file)) {
        this.pending.delete(file);
        continue;
      }
      const { ins, del } = this.index(file);
      /** Text that an undo brought back is new to Yjs; this says which one it was. */
      const back = new Index();
      const bring: Array<{ note: Note; range: Range }> = [];
      const returned = new Index();
      let anyReturned = false;
      if (undo?.currStackItem)
        Y.iterateDeletedStructs(transaction, undo.currStackItem.deletions, (item) => {
          if (!(item instanceof Y.Item) || item.parent !== type || !item.redone) return;
          const { redone } = item;
          if (redone.client !== me || redone.clock < start) return;
          back.add(me, redone.clock, item.length, NOBODY);
          for (const part of ins.split(item.id.client, item.id.clock, item.length))
            if (part.span)
              bring.push({
                note: part.span.note,
                range: [me, redone.clock + part.from - item.id.clock, part.to - part.from],
              });
          for (const part of del.split(item.id.client, item.id.clock, item.length))
            if (part.span) {
              returned.add(item.id.client, part.from, part.to - part.from, NOBODY);
              anyReturned = true;
            }
        });
      if (anyReturned) {
        this.flush();
        const map = notes(this.live, file);
        doc.transact(() => forget(map, returned), TRACK);
        this.current.delete(file);
      }
      const added = { i: [] as Range[], d: [] as Deleted[] };
      for (const { note, range } of bring) {
        if (note.u === this.userId) addRange(added.i, range);
        else
          doc.transact(
            () =>
              notes(this.live, file).set(crypto.randomUUID(), { u: note.u, t: note.t, i: [range] }),
            TRACK,
          );
      }
      if (on) {
        const structs = doc.store.clients.get(me) ?? [];
        const end = transaction.afterState.get(me) ?? 0;
        if (end > start)
          for (let at = Y.findIndexSS(structs, start); at < structs.length; at++) {
            const item = structs[at];
            if (!(item instanceof Y.Item) || item.id.clock >= end) break;
            if (item.parent !== type || item.deleted || !isString(item)) continue;
            for (const part of back.split(me, item.id.clock, item.length))
              if (!part.span) addRange(added.i, [me, part.from, part.to - part.from]);
          }
        // Undoing only goes back to what was there before; a decision that is made again is none
        // of this person's own changes either.
        if (!undo?.undoing && !(undo && transaction.changed.has(notes(this.live, file) as never)))
          Y.iterateDeletedStructs(transaction, transaction.deleteSet, (item) => {
            if (!(item instanceof Y.Item) || item.parent !== type || !isString(item)) return;
            const { client, clock } = item.id;
            if (client === me && clock >= start) return;
            const text = textOf(item);
            for (const part of ins.split(client, clock, item.length))
              if (!part.span)
                addDeleted(added.d, [
                  client,
                  part.from,
                  text.slice(part.from - clock, part.to - clock),
                ]);
          });
      }
      if (!added.i.length && !added.d.length) continue;
      let waiting = this.pending.get(file);
      if (!waiting) this.pending.set(file, (waiting = { i: [], d: [] }));
      for (const range of added.i) addRange(waiting.i, range);
      for (const piece of added.d) addDeleted(waiting.d, piece);
      this.timer ??= setTimeout(() => this.flush(), FLUSH);
    }
  };

  /** Writes down what is waiting; called before changes are sent, so both arrive together. */
  flush(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (!this.pending.size) return;
    const waiting = [...this.pending];
    this.pending.clear();
    const { doc } = this.live;
    const from = Y.getState(doc.store, doc.clientID);
    doc.transact(() => {
      for (const [file, { i, d }] of waiting) {
        if (this.live.files()[file] === undefined) continue;
        const map = notes(this.live, file);
        const last = this.current.get(file);
        const old = last && Date.now() - last.since < NOTE_TIME ? map.get(last.key) : undefined;
        const goOn = old && (old.i?.length ?? 0) + (old.d?.length ?? 0) < NOTE_PARTS;
        const ranges: Range[] = goOn ? [...(old.i ?? [])] : [];
        const pieces: Deleted[] = goOn ? [...(old.d ?? [])] : [];
        for (const range of i) addRange(ranges, range, this.gap);
        for (const piece of d) addDeleted(pieces, piece);
        // A new key each time: whoever decides on the old note at this moment then changes that
        // one, and nothing written since can get lost with it.
        const key = crypto.randomUUID();
        map.set(key, noteOf(this.userId, Date.now(), ranges, pieces));
        if (goOn && last) map.delete(last.key);
        this.current.set(file, { key, since: goOn && last ? last.since : Date.now() });
      }
    }, TRACK);
    this.gap = { from, to: Y.getState(doc.store, doc.clientID) };
  }

  destroy(): void {
    this.flush();
    this.live.doc.off("afterTransaction", this.look);
    this.live.beforeSend = null;
  }
}

/**
 * Open changes follow their file to its new name. The renamed file is a new text for Yjs, so they
 * are noted again there; `before` is what the changes looked like under the old name.
 */
export function moveTracked(
  live: LiveDoc,
  to: string,
  oldText: string,
  before: TrackedChange[],
): void {
  const newText = live.files()[to];
  if (newText === undefined || !before.length) return;
  const changes = hunks(oldText, newText);
  const shift = (at: number) =>
    changes
      .filter((change) => change.to <= at)
      .reduce((sum, change) => sum + change.replacement.length - change.original.length, at);
  const text = live.text(to);
  const { doc } = live;
  doc.transact(() => {
    const found = before.map(({ userId, time }) => ({
      userId,
      time,
      i: [] as Range[],
      d: [] as Deleted[],
    }));
    let index = 0;
    for (let item = text._start; item; item = item.right) {
      if (item.deleted || !item.countable) continue;
      const next = index + item.length;
      before.forEach((change, at) => {
        for (const part of change.parts) {
          if (part.kind !== "ins") continue;
          const from = Math.max(index, shift(part.from));
          const end = Math.min(next, shift(part.to));
          if (from < end && item)
            found[at]?.i.push([item.id.client, item.id.clock + from - index, end - from]);
        }
      });
      index = next;
    }
    // Deleted text gets its place in the new file by standing there for a moment.
    for (let at = before.length - 1; at >= 0; at--)
      for (const part of [...(before[at]?.parts ?? [])].reverse()) {
        if (part.kind !== "del") continue;
        const place = shift(part.from);
        const clock = Y.getState(doc.store, doc.clientID);
        text.insert(place, part.text);
        text.delete(place, part.text.length);
        found[at]?.d.push([doc.clientID, clock, part.text]);
      }
    for (const { userId, time, i, d } of found)
      if (i.length || d.length)
        notes(live, to).set(crypto.randomUUID(), noteOf(userId, time, i, d));
  }, TRACK);
}
