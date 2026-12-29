import { describe, expect, it } from "vitest";
import { LiveDoc, LOCAL, AcceptedFrom } from "@/services/live-doc";
import {
  EVERYONE,
  TrackRecorder,
  decideTracked,
  hasTracked,
  isTracking,
  moveTracked,
  setTracking,
  trackedChanges,
} from "@/services/track-changes";
import { undoManager } from "@/components/studio/collab-editor";

const FILE = "main.tex";
type Person = { live: LiveDoc; recorder: TrackRecorder; id: string };

function person(id: string, from?: LiveDoc): Person {
  const live = new LiveDoc();
  if (from) live.apply(from.state());
  return { live, recorder: new TrackRecorder(live, id), id };
}
function start(text: string, on = true): Person {
  const live = new LiveDoc();
  live.setFiles({ [FILE]: text });
  if (on) setTracking(live, "anna", true);
  return person("anna", live);
}
const type = ({ live }: Person, at: number, remove: number, insert: string) =>
  live.doc.transact(() => {
    if (remove) live.text(FILE).delete(at, remove);
    if (insert) live.text(FILE).insert(at, insert);
  }, LOCAL);
const exchange = (...people: Person[]) => {
  for (const { recorder } of people) recorder.flush();
  for (const a of people) for (const b of people) if (a !== b) a.live.apply(b.live.state());
};
const text = ({ live }: Person) => live.files()[FILE];
const changes = (who: Person) => {
  who.recorder.flush();
  return trackedChanges(who.live, FILE).map(({ userId, original, replacement }) => [
    userId,
    original,
    replacement,
  ]);
};
const decide = (who: Person, accept: boolean) => {
  who.recorder.flush();
  return decideTracked(who.live, FILE, trackedChanges(who.live, FILE), accept);
};

describe("track changes", () => {
  it("notes typing, deleting and replacing while it is on, for this person only", () => {
    const anna = start("Der Hund schläft tief.", false);
    type(anna, 0, 0, "X");
    type(anna, 0, 1, "");
    expect(changes(anna)).toEqual([]);
    setTracking(anna.live, "ben", true);
    type(anna, 0, 0, "X");
    type(anna, 0, 1, "");
    expect(changes(anna)).toEqual([]);
    setTracking(anna.live, "anna", true);
    type(anna, 4, 4, "Ka");
    type(anna, 6, 0, "ter");
    expect(text(anna)).toBe("Der Kater schläft tief.");
    expect(changes(anna)).toEqual([["anna", "Hund", "Kater"]]);
    type(anna, 17, 5, "");
    expect(changes(anna)).toEqual([
      ["anna", "Hund", "Kater"],
      ["anna", " tief", ""],
    ]);
  });

  it("keeps letters typed and removed one by one as one change", () => {
    const anna = start("abcdef");
    for (let at = 5; at > 2; at--) type(anna, at - 1, 1, "");
    for (const [at, letter] of [..."xyz"].entries()) {
      type(anna, 2 + at, 0, letter);
      anna.recorder.flush();
    }
    expect(changes(anna)).toEqual([["anna", "cde", "xyz"]]);
    expect(anna.live.notes(FILE).size).toBe(1);
    type(anna, 2, 3, "");
    expect(changes(anna)).toEqual([["anna", "cde", ""]]);
  });

  it("accepts and rejects one change without touching the others", () => {
    const anna = start("eins zwei drei");
    type(anna, 5, 4, "2");
    type(anna, 0, 4, "1");
    anna.recorder.flush();
    const [first, second] = trackedChanges(anna.live, FILE);
    expect(decideTracked(anna.live, FILE, [second!], false)).toBe(true);
    expect(text(anna)).toBe("1 zwei drei");
    expect(decideTracked(anna.live, FILE, [first!], true)).toBe(true);
    expect(text(anna)).toBe("1 zwei drei");
    expect(hasTracked(anna.live, FILE)).toBe(false);
    expect(decideTracked(anna.live, FILE, [first!], false)).toBe(false);
  });

  it("shows everybody the changes of everybody, also when they write into each other", () => {
    const anna = start("Anfang Ende");
    setTracking(anna.live, EVERYONE, true);
    const ben = person("ben", anna.live);
    expect(isTracking(ben.live, "ben")).toBe(true);
    type(anna, 7, 0, "ANNA ");
    exchange(anna, ben);
    type(ben, 9, 0, "ben");
    type(anna, 0, 6, "");
    exchange(anna, ben);
    expect(text(anna)).toBe(text(ben));
    const expected = [
      ["anna", "Anfang", ""],
      ["anna", "", "AN"],
      ["ben", "", "ben"],
      ["anna", "", "NA "],
    ];
    expect(changes(anna)).toEqual(expected);
    expect(changes(ben)).toEqual(expected);
  });

  it("restores neighbouring deletions of two people in the right order", () => {
    const anna = start("1ab2");
    setTracking(anna.live, EVERYONE, true);
    const ben = person("ben", anna.live);
    type(anna, 1, 1, "");
    type(ben, 2, 1, "");
    exchange(anna, ben);
    expect(text(anna)).toBe("12");
    const [a, b] = trackedChanges(anna.live, FILE);
    expect([a?.original, b?.original]).toEqual(["a", "b"]);
    decideTracked(anna.live, FILE, [b!], false);
    decideTracked(anna.live, FILE, [a!], false);
    expect(text(anna)).toBe("1ab2");
  });

  it("notes nothing of an accepted suggestion, a new file or a removed one", () => {
    const anna = start("Text");
    anna.live.doc.transact(() => anna.live.text(FILE).insert(0, "S"), new AcceptedFrom("Ben"));
    anna.live.setFiles({ ...anna.live.files(), "neu.tex": "Neu" });
    anna.recorder.flush();
    expect(changes(anna)).toEqual([]);
    expect(hasTracked(anna.live, "neu.tex")).toBe(false);
    type(anna, 0, 1, "");
    anna.recorder.flush();
    expect(hasTracked(anna.live, FILE)).toBe(true);
    anna.live.setFiles({ "neu.tex": "Neu" });
    anna.recorder.flush();
    expect(anna.live.notes(FILE).size).toBe(0);
  });

  it("undo takes changes and decisions back, redo repeats them", () => {
    const anna = start("eins zwei drei");
    const undo = undoManager(anna.live, FILE);
    type(anna, 5, 5, "");
    undo.stopCapturing();
    expect(changes(anna)).toEqual([["anna", "zwei ", ""]]);
    undo.undo();
    expect(text(anna)).toBe("eins zwei drei");
    expect(changes(anna)).toEqual([]);
    undo.redo();
    expect(changes(anna)).toEqual([["anna", "zwei ", ""]]);
    decide(anna, false);
    expect(text(anna)).toBe("eins zwei drei");
    expect(changes(anna)).toEqual([]);
    undo.undo();
    expect(text(anna)).toBe("eins drei");
    expect(changes(anna)).toEqual([["anna", "zwei ", ""]]);
    decide(anna, true);
    expect(changes(anna)).toEqual([]);
    undo.undo();
    expect(changes(anna)).toEqual([["anna", "zwei ", ""]]);
  });

  it("text written while tracking stays noted after deleting it and undoing that", () => {
    const anna = start("ab");
    const undo = undoManager(anna.live, FILE);
    type(anna, 1, 0, "neu");
    undo.stopCapturing();
    type(anna, 1, 3, "");
    undo.stopCapturing();
    expect(changes(anna)).toEqual([]);
    undo.undo();
    expect(changes(anna)).toEqual([["anna", "", "neu"]]);
    decide(anna, false);
    expect(text(anna)).toBe("ab");
    undo.undo();
    expect(text(anna)).toBe("aneub");
    expect(changes(anna)).toEqual([["anna", "", "neu"]]);
  });

  it("carries open changes over when a file is renamed", () => {
    const anna = start("eins zwei drei vier");
    type(anna, 5, 4, "2");
    type(anna, 12, 4, "");
    anna.recorder.flush();
    const before = trackedChanges(anna.live, FILE);
    const old = text(anna) ?? "";
    anna.live.setFiles({ "neu.tex": `% neu\n${old}` });
    moveTracked(anna.live, "neu.tex", old, before);
    const after = trackedChanges(anna.live, "neu.tex");
    expect(after.map(({ original, replacement }) => [original, replacement])).toEqual([
      ["zwei", "2"],
      ["vier", ""],
    ]);
    decideTracked(anna.live, "neu.tex", after, false);
    expect(anna.live.files()).toEqual({ "neu.tex": "% neu\neins zwei drei vier" });
  });

  it("loses nothing when somebody decides while the author goes on writing", () => {
    const anna = start("ab");
    const ben = person("ben", anna.live);
    type(anna, 1, 0, "X");
    exchange(anna, ben);
    decide(ben, true);
    type(anna, 2, 0, "Y");
    exchange(anna, ben);
    expect(text(ben)).toBe("aXYb");
    expect(
      changes(ben)
        .map((change) => change[2])
        .join(""),
    ).toContain("Y");
    expect(changes(anna)).toEqual(changes(ben));
  });

  // Undoing is left to one person here: when two people delete the same words and one of them
  // undoes that, Yjs brings the words back as new ones, beside the deletion of the other.
  it.each([
    ["two people writing", 2],
    ["one person writing and undoing", 1],
  ])("rejecting all restores the text exactly: %s", (_name, writers) => {
    let seed = 7;
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return (seed >> 8) % n;
    };
    for (let round = 0; round < 300; round++) {
      const original = "Lorem ipsum dolor sit amet, consetetur sadipscing.";
      const anna = start(original);
      setTracking(anna.live, EVERYONE, true);
      const ben = person("ben", anna.live);
      const people = [anna, ben];
      const undos = people.map(({ live }) => undoManager(live, FILE));
      for (let step = 0; step < 30; step++) {
        const at = random(writers);
        const who = people[at]!;
        const what = random(10);
        if (what === 0) exchange(anna, ben);
        else if (what === 1 && writers === 1) undos[at]!.undo();
        else if (what === 2 && writers === 1) undos[at]!.redo();
        else if (what === 3) undos[at]!.stopCapturing();
        else if (what === 4) who.recorder.flush();
        else {
          const length = text(who)!.length;
          const from = random(length + 1);
          type(who, from, Math.min(random(6), length - from), "xyzuvw".slice(0, random(5)));
        }
      }
      exchange(anna, ben);
      exchange(anna, ben);
      expect(text(anna)).toBe(text(ben));
      expect(changes(anna)).toEqual(changes(ben));
      for (const change of trackedChanges(anna.live, FILE)) {
        expect(text(anna)!.slice(change.from, change.to)).toBe(change.replacement);
      }
      const other = person("carla", anna.live);
      const now = text(anna);
      decide(other, true);
      expect(text(other), `round ${round}`).toBe(now);
      decide(anna, false);
      expect(text(anna), `round ${round}`).toBe(original);
    }
  });
});
