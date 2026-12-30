import { describe, expect, it } from "vitest";
import { linesOf } from "../components/studio/DraftLines";

const box = (top: number, height: number) => ({ top, bottom: top + height });

describe("line numbers in the draft", () => {
  it("counts each printed line once, whatever pieces it is made of", () => {
    // Two lines: the first with bold text and a raised footnote mark, the second with small capitals.
    expect(linesOf([box(100, 16), box(100, 16), box(97, 10), box(119, 16), box(122, 11)])).toEqual([108, 127]);
  });

  it("puts the lines in their order and leaves out empty boxes", () => {
    expect(linesOf([box(60, 14), box(20, 24), box(40, 0)])).toEqual([32, 67]);
  });
});
