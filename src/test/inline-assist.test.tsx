import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InlineAssist } from "@/components/studio/InlineAssist";

const focus = vi.fn();
/** Only what the menu asks of an editor; jsdom cannot measure a real one. */
const view = {
  state: EditorState.create({ doc: "Ein Satz im Text." }),
  dom: document.createElement("div"),
  scrollDOM: document.createElement("div"),
  coordsAtPos: () => null,
  focus,
} as unknown as EditorView;

const onAsk = vi.fn();
const assist = (shortcut: number) => (
  <InlineAssist
    view={view}
    selection=""
    shortcut={shortcut}
    files={{ "main.tex": "Ein Satz im Text." }}
    ready
    onSettings={vi.fn()}
    onAsk={onAsk}
    onAccept={vi.fn()}
    onCite={() => ""}
  />
);
const menu = () => screen.queryByRole("dialog", { name: "KI-Aktionen am Text" });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("menu of the AI actions", () => {
  it("opens with one press of the button, closes with the next and opens again", () => {
    const { rerender } = render(assist(0));
    expect(menu()).toBeNull();
    rerender(assist(1));
    expect(menu()).not.toBeNull();
    rerender(assist(2));
    expect(menu()).toBeNull();
    expect(focus).toHaveBeenCalledOnce();
    rerender(assist(3));
    expect(menu()).not.toBeNull();
  });

  it("closes with its own button, with Escape and with the shortcut", () => {
    const { rerender } = render(assist(0));
    rerender(assist(1));
    fireEvent.click(screen.getByRole("button", { name: "Schließen" }));
    expect(menu()).toBeNull();
    rerender(assist(2));
    fireEvent.keyDown(screen.getByLabelText("Anweisung an die KI"), { key: "Escape" });
    expect(menu()).toBeNull();
    rerender(assist(3));
    fireEvent.keyDown(screen.getByLabelText("Anweisung an die KI"), { key: "k", ctrlKey: true });
    expect(menu()).toBeNull();
  });

  it("stops a request that is still running when the button closes the menu", async () => {
    let signal: AbortSignal | undefined;
    onAsk.mockImplementation((request: { signal: AbortSignal }) => {
      signal = request.signal;
      return new Promise(() => {});
    });
    const { rerender } = render(assist(0));
    rerender(assist(1));
    fireEvent.change(screen.getByLabelText("Anweisung an die KI"), {
      target: { value: "Eine Tabelle" },
    });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Ausführen" })));
    expect(signal?.aborted).toBe(false);
    rerender(assist(2));
    expect(signal?.aborted).toBe(true);
    expect(menu()).toBeNull();
  });
});
