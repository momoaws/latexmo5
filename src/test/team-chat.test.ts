import { beforeEach, describe, expect, it } from "vitest";
import { markRead, messageParts, readUntil, unread, type TeamMessage } from "../services/team-chat";

const kinds = (body: string) => messageParts(body).map((part) => `${part.kind}:${part.text}`);

describe("team chat", () => {
  beforeEach(() => localStorage.clear());

  it("finds formulas in all four spellings", () => {
    expect(kinds("Sei $x^2$ und \\(y\\).")).toEqual(["text:Sei ", "math:x^2", "text: und ", "math:y", "text:."]);
    expect(messageParts("$$a$$")).toEqual([{ kind: "math", text: "a", display: true }]);
    expect(messageParts("\\[a\nb\\]")).toEqual([{ kind: "math", text: "a\nb", display: true }]);
    expect(kinds("$x$")).toEqual(["math:x"]);
    expect(kinds("$\\alpha\\$")).toEqual(["text:$\\alpha\\$"]);
  });

  it("does not take prices for formulas", () => {
    expect(kinds("It costs $5 or $6 today")).toEqual(["text:It costs $5 or $6 today"]);
    expect(kinds("US$5 und US$6")).toEqual(["text:US$5 und US$6"]);
  });

  it("links web addresses only, without the full stop behind them", () => {
    expect(kinds("Siehe https://example.org/a?b=1.")).toEqual(["text:Siehe ", "link:https://example.org/a?b=1", "text:."]);
    expect(kinds("javascript:alert(1) <b>x</b>")).toEqual(["text:javascript:alert(1) <b>x</b>"]);
  });

  it("loses no character", () => {
    const body = "a $x$ b https://example.org c\n$ d";
    expect(messageParts(body).map((p) => (p.kind === "math" ? `$${p.text}$` : p.text)).join("")).toBe(body);
  });

  it("stays fast with hostile text", () => {
    const start = performance.now();
    messageParts("$" + "\\a".repeat(1900));
    messageParts("$ ".repeat(2000));
    messageParts("\\[".repeat(2000));
    expect(performance.now() - start).toBeLessThan(500);
  });

  it("counts what others wrote since this browser last showed the chat", () => {
    const item = (author_id: string, created_at: string): TeamMessage => ({
      id: created_at,
      author_id,
      author_name: "",
      body: "x",
      edited_at: null,
      created_at,
    });
    const list = [
      item("b", "2026-12-24T18:00:00+00:00"),
      item("b", "2026-12-24T18:00:00.5+00:00"),
      item("a", "2026-12-24T18:00:01+00:00"),
    ];
    expect(unread(list, "a", readUntil("p"))).toBe(2);
    markRead("p", "2026-12-24T18:00:00+00:00");
    markRead("q", "2026-12-25T18:00:00+00:00");
    expect(unread(list, "a", readUntil("p"))).toBe(1);
  });
});
