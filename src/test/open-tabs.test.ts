import { beforeEach, describe, expect, it } from "vitest";
import {
  NO_TABS,
  closeHalf,
  closeOtherTabs,
  closeTab,
  deskOf,
  loadTabs,
  openBeside,
  openTab,
  partnerFile,
  renameTab,
  saveTabs,
  tabLabel,
} from "@/services/open-tabs";

const files = { "main.tex": "", "a.tex": "", "b.tex": "", "references.bib": "", "bild.png": "x" };
const desk = (tabs: string[], active: string, beside: string | null = null, right = false) =>
  deskOf({ tabs, beside, right }, files, active);

describe("open tabs", () => {
  it("shows only files that exist, and always the open one", () => {
    expect(desk(["weg.tex", "a.tex", "bild.png"], "main.tex")).toEqual({
      tabs: ["a.tex", "main.tex"],
      beside: null,
      right: false,
      active: "main.tex",
    });
    expect(desk(["a.tex"], "a.tex", "weg.tex", true)).toMatchObject({ beside: null, right: false });
    // The file of the other half became the open one: one half is enough.
    expect(desk(["a.tex"], "a.tex", "a.tex", true).beside).toBeNull();
  });

  it("opens into the half being worked in, and goes to the other half for the file shown there", () => {
    const split = desk(["main.tex", "references.bib"], "main.tex", "references.bib");
    expect(openTab(split, "a.tex")).toMatchObject({ active: "a.tex", beside: "references.bib", right: false });
    expect(openTab(split, "references.bib")).toMatchObject({
      active: "references.bib",
      beside: "main.tex",
      right: true,
    });
    expect(openTab(split, "main.tex")).toBe(split);
  });

  it("opens beside without moving the file that is already there", () => {
    const one = openBeside(desk(["main.tex"], "main.tex"), "references.bib");
    expect(one).toEqual({
      tabs: ["main.tex", "references.bib"],
      active: "references.bib",
      beside: "main.tex",
      right: true,
    });
    // Again from the right half: the left one is replaced.
    expect(openBeside(one, "a.tex")).toMatchObject({ active: "a.tex", beside: "references.bib", right: false });
    expect(openBeside(one, "main.tex")).toMatchObject({ active: "main.tex", beside: "references.bib", right: false });
  });

  it("closes a half or a tab and keeps the rest", () => {
    const split = desk(["main.tex", "a.tex", "references.bib"], "references.bib", "main.tex", true);
    expect(closeHalf(split, "main.tex")).toMatchObject({ active: "references.bib", beside: null });
    expect(closeHalf(split, "references.bib")).toMatchObject({ active: "main.tex", beside: null, right: false });
    expect(closeTab(split, "references.bib")).toEqual({
      tabs: ["main.tex", "a.tex"],
      active: "main.tex",
      beside: null,
      right: false,
    });
    expect(closeTab(split, "a.tex")).toMatchObject({ active: "references.bib", beside: "main.tex" });
    expect(closeOtherTabs(split).tabs).toEqual(["main.tex", "references.bib"]);
    const three = desk(["main.tex", "a.tex", "b.tex"], "a.tex");
    expect(closeTab(three, "a.tex").active).toBe("b.tex");
    const last = desk(["main.tex"], "main.tex");
    expect(closeTab(last, "main.tex")).toBe(last);
  });

  it("follows a renamed file and names equal files with their folder", () => {
    expect(renameTab({ tabs: ["a.tex", "b.tex"], beside: "a.tex", right: true }, "a.tex", "c.tex")).toEqual({
      tabs: ["c.tex", "b.tex"],
      beside: "c.tex",
      right: true,
    });
    expect(tabLabel("x/text.tex", ["x/text.tex", "y/text.tex"])).toBe("x/text.tex");
    expect(tabLabel("x/text.tex", ["x/text.tex", "main.tex"])).toBe("text.tex");
  });

  it("offers the last tab, else the sources, as partner", () => {
    expect(partnerFile(desk(["b.tex", "main.tex"], "main.tex"), files)).toBe("b.tex");
    expect(partnerFile(desk(["main.tex"], "main.tex"), files)).toBe("references.bib");
    expect(partnerFile(deskOf(NO_TABS, { "main.tex": "" }, "main.tex"), { "main.tex": "" })).toBeUndefined();
  });
});

describe("tabs of a project", () => {
  beforeEach(() => localStorage.clear());
  it("are remembered for each project and survive a damaged entry", () => {
    saveTabs("eins", desk(["main.tex", "a.tex"], "a.tex", "main.tex", true));
    saveTabs("zwei", desk(["b.tex"], "b.tex"));
    expect(loadTabs("eins")).toEqual({ tabs: ["main.tex", "a.tex"], beside: "main.tex", right: true });
    expect(loadTabs("drei")).toBe(NO_TABS);
    localStorage.setItem("latex-studio-tabs", '[["eins",{"tabs":[1]}],"x",["zwei",null]]');
    expect(loadTabs("eins")).toEqual({ tabs: [], beside: null, right: false });
    expect(loadTabs("zwei")).toBe(NO_TABS);
  });
});
