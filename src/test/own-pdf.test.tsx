import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CompileMenu } from "@/components/studio/CompileMenu";
import { typeset } from "@/components/studio/useRealPdf";
import { NORMAL_RUN, chosenTexLive, setCompiler, setTexLive } from "@/services/compile-settings";
import { newCacheSecret, syncToSource } from "@/services/own-pdf";
import { PDF_SERVICE, buildPdfRequest, compilePdf } from "@/services/pdf";

const source = "\\documentclass{article}\n\\begin{document}\nx\n\\end{document}";
const files = { "main.tex": source };
const base64 = (text: string) => btoa(text);

describe("TeX Live im Dokument", () => {
  it("stands beside the compiler as a comment", () => {
    const both = setTexLive(setCompiler(source, "xelatex"), "2024");
    expect(chosenTexLive(both)).toBe("2024");
    expect(both).toContain("% !TEX program = xelatex");
    expect(setCompiler(setTexLive(both, null), null)).toBe(source);
    expect(chosenTexLive("% !TEX texlive = ../../etc\n")).toBeNull();
  });
});

describe("Mit fremdem Dienst", () => {
  it("asks for nothing only our own service can do", () => {
    expect(PDF_SERVICE.own).toBe(false);
    const run = { ...NORMAL_RUN, cache: "c", before: files };
    const wish = { "main.tex": setTexLive(source, "2024") };
    expect(buildPdfRequest(wish, true, run).options).toBeUndefined();
  });
});

describe("Mit eigenem Dienst", () => {
  beforeEach(() => void (PDF_SERVICE.own = true));
  afterEach(() => {
    PDF_SERVICE.own = false;
    vi.unstubAllGlobals();
  });

  it("sends version, secret and older state, and leaves the document as it is", () => {
    const now = { "main.tex": setTexLive(source, "2024") };
    const before = { ...files, "a.tex": "A", "p.png": "data:image/png;base64,QUJD" };
    const request = buildPdfRequest(now, true, { ...NORMAL_RUN, halt: true, cache: "c", before });
    expect(request.resources[0]).toEqual({ main: true, content: now["main.tex"] });
    expect(request.options).toEqual({
      compiler: { halt_on_error: true },
      result: "bundle",
      texlive: "2024",
      cache: "c",
      before: [
        { main: true, content: source },
        { path: "a.tex", content: "A" },
      ],
    });
  });

  it("reads PDF, record and log from the answer", async () => {
    const { gzipSync } = await import("node:zlib");
    const record = gzipSync("Input:1:/work/__main_document__.tex\n").toString("base64");
    vi.stubGlobal("fetch", async () =>
      Response.json({ pdf: base64("%PDF-1.7"), synctex: record, log: "fine" }),
    );
    const built = await compilePdf(files);
    expect(new TextDecoder().decode(built.data)).toBe("%PDF-1.7");
    expect(built.log).toBe("fine");
    expect(built.sync?.files.get(1)).toBe("main.tex");
  });

  it("says so when the server lacks the TeX Live version", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json({ error: "unknown_texlive", log_files: {} }, { status: 400 }),
    );
    await expect(compilePdf(files)).rejects.toThrow("TeX-Live-Version nicht");
  });

  it("shows errors behind R code at the line people wrote", async () => {
    const written = "\\documentclass{article}\n<<>>=\n1\n@\n\\nope";
    const tex = "\\documentclass{article}\n[1]\n[2]\n[3]\n[4]\n[5]\n\\nope";
    const log = "! Undefined control sequence.\nl.7 \\nope\n         \n";
    for (const status of [200, 400]) {
      vi.stubGlobal("fetch", async () =>
        Response.json(
          {
            pdf: base64("%PDF-"),
            log,
            log_files: { "a.log": log },
            knitr: { tex, lines: [1, 2, 2, 2, 3, 4, 5] },
          },
          { status },
        ),
      );
      const run = await typeset({ "main.tex": written }, new AbortController().signal);
      expect(run.failed).toBe(status !== 200);
      expect(run.problems[0]).toMatchObject({ file: "main.tex", line: 5, quote: "\\nope" });
    }
  });

  it("leads clicks to the line people wrote, in the main file only", () => {
    const spot = (tag: number) => ({ tag, line: 3, x: 0, text: true });
    const box = { ...spot(1), page: 1, top: 0, bottom: 1, right: 1, spots: [spot(1), spot(2)] };
    const map = {
      files: new Map([
        [1, "main.tex"],
        [2, "b.tex"],
      ]),
      boxes: [box],
    };
    const [found] = syncToSource(map, "main.tex", { tex: "", lines: [1, 1, 9] }).boxes;
    expect(found?.line).toBe(9);
    expect(found?.spots.map((item) => item.line)).toEqual([9, 3]);
  });

  it("makes secrets the service accepts", () => {
    expect(newCacheSecret()).toMatch(/^[0-9a-f]{48}$/);
    expect(newCacheSecret()).not.toBe(newCacheSecret());
  });
});

describe("Menü", () => {
  const onFiles = vi.fn();
  const menu = () =>
    render(
      <CompileMenu
        files={files}
        main="main.tex"
        readOnly={false}
        options={NORMAL_RUN}
        onOptions={() => undefined}
        onFiles={onFiles}
        busy={false}
        onStop={() => undefined}
        onFresh={() => undefined}
      />,
    );
  afterEach(() => {
    PDF_SERVICE.own = false;
    vi.unstubAllGlobals();
  });

  it("hides what the outside service cannot do", () => {
    menu();
    fireEvent.click(screen.getByLabelText("Einstellungen für das PDF"));
    expect(screen.getByText("Compiler")).toBeInTheDocument();
    expect(screen.queryByText("TeX Live")).toBeNull();
    expect(screen.queryByText("Ohne Zwischendateien neu erstellen")).toBeNull();
  });

  it("offers the versions our own service has", async () => {
    PDF_SERVICE.own = true;
    vi.stubGlobal("fetch", async () =>
      Response.json({ texlive: ["2026", "2023"], default: "2023" }),
    );
    menu();
    fireEvent.click(screen.getByLabelText("Einstellungen für das PDF"));
    await waitFor(() => screen.getByText("Automatisch (2023)"));
    fireEvent.change(screen.getByLabelText("TeX Live"), { target: { value: "2026" } });
    expect(chosenTexLive(onFiles.mock.lastCall?.[0]["main.tex"])).toBe("2026");
  });
});
