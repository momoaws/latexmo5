import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { Session, User } from "@supabase/supabase-js";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Listener = (event: string, session: Session | null) => void;
const mock = vi.hoisted(() => ({
  listener: undefined as Listener | undefined,
  rpc: vi.fn(),
  signInWithOAuth: vi.fn(),
  signInWithPasskey: vi.fn(),
  signOut: vi.fn(),
  getSession: vi.fn(),
  listFactors: vi.fn(),
  challengeAndVerify: vi.fn(),
  enroll: vi.fn(),
  unenroll: vi.fn(),
  separate: { signInWithPassword: vi.fn(), signOut: vi.fn(), listFactors: vi.fn(), verify: vi.fn() },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mock.rpc,
    auth: {
      onAuthStateChange: (listener: Listener) => {
        mock.listener = listener;
        return { data: { subscription: { unsubscribe: () => undefined } } };
      },
      signInWithOAuth: mock.signInWithOAuth,
      signInWithPasskey: mock.signInWithPasskey,
      signOut: mock.signOut,
      getSession: mock.getSession,
      mfa: {
        listFactors: mock.listFactors,
        challengeAndVerify: mock.challengeAndVerify,
        enroll: mock.enroll,
        unenroll: mock.unenroll,
      },
    },
  },
}));
vi.mock("@/services/separate-client", () => ({
  separateClient: () => ({
    auth: {
      signInWithPassword: mock.separate.signInWithPassword,
      signOut: mock.separate.signOut,
      mfa: { listFactors: mock.separate.listFactors, challengeAndVerify: mock.separate.verify },
    },
  }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));

const now = () => Math.floor(Date.now() / 1000);
const token = (claims: object) => `x.${btoa(JSON.stringify(claims)).replace(/=+$/, "")}.x`;
const session = (claims: object, user: object = {}) =>
  ({
    access_token: token(claims),
    user: { id: "me", email: "me@example.org", app_metadata: { provider: "email" }, ...user },
  }) as unknown as Session;
const factor = { id: "f1", factor_type: "totp", status: "verified", friendly_name: "Gerät 1", created_at: "2026-01-01" };
const settings = (over: object) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(over))));

/** Fresh modules, because what the owner turned on is asked for only once. */
async function load() {
  vi.resetModules();
  return {
    service: await import("@/services/sign-in"),
    cloud: await import("@/services/cloud"),
    dialogs: await import("@/components/studio/AccountDialogs"),
    auth: await import("@/hooks/use-auth"),
  };
}
const dialogProps = (over: object) => ({
  dialog: "auth" as const,
  onClose: vi.fn(),
  user: null,
  profile: { display_name: "", avatar_url: null },
  projects: [],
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

beforeEach(() => {
  vi.resetAllMocks();
  mock.getSession.mockResolvedValue({ data: { session: null } });
  mock.signOut.mockResolvedValue({ error: null });
  sessionStorage.clear();
  window.history.replaceState(null, "", "/studio");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("other ways to sign in", () => {
  it("offers only what the owner turned on", async () => {
    vi.stubGlobal("PublicKeyCredential", class {});
    settings({ external: { google: true, github: false }, passkeys_enabled: true });
    const { dialogs } = await load();
    render(<dialogs.AccountDialogs {...dialogProps({})} />);
    expect(await screen.findByRole("button", { name: "Weiter mit Google" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Weiter mit GitHub" })).toBeNull();
    expect(screen.getByRole("button", { name: "Mit Passkey anmelden" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Registrieren" }));
    expect(screen.queryByRole("button", { name: "Mit Passkey anmelden" })).toBeNull();
  });

  it("stays with the password when nothing is on or the question fails", async () => {
    settings({ external: { google: false, github: false }, passkeys_enabled: false });
    const { service } = await load();
    expect(await service.signInMethods()).toEqual({ providers: [], passkeys: false });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const again = await load();
    expect(await again.service.signInMethods()).toEqual({ providers: [], passkeys: false });
    settings({ external: { github: true } });
    expect((await again.service.signInMethods()).providers).toEqual(["github"]);
  });

  it("sends people back to the studio", async () => {
    mock.signInWithOAuth.mockResolvedValue({ error: null });
    const { service } = await load();
    await service.signInWithProvider("github");
    expect(mock.signInWithOAuth).toHaveBeenCalledWith({
      provider: "github",
      options: { redirectTo: `${window.location.origin}/studio` },
    });
  });

  it("says nothing when the passkey window is closed", async () => {
    const { service } = await load();
    mock.signInWithPasskey.mockResolvedValue({ error: { name: "NotAllowedError", message: "The operation either timed out or was not allowed." } });
    expect(await service.signInWithPasskey({})).toBe(false);
    mock.signInWithPasskey.mockResolvedValue({ error: { code: "webauthn_credential_not_found", message: "x" } });
    await expect(service.signInWithPasskey({})).rejects.toThrow(/gehört zu keinem Konto/);
  });

  it("explains a failed return and cleans the address", async () => {
    const { service } = await load();
    window.history.replaceState(null, "", "/studio?ansicht=editor#error=access_denied&error_description=x");
    expect(service.takeSignInError()).toBe("Die Anmeldung wurde abgebrochen.");
    expect(window.location.href).toMatch(/\/studio\?ansicht=editor$/);
    window.history.replaceState(null, "", "/studio#error=access_denied&error_code=otp_expired&error_description=x");
    expect(service.takeSignInError()).toMatch(/schon benutzt/);
    expect(service.takeSignInError()).toBeNull();
  });
});

describe("confirming the email address", () => {
  it("recognises the link of a new account only", async () => {
    const { service } = await load();
    window.history.replaceState(null, "", "/studio#access_token=a&type=signup");
    expect(service.cameFromConfirmation()).toBe(true);
    for (const hash of ["#access_token=a&type=recovery", "#error_description=x&type=signup", ""]) {
      window.history.replaceState(null, "", `/studio${hash}`);
      expect(service.cameFromConfirmation()).toBe(false);
    }
  });

  it("offers Google for new accounts too", async () => {
    settings({ external: { google: true } });
    const { dialogs } = await load();
    render(<dialogs.AccountDialogs {...dialogProps({})} />);
    fireEvent.click(screen.getByRole("tab", { name: "Registrieren" }));
    expect(await screen.findByRole("button", { name: "Weiter mit Google" })).toBeTruthy();
  });
});

describe("second factor", () => {
  it("keeps everything waiting until the code is entered", async () => {
    const { auth } = await load();
    const { result } = renderHook(() => auth.useAuth());
    act(() => mock.listener?.("SIGNED_IN", session({ aal: "aal1" }, { factors: [factor] })));
    expect(result.current).toEqual({ user: null, ready: false, locked: true });
    act(() => mock.listener?.("MFA_CHALLENGE_VERIFIED", session({ aal: "aal2" }, { factors: [factor] })));
    expect(result.current).toMatchObject({ user: { id: "me" }, ready: true, locked: false });
    act(() => mock.listener?.("SIGNED_OUT", null));
    expect(result.current).toEqual({ user: null, ready: true, locked: false });
  });

  it("does not wait for a setup that was never finished", async () => {
    const { service } = await load();
    expect(service.needsCode(session({}, { factors: [{ ...factor, status: "unverified" }] }))).toBe(false);
  });

  it("asks for the code first and signs out when the dialog is closed", async () => {
    settings({});
    const { dialogs } = await load();
    mock.listFactors.mockResolvedValue({ data: { totp: [factor, { ...factor, id: "f2" }] }, error: null });
    mock.challengeAndVerify
      .mockResolvedValueOnce({ error: { code: "mfa_verification_failed", message: "Invalid TOTP code entered" } })
      .mockResolvedValueOnce({ error: null });
    render(<dialogs.AccountDialogs {...dialogProps({ locked: true })} />);
    fireEvent.change(screen.getByLabelText("Code aus deiner Authenticator-App"), { target: { value: "123 456" } });
    fireEvent.click(screen.getByRole("button", { name: "Code bestätigen" }));
    // The code came from the second device.
    await waitFor(() => expect(mock.challengeAndVerify).toHaveBeenLastCalledWith({ factorId: "f2", code: "123456" }));
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(mock.signOut).toHaveBeenCalledWith({ scope: "local" }));
  });

  it("is offered only when the database enforces it", async () => {
    const { service } = await load();
    mock.rpc.mockResolvedValue({ data: null, error: { message: "not found" } });
    expect(await service.secondFactorReady()).toBe(false);
    mock.rpc.mockResolvedValue({ data: true, error: null });
    expect(await service.secondFactorReady()).toBe(true);
  });

  it("clears abandoned setups and picks a free name", async () => {
    const { service } = await load();
    const open = { ...factor, id: "old", status: "unverified" };
    mock.listFactors.mockResolvedValue({ data: { totp: [factor], all: [factor, open] }, error: null });
    mock.enroll.mockResolvedValue({ data: { id: "n", totp: { qr_code: "data:x", secret: "S" } }, error: null });
    await service.startCodeDevice();
    expect(mock.unenroll.mock.calls).toEqual([[{ factorId: "old" }]]);
    expect(mock.enroll).toHaveBeenCalledWith(expect.objectContaining({ friendlyName: "Gerät 2" }));
  });
});

describe("deleting an account", () => {
  it("proves password and code beside the open session", async () => {
    const { cloud } = await load();
    mock.separate.signInWithPassword.mockResolvedValue({ data: { user: { factors: [factor] } }, error: null });
    mock.separate.listFactors.mockResolvedValue({ data: { totp: [factor] }, error: null });
    mock.separate.verify.mockResolvedValue({ error: { code: "mfa_verification_failed", message: "" } });
    await expect(cloud.confirmPassword("a@b.de", "x", { code: "000000" })).rejects.toThrow(/Code stimmt nicht/);
    expect(mock.separate.signOut).toHaveBeenCalled();
    mock.separate.verify.mockResolvedValue({ error: null });
    await cloud.confirmPassword("a@b.de", "x", { code: "123456", captchaToken: "bot" });
    expect(mock.separate.signInWithPassword).toHaveBeenLastCalledWith({ email: "a@b.de", password: "x", options: { captchaToken: "bot" } });
    expect(mock.challengeAndVerify).not.toHaveBeenCalled();
  });

  it("asks people without a password to confirm with their provider first", async () => {
    settings({});
    const { dialogs, service } = await load();
    const user = { id: "me", app_metadata: { provider: "google", providers: ["google"] } } as unknown as User;
    mock.signInWithOAuth.mockResolvedValue({ error: null });
    const onDeleteAccount = vi.fn().mockResolvedValue(undefined);
    const props = dialogProps({ dialog: "delete", user, onDeleteAccount });
    render(<dialogs.AccountDialogs {...props} />);
    expect(screen.queryByLabelText("Passwort zur Bestätigung")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mit Google bestätigen" }));
    expect(service.takeDeletion("somebody else")).toBe(false);
    service.markDeletion("me");
    expect(service.takeDeletion("me")).toBe(true);
    expect(service.takeDeletion("me")).toBe(false);
    cleanup();
    mock.getSession.mockResolvedValue({
      data: { session: session({ amr: [{ method: "oauth", timestamp: now() }] }) },
    });
    render(<dialogs.AccountDialogs {...props} />);
    fireEvent.click(await screen.findByRole("button", { name: "Konto endgültig löschen" }));
    expect(onDeleteAccount).toHaveBeenCalledWith(null, false, {});
  });
});
