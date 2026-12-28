import { beforeEach, describe, expect, it } from "vitest";
import {
  markSeen,
  matchPeople,
  mentionParts,
  mentionQuery,
  plainMentions,
  seenMentions,
  writeMentions,
} from "@/services/mentions";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const people = [
  { id: id(1), name: "Anna" },
  { id: id(2), name: "Anna Müller" },
  { id: id(3), name: "Ben" },
  { id: id(4), name: "Kim" },
  { id: id(5), name: "Kim" },
];

describe("mentions", () => {
  beforeEach(() => localStorage.clear());

  it("stores who is meant and shows only the name", () => {
    const body = writeMentions("@Anna Müller und @Ben, bitte lesen", people);
    expect(body).toBe(`@[Anna Müller](${id(2)}) und @[Ben](${id(3)}), bitte lesen`);
    expect(plainMentions(body)).toBe("@Anna Müller und @Ben, bitte lesen");
    expect(mentionParts(body).map((part) => part.userId)).toEqual([id(2), undefined, id(3), undefined]);
  });

  it("leaves addresses, longer words and unclear names alone", () => {
    expect(writeMentions("mail@Ben.de @Benno @Kim", people)).toBe("mail@Ben.de @Benno @Kim");
    expect(writeMentions("@Kim", people, [people[4]!])).toBe(`@[Kim](${id(5)})`);
    expect(writeMentions("@x", [])).toBe("@x");
  });

  it("keeps a name with brackets readable", () => {
    const odd = { id: id(6), name: "Max [HU] (Statistik)" };
    const body = writeMentions("@Max HU Statistik hallo", [odd]);
    expect(plainMentions(body)).toBe("@Max HU Statistik hallo");
    expect(mentionParts(body)[0]?.userId).toBe(id(6));
  });

  it("knows when a name is being typed", () => {
    expect(mentionQuery("Hallo @an", 9)).toEqual({ from: 6, query: "an" });
    expect(mentionQuery("Hallo @Anna Mü", 14)).toEqual({ from: 6, query: "Anna Mü" });
    expect(mentionQuery("a@b", 3)).toBeNull();
    expect(mentionQuery("@Ben ist da", 11)).toBeNull();
    expect(matchPeople(people, "mull").map((person) => person.id)).toEqual([id(2)]);
    expect(matchPeople(people, "")).toHaveLength(5);
  });

  it("remembers what was read", () => {
    markSeen(["a"]);
    markSeen(["b", "a"]);
    expect([...seenMentions()]).toEqual(["a", "b"]);
  });
});
