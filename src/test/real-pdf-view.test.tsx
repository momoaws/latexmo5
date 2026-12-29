import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useRealPdf } from "@/components/studio/useRealPdf";
import { NORMAL_RUN } from "@/services/compile-settings";
import { compilePdf, savePdfConsent, withdrawPdfConsent } from "@/services/pdf";

vi.mock("@/services/pdf", async (original) => ({
  ...(await original<typeof import("@/services/pdf")>()),
  compilePdf: vi.fn(async () => ({ data: new Uint8Array([1]), sync: null, log: "" })),
}));

const text = (body: string) => ({
  "main.tex": `\\documentclass{article}\\begin{document}${body}\\end{document}`,
});
function open() {
  const now = { current: () => text("a") };
  return renderHook(
    ({ files }) => {
      now.current = () => files;
      return useRealPdf(now, files, NORMAL_RUN);
    },
    { initialProps: { files: text("a") } },
  );
}

describe("Ansicht und Download zeigen dasselbe PDF", () => {
  beforeEach(() => {
    vi.mocked(compilePdf).mockClear();
    savePdfConsent();
  });

  it("shows the PDF it typeset for a download", async () => {
    const { result } = open();
    expect(result.current.mode).toBe("draft");
    const done = vi.fn();
    act(() => result.current.compile(done, true));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(result.current.mode).toBe("pdf");
    expect(result.current.built?.data).toBe(done.mock.calls[0]?.[0].data);
  });

  it("typesets again when an outdated PDF is opened, but not a current one", async () => {
    const { result, rerender } = open();
    act(() => result.current.compile());
    await waitFor(() => expect(result.current.current).toBe(true));
    act(() => result.current.show("draft"));
    act(() => result.current.show("pdf"));
    expect(compilePdf).toHaveBeenCalledTimes(1);
    act(() => result.current.show("draft"));
    rerender({ files: text("b") });
    act(() => result.current.show("pdf"));
    await waitFor(() => expect(result.current.current).toBe(true));
    expect(compilePdf).toHaveBeenCalledTimes(2);
  });

  it("keeps a PDF for each document of a project", async () => {
    const files = { "a.tex": text("a")["main.tex"], "b.tex": text("b")["main.tex"] };
    const read = { current: () => files };
    const { result, rerender } = renderHook(
      ({ main }) => useRealPdf(read, files, NORMAL_RUN, main),
      { initialProps: { main: "a.tex" } },
    );
    act(() => result.current.compile());
    await waitFor(() => expect(result.current.current).toBe(true));
    const first = result.current.built;
    rerender({ main: "b.tex" });
    expect(result.current.built).toBeNull();
    act(() => result.current.compile());
    await waitFor(() => expect(result.current.current).toBe(true));
    expect(vi.mocked(compilePdf).mock.calls.map((call) => call[2]?.main)).toEqual(["a.tex", "b.tex"]);
    rerender({ main: "a.tex" });
    expect(result.current.built).toBe(first);
  });

  it("stays with the draft and sends nothing without consent", () => {
    withdrawPdfConsent();
    const { result } = open();
    act(() => result.current.compile());
    expect(result.current.asking).toBe(true);
    act(() => result.current.decline());
    expect(result.current.mode).toBe("draft");
    expect(compilePdf).not.toHaveBeenCalled();
  });
});
