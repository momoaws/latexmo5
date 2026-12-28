import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { ComponentProps } from "react";
import { ChatPane } from "../components/studio/ChatPane";
import { PaperBody } from "../components/studio/PaperHtml";
import type { Message } from "../services/gemini";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const noop = () => undefined;
const chat = (messages: Message[]): ComponentProps<typeof ChatPane> => ({
  files: { "main.tex": "Text" },
  context: [],
  onContext: noop,
  messages,
  example: null,
  mode: "Co-Autor",
  onMode: noop,
  busy: true,
  onSend: noop,
  onBrief: () => ({ label: "", lines: [] }) as never,
  onStop: noop,
  onApply: () => true,
  onRevert: () => true,
  onCrossref: noop,
  onCollapse: noop,
  apiReady: true,
  freeOffer: false,
  free: null,
  onSettings: noop,
  selection: "",
  auto: null,
  onAuto: noop,
  reviewFirst: false,
  onReviewFirst: noop,
  pdfCheck: false,
  onPdfCheck: noop,
  check: null,
  onSetHunks: noop,
  onJump: noop,
  onSource: noop,
  checking: false,
  onAddSource: noop,
  onRemoveCite: noop,
});

describe("scrolling in the chat while an answer arrives", () => {
  const question: Message = { role: "user", content: "Frage" };
  const answer = (content: string): Message => ({ role: "assistant", content });

  it("follows the answer, leaves a reader alone and shows the next question", () => {
    const view = render(<ChatPane {...chat([question, answer("a")])} />);
    const box = view.container.querySelector<HTMLElement>(".chat-scroll")!;
    Object.defineProperty(box, "clientHeight", { value: 200 });
    Object.defineProperty(box, "scrollHeight", { value: 1000 });

    view.rerender(<ChatPane {...chat([question, answer("a b")])} />);
    expect(box.scrollTop).toBe(1000);

    box.scrollTop = 300;
    fireEvent.scroll(box);
    view.rerender(<ChatPane {...chat([question, answer("a b c")])} />);
    expect(box.scrollTop).toBe(300);

    view.rerender(<ChatPane {...chat([question, answer("a b c"), question, answer("")])} />);
    expect(box.scrollTop).toBe(1000);
  });
});

describe("scrolling in the draft", () => {
  it("leaves out blocks of known height, but none with a picture", async () => {
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
      const style = real(element, pseudo);
      return element.parentElement?.className === "paper-body"
        ? new Proxy(style, {
            get: (all, key) => (key === "height" ? "42.5px" : Reflect.get(all, key)),
          })
        : style;
    });
    const view = render(
      <PaperBody
        className="paper-body"
        blocks={[
          '<p data-line="1">Text</p>',
          '<p><img src="data:," alt=""></p>',
          "<table></table>",
        ]}
      />,
    );
    await act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
    const left = [...view.container.querySelectorAll<HTMLElement>(".paper-body > *")].map(
      (block) => block.style.contentVisibility ?? "",
    );
    expect(left).toEqual(["auto", "", ""]);
  });
});
