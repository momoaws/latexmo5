import { readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { User } from "@supabase/supabase-js";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const signInWithPassword = vi.fn();
const removeImages = vi.fn();
vi.mock("@/integrations/supabase/client", () => {
  const projects = [
    { id: "own", user_id: "u1" },
    { id: "shared", user_id: "u2" },
  ];
  const query = {
    select: () => query,
    order: () => query,
    then: (done: (value: unknown) => unknown) => done({ data: projects, error: null }),
  };
  let held = ["bild"];
  const bucket = {
    list: async () => ({ data: held.map((name) => ({ name })), error: null }),
    remove: async (paths: string[]) => {
      removeImages(paths);
      held = [];
      return { data: paths, error: null };
    },
  };
  return {
    supabase: {
      rpc,
      auth: { getSession: async () => ({ data: { session: null } }) },
      from: () => query,
      storage: { from: () => bucket },
    },
  };
});
vi.mock("@/services/separate-client", () => ({
  separateClient: () => ({ rpc, auth: { signInWithPassword } }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));

const { AccountDialogs } = await import("@/components/studio/AccountDialogs");
const { confirmPassword, deleteAccount } = await import("@/services/cloud");
const { isComplete, OPERATOR } = await import("@/services/operator");
const { clearBrowserData } = await import("@/services/workspace-storage");
const { hasPdfConsent, savePdfConsent, withdrawPdfConsent } = await import("@/services/pdf");
const { Route: Imprint } = await import("@/routes/impressum");
const { Route: Privacy } = await import("@/routes/datenschutz");

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ error: null });
  signInWithPassword.mockReset().mockResolvedValue({ data: { user: {} }, error: null });
  localStorage.clear();
});
afterEach(cleanup);

describe("legal pages", () => {
  const complete = {
    name: "Erika Muster",
    street: "Musterweg 1",
    city: "12345 Musterstadt",
    country: "Deutschland",
    email: "kontakt@example.org",
    phone: null,
    vatId: null,
    register: null,
  };

  it("counts an empty detail as missing and null as left out on purpose", () => {
    expect(isComplete(complete)).toBe(true);
    expect(isComplete({ ...complete, phone: "" })).toBe(false);
    expect(isComplete({ ...complete, street: " " })).toBe(false);
  });

  it.each([
    ["Impressum", Imprint],
    ["Datenschutzerklärung", Privacy],
  ])("%s shows a draft notice exactly while the operator is incomplete", (title, route) => {
    const Page = route.options.component as () => ReactNode;
    render(<Page />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
    expect(screen.queryByText("Entwurf.") !== null).toBe(!isComplete(OPERATOR));
  });

  it("takes the PDF consent back from the privacy policy", () => {
    savePdfConsent();
    const Page = Privacy.options.component as () => ReactNode;
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Einwilligung zurücknehmen" }));
    expect(hasPdfConsent()).toBe(false);
    withdrawPdfConsent();
    expect(hasPdfConsent()).toBe(false);
  });

  it("keeps both pages available offline", () => {
    const worker = readFileSync(path.resolve(__dirname, "../../public/sw.js"), "utf8");
    expect(worker).toMatch(/PAGES = \[.*"\/datenschutz".*"\/impressum"/);
  });
});

describe("deleting the account", () => {
  const user = { id: "me", email: "me@example.org", app_metadata: { provider: "email" } } as unknown as User;
  const props = (over: Partial<ComponentProps<typeof AccountDialogs>>) => ({
    dialog: "delete" as const,
    onClose: vi.fn(),
    user,
    profile: { display_name: "", avatar_url: null },
    projects: [
      { id: "1", title: "Meine Arbeit", updated_at: "2026-01-01", user_id: "me" },
      { id: "2", title: "Fremde Arbeit", updated_at: "2026-01-01", user_id: "other" },
    ],
    activeId: null,
    owner: false,
    onOpen: vi.fn(),
    busy: false,
    offer: false,
    localTitle: "",
    onSaveLocal: vi.fn(),
    onDismissOffer: vi.fn(),
    onOpenProject: vi.fn(),
    onSaveProfile: vi.fn(),
    onDeleteAccount: vi.fn().mockResolvedValue(undefined),
    onHandedOver: vi.fn(),
    join: null,
    onJoin: vi.fn(),
    onDecline: vi.fn(),
    linkWaiting: false,
    ...over,
  });

  it("names only the person's own projects and needs the password", async () => {
    const onDeleteAccount = vi.fn().mockRejectedValue(new Error("Das Passwort ist falsch."));
    render(<AccountDialogs {...props({ onDeleteAccount })} />);
    expect(screen.getByText(/„Meine Arbeit“ wird gelöscht/)).toBeTruthy();
    expect(screen.queryByText(/Fremde Arbeit/)).toBeNull();
    const button = screen.getByRole("button", { name: "Konto endgültig löschen" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Passwort zur Bestätigung"), {
      target: { value: "geheim" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(button);
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("Das Passwort ist falsch."),
    );
    expect(onDeleteAccount).toHaveBeenCalledWith("geheim", true, {});
  });

  it("explains a wrong password and reports a failed deletion", async () => {
    signInWithPassword.mockResolvedValue({ error: { message: "Invalid login credentials" } });
    await expect(confirmPassword("a@b.de", "x")).rejects.toThrow("Das Passwort ist falsch.");
    await deleteAccount("u1");
    expect(rpc).toHaveBeenCalledWith("delete_my_account");
    // Only the images of the person's own projects go along.
    expect(removeImages.mock.calls).toEqual([[["own/bild"]]]);
    rpc.mockResolvedValue({ error: { message: "Password needed" } });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(deleteAccount("u1")).rejects.toThrow(/Konto löschen fehlgeschlagen/);
  });

  it("clears only this app's data from the browser", async () => {
    localStorage.setItem("latex-studio-workspace", "{}");
    localStorage.setItem("latex-studio-gemini", "{}");
    localStorage.setItem("anderes", "bleibt");
    await clearBrowserData();
    expect(Object.keys(localStorage)).toEqual(["anderes"]);
  });
});
