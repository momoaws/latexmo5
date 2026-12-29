import { describe, expect, it, vi } from "vitest";
import { placeInDraft, spotInDraft, type DraftBlock } from "@/components/studio/page-link";
import { readSettings } from "@/components/studio/editor-settings";
import { carryLine, PlaceLink, readingHeight, type LinkedPlace } from "@/services/place-link";
import { followPage, followSource, parseSyncTex } from "@/services/synctex";

const at = (points: number) => Math.round(points * 65781.76);
const hbox = (line: number, y: number, inside: string[], x = 100) => [
  `(1,${line}:${at(x)},${at(y)}:${at(300)},${at(8)},${at(2)}`,
  ...inside,
  ")",
];
const word = (line: number, x: number, y: number) => `x1,${line}:${at(x)},${at(y)}`;
/** A page as LaTeX notes it: running head, text area, page number; it ended while line 9 was read. */
const RECORD = [
  "Input:1:/tmp/job/main.tex",
  "Output:pdf",
  "Magnification:1000",
  "Unit:1",
  "{1",
  `[1,9:0,${at(800)}:${at(500)},${at(800)},0`,
  `[1,9:0,${at(60)}:${at(500)},${at(20)},0`,
  ...hbox(9, 50, [word(9, 200, 50)]),
  "]",
  `[1,9:0,${at(700)}:${at(500)},${at(600)},0`,
  // A paragraph from lines 4 and 5; TeX notes line 6 after a word break.
  ...hbox(6, 100, [word(4, 150, 100), word(6, 390, 100)]),
  ...hbox(6, 112, [word(6, 120, 112), word(4, 200, 112), word(5, 390, 112)]),
  ...hbox(6, 124, [word(5, 390, 124)]),
  // A list entry whose bullet was noted with the line before.
  ...hbox(9, 200, [...hbox(8, 200, [word(8, 105, 200)]), word(9, 300, 200)]),
  // The footnote of the paragraph.
  ...hbox(4, 690, [word(4, 200, 690)]),
  "]",
  ...hbox(9, 750, [word(9, 250, 750)]),
  "]",
  "}1",
].join("\n");

describe("following between source and PDF", () => {
  const map = parseSyncTex(RECORD, ["main.tex"], "main.tex");
  const y = (line: number, part = 0) => followSource(map, { file: "main.tex", line, part })?.y;

  it("finds the typeset line for a place inside a source line", () => {
    expect(y(4, 0.1)).toBeCloseTo(92);
    expect(y(4, 0.9)).toBeCloseTo(104);
    expect(y(5, 0.9)).toBeCloseTo(116);
  });

  it("never leads to running heads, page numbers, bullets or footnotes", () => {
    expect(y(9)).toBeCloseTo(192);
    expect(y(8)).toBeCloseTo(116); // the end of what stands before it
    expect(y(4, 1)).toBeCloseTo(104);
  });

  it("goes to the first text from the preamble, and nowhere for other files", () => {
    expect(y(1)).toBeCloseTo(92);
    expect(followSource(map, { file: "refs.bib", line: 1, part: 0 })).toBeNull();
  });

  it("finds the way back", () => {
    for (const [line, part] of [[4, 0.2], [4, 0.8], [5, 0.7], [9, 0.5]] as const) {
      const there = followSource(map, { file: "main.tex", line, part })!;
      const back = followPage(map, there.page, there.at)!;
      expect(followSource(map, back)?.y).toBeCloseTo(there.y);
    }
    expect(followPage(map, 2, 100)).toBeNull();
  });
});

describe("following between source and draft", () => {
  const text = "\\section{A}\n\n" + "a".repeat(100) + "\n\n\nend";
  const block = (line: number, top: number, bottom: number): DraftBlock => {
    const element = document.createElement("p");
    element.getBoundingClientRect = () => ({ top, bottom, left: 10, right: 90 }) as DOMRect;
    return { element, file: "main.tex", line };
  };
  const blocks = [block(1, 0, 20), block(3, 30, 130), block(6, 150, 160)];
  const files = { "main.tex": text };

  it("goes through a long source line as evenly as through its paragraph", () => {
    expect(spotInDraft(blocks, files, { file: "main.tex", line: 3, part: 0.5 })?.line).toBeCloseTo(80);
    expect(placeInDraft(blocks, files, 80)).toEqual({ file: "main.tex", line: 3, part: 0.5 });
  });

  it("keeps empty lines at the end of the paragraph before them", () => {
    expect(spotInDraft(blocks, files, { file: "main.tex", line: 5, part: 0 })?.line).toBe(130);
    expect(placeInDraft(blocks, files, 140)).toEqual({ file: "main.tex", line: 3, part: 1 });
  });
});

describe("the link itself", () => {
  const place: LinkedPlace = { file: "main.tex", line: 3, part: 0, at: 0.3, kind: "scroll" };

  it("hands places to the other side only, and to nobody while it is off", () => {
    const link = new PlaceLink();
    const page = vi.fn();
    link.onPlace(page);
    link.toEditor = vi.fn();
    link.fromEditor(place);
    expect(page).toHaveBeenCalledWith(place);
    expect(link.toEditor).not.toHaveBeenCalled();
    link.fromPage(place);
    expect(link.toEditor).toHaveBeenCalledWith(place);
    expect(page).toHaveBeenCalledTimes(1);
    link.on = false;
    link.fromEditor(place);
    expect(page).toHaveBeenCalledTimes(1);
    expect(link.current()).toBeNull();
  });

  it("reaches the first and the last line of a document", () => {
    expect(readingHeight(0, 5000, 600)).toBe(0);
    expect(readingHeight(2500, 5000, 600)).toBe(200);
    expect(readingHeight(5000, 5000, 600)).toBe(600);
    expect(readingHeight(100, 100, 600)).toBe(600);
  });

  it("finds a line again after lines were added, removed or rewritten", () => {
    expect(carryLine("a\nb\nc", "a\nb\nc", 2)).toBe(2);
    expect(carryLine("a\nb\nc", "a\nnew\nb\nc", 3)).toBe(4);
    expect(carryLine("a\nnew\nb\nc", "a\nb\nc", 4)).toBe(3);
    expect(carryLine("a\nb\nc", "a\nB!\nc", 2)).toBe(2);
  });

  it("is on until somebody switches it off", () => {
    expect(readSettings(null).linked).toBe(true);
    expect(readSettings('{"linked":false}').linked).toBe(false);
  });
});
