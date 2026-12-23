import { describe, expect, it, vi } from "vitest";
import { commentRequest, excerptAround } from "../services/comment-ai";
import type { Thread } from "../services/comments";
import { LOCAL, LiveDoc, LiveDraft, hunks } from "../services/live-doc";
import {
  COMPACT_AFTER,
  DeniedError,
  LiveSync,
  fromBase64,
  toBase64,
  type LiveIo,
} from "../services/live-sync";
import { applySuggestion, placeSuggestions, type Suggestion } from "../services/suggestions";

/** Stands in for the database: numbers changes without gaps and rings everyone. */
class Server {
  doc: { state: string; stateSeq: number; seq: number } | null = null;
  updates: Array<{ seq: number; data: string }> = [];
  members = new Set<LiveSync>();
  down = false;
  denied = false;
  io(): LiveIo {
    const up = () => {
      if (this.down) throw new Error("offline");
    };
    return {
      pull: async (after) => {
        up();
        if (!this.doc) return null;
        return {
          seq: this.doc.seq,
          state_seq: this.doc.stateSeq,
          state: after < 0 || this.doc.stateSeq > after ? this.doc.state : null,
          updates: this.updates.filter((u) => u.seq > after).map((u) => u.data),
        };
      },
      seed: async (state) => {
        up();
        this.doc ??= { state, stateSeq: 0, seq: 0 };
      },
      push: async (data) => {
        up();
        if (this.denied) throw new DeniedError("nein");
        if (!this.doc) throw new Error("kein Dokument");
        const seq = ++this.doc.seq;
        this.updates.push({ seq, data });
        for (const member of this.members) member.ring(seq);
        return seq;
      },
      compact: async (state, upto) => {
        up();
        if (!this.doc || this.doc.stateSeq >= upto) return;
        this.doc.state = state;
        this.doc.stateSeq = upto;
        this.updates = this.updates.filter((u) => u.seq > upto);
      },
    };
  }
  async join(files: Record<string, string> = {}, live = new LiveDoc(), canEdit = true) {
    const states: boolean[] = [];
    const denied = vi.fn();
    const sync = new LiveSync(live, this.io(), {
      canEdit,
      sendPause: 0,
      onOnline: (value) => states.push(value),
      onDenied: denied,
    });
    this.members.add(sync);
    const joined = await sync.connect(() => files);
    return { live, sync, joined, states, denied };
  }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
const type = (live: LiveDoc, file: string, at: number, text: string) =>
  live.doc.transact(() => live.text(file).insert(at, text), LOCAL);

describe("differences between two texts", () => {
  const rebuild = (a: string, b: string, forPeople = false) =>
    hunks(a, b, forPeople)
      .reverse()
      .reduce((text, h) => text.slice(0, h.from) + h.replacement + text.slice(h.to), a);

  it("turn one text into the other", () => {
    const pairs = [
      ["", "neu"],
      ["alt", ""],
      ["Der Hund läuft schnell.", "Die Katze läuft sehr schnell heim."],
      ["a\nb\nc\nd", "a\nX\nc\nY\nd"],
    ] as const;
    for (const [a, b] of pairs) {
      expect(rebuild(a, b)).toBe(b);
      expect(rebuild(a, b, true)).toBe(b);
    }
  });

  it("never cut an emoji in half", () => {
    for (const [a, b] of [
      ["x😀y", "x😁y"],
      ["😀😀", "😁😀😂"],
      ["🇩🇪 a", "🇫🇷 a"],
    ] as const) {
      expect(rebuild(a, b)).toBe(b);
      const live = new LiveDoc();
      live.setFiles({ "main.tex": a });
      live.setFiles({ "main.tex": b });
      expect(live.files()["main.tex"]).toBe(b);
      const copy = new LiveDoc();
      copy.apply(live.state());
      expect(copy.files()["main.tex"]).toBe(b);
    }
  });
});

describe("live document", () => {
  it("keeps images out, removes files and uses one kind of line break", () => {
    const live = new LiveDoc();
    live.setFiles({ "main.tex": "a\r\nb", "bild.png": "data:image/png;base64,AA", "alt.tex": "x" });
    expect(live.files()).toEqual({ "main.tex": "a\nb", "alt.tex": "x" });
    live.setFiles({ "main.tex": "a\nb" });
    expect(live.files()).toEqual({ "main.tex": "a\nb" });
    live.setFiles({ "main.tex": "a\nb", "alt.tex": "neu" });
    expect(live.files()["alt.tex"]).toBe("neu");
  });

  it("stores bytes as text and back", () => {
    const bytes = Uint8Array.from({ length: 70_000 }, (_, i) => i % 256);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
  });
});

describe("typing together", () => {
  it("keeps what two people write in the same paragraph at the same moment", async () => {
    const server = new Server();
    const a = await server.join({ "main.tex": "Der Hund läuft." });
    const b = await server.join({ "main.tex": "wird ignoriert" });
    expect(b.live.files()["main.tex"]).toBe("Der Hund läuft.");
    type(a.live, "main.tex", 4, "große ");
    type(b.live, "main.tex", 14, " schnell");
    await settle();
    expect(a.live.files()["main.tex"]).toBe("Der große Hund läuft schnell.");
    expect(b.live.files()).toEqual(a.live.files());
  });

  it("starts the document only once when two people open the project together", async () => {
    const server = new Server();
    const [a, b] = await Promise.all([
      server.join({ "main.tex": "Text" }),
      server.join({ "main.tex": "Text" }),
    ]);
    await settle();
    expect(a.live.files()).toEqual({ "main.tex": "Text" });
    expect(b.live.files()).toEqual({ "main.tex": "Text" });
  });

  it("combines work done offline and sends it once the connection is back", async () => {
    const server = new Server();
    const a = await server.join({ "main.tex": "eins drei" });
    const b = await server.join();
    // B goes offline with a stored copy, both write on, B opens the project again.
    server.members.delete(b.sync);
    b.sync.stop();
    type(b.live, "main.tex", 5, "zwei ");
    type(a.live, "main.tex", 9, " vier");
    await settle();
    const stored = new LiveDoc();
    stored.apply(b.live.state(), LOCAL);
    const back = await server.join({}, stored);
    await settle();
    expect(back.live.files()["main.tex"]).toBe("eins zwei drei vier");
    expect(a.live.files()).toEqual(back.live.files());
  });

  it("keeps unsent changes when the server does not answer", async () => {
    vi.useFakeTimers();
    try {
      const server = new Server();
      const a = await server.join({ "main.tex": "x" });
      server.down = true;
      type(a.live, "main.tex", 1, "y");
      await vi.advanceTimersByTimeAsync(100);
      expect(a.sync.unsent).toBe(true);
      expect(a.states.at(-1)).toBe(false);
      server.down = false;
      await vi.advanceTimersByTimeAsync(3000);
      expect(a.sync.unsent).toBe(false);
      expect(a.states.at(-1)).toBe(true);
      expect(server.updates).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not send again what the server already has", async () => {
    const server = new Server();
    const a = await server.join({ "main.tex": "abc" });
    a.live.setFiles({ "main.tex": "ac" });
    await settle();
    const before = server.updates.length;
    const stored = new LiveDoc();
    stored.apply(a.live.state());
    await server.join({}, stored);
    await settle();
    expect(server.updates).toHaveLength(before);
  });

  it("lets people without the right to edit read along but not start or change anything", async () => {
    const server = new Server();
    expect((await server.join({ "main.tex": "x" }, new LiveDoc(), false)).joined).toBe(false);
    const a = await server.join({ "main.tex": "x" });
    const reader = await server.join({}, new LiveDoc(), false);
    type(a.live, "main.tex", 1, "y");
    await settle();
    expect(reader.live.files()["main.tex"]).toBe("xy");
    type(reader.live, "main.tex", 0, "z");
    await settle();
    expect(a.live.files()["main.tex"]).toBe("xy");
  });

  it("reports when the right to edit was taken away", async () => {
    const server = new Server();
    const a = await server.join({ "main.tex": "x" });
    server.denied = true;
    type(a.live, "main.tex", 1, "y");
    await settle();
    expect(a.denied).toHaveBeenCalled();
  });

  it("ends up with the same text everywhere after a lot of simultaneous typing", async () => {
    const server = new Server();
    const people = [await server.join({ "main.tex": "Anfang\nEnde" })];
    people.push(await server.join(), await server.join());
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 250; round++) {
      const person = people[random(3)]!;
      const text = person.live.text("main.tex");
      if (random(4) === 0 && text.length > 5)
        person.live.doc.transact(() => text.delete(random(text.length - 3), 2), LOCAL);
      else type(person.live, "main.tex", random(text.length + 1), `w${round} `);
      if (random(3) === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    await settle();
    await Promise.all(people.map((person) => person.sync.pull()));
    const result = people[0]!.live.files();
    expect(people[1]!.live.files()).toEqual(result);
    expect(people[2]!.live.files()).toEqual(result);
    expect(server.doc!.seq).toBeGreaterThan(COMPACT_AFTER / 2);
    const late = await server.join();
    expect(late.live.files()).toEqual(result);
  });

  it("folds old changes into the snapshot without losing any", async () => {
    const server = new Server();
    const a = await server.join({ "main.tex": "" });
    for (let i = 0; i < COMPACT_AFTER + 5; i++) {
      type(a.live, "main.tex", a.live.text("main.tex").length, `${i};`);
      await a.sync.flush();
    }
    await settle();
    expect(server.updates.length).toBeLessThan(10);
    const late = await server.join();
    expect(late.live.files()).toEqual(a.live.files());
  });
});

describe("suggested changes", () => {
  const start = (text: string) => {
    const main = new LiveDoc();
    main.setFiles({ "main.tex": text });
    return { main, draft: new LiveDraft(main) };
  };
  const stored = (draft: LiveDraft): Suggestion[] =>
    draft.changes().map((change, i) => ({
      id: String(i),
      author_id: "u",
      author_name: "Anna",
      created_at: "",
      ...change,
      anchor: JSON.parse(JSON.stringify(change.anchor)) as unknown,
    }));

  it("leave the text alone until someone accepts them one by one", () => {
    const { main, draft } = start("Der Hund läuft. Es regnet.");
    draft.copy.setFiles({ "main.tex": "Die Katze läuft. Es regnet stark." });
    const list = stored(draft);
    expect(list.length).toBeGreaterThan(1);
    expect(main.files()["main.tex"]).toBe("Der Hund läuft. Es regnet.");
    expect(applySuggestion(main, list.at(-1)!, LOCAL)).toBe(true);
    expect(main.files()["main.tex"]).toBe("Der Hund läuft. Es regnet stark.");
    for (const item of list.slice(0, -1)) expect(applySuggestion(main, item, LOCAL)).toBe(true);
    expect(main.files()["main.tex"]).toBe("Die Katze läuft. Es regnet stark.");
  });

  it("stay at their place while others write above", () => {
    const { main, draft } = start("Erster Satz. Zweiter Satz.");
    draft.copy.setFiles({ "main.tex": "Erster Satz. Dritter Satz." });
    const [item] = stored(draft);
    type(main, "main.tex", 0, "Ganz neu. ");
    expect(draft.copy.files()["main.tex"]).toBe("Ganz neu. Erster Satz. Dritter Satz.");
    expect(applySuggestion(main, item!, LOCAL)).toBe(true);
    expect(main.files()["main.tex"]).toBe("Ganz neu. Erster Satz. Dritter Satz.");
  });

  it("cannot be accepted any more when the place itself was rewritten", () => {
    const { main, draft } = start("Der Hund läuft.");
    draft.copy.setFiles({ "main.tex": "Der Esel läuft." });
    const list = stored(draft);
    main.setFiles({ "main.tex": "Der Vogel fliegt." });
    expect(placeSuggestions(main, list)[0]!.at).toBeNull();
    expect(applySuggestion(main, list[0]!, LOCAL)).toBe(false);
    expect(main.files()["main.tex"]).toBe("Der Vogel fliegt.");
  });

  it("can also just insert text", () => {
    const { main, draft } = start("Der Hund läuft.");
    draft.copy.setFiles({ "main.tex": "Der große Hund läuft." });
    const [item] = stored(draft);
    expect(item!.original).toBe("");
    expect(applySuggestion(main, item!, LOCAL)).toBe(true);
    expect(main.files()["main.tex"]).toBe("Der große Hund läuft.");
  });
});

describe("carrying out a comment", () => {
  const thread: Thread = {
    id: "c",
    parent_id: null,
    author_id: "u",
    author_name: "Gutachter",
    file: "main.tex",
    line: 2,
    quote: "Das Ergebnis ist gut.",
    body: "Bitte vorsichtiger formulieren.",
    resolved_at: null,
    created_at: "",
    replies: [],
  };

  it("sends the comment, its place and only the file it belongs to", () => {
    const request = commentRequest(thread, {
      "main.tex": "neu\nneu\nDas Ergebnis ist gut.",
      "geheim.tex": "nicht senden",
    });
    expect(Object.keys(request.files)).toEqual(["main.tex"]);
    expect(request.messages[0]!.content).toContain("Zeile 3");
    expect(request.messages[0]!.content).toContain("Bitte vorsichtiger formulieren.");
  });

  it("shortens long files to the part around the comment", () => {
    const text = Array.from({ length: 1000 }, (_, i) => `Zeile ${i + 1}`).join("\n");
    const part = excerptAround(text, 500, 300);
    expect(part.length).toBeLessThanOrEqual(300);
    expect(part).toContain("Zeile 500");
    expect(text).toContain(part);
  });
});
