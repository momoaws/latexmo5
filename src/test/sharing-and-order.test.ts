import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChangeLog, readChanges, type NotedChange } from "../services/change-log";
import { filterThreads, threads, type ProjectComment } from "../services/comments";
import { AcceptedFrom, LiveDoc } from "../services/live-doc";
import { forgetLink, linkAddress, pendingLink, takeLink } from "../services/project-links";
import { forgetShelf, mergeShelf } from "../services/shelf-sync";
import { applySuggestion, movedAnchors, placeSuggestions, type Suggestion } from "../services/suggestions";
import type { Shelf } from "../services/project-shelf";

const TOKEN = "ab".repeat(32);

describe("links", () => {
  afterEach(() => {
    vi.useRealTimers();
    forgetLink();
    window.history.replaceState(null, "", "/");
  });

  it("takes the token out of the address and remembers it for a day", () => {
    vi.useFakeTimers();
    const address = new URL(linkAddress("https://example.org", TOKEN));
    expect(address.search).toBe("");
    window.history.replaceState(null, "", address.pathname + address.hash);
    expect(takeLink()).toBe(true);
    expect(window.location.hash).toBe("");
    expect(pendingLink()).toBe(TOKEN);
    vi.advanceTimersByTime(25 * 60 * 60_000);
    expect(pendingLink()).toBeNull();
  });

  it("ignores other addresses", () => {
    window.history.replaceState(null, "", "/studio#link=short");
    expect(takeLink()).toBe(false);
    expect(window.location.hash).toBe("#link=short");
    expect(pendingLink()).toBeNull();
  });
});

describe("the order of the project list on several devices", () => {
  const base = { serverTags: [], cloudIds: ["a", "b"], dirty: [], tagsDirty: false, first: false };

  it("brings along what this browser had before the first exchange", () => {
    const local: Shelf = {
      tags: ["Uni"],
      projects: { a: { tags: ["Uni"] }, b: { tags: [], place: "trash" }, here: { tags: [], place: "archive" } },
    };
    const { shelf, push, pushTags } = mergeShelf({
      ...base,
      local,
      rows: [{ project_id: "b", tags: ["Job"], place: "archive" }],
      serverTags: ["Job"],
      first: true,
    });
    expect(shelf.tags).toEqual(["Job", "Uni"]);
    expect(shelf.projects["b"]).toEqual({ tags: ["Job"], place: "archive" });
    // Only projects of the cloud are sent; the one of this browser stays as it is.
    expect(push).toEqual(["a"]);
    expect(shelf.projects["here"]).toEqual({ tags: [], place: "archive" });
    expect(pushTags).toBe(true);
  });

  it("keeps what was just changed here and takes the rest from the server", () => {
    const { shelf, push } = mergeShelf({
      ...base,
      local: { tags: [], projects: { a: { tags: [], place: "trash" }, b: { tags: [], place: "archive" } } },
      rows: [
        { project_id: "a", tags: [], place: null },
        { project_id: "b", tags: [], place: null },
      ],
      dirty: ["a"],
    });
    expect(shelf.projects["a"]?.place).toBe("trash");
    expect(shelf.projects["b"]?.place).toBeUndefined();
    expect(push).toEqual(["a"]);
  });

  it("drops a tag that was removed on another device and sends one removed here", () => {
    const local: Shelf = { tags: ["Alt", "Neu"], projects: {} };
    expect(mergeShelf({ ...base, local, rows: [], serverTags: ["Neu"] }).shelf.tags).toEqual(["Neu"]);
    const here = mergeShelf({ ...base, local, rows: [], serverTags: ["Alt", "Neu", "Weg"], tagsDirty: true });
    expect(here.shelf.tags).toEqual(["Alt", "Neu"]);
    expect(here.pushTags).toBe(true);
  });

  it("leaves nothing of the account behind after signing out", () => {
    const shelf: Shelf = {
      tags: ["Hier", "Konto"],
      projects: { a: { tags: ["Konto"] }, here: { tags: ["Hier"] } },
    };
    expect(forgetShelf(shelf, ["a"])).toEqual({ tags: ["Hier"], projects: { here: { tags: ["Hier"] } } });
  });
});

describe("comments", () => {
  const comment = (id: string, over: Partial<ProjectComment>): ProjectComment => ({
    id,
    parent_id: null,
    author_id: "me",
    author_name: "Ich",
    file: "main.tex",
    line: 1,
    quote: "",
    body: "",
    resolved_at: null,
    created_at: "2026-12-01",
    ...over,
  });
  const list = threads([
    comment("late", { line: 1, quote: "Ende" }),
    comment("early", { line: 2, author_id: "you" }),
    comment("answer", { parent_id: "early" }),
    comment("other", { file: "anhang.tex", author_id: "you" }),
    comment("done", { resolved_at: "2026-12-02" }),
  ]);
  const files = { "main.tex": "Anfang\nMitte\nEnde", "anhang.tex": "A" };
  const ids = (filter: Parameters<typeof filterThreads>[1]) =>
    filterThreads(list, filter, "me", files).map((item) => item.thread.id);

  it("lists the open ones file by file, in the order of the text", () => {
    expect(ids({ state: "open", mine: false, file: "" })).toEqual(["other", "early", "late"]);
  });
  it("filters by person, file and state", () => {
    expect(ids({ state: "open", mine: true, file: "" })).toEqual(["early", "late"]);
    expect(ids({ state: "all", mine: false, file: "anhang.tex" })).toEqual(["other"]);
    expect(ids({ state: "resolved", mine: false, file: "" })).toEqual(["done"]);
  });
});

describe("changes per person", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const setup = (text: string) => {
    const mine = new LiveDoc();
    mine.setFiles({ "main.tex": text });
    const theirs = new LiveDoc();
    theirs.apply(mine.state());
    const noted: NotedChange[] = [];
    const log = new ChangeLog(mine, (changes) => noted.push(...changes));
    return { mine, theirs, noted, log, text: () => mine.files()["main.tex"] ?? "" };
  };

  it("keeps typing in one place together and leaves out what others wrote", () => {
    const { mine, theirs, noted } = setup("eins\nzwei\ndrei");
    const text = mine.text("main.tex");
    text.insert(5, "a");
    text.insert(6, "b");
    theirs.text("main.tex").insert(0, "fremd ");
    mine.apply(theirs.state());
    text.insert(text.toString().indexOf("ab") + 2, "c");
    text.delete(text.toString().indexOf("abc"), 1);
    vi.advanceTimersByTime(60_000);
    expect(noted).toEqual([{ file: "main.tex", line: 2, original: "", replacement: "bc" }]);
  });

  it("says nothing about a change that was taken back, and names new and removed files", () => {
    const { mine, noted, log } = setup("eins");
    mine.text("main.tex").insert(4, "!");
    mine.text("main.tex").delete(4, 1);
    mine.setFiles({ "main.tex": "eins", "neu.tex": "x" });
    mine.setFiles({ "main.tex": "eins" });
    log.flush();
    expect(noted).toEqual([
      { file: "neu.tex", kind: "added" },
      { file: "neu.tex", kind: "removed" },
    ]);
  });

  it("keeps what was typed before a file got its new name", () => {
    const { mine, noted, log } = setup("eins");
    mine.text("main.tex").insert(4, " zwei");
    mine.setFiles({ "neu.tex": "eins zwei" });
    log.flush();
    expect(noted).toEqual([
      { file: "main.tex", line: 1, original: "", replacement: " zwei" },
      { file: "neu.tex", kind: "renamed", from: "main.tex" },
    ]);
  });

  it("names the author of an accepted suggestion", () => {
    const { mine, noted, log } = setup("ein Satz");
    const item: Suggestion = {
      id: "1",
      author_id: "you",
      author_name: "Ben",
      file: "main.tex",
      anchor: mine.anchor("main.tex", 4, 8),
      original: "Satz",
      replacement: "Wort",
      created_at: "",
    };
    expect(applySuggestion(mine, item, new AcceptedFrom("Ben"))).toBe(true);
    log.flush();
    expect(noted).toEqual([
      { file: "main.tex", line: 1, original: "Satz", replacement: "Wort", by: "Ben" },
    ]);
  });

  it("notes changes that lead back to the text before, whatever was typed", () => {
    let seed = 7;
    const random = (below: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % below;
    };
    for (let round = 0; round < 200; round++) {
      const start = "abcdefghijklmnopqrstuvwxyz".slice(random(10));
      const { mine, noted, log, text } = setup(start);
      for (let edit = 0; edit < 12; edit++) {
        const at = random(text().length + 1);
        if (random(2)) mine.text("main.tex").insert(at, "XYZ".slice(random(3)));
        else mine.text("main.tex").delete(at, Math.min(random(4), text().length - at));
      }
      const end = text();
      log.flush();
      let position = 0;
      let before = "";
      for (const change of noted) {
        if ("kind" in change) throw new Error("no file changed");
        // Between two changes stands untouched text, so the first match behind the last one counts
        // whenever the passage is not empty.
        const found = change.replacement ? end.indexOf(change.replacement, position) : position;
        expect(found).toBeGreaterThanOrEqual(position);
        before += change.original;
        position = found + change.replacement.length;
      }
      // Every character that disappeared was noted by the change that removed it.
      for (const letter of start) expect(end.includes(letter) || before.includes(letter)).toBe(true);
    }
  });

  it("leaves out damaged entries", () => {
    const good = { file: "a.tex", line: 1, original: "", replacement: "x" };
    expect(readChanges([good, null, { file: "a.tex" }, { file: 3, kind: "added" }])).toEqual([good]);
    expect(readChanges("x")).toEqual([]);
  });
});

describe("renaming a file with open suggestions", () => {
  it("carries every place over, also when the text changes with the name", () => {
    const live = new LiveDoc();
    const before = "Siehe alt.tex.\nEin Satz zum Ändern.\nEnde";
    live.setFiles({ "alt.tex": before });
    const from = before.indexOf("Satz");
    const suggestion = (id: string, at: number, original: string): Suggestion => ({
      id,
      author_id: "you",
      author_name: "Du",
      file: "alt.tex",
      anchor: live.anchor("alt.tex", at, at + original.length),
      original,
      replacement: "Wort",
      created_at: "",
    });
    const list = [suggestion("moves", from, "Satz"), suggestion("changed", 6, "alt"), suggestion("insert", before.length, "")];
    const placed = placeSuggestions(live, list);
    live.setFiles({ "kapitel/neuer.tex": before.replace("alt.tex", "kapitel/neuer.tex") });
    const anchors = movedAnchors(live, "kapitel/neuer.tex", before, placed);
    expect(Object.keys(anchors)).toEqual(["moves", "insert"]);
    const moved = placeSuggestions(
      live,
      list.map((item) => ({ ...item, file: "kapitel/neuer.tex", anchor: anchors[item.id] ?? item.anchor })),
    );
    const text = live.files()["kapitel/neuer.tex"] ?? "";
    expect(moved[0]?.at?.from).toBe(text.indexOf("Satz"));
    expect(moved[1]?.at).toBeNull();
    expect(moved[2]?.at?.from).toBe(text.length);
  });
});
