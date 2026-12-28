import { sourceWords, type SourcePiece, type SpellLanguage } from "./spell-text";

/**
 * A paragraph as it reads in print, for checks that need whole sentences. Formulas, citations and
 * references stand in it as short substitutes, and every character knows its place in the source.
 */
export type Prose = {
  text: string;
  /** Where each character begins and ends in the source. */
  starts: number[];
  ends: number[];
  /** Characters that only stand for something, such as a formula. */
  holes: boolean[];
  /** Set where the source names the language itself. */
  language?: SpellLanguage | "other";
};

const empty = (language?: Prose["language"]): Prose => ({
  text: "",
  starts: [],
  ends: [],
  holes: [],
  ...(language ? { language } : {}),
});

function add(prose: Prose, piece: SourcePiece): void {
  const { value, from, to, hole = false } = piece;
  if (/^\s+$/.test(value)) {
    if (!prose.text || prose.text.endsWith(" ")) {
      if (prose.text) prose.ends[prose.ends.length - 1] = to;
      return;
    }
    prose.text += " ";
    prose.starts.push(from);
    prose.ends.push(to);
    prose.holes.push(false);
    return;
  }
  // A word written with commands for its umlauts is longer in the source than in print.
  const even = !hole && value.length === to - from;
  for (let i = 0; i < value.length; i++) {
    prose.starts.push(even ? from + i : from);
    prose.ends.push(even ? from + i + 1 : to);
    prose.holes.push(hole);
  }
  prose.text += value;
}

/** The paragraphs of a source; footnotes stand on their own, so they do not cut a sentence. */
export function proseOf(source: string): Prose[] {
  const done: Prose[] = [];
  let paragraph = -1;
  let current = empty();
  let notes: Array<{ end: number; prose: Prose }> = [];
  sourceWords(source, true, (piece) => {
    if (piece.paragraph !== paragraph) {
      paragraph = piece.paragraph;
      done.push(current, ...notes.map((note) => note.prose));
      notes = [];
      current = empty(piece.language);
    }
    while (notes.length && piece.from >= (notes[notes.length - 1]?.end ?? 0)) {
      const note = notes.pop();
      if (note) done.push(note.prose);
    }
    if (piece.kind === "note") {
      notes.push({ end: piece.to, prose: empty(piece.language) });
      return;
    }
    if (piece.kind === "break") {
      if (notes.length) return;
      done.push(current);
      current = empty(piece.language);
      return;
    }
    const target = notes[notes.length - 1]?.prose ?? current;
    if (piece.language && piece.language !== target.language) {
      if (!target.text.trim()) target.language = piece.language;
      // A few words in another language inside a sentence are nothing to judge.
      else {
        add(target, { ...piece, hole: true });
        return;
      }
    }
    add(target, piece);
  });
  done.push(current, ...notes.map((note) => note.prose));
  for (const prose of done)
    // The same paragraph is the same text, whatever follows it.
    if (prose.text.endsWith(" ")) {
      prose.text = prose.text.slice(0, -1);
      prose.starts.pop();
      prose.ends.pop();
      prose.holes.pop();
    }
  return done.filter((prose) => prose.text.trim());
}
