import { diff, presentableDiff } from "@codemirror/merge";
import * as Y from "yjs";
import { isImageFile } from "./assets";

/** Origin of changes that came from someone else (or from the server), never to be sent back. */
export const REMOTE = Symbol("remote");
/** Origin of changes this browser makes outside the editor: AI edits, imports, restored versions. */
export const LOCAL = Symbol("local");
/** Origin of notes about tracked changes; they are not something a person wrote. */
export const TRACK = Symbol("track");
/** Origin of accepting or rejecting tracked changes. */
export const DECISION = Symbol("decision");
/** Origin of an accepted suggestion, so its text is not taken for that of whoever accepted it. */
export class AcceptedFrom {
  constructor(readonly name: string) {}
}

export type Files = Record<string, string>;
/** A place in a file that stays put while others type, as stored in the database. */
export type Anchor = { from: unknown; to: unknown };
export type Hunk = { from: number; to: number; original: string; replacement: string };

/** The editor counts every line break as one character, so the shared text must do the same. */
export const normalizeText = (text: string) => text.replace(/\r\n?/g, "\n");

const isHigh = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLow = (code: number) => code >= 0xdc00 && code <= 0xdfff;
const splitsPair = (text: string, at: number) =>
  at > 0 && at < text.length && isHigh(text.charCodeAt(at - 1)) && isLow(text.charCodeAt(at));

/** What has to change to turn `a` into `b`. Never cuts an emoji or other two-part character in half. */
export function hunks(a: string, b: string, forPeople = false): Hunk[] {
  if (a === b) return [];
  const config = { scanLimit: 5000, timeout: 300 };
  const result: Hunk[] = [];
  let endB = 0;
  for (const change of forPeople ? presentableDiff(a, b, config) : diff(a, b, config)) {
    let { fromA, toA, fromB, toB } = change;
    if (splitsPair(a, fromA) || splitsPair(b, fromB)) {
      fromA--;
      fromB--;
    }
    if (splitsPair(a, toA) || splitsPair(b, toB)) {
      toA++;
      toB++;
    }
    const last = result[result.length - 1];
    if (last && fromA < last.to) {
      last.to = toA;
      last.original = a.slice(last.from, toA);
      last.replacement += b.slice(endB, toB);
    } else
      result.push({
        from: fromA,
        to: toA,
        original: a.slice(fromA, toA),
        replacement: b.slice(fromB, toB),
      });
    endB = toB;
  }
  return result;
}

/**
 * The text files of one project as a shared document: every character has its own identity, so
 * changes several people make at the same time are combined without conflicts. Images stay out.
 *
 * Which files exist is kept in a map; the texts live beside it, so two people creating the same
 * file end up with one file that holds both texts instead of losing one.
 */
export class LiveDoc {
  readonly doc = new Y.Doc();
  private readonly names = this.doc.getMap<boolean>("names");
  private readonly byText = new Map<unknown, string>();
  private cache: Files = {};
  private readonly listeners = new Set<(files: Files, local: boolean) => void>();
  /** Called before changes are sent, so that what belongs to them can go along. */
  beforeSend: (() => void) | null = null;

  constructor() {
    this.doc.on("afterTransaction", (transaction: Y.Transaction) => {
      if (!transaction.changed.size) return;
      let next = this.cache;
      if (transaction.changed.has(this.names as never)) next = this.read();
      else
        for (const type of transaction.changed.keys()) {
          const name = this.byText.get(type);
          if (name === undefined || this.cache[name] === undefined) continue;
          if (next === this.cache) next = { ...this.cache };
          next[name] = (type as unknown as Y.Text).toString();
        }
      if (next === this.cache) return;
      this.cache = next;
      const local = transaction.origin !== REMOTE;
      for (const listener of [...this.listeners]) listener(next, local);
    });
  }

  private read(): Files {
    const files: Files = {};
    for (const name of [...this.names.keys()].sort()) files[name] = this.text(name).toString();
    return files;
  }

  text(name: string): Y.Text {
    const text = this.doc.getText(`file:${name}`);
    this.byText.set(text, name);
    return text;
  }

  /** The file a changed text belongs to. */
  nameOf(type: unknown): string | undefined {
    return this.byText.get(type);
  }

  /** Notes about tracked changes of a file (`track-changes.ts`). */
  notes(name: string): Y.Map<unknown> {
    return this.doc.getMap(`tracked:${name}`);
  }

  files(): Files {
    return this.cache;
  }

  get empty(): boolean {
    return this.names.size === 0;
  }

  /** Hears about every change of a text or of the file list. */
  onFiles(listener: (files: Files, local: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Makes the document hold exactly these files, touching only the characters that differ. */
  setFiles(next: Files, origin: unknown = LOCAL): void {
    this.doc.transact(() => {
      for (const [name, value] of Object.entries(next)) {
        if (isImageFile(name)) continue;
        const text = this.text(name);
        if (!this.names.has(name)) this.names.set(name, true);
        const wanted = normalizeText(value);
        for (const hunk of hunks(text.toString(), wanted).reverse()) {
          if (hunk.original) text.delete(hunk.from, hunk.original.length);
          if (hunk.replacement) text.insert(hunk.from, hunk.replacement);
        }
      }
      for (const name of [...this.names.keys()])
        if (next[name] === undefined) {
          this.names.delete(name);
          const text = this.text(name);
          text.delete(0, text.length);
          const notes = this.notes(name);
          for (const key of [...notes.keys()]) notes.delete(key);
        }
    }, origin);
  }

  state(): Uint8Array {
    return Y.encodeStateAsUpdate(this.doc);
  }

  apply(update: Uint8Array, origin: unknown = REMOTE): void {
    Y.applyUpdate(this.doc, update, origin);
  }

  anchor(name: string, from: number, to: number): Anchor {
    const text = this.text(name);
    // The start sticks to the character after it and the end to the one before it, so text that
    // others write right next to the range does not become part of it.
    const at = (index: number, assoc: number) =>
      Y.relativePositionToJSON(
        Y.createRelativePositionFromTypeIndex(text, index, assoc),
      ) as unknown;
    return from === to
      ? { from: at(from, 0), to: at(from, 0) }
      : { from: at(from, 0), to: at(to, -1) };
  }

  /** Where an anchor is now; null when this copy does not know the place. */
  resolve(name: string, anchor: unknown): { from: number; to: number } | null {
    if (typeof anchor !== "object" || anchor === null) return null;
    const text = this.text(name);
    const find = (value: unknown): number | null => {
      try {
        const position = Y.createAbsolutePositionFromRelativePosition(
          Y.createRelativePositionFromJSON(value),
          this.doc,
        );
        return position && position.type === text ? position.index : null;
      } catch {
        return null;
      }
    };
    const from = find((anchor as Anchor).from);
    const to = find((anchor as Anchor).to);
    return from === null || to === null ? null : { from, to: Math.max(from, to) };
  }

  destroy(): void {
    this.listeners.clear();
    this.doc.destroy();
  }
}

/**
 * A private copy of the document for "suggest changes": the person edits the copy, everything
 * others write keeps flowing into it, and the difference to the original is what they suggest.
 */
export class LiveDraft {
  readonly copy = new LiveDoc();
  private readonly follow = (update: Uint8Array) => this.copy.apply(update);

  constructor(readonly main: LiveDoc) {
    this.copy.apply(main.state());
    main.doc.on("update", this.follow);
  }

  /** The suggested changes, file by file, anchored in the original document. */
  changes(): Array<{ file: string; anchor: Anchor; original: string; replacement: string }> {
    const before = this.main.files();
    const after = this.copy.files();
    return Object.keys(before).flatMap((file) =>
      hunks(before[file] ?? "", after[file] ?? before[file] ?? "", true).map((hunk) => ({
        file,
        anchor: this.main.anchor(file, hunk.from, hunk.to),
        original: hunk.original,
        replacement: hunk.replacement,
      })),
    );
  }

  destroy(): void {
    this.main.doc.off("update", this.follow);
    this.copy.destroy();
  }
}
