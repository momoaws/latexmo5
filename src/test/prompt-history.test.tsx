import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { promptHistory, usePromptHistory } from "@/hooks/use-prompt-history";

const PROMPTS = ["Erste Frage", "Zweite\nFrage", "Zweite\nFrage", " ", "Dritte Frage"];
function Fields() {
  const [text, setText] = useState("");
  const recall = usePromptHistory(text, setText, () => PROMPTS);
  const props = {
    value: text,
    onChange: (e: { target: { value: string } }) => setText(e.target.value),
    onKeyDown: recall,
  };
  return (
    <>
      <textarea aria-label="Chat" {...props} />
      <input aria-label="Zeile" {...props} />
    </>
  );
}
const field = (name = "Chat") => screen.getByLabelText<HTMLTextAreaElement>(name);
/** Presses a key and waits until the cursor stands at the end; tells whether the browser moves it. */
const press = async (key: string, name = "Chat", more = {}) => {
  let native = true;
  await act(async () => {
    native = fireEvent.keyDown(field(name), { key, ...more });
    await new Promise((done) => requestAnimationFrame(done));
  });
  return native;
};
const type = (value: string, at: number, name = "Chat") => {
  fireEvent.change(field(name), { target: { value } });
  field(name).setSelectionRange(at, at);
};
afterEach(cleanup);

describe("earlier prompts with the arrow keys", () => {
  it("leaves out empty prompts and repeats", () => {
    expect(promptHistory(PROMPTS)).toEqual(["Erste Frage", "Zweite\nFrage", "Dritte Frage"]);
  });

  it("goes back to the oldest, forward again and ends at the unsent text", async () => {
    render(<Fields />);
    type("Entwurf", 0);
    const seen: string[] = [];
    for (const key of ["ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowDown"]) {
      expect(await press(key)).toBe(false);
      seen.push(field().value);
    }
    expect(seen).toEqual([
      "Dritte Frage",
      "Zweite\nFrage",
      "Erste Frage",
      "Erste Frage",
      "Zweite\nFrage",
      "Dritte Frage",
      "Entwurf",
    ]);
    expect(await press("ArrowDown")).toBe(true);
  });

  it("leaves the arrows to the cursor inside a text and with other keys held", async () => {
    render(<Fields />);
    type("Entwurf", 3);
    expect(await press("ArrowUp")).toBe(true);
    field().setSelectionRange(0, 0);
    expect(await press("ArrowUp", "Chat", { shiftKey: true })).toBe(true);
    expect(await press("ArrowUp", "Chat", { isComposing: true })).toBe(true);
    expect(field().value).toBe("Entwurf");
  });

  it("treats a prompt brought back as a new text once it is edited or the cursor moves", async () => {
    render(<Fields />);
    await press("ArrowUp");
    await press("ArrowUp");
    field().setSelectionRange(2, 2);
    expect(await press("ArrowUp")).toBe(true);
    type("Zweite\nFrage, neu", 17);
    expect(await press("ArrowDown")).toBe(true);
    field().setSelectionRange(0, 0);
    await press("ArrowUp");
    expect(field().value).toBe("Dritte Frage");
    await press("ArrowDown");
    expect(field().value).toBe("Zweite\nFrage, neu");
  });

  it("works from anywhere in a field with one line", async () => {
    render(<Fields />);
    type("Entwurf", 7, "Zeile");
    await press("ArrowUp", "Zeile");
    expect(field("Zeile").value).toBe("Dritte Frage");
  });
});
