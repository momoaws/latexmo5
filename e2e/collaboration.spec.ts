import { randomBytes } from "node:crypto";
import {
  api,
  createAccount,
  cursorAfter,
  editor,
  expect,
  exportAs,
  importZip,
  invite,
  openFile,
  openShared,
  readDownload,
  test,
  textOf,
  toCloud,
  unzip,
  writable,
  zip,
  type RoleName,
} from "./support";

const paper = (title: string, body: string) =>
  `\\documentclass{article}\n\\title{${title}}\n\\begin{document}\n${body}\n\\end{document}\n`;

type People = Parameters<Parameters<typeof test>[2]>[0]["person"];

/** Anna owns the project, Ben is invited to it; both have it open. */
async function together(person: People, files: Record<string, string | Buffer>, role: RoleName) {
  const [anna, ben] = await Promise.all([person("Anna"), person("Ben")]);
  await importZip(anna.page, await zip(files));
  const project = await toCloud(anna.page);
  await invite(anna.page, ben.email, role);
  await openShared(ben.page, "Gemeinsam");
  await expect(anna.page.getByLabel(/^Gerade im Projekt: .*Ben/)).toBeVisible();
  await writable(anna.page);
  if (role !== "Nur lesen") await writable(ben.page);
  return { anna, ben, project };
}

/** Both see the same text and it contains what each of them wrote. */
async function sameText(pages: Array<Parameters<typeof textOf>[0]>, parts: string[]) {
  const [first, ...others] = pages;
  await expect(async () => {
    const text = await textOf(first!);
    for (const part of parts) expect(text.split(part)).toHaveLength(2);
    for (const page of others) expect(await textOf(page)).toBe(text);
  }).toPass({ timeout: 20_000 });
}

test("zwei Personen schreiben gleichzeitig im selben Absatz", async ({ person }) => {
  const { anna, ben, project } = await together(
    person,
    { "main.tex": paper("Gemeinsam", "Links Mitte rechts.") },
    "Darf bearbeiten",
  );
  const fromAnna = "Annas Satz bleibt Zeichen für Zeichen erhalten, ";
  const fromBen = " und Bens Satz genauso, ohne eine Lücke";
  await cursorAfter(anna.page, "Links ");
  await cursorAfter(ben.page, "Mitte");
  await Promise.all([
    anna.page.keyboard.type(fromAnna, { delay: 25 }),
    ben.page.keyboard.type(fromBen, { delay: 30 }),
  ]);
  const line = `Links ${fromAnna}Mitte${fromBen} rechts.`;
  await sameText([anna.page, ben.page], [line]);
  // The preview follows as well, and the copy in the database that the project list uses.
  await expect(ben.page.getByLabel("Dokumentvorschau")).toContainText(fromAnna.trim());
  await expect
    .poll(async () => {
      const { data } = await api(anna.token, `/rest/v1/projects?id=eq.${project}&select=files`);
      return (data as Array<{ files: Record<string, string> }>)[0]?.files["main.tex"];
    })
    .toContain(line);
  await ben.page.reload();
  await expect(editor(ben.page)).toContainText(fromAnna.trim());
  await sameText([anna.page, ben.page], [line]);
});

test("zu zweit tippen bleibt in einer Arbeit mit 150 Seiten flüssig und verliert nichts", async ({
  person,
}) => {
  // Formulas make the preview heavy, which is what once blocked typing.
  const formula = String.raw`Dabei gilt $\bar{x} = \frac{1}{n}\sum_{i=1}^{n} x_i^2$ nach Abschnitt~\ref{sec:1}.`;
  const words = "Der Versuch zeigt einen messbaren Unterschied zwischen beiden Gruppen. ";
  const chapters = Array.from(
    { length: 30 },
    (_, c) =>
      `\\section{Kapitel ${c + 1}}\\label{sec:${c + 1}}\n` +
      Array.from(
        { length: 25 },
        (_, p) => `Absatz ${c + 1}.${p + 1}. ${words.repeat(6)}${formula}`,
      ).join("\n\n"),
  ).join("\n\n");
  const { anna, ben } = await together(
    person,
    { "main.tex": paper("Gemeinsam", chapters) },
    "Darf bearbeiten",
  );
  // Counts how long each key keeps the page busy, until it could be drawn.
  for (const { page } of [anna, ben])
    await page.evaluate(() => {
      const times: number[] = [];
      Object.assign(window, { keyTimes: times });
      window.addEventListener(
        "keydown",
        () => {
          const start = performance.now();
          requestAnimationFrame(() => setTimeout(() => times.push(performance.now() - start)));
        },
        true,
      );
    });
  await cursorAfter(anna.page, "Absatz 3.4.");
  await cursorAfter(ben.page, "Absatz 27.9.");
  const fromAnna = " Anna ergänzt hier einen langen Satz, während Ben weiter hinten schreibt.";
  const fromBen = " Ben schreibt zur selben Zeit im vorletzten Teil und merkt nichts davon.";
  await Promise.all([
    anna.page.keyboard.type(fromAnna, { delay: 40 }),
    ben.page.keyboard.type(fromBen, { delay: 40 }),
  ]);
  await sameText([anna.page, ben.page], [`Absatz 3.4.${fromAnna}`, `Absatz 27.9.${fromBen}`]);
  for (const { page, name } of [anna, ben]) {
    const times = await page.evaluate(() => (window as unknown as { keyTimes: number[] }).keyTimes);
    times.sort((a, b) => a - b);
    const middle = times[Math.floor(times.length / 2)] ?? 0;
    console.log(
      `${name}: ${middle.toFixed(0)} ms je Taste, längste ${times.at(-1)?.toFixed(0)} ms`,
    );
    // Generous, because test machines are slow. The version before PR 42 does not get
    // through this test at all.
    expect(middle, `time for one key at ${name}'s`).toBeLessThan(250);
  }
});

test("was ohne Verbindung geschrieben wurde, kommt danach bei beiden an", async ({ person }) => {
  const { anna, ben } = await together(
    person,
    { "main.tex": paper("Gemeinsam", "Anfang.\n\nEnde.") },
    "Darf bearbeiten",
  );
  await ben.context.setOffline(true);
  await cursorAfter(ben.page, "Anfang.");
  await ben.page.keyboard.type(" Im Zug geschrieben.");
  await cursorAfter(anna.page, "Ende.");
  await anna.page.keyboard.type(" Im Büro geschrieben.");
  await expect(ben.page.getByText("Offline · lokal gespeichert")).toBeVisible();
  expect(await textOf(anna.page)).not.toContain("Im Zug");
  expect(await textOf(ben.page)).not.toContain("Im Büro");
  await ben.context.setOffline(false);
  await sameText(
    [anna.page, ben.page],
    ["Anfang. Im Zug geschrieben.", "Ende. Im Büro geschrieben."],
  );
});

test("Rollen gelten im Studio und in der Datenbank", async ({ person }) => {
  const { anna, ben, project } = await together(
    person,
    { "main.tex": paper("Gemeinsam", "Der Hund schläft.") },
    "Nur lesen",
  );
  const write = (token: string) =>
    api(token, "/rest/v1/rpc/push_project_update", { p_project: project, p_data: "AAA=" });
  const setRole = async (role: RoleName) => {
    await anna.page.getByRole("button", { name: "Teilen" }).click();
    const select = anna.page.getByLabel(`Zugriff von ${ben.email}`);
    await select.selectOption({ label: role });
    await expect(select.locator("option:checked")).toHaveText(role);
    await anna.page.keyboard.press("Escape");
  };

  // Reading only.
  await expect(ben.page.getByText("Nur lesen")).toBeVisible();
  await cursorAfter(ben.page, "Hund");
  await ben.page.keyboard.type(" X");
  expect(await textOf(ben.page)).not.toContain("Hund X");
  expect((await write(ben.token)).status).toBe(403);
  const row = await api(ben.token, `/rest/v1/projects?id=eq.${project}`, { title: "Weg" }, "PATCH");
  expect(row.data).toEqual([]);

  // Suggesting: the change waits until Anna accepts it.
  await setRole("Nur kommentieren");
  await expect(ben.page.getByText("Vorschlagen", { exact: true })).toBeVisible();
  await writable(ben.page);
  await cursorAfter(ben.page, "Der ");
  await ben.page.keyboard.type("alte ");
  await ben.page.getByRole("button", { name: "1 einreichen" }).click();
  expect((await write(ben.token)).status).toBe(403);
  expect(await textOf(anna.page)).toContain("Der Hund schläft.");
  const suggestions = anna.page.getByRole("button", { name: "Vorgeschlagene Änderungen" });
  await expect(suggestions).toContainText("1");
  await suggestions.click();
  await anna.page.getByRole("dialog").getByRole("button", { name: "Annehmen" }).click();
  await anna.page.keyboard.press("Escape");
  await sameText([anna.page, ben.page], ["Der alte Hund schläft."]);

  // Writing, granted while Ben has the project open.
  await setRole("Darf bearbeiten");
  await expect(ben.page.getByLabel("Bearbeitungsmodus")).toBeVisible();
  await writable(ben.page);
  await cursorAfter(ben.page, "schläft");
  await ben.page.keyboard.type(" fest");
  await sameText([anna.page, ben.page], ["Der alte Hund schläft fest."]);

  // Removed: neither the list nor the database hands out anything any more.
  await anna.page.getByRole("button", { name: "Teilen" }).click();
  await anna.page.getByRole("button", { name: `${ben.email} entfernen` }).click();
  await expect(anna.page.getByText("Noch niemand eingeladen.")).toBeVisible();
  await ben.page.goto("/studio");
  // His copy is now a project of this browser only, so the studio asks what to do with it.
  await expect(ben.page.getByRole("dialog", { name: "Lokales Projekt in die Cloud?" })).toBeVisible();
  await ben.page.getByRole("button", { name: /^Später/ }).click();
  await expect(ben.page.getByRole("button", { name: "Konto", exact: true })).toBeVisible();
  await expect(ben.page.getByText("Mit dir geteilt")).toHaveCount(0);
  expect((await write(ben.token)).status).toBe(403);
  expect((await write((await createAccount("Fremd")).token)).status).toBe(403);
  for (const table of ["projects?id", "project_docs?project_id", "project_updates?project_id"])
    expect((await api(ben.token, `/rest/v1/${table}=eq.${project}`)).data, table).toEqual([]);
});

test("Kommentare, Team-Chat und Versionen erreichen beide", async ({ person }) => {
  const { anna, ben } = await together(
    person,
    { "main.tex": paper("Gemeinsam", "Eine steile These.") },
    "Darf bearbeiten",
  );
  await cursorAfter(ben.page, "Eine steile These.");
  await ben.page.getByRole("button", { name: "Kommentieren" }).click();
  await ben.page.getByLabel("Kommentar", { exact: true }).fill("Bitte belegen.");
  await ben.page.getByRole("dialog").getByRole("button", { name: "Kommentieren" }).click();
  await expect(ben.page.getByRole("dialog").getByText("Bitte belegen.")).toBeVisible();
  await ben.page.keyboard.press("Escape");
  const comments = anna.page.getByRole("button", { name: "Kommentare", exact: true });
  await expect(comments).toContainText("1");
  await comments.click();
  const panel = anna.page.getByRole("dialog");
  await expect(panel.locator("article")).toContainText("Ben");
  await panel.getByRole("button", { name: "Erledigt", exact: true }).click();
  await anna.page.keyboard.press("Escape");
  await expect(ben.page.getByRole("button", { name: "Kommentare", exact: true })).not.toContainText(
    "1",
  );

  await ben.page.getByRole("button", { name: /^Team-Chat/ }).click();
  await ben.page.getByLabel("Nachricht an alle im Projekt").fill("Fertig für heute?");
  await ben.page.keyboard.press("Enter");
  await anna.page.getByRole("button", { name: "Team-Chat, neue Nachrichten: 1" }).click();
  await expect(anna.page.getByRole("log")).toContainText("Fertig für heute?");

  await anna.page.getByRole("button", { name: "Versionsverlauf" }).click();
  await panel.getByLabel("Name der Version").fill("Vor dem Umbau");
  await anna.page.keyboard.press("Enter");
  await expect(panel.getByRole("button", { name: /Vor dem Umbau/ })).toBeVisible();
  await anna.page.keyboard.press("Escape");
  await cursorAfter(ben.page, "Eine steile These.");
  await ben.page.keyboard.type(" Umgebaut.");
  await sameText([anna.page, ben.page], ["These. Umgebaut."]);
  await anna.page.getByRole("button", { name: "Versionsverlauf" }).click();
  await panel.getByRole("button", { name: /Vor dem Umbau/ }).click();
  await panel.getByRole("button", { name: "Diese Version wiederherstellen" }).click();
  await expect(anna.page.getByText("Version wiederhergestellt.").first()).toBeVisible();
  await expect.poll(() => textOf(ben.page)).not.toContain("Umgebaut");
});

test("verfolgte Änderungen stehen bei beiden im Text und lassen sich entscheiden", async ({
  person,
}) => {
  const { anna, ben } = await together(
    person,
    { "main.tex": paper("Gemeinsam", "Der Hund schläft. Die Katze jagt.") },
    "Darf bearbeiten",
  );
  const mode = (page: typeof anna.page) => page.getByLabel("Bearbeitungsmodus");
  await mode(ben.page).selectOption({ label: "Änderungen verfolgen" });
  await cursorAfter(ben.page, "Der ");
  await ben.page.keyboard.type("alte ", { delay: 20 });
  await cursorAfter(ben.page, "Die Katze");
  for (let i = 0; i < 5; i++) await ben.page.keyboard.press("Shift+ArrowLeft");
  await ben.page.keyboard.type("Maus", { delay: 20 });
  for (const { page } of [anna, ben]) {
    await expect(page.locator(".cm-track-ins")).toHaveText(["alte ", "Maus"]);
    await expect(page.locator(".cm-track-del")).toHaveText(["Katze"]);
  }
  // Anna goes on without tracking: what she writes is plain text, also inside Ben's passage.
  await expect(mode(anna.page)).toHaveValue("edit");
  await cursorAfter(anna.page, "jagt");
  await anna.page.keyboard.type(" gern");
  await expect(editor(ben.page)).toContainText("jagt gern");
  await expect(ben.page.locator(".cm-track-ins")).toHaveCount(2);

  // One is decided in the text, the other in the list.
  await anna.page.locator(".cm-track-ins").first().click();
  const card = anna.page.getByRole("group", { name: "Verfolgte Änderung" });
  await expect(card).toContainText("Ben");
  await card.getByRole("button", { name: "Annehmen" }).click();
  await expect(ben.page.locator(".cm-track-ins")).toHaveText(["Maus"]);
  const list = anna.page.getByRole("button", { name: "Vorgeschlagene Änderungen" });
  await expect(list).toContainText("1");
  await list.click();
  const panel = anna.page.getByRole("dialog");
  await expect(panel.locator("article")).toContainText("Ben");
  await panel.getByRole("button", { name: "Ablehnen" }).click();
  await expect(panel.getByText("Keine offenen Änderungen.")).toBeVisible();
  // From now on for everybody.
  await panel.getByLabel("Änderungen von allen im Projekt verfolgen").check();
  await anna.page.keyboard.press("Escape");
  for (const { page } of [anna, ben]) {
    await expect(page.locator(".cm-track-ins, .cm-track-del")).toHaveCount(0);
    expect(await textOf(page)).toContain("Der alte Hund schläft. Die Katze jagt gern.");
  }
  await expect(mode(anna.page)).toHaveValue("track");
  await cursorAfter(anna.page, "Hund");
  await anna.page.keyboard.press("Backspace");
  await expect(ben.page.locator(".cm-track-del")).toHaveText(["d"]);
  await anna.page.keyboard.press("ControlOrMeta+z");
  await expect(ben.page.locator(".cm-track-del")).toHaveCount(0);
  await sameText([anna.page, ben.page], ["Der alte Hund schläft."]);
  // The notes are part of the project, not of this session.
  await cursorAfter(anna.page, "Hund");
  await anna.page.keyboard.type("e");
  await expect(ben.page.locator(".cm-track-ins")).toHaveText(["e"]);
  await ben.page.reload();
  await expect(ben.page.locator(".cm-track-ins")).toHaveText(["e"]);
});

test("einer Person beim Scrollen und in eine andere Datei folgen", async ({ person }) => {
  const lines = Array.from({ length: 200 }, (_, index) => `Absatz ${index + 1}.`).join("\n\n");
  const { anna, ben } = await together(
    person,
    { "main.tex": paper("Gemeinsam", lines), "teil.tex": "Zweite Datei." },
    "Darf bearbeiten",
  );
  await anna.page.getByRole("button", { name: "Ben folgen" }).click();
  await expect(anna.page.getByText("Du folgst Ben.")).toBeVisible();
  const scroll = (page: typeof anna.page, top: number) =>
    page.locator(".cm-scroller").evaluate((box, to) => box.scrollTo(0, to), top);
  await scroll(ben.page, 3000);
  const first = (page: typeof anna.page) =>
    page.locator(".cm-scroller").evaluate((box) => box.scrollTop);
  await expect.poll(async () => Math.abs((await first(anna.page)) - (await first(ben.page)))).toBeLessThan(60);
  await openFile(ben.page, "teil.tex");
  await expect(editor(anna.page)).toContainText("Zweite Datei.");
  await openFile(ben.page, "main.tex");
  await expect(editor(anna.page)).toContainText("documentclass");
  // Moving oneself ends it.
  await anna.page.locator(".cm-scroller").hover();
  await anna.page.mouse.wheel(0, 200);
  await expect(anna.page.getByText("Du folgst Ben.")).toHaveCount(0);
});

test("eine Erwähnung im Kommentar erreicht die Person, auch wenn sie woanders ist", async ({
  person,
}) => {
  const { anna, ben, project } = await together(
    person,
    { "main.tex": paper("Gemeinsam", "Eine steile These.") },
    "Darf bearbeiten",
  );
  await ben.page.getByRole("button", { name: "Meine Projekte" }).first().click();
  await cursorAfter(anna.page, "Eine steile These.");
  await anna.page.getByRole("button", { name: "Kommentieren" }).click();
  const field = anna.page.getByLabel("Kommentar", { exact: true });
  await field.pressSequentially("Bitte belegen, @be");
  await expect(anna.page.getByRole("option", { name: "Ben" })).toBeVisible();
  await anna.page.keyboard.press("Enter");
  await expect(field).toHaveValue("Bitte belegen, @Ben ");
  await anna.page.getByRole("dialog").getByRole("button", { name: "Kommentieren" }).click();
  await expect(anna.page.getByRole("dialog").locator(".mention")).toHaveText("@Ben");
  const { data } = await api(anna.token, `/rest/v1/project_comments?project_id=eq.${project}&select=body`);
  expect(data).toEqual([{ body: `Bitte belegen, @[Ben](${ben.userId})` }]);

  await expect(ben.page.getByText("Anna hat dich erwähnt: Bitte belegen, @Ben")).toBeVisible();
  await ben.page.getByRole("button", { name: "Erwähnungen, neu: 1" }).click();
  await ben.page.getByRole("menuitem", { name: /Bitte belegen/ }).click();
  await expect(ben.page.getByLabel("Kommentare durchgehen")).toContainText("Bitte belegen, @Ben");
  await expect(ben.page.getByRole("button", { name: "Erwähnungen", exact: true })).toBeVisible();

  // Only members learn who else is in the project.
  const people = (token: string) => api(token, "/rest/v1/rpc/project_people", { p_project: project });
  expect((await people(ben.token)).data).toEqual([
    { id: anna.userId, name: "Anna", role: "owner" },
    { id: ben.userId, name: "Ben", role: "editor" },
  ]);
  expect((await people((await createAccount("Fremd")).token)).data).toEqual([]);
});

test("eine große Abbildung kommt beim anderen Konto unverändert an", async ({ person }) => {
  // Above 2 MB the image goes to the file storage instead of the project's row.
  const picture = Buffer.concat([Buffer.from("%PDF-1.4\n"), randomBytes(3 * 1024 * 1024)]);
  const { ben, project } = await together(
    person,
    {
      "main.tex": paper("Gemeinsam", "\\includegraphics{plan}"),
      "plan.pdf": picture,
      "teil.tex": "Zweite Datei.",
    },
    "Nur lesen",
  );
  await openFile(ben.page, "teil.tex");
  await expect(editor(ben.page)).toContainText("Zweite Datei.");
  const files = await unzip(await readDownload(await exportAs(ben.page, "Vollständiges Projekt")));
  expect(files["plan.pdf"]?.equals(picture)).toBe(true);
  // Somebody without access does not get the image either.
  const stranger = await createAccount("Fremd");
  const list = await api(stranger.token, "/storage/v1/object/list/project-images", {
    prefix: project,
  });
  expect(list.data).toEqual([]);
  const own = await api(ben.token, "/storage/v1/object/list/project-images", { prefix: project });
  expect(own.data).toHaveLength(1);
});

test("zwei Dateien nebeneinander: beide Hälften schreiben ins gemeinsame Dokument", async ({
  person,
}) => {
  const { anna, ben } = await together(
    person,
    {
      "main.tex": paper("Gemeinsam", "Hier steht das Kapitel."),
      "references.bib": "@book{eins, title={Eins}}\n",
    },
    "Darf bearbeiten",
  );
  await anna.page.getByRole("button", { name: "Zwei Dateien nebeneinander" }).click();
  const [left, right] = [0, 1].map((n) => anna.page.locator(".editor-half").nth(n));
  await expect(right!.locator(".cm-content")).toContainText("@book{eins");
  // One right after the other: neither half may put back an older text of the other.
  await right!.locator(".cm-line").first().click({ position: { x: 2, y: 8 } });
  await anna.page.keyboard.press("Home");
  await anna.page.keyboard.type("% Annas Quellen ");
  await cursorAfter(anna.page, "das Kapitel.");
  await cursorAfter(ben.page, "Hier");
  await Promise.all([
    anna.page.keyboard.type(" Anna links.", { delay: 20 }),
    ben.page.keyboard.type(" (Ben)", { delay: 20 }),
  ]);
  await sameText([anna.page, ben.page], ["Hier (Ben) steht das Kapitel. Anna links."]);
  await openFile(ben.page, "references.bib");
  await expect(editor(ben.page)).toContainText("% Annas Quellen @book{eins");
  await cursorAfter(ben.page, "title={Eins");
  await ben.page.keyboard.type(" und mehr");
  // The label at Ben's cursor counts as text as long as it is shown.
  await expect(right!.locator(".cm-content")).toContainText(/title=\{Eins und mehr(Ben)?\}/);
  await expect(left!.locator(".cm-content")).toContainText("Anna links.");
});
