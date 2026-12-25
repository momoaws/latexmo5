import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  test as base,
  expect,
  type Browser,
  type BrowserContext,
  type Download,
  type Page,
} from "@playwright/test";
import JSZip from "jszip";

const URL_BASE = process.env["E2E_URL"] ?? "";
const KEY = process.env["E2E_KEY"] ?? "";
if (!URL_BASE.startsWith("http://127.0.0.1:"))
  throw new Error(
    "Start these tests with `bun run test:e2e`; they only run against this computer.",
  );

export const PASSWORD = "geheim-genug-1";
type Files = Record<string, string | Buffer>;

/** Answers requests to an outside address; everything else outside is refused. */
export type Outside = (url: string, body: string | null) => { type: string; body: Buffer } | null;

/** A browser of its own, as if it were another person's computer. */
export async function openBrowser(
  browser: Browser,
  strays: string[],
  outside: Outside = () => null,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  await context.route(
    (url) => url.protocol.startsWith("http") && url.origin !== URL_BASE,
    async (route) => {
      const request = route.request();
      const answer = outside(request.url(), request.postData());
      if (!answer) {
        strays.push(request.url());
        await route.abort();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: answer.type,
        headers: { "access-control-allow-origin": "*" },
        body: answer.body,
      });
    },
  );
  const page = await context.newPage();
  return { context, page };
}

type Account = { email: string; token: string; userId: string };
type Person = Account & { name: string; context: BrowserContext; page: Page };
type Tools = {
  /** Opens a browser for somebody without an account. */
  guest: (outside?: Outside) => Promise<Page>;
  /** Opens a browser for a new account and signs in there through the form. */
  person: (name: string) => Promise<Person>;
};

export const test = base.extend<Tools & { strays: string[]; contexts: BrowserContext[] }>({
  // Addresses the app asked for although nobody agreed to that.
  // eslint-disable-next-line no-empty-pattern -- Playwright reads the names from this pattern
  strays: async ({}, provide) => {
    const list: string[] = [];
    await provide(list);
    expect(list, "outside addresses the app contacted").toEqual([]);
  },
  // eslint-disable-next-line no-empty-pattern -- as above
  contexts: async ({}, provide, info) => {
    const list: BrowserContext[] = [];
    await provide(list);
    if (info.status !== info.expectedStatus)
      for (const [index, context] of list.entries())
        for (const page of context.pages())
          await info.attach(`browser ${index + 1}`, {
            body: await page.screenshot(),
            contentType: "image/png",
          });
    await Promise.all(list.map((context) => context.close()));
  },
  guest: async ({ browser, strays, contexts }, provide) => {
    await provide(async (outside) => {
      const { context, page } = await openBrowser(browser, strays, outside);
      contexts.push(context);
      await page.goto("/studio");
      return page;
    });
  },
  person: async ({ browser, strays, contexts }, provide) => {
    await provide(async (name) => {
      const account = await createAccount(name);
      const { context, page } = await openBrowser(browser, strays);
      contexts.push(context);
      await page.goto("/studio");
      await signIn(page, account.email);
      return { ...account, name, context, page };
    });
  },
});
export { expect };

/** Asks the database directly, past the interface, as an attacker with an account could. */
export async function api(
  token: string,
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
): Promise<{ status: number; data: unknown }> {
  const response = await fetch(`${URL_BASE}${path}`, {
    method,
    headers: {
      apikey: KEY,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      "content-type": "application/json",
      prefer: "return=representation",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, data: text ? (JSON.parse(text) as unknown) : null };
}

export async function createAccount(name: string): Promise<Account> {
  const email = `${name.toLowerCase()}-${randomUUID().slice(0, 8)}@example.org`;
  const { status, data } = await api("", "/auth/v1/signup", { email, password: PASSWORD });
  expect(status, "sign-up").toBe(200);
  const session = data as { access_token: string; user: { id: string } };
  const account = { email, token: session.access_token, userId: session.user.id };
  const named = await api(
    account.token,
    `/rest/v1/profiles?id=eq.${account.userId}`,
    { display_name: name },
    "PATCH",
  );
  expect(named.status, "name in the profile").toBe(200);
  return account;
}

export async function signIn(page: Page, email: string): Promise<void> {
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("E-Mail").fill(email);
  await dialog.getByLabel("Passwort").fill(PASSWORD);
  await dialog.locator("form").getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page.getByRole("button", { name: "Konto", exact: true })).toBeVisible();
}

export async function zip(files: Files): Promise<Buffer> {
  const archive = new JSZip();
  for (const [name, content] of Object.entries(files)) archive.file(name, content);
  return archive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

/** Imports a ZIP through the interface; `then` is what the person should be told. */
export async function importZip(
  page: Page,
  archive: Buffer,
  then: string | RegExp = "Projekt importiert",
): Promise<void> {
  await page
    .locator('input[type="file"][aria-label="Projekt importieren"]')
    .setInputFiles({ name: "projekt.zip", mimeType: "application/zip", buffer: archive });
  await expect(page.getByText(then).first()).toBeVisible({ timeout: 60_000 });
}

export const editor = (page: Page) => page.locator(".cm-content").first();

/** The whole text of the open file; the page itself only holds the lines in view. */
export const textOf = (page: Page): Promise<string> =>
  editor(page).evaluate((node) => {
    type Held = { view?: { state: { doc: { toString(): string } } } };
    const held = node as unknown as { cmTile?: Held; cmView?: Held };
    const view = held.cmTile?.view ?? held.cmView?.view;
    if (!view) throw new Error("No editor found.");
    return view.state.doc.toString();
  });

/** Puts the cursor behind `text`, which stands exactly once in the open file. */
export async function cursorAfter(page: Page, text: string): Promise<void> {
  await editor(page).evaluate((node, wanted) => {
    type View = {
      state: { doc: { toString(): string } };
      focus(): void;
      dispatch(change: unknown): void;
    };
    const held = node as unknown as { cmTile?: { view: View }; cmView?: { view: View } };
    const view = (held.cmTile ?? held.cmView)?.view;
    const at = view?.state.doc.toString().indexOf(wanted) ?? -1;
    if (!view || at < 0) throw new Error(`Not in the open file: ${wanted}`);
    view.focus();
    view.dispatch({ selection: { anchor: at + wanted.length }, scrollIntoView: true });
  }, text);
}

/** Waits until the editor takes text: it is locked while the project or a new role connects. */
export const writable = (page: Page): Promise<void> =>
  expect(page.getByLabel("Art der Überschrift")).toBeEnabled();

export async function openFile(page: Page, name: string): Promise<void> {
  await page.locator(`.tree-file[title="${name}"]`).click();
}

/** Accepts the offer that appears after an import and returns the id of the project in the cloud. */
export async function toCloud(page: Page): Promise<string> {
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /in der Cloud speichern/ })
    .click();
  await expect(page.getByText("In Cloud gespeichert")).toBeVisible({ timeout: 60_000 });
  const id = await page.evaluate(
    () =>
      Object.values({ ...localStorage })
        .map((value) => /"projectId":"([0-9a-f-]{36})"/.exec(value)?.[1])
        .find(Boolean) ?? "",
  );
  expect(id, "project id").not.toBe("");
  return id;
}

export type RoleName = "Darf bearbeiten" | "Nur kommentieren" | "Nur lesen";

export async function invite(page: Page, email: string, role: RoleName): Promise<void> {
  await page.getByRole("button", { name: "Teilen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("E-Mail-Adresse der Person").fill(email);
  await dialog.getByLabel("Zugriff der Person").selectOption({ label: role });
  await dialog.getByRole("button", { name: "Einladen", exact: true }).click();
  await expect(dialog.getByLabel(`Zugriff von ${email}`)).toBeVisible();
  await page.keyboard.press("Escape");
}

/** Opens a project from "Meine Projekte", where invited people find it. */
export async function openShared(page: Page, title: string): Promise<void> {
  await page.goto("/studio");
  await page.locator(".project-home-open", { hasText: title }).click();
  await expect(editor(page)).toBeVisible();
}

export async function readDownload(download: Download): Promise<Buffer> {
  return readFileSync(await download.path());
}

/** All files of a ZIP by name, without folders. */
export async function unzip(archive: Buffer): Promise<Record<string, Buffer>> {
  const files: Record<string, Buffer> = {};
  for (const entry of Object.values((await JSZip.loadAsync(archive)).files))
    if (!entry.dir) files[entry.name] = await entry.async("nodebuffer");
  return files;
}

export async function exportAs(page: Page, format: string): Promise<Download> {
  await page.getByRole("button", { name: "Exportieren" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: new RegExp(`^${format}`) }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 60_000 }),
    dialog.getByRole("button", { name: `${format} herunterladen` }).click(),
  ]);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  return download;
}
