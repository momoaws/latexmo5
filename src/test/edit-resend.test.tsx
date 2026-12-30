import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { ChatPane } from "@/components/studio/ChatPane";

afterEach(cleanup);

it("puts an earlier question back into the field and sends it as a new one", async () => {
  const onSend = vi.fn();
  const props = {
    files: { "main.tex": "Text" },
    context: [],
    messages: [
      { role: "user", content: "Kürze die Einleitung.", images: ["weg.png"] },
      { role: "assistant", content: "Fertig." },
      { role: "user", content: "Repariere Zeile 3", app: true },
    ],
    mode: "Co-Autor",
    apiReady: true,
    selection: "",
    onBrief: () => ({ label: "", lines: [] }),
    onSend,
  } as unknown as ComponentProps<typeof ChatPane>;
  render(<ChatPane {...props} />);
  // Only the visitor's own question has the button, not the request the app wrote.
  await act(async () =>
    fireEvent.click(screen.getByRole("button", { name: "Bearbeiten und neu senden" })),
  );
  const field = screen.getByLabelText<HTMLTextAreaElement>("Nachricht an KI");
  expect(field.value).toBe("Kürze die Einleitung.");
  expect(screen.getByText(/liegt nicht mehr im Projekt/)).toBeTruthy();
  expect(onSend).not.toHaveBeenCalled();
  fireEvent.change(field, { target: { value: "Kürze die Einleitung stark." } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(onSend).toHaveBeenCalledWith("Kürze die Einleitung stark.", []);
});
