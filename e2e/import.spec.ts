import { randomBytes } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import type { Page } from "@playwright/test";
import {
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
  zip,
} from "./support";

/** A valid picture that cannot be compressed: about width × height × 3 bytes. */
function png(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const frame = Buffer.alloc(8);
    frame.writeUInt32BE(data.length, 0);
    frame.writeUInt32BE(crc32(body), 4);
    return Buffer.concat([frame.subarray(0, 4), body, frame.subarray(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Array.from({ length: height }, () =>
    Buffer.concat([Buffer.from([0]), randomBytes(width * 3)]),
  );
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows), { level: 0 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const CHAPTERS = 40;
const SOURCES = 1200;
const PICTURES = 60;

/** A dissertation as people bring it along: chapters in folders, many figures, a long .bib file. */
function thesis(): Record<string, string | Buffer> {
  const number = (n: number) => String(n).padStart(2, "0");
  const files: Record<string, string | Buffer> = {
    "arbeit.tex": `\\documentclass{book}
\\usepackage{graphicx,setup/kommandos}
\\title{Große Dissertation}
\\begin{document}
\\maketitle
${Array.from({ length: CHAPTERS }, (_, c) => `\\input{kapitel/${number(c + 1)}/text}`).join("\n")}
\\bibliographystyle{plain}
\\bibliography{literatur/quellen}
\\end{document}
`,
    "setup/kommandos.sty": "\\ProvidesPackage{setup/kommandos}\n\\newcommand{\\Mittel}{\\bar{x}}\n",
    "literatur/quellen.bib": Array.from(
      { length: SOURCES },
      (_, n) =>
        `@article{quelle${n},\n  author = {Müller, Jörg and Nachname${n}, Vorname},\n  title = {Titel der Arbeit Nummer ${n}},\n  journal = {Zeitschrift},\n  year = {${1950 + (n % 70)}}\n}\n`,
    ).join("\n"),
    // Above 2 MB, which the cloud keeps outside the project's row.
    "bilder/karte.png": png(1000, 800),
  };
  for (let c = 1; c <= CHAPTERS; c++)
    files[`kapitel/${number(c)}/text.tex`] =
      `\\chapter{Kapitel Nummer ${c}}\\label{kap:${c}}\n` +
      Array.from(
        { length: 30 },
        (_, p) =>
          `Absatz ${c}.${p + 1} mit $\\Mittel_{${p}}$ und \\cite{quelle${(c * 30 + p) % SOURCES}}. ${"Größe, Maß und Übung stehen hier für gewöhnlichen Text. ".repeat(9)}`,
      ).join("\n\n") +
      `\n\n\\input{kapitel/${number(c)}/anhang}\n`;
  for (let c = 1; c <= CHAPTERS; c++)
    files[`kapitel/${number(c)}/anhang.tex`] = `\\section{Nachtrag ${c}}\nEnde von Kapitel ${c}.\n`;
  for (let n = 1; n <= PICTURES; n++) files[`bilder/messung/${n}.png`] = png(120, 90);
  return files;
}

/** The full backup holds every file exactly as it was imported. */
async function sameFiles(page: Page, files: Record<string, string | Buffer>) {
  const saved = await unzip(await readDownload(await exportAs(page, "Vollständiges Projekt")));
  delete saved["README.md"];
  delete saved["review_notes.md"];
  expect(Object.keys(saved).sort()).toEqual(Object.keys(files).sort());
  const changed = Object.entries(files).filter(
    ([name, content]) => !saved[name]?.equals(Buffer.from(content)),
  );
  expect(changed.map(([name]) => name)).toEqual([]);
}

test("eine Dissertation mit 40 Kapiteln und 61 Bildern kommt vollständig an und bleibt es", async ({
  guest,
}) => {
  const files = thesis();
  const page = await guest();
  const start = Date.now();
  // Overleaf wraps the project in a folder of its own.
  await importZip(
    page,
    await zip(Object.fromEntries(Object.entries(files).map(([n, c]) => [`Arbeit/${n}`, c]))),
  );
  await expect(page.getByLabel("Projektname", { exact: true })).toHaveValue("Große Dissertation");
  const preview = page.getByLabel("Dokumentvorschau");
  await expect(preview).toContainText("Ende von Kapitel 40.", { timeout: 60_000 });
  console.log(`Import bis zur Vorschau: ${((Date.now() - start) / 1000).toFixed(1)} s`);
  expect(await textOf(page)).toBe(files["arbeit.tex"]);
  await sameFiles(page, files);

  await openFile(page, "kapitel/40/anhang.tex");
  await cursorAfter(page, "Ende von Kapitel 40.");
  await page.keyboard.type(" Nachgetragen.");
  await expect(preview).toContainText("Ende von Kapitel 40. Nachgetragen.");
  await page.reload();
  await expect(preview).toContainText("Ende von Kapitel 40. Nachgetragen.", { timeout: 60_000 });
  await sameFiles(page, {
    ...files,
    "kapitel/40/anhang.tex": "\\section{Nachtrag 40}\nEnde von Kapitel 40. Nachgetragen.\n",
  });
});

test("dieselbe Dissertation kommt über die Cloud beim anderen Konto vollständig an", async ({
  person,
}) => {
  const files = thesis();
  const [anna, ben] = await Promise.all([person("Anna"), person("Ben")]);
  await importZip(anna.page, await zip(files));
  await toCloud(anna.page);
  await invite(anna.page, ben.email, "Darf bearbeiten");
  await openShared(ben.page, "Große Dissertation");
  await expect(editor(ben.page)).toContainText("Große Dissertation");
  await sameFiles(ben.page, files);
});

test("39 MB Bilder kommen an, überstehen das Neuladen und erreichen das andere Konto", async ({
  person,
}) => {
  // Each picture is small enough for the project's row; together they are far too much for it.
  const files: Record<string, string | Buffer> = {
    "main.tex":
      "\\documentclass{article}\n\\title{Viele Bilder}\n\\begin{document}\nHallo\n\\end{document}\n",
  };
  for (let n = 1; n <= 100; n++) files[`bilder/${n}.png`] = png(400, 325);
  const [anna, ben] = await Promise.all([person("Anna"), person("Ben")]);
  await importZip(anna.page, await zip(files));
  await expect(anna.page.getByLabel("Projektname", { exact: true })).toHaveValue("Viele Bilder");
  const start = Date.now();
  await toCloud(anna.page);
  console.log(`39 MB in die Cloud: ${((Date.now() - start) / 1000).toFixed(1)} s`);
  await anna.page.reload();
  await expect(editor(anna.page)).toContainText("Hallo");
  await sameFiles(anna.page, files);
  await invite(anna.page, ben.email, "Darf bearbeiten");
  await openShared(ben.page, "Viele Bilder");
  await expect(editor(ben.page)).toContainText("Hallo");
  await sameFiles(ben.page, files);
});

test("die Umzugsseite übergibt ein großes Projekt an das Studio", async ({ guest }) => {
  const files = thesis();
  const page = await guest();
  await page.goto("/umzug");
  await page.getByLabel("Export aus Prism oder Overleaf").setInputFiles({
    name: "arbeit.zip",
    mimeType: "application/zip",
    buffer: await zip(files),
  });
  await expect(page.getByLabel("Projektname", { exact: true })).toHaveValue("Große Dissertation", {
    timeout: 60_000,
  });
  await sameFiles(page, files);
});

test("ein zu großer Export wird erklärt und lässt das offene Projekt in Ruhe", async ({
  guest,
}) => {
  const page = await guest();
  const files = {
    "main.tex":
      "\\documentclass{article}\n\\title{Bleibt hier}\n\\begin{document}\nHallo\n\\end{document}\n",
  };
  await importZip(page, await zip(files));
  await importZip(
    page,
    await zip({ ...files, "daten.csv": "1;2;3;4\n".repeat(1_400_000) }),
    "Die Textdateien des Projekts sind zusammen zu groß (max. 10 MB).",
  );
  await importZip(page, Buffer.from("kein ZIP"), "Die ZIP-Datei konnte nicht gelesen werden.");
  await expect(page.getByLabel("Projektname", { exact: true })).toHaveValue("Bleibt hier");
  await sameFiles(page, files);
});

/** 6.8 million characters: more than the browser's small storage takes, below the import limit. */
const measurements = {
  "main.tex":
    "\\documentclass{article}\n\\title{Messdaten}\n\\begin{document}\nHallo\n\\end{document}\n",
  "daten.csv": "1;2;3;4\n".repeat(850_000),
};

test("ein Projekt mit 7 MB Messdaten übersteht ohne Konto das Neuladen", async ({ guest }) => {
  const page = await guest();
  await importZip(page, await zip(measurements));
  await cursorAfter(page, "Hallo");
  await page.keyboard.type(" Welt");
  await expect(page.getByLabel("Dokumentvorschau")).toContainText("Hallo Welt");
  await expect(page.getByText("Lokal gespeichert")).toBeVisible();
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.getByLabel("Projektname", { exact: true })).toHaveValue("Messdaten");
  await sameFiles(page, {
    ...measurements,
    "main.tex": measurements["main.tex"].replace("Hallo", "Hallo Welt"),
  });
});

test("speichert der Browser gar nichts, steht nicht „Lokal gespeichert“ da", async ({ guest }) => {
  const page = await guest();
  await page.evaluate(() => {
    IDBFactory.prototype.open = () => {
      throw new Error("no database");
    };
  });
  await importZip(
    page,
    await zip(measurements),
    "Der Browser konnte das Projekt nicht lokal speichern. Bitte als ZIP exportieren.",
  );
  await expect(page.getByText("Nicht gespeichert · bitte als ZIP exportieren")).toBeVisible();
  await expect(page.getByText("Lokal gespeichert")).toBeHidden();
  await sameFiles(page, measurements);
});
