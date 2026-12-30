import { beforeEach, describe, expect, it } from "vitest";
import { rank } from "@/components/studio/CommandPalette";
import {
  chosenCompiler,
  chosenMain,
  loadCompileOptions,
  saveCompileOptions,
  setCompiler,
  setMain,
} from "@/services/compile-settings";
import { readProjectFiles } from "@/services/load-files";
import { findMainFile } from "@/services/migrate";
import { buildPdfRequest } from "@/services/pdf";
import { renameFile } from "@/services/project-files";
import { orderProjects, readShelf } from "@/services/project-shelf";
import { searchFiles } from "@/services/search";
import { restoreFile, type VersionMeta } from "@/services/versions";
import { countProject } from "@/services/word-count";

const DOC = "\\documentclass{article}\n\\begin{document}\nx\n\\end{document}\n";
const meta: VersionMeta = { id: "1", label: "", author_name: "", created_at: "" };

describe("compile settings", () => {
  beforeEach(() => localStorage.clear());

  it("keeps the compiler as a comment and takes it away again", () => {
    const chosen = setCompiler(DOC, "xelatex");
    expect(chosen).toBe(`% !TEX program = xelatex\n${DOC}`);
    expect(setCompiler(chosen, "lualatex")).toBe(`% !TEX program = lualatex\n${DOC}`);
    expect(setCompiler(chosen, null)).toBe(DOC);
    expect(chosenCompiler("% !TeX TS-program = XeLaTeX\n")).toBe("xelatex");
    expect(chosenCompiler(`${DOC}${"\n".repeat(20)}% !TEX program = xelatex`)).toBeNull();
    expect(buildPdfRequest({ "main.tex": chosen }).compiler).toBe("xelatex");
  });

  it("chooses the main file, also after a new name", () => {
    const files = { "main.tex": DOC, "teile/arbeit.tex": DOC };
    expect(findMainFile(files)).toBe("main.tex");
    const next = setMain(files, "teile/arbeit.tex");
    expect(findMainFile(next)).toBe("teile/arbeit.tex");
    const renamed = renameFile(next, "teile/arbeit.tex", "thesis.tex").files;
    expect(chosenMain(renamed)).toBe("thesis.tex");
    expect(setMain(next, null)).toEqual(files);
    // A chapter that names its main file is not one itself.
    expect(chosenMain({ "main.tex": DOC, "a.tex": "% !TEX root = main.tex\nText" })).toBeUndefined();
  });

  it("numbers the printed lines on request, without changing the project or its lines", () => {
    const files = { "main.tex": "\\documentclass{article}\n\\begin{document}\nText\n\\end{document}" };
    const sent = (lines: boolean) => {
      const [first] = buildPdfRequest(files, true, { draft: false, halt: false, lines }).resources;
      return first && "content" in first ? first.content : "";
    };
    expect(sent(false)).not.toContain("lineno");
    expect(sent(true)).toContain("{lineno}");
    expect(sent(true).split("\n").slice(1)).toEqual(files["main.tex"].split("\n").slice(1));
  });

  it("sends draft mode and stopping at errors only when asked", () => {
    const files = { "main.tex": DOC };
    expect(buildPdfRequest(files)).not.toHaveProperty("options");
    const request = buildPdfRequest(files, true, { draft: true, halt: true, lines: false });
    expect(request.options).toEqual({ compiler: { halt_on_error: true } });
    const [main] = request.resources;
    const content = main && "content" in main ? main.content : "";
    expect(content.startsWith("\\PassOptionsToPackage{draft}{graphicx}")).toBe(true);
    expect(content.split("\n")).toHaveLength(DOC.split("\n").length);
    saveCompileOptions({ draft: true, halt: false, lines: true });
    expect(loadCompileOptions()).toEqual({ draft: true, halt: false, lines: true });
  });
});

describe("search in all files", () => {
  const files = { "a.tex": "Größe und größer, foo_1 foo_22.\nGroesse", "b.tex": "größe" };
  const search = (query: string, options: Partial<Parameters<typeof searchFiles>[3]>) =>
    searchFiles(files, query, 200, { matchCase: false, wholeWord: false, regex: false, ...options });

  it("knows case, whole words and expressions", () => {
    expect(search("größe", {}).total).toBe(3);
    expect(search("größe", { matchCase: true }).total).toBe(2);
    expect(search("größe", { wholeWord: true }).total).toBe(2);
    expect(search("foo_\\d+", { regex: true }).hits.map((hit) => hit.match)).toEqual(["foo_1", "foo_22"]);
    expect(search("^Groesse$", { regex: true }).hits[0]).toMatchObject({ line: 2 });
    expect(search("x*", { regex: true }).total).toBe(0);
    expect(search("foo(", { regex: true }).invalid).toBe(true);
    expect(search("foo(", {}).invalid).toBeUndefined();
  });
});

describe("word count of the project", () => {
  it("adds up the files that belong to the document", () => {
    const { total, files } = countProject({
      "main.tex":
        "\\documentclass{article}\n\\title{Not counted}\n\\begin{document}\n\\section{Two words}\nThree more words $x$. % none here\n\\input{part}\n\\begin{figure}\\caption{A caption}\\end{figure}\n\\end{document}",
      "part.tex": "Some text\\footnote{small print}\n\\[ a \\]",
      "other.tex": "Never read in",
    });
    expect(files.map(({ name }) => name)).toEqual(["main.tex", "part.tex"]);
    expect(total).toEqual({
      text: 5,
      headings: 2,
      outside: 4,
      inlineMath: 1,
      displayMath: 1,
      figures: 1,
      tables: 0,
    });
  });
});

describe("one file from an old version", () => {
  const options = {
    projectId: "p",
    title: "T",
    current: { "a.tex": "neu", "b.tex": "bleibt" },
    version: { "a.tex": "alt" },
    file: "a.tex",
  };

  it("saves the present state first", async () => {
    const saved: unknown[] = [];
    const files = await restoreFile(options, async (_id, _title, current) => {
      saved.push(current);
      return meta;
    });
    expect(files).toEqual({ "a.tex": "alt", "b.tex": "bleibt" });
    expect(saved).toEqual([options.current]);
  });

  it("changes nothing when that fails or the file is new", async () => {
    await expect(restoreFile(options, async () => null)).rejects.toThrow();
    await expect(restoreFile({ ...options, file: "b.tex" }, async () => meta)).rejects.toThrow();
  });
});

describe("order in the project list", () => {
  it("reads a damaged entry without losing projects", () => {
    expect(readShelf("{oops")).toEqual({ tags: [], projects: {} });
    expect(
      readShelf('{"tags":["A"],"projects":{"1":{"tags":["A","B"],"place":"trash"},"2":{"place":"moon"},"3":4}}'),
    ).toEqual({ tags: ["A"], projects: { "1": { tags: ["A"], place: "trash" }, "2": { tags: [] } } });
  });

  it("sorts by change and by name", () => {
    const list = [
      { title: "Kapitel 10", open: false, updatedAt: "2026-01-02" },
      { title: "Kapitel 9", open: false, updatedAt: "2026-01-03" },
      { title: "Offen", open: true },
    ];
    const titles = (order: Parameters<typeof orderProjects>[1]) =>
      orderProjects(list, order).map(({ title }) => title);
    expect(titles("newest")).toEqual(["Offen", "Kapitel 9", "Kapitel 10"]);
    expect(titles("oldest")).toEqual(["Kapitel 10", "Kapitel 9", "Offen"]);
    expect(titles("name")).toEqual(["Kapitel 9", "Kapitel 10", "Offen"]);
  });
});

describe("files dropped on a folder", () => {
  it("go into it and replace nothing", async () => {
    const { added } = await readProjectFiles(
      ["a.tex", "b.tex"].map((name) =>
        // jsdom does not read files.
        Object.assign(new File(["neu"], name), {
          arrayBuffer: async () => new TextEncoder().encode("neu").buffer,
        }),
      ),
      { "a.tex": "x", "teil/b.tex": "da" },
      "teil/",
    );
    expect(added).toEqual({ "teil/a.tex": "neu", "teil/b-2.tex": "neu" });
  });
});

describe("command palette", () => {
  it("puts what begins with the typed words first and does not guess", () => {
    expect(rank("Focus mode: only the text", "focus")).toBe(1);
    expect(rank("Count words", "focus", "File")).toBe(0);
    expect(rank("PDF only", "> only")).toBe(0.8);
    expect(rank("PDF only", "view pdf", "View")).toBe(0.4);
  });
});
