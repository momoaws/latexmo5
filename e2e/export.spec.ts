import type { Page } from "@playwright/test";
import { EPS, PDF, PNG, overleafExport } from "../src/test/sample-exports";
import {
  expect,
  exportAs,
  importZip,
  readDownload,
  test,
  textOf,
  unzip,
  zip,
  type Outside,
} from "./support";

const LATEX_SERVICE = "https://latex.ytotech.com/builds/sync";
const picture = Buffer.from(PNG, "base64");

/** The nested sample from the unit tests, with a chapter that has something of everything. */
const project: Record<string, string | Buffer> = {
  ...overleafExport,
  "figures/photos/plot.png": picture,
  "figures/photos/unused.png": picture,
  "chapters/04-end.tex": String.raw`\chapter{Schluss}\label{chap:ende}
Größe und \textbf{fetter} Text mit $x^2$ und Fußnote\footnote{Am Rand.}.
\begin{equation}\frac{a}{b} = \sqrt{c}\end{equation}
\begin{table}\caption{Werte}\begin{tabular}{lr}Alpha & 1 \\ Beta & 2 \\\end{tabular}\end{table}
\begin{itemize}\item Erster Punkt\item Zweiter Punkt\end{itemize}
Letztes Kapitel.
`,
};
delete project["output.pdf"];
delete project["main.log"];

const open = async (page: Page) => {
  await importZip(page, await zip(project));
  await expect(page.getByLabel("Dokumentvorschau")).toContainText("Letztes Kapitel.");
};
const text = (file: Buffer | undefined) => file?.toString("utf8") ?? "";

test("PDF: fragt vorher, schickt das ganze Projekt und liefert die fertige Datei", async ({
  guest,
}) => {
  const requests: string[] = [];
  // Stands in for the outside LaTeX service: tests must neither depend on it nor burden it.
  const service: Outside = (url, body) => {
    if (url !== LATEX_SERVICE) return null;
    requests.push(body ?? "");
    return { type: "application/pdf", body: Buffer.from(PDF, "latin1") };
  };
  const page = await guest(service);
  await open(page);
  await page.getByRole("button", { name: "Exportieren" }).first().click();
  await page.getByRole("radio", { name: /^PDF/ }).click();
  await page.getByRole("button", { name: "PDF herunterladen" }).last().click();
  const agree = page.getByRole("button", { name: "Einverstanden, PDF erstellen" });
  await expect(agree).toBeVisible();
  expect(requests, "nothing leaves the browser before the person agrees").toEqual([]);
  const [download] = await Promise.all([page.waitForEvent("download"), agree.click()]);
  expect(download.suggestedFilename()).toBe("Verschachtelte Arbeit.pdf");
  expect((await readDownload(download)).toString("latin1")).toBe(PDF);

  expect(requests).toHaveLength(1);
  const sent = JSON.parse(requests[0]!) as {
    compiler: string;
    resources: Array<{ main?: true; path?: string; content?: string; file?: string }>;
  };
  expect(sent.compiler).toBe("pdflatex");
  expect(sent.resources.find((item) => item.main)?.content).toContain(project["main.tex"]);
  const others = Object.keys(project).filter((name) => name !== "main.tex");
  expect(sent.resources.flatMap((item) => item.path ?? []).sort()).toEqual(others.sort());
  expect(sent.resources.find((item) => item.path === "figures/photos/plot.png")?.file).toBe(PNG);
  await expect(page.locator(".preview-pane canvas").first()).toBeVisible();
});

test("Abgabe-ZIP und arXiv-Paket: nur was gebraucht wird, ohne Bemerkungen", async ({ guest }) => {
  const page = await guest();
  await open(page);
  const used = Object.keys(project).filter((name) => name !== "figures/photos/unused.png");
  for (const [format, name, extra] of [
    ["Abgabe-ZIP", "Verschachtelte-Arbeit-abgabe.zip", []],
    ["arXiv-Paket", "Verschachtelte-Arbeit-arxiv.zip", ["00README.json"]],
  ] as const) {
    const download = await exportAs(page, format);
    expect(download.suggestedFilename()).toBe(name);
    const files = await unzip(await readDownload(download));
    expect(Object.keys(files).sort()).toEqual([...used, ...extra].sort());
    expect(files["figures/photos/plot.png"]?.equals(picture)).toBe(true);
    expect(text(files["figures/old/scan.eps"])).toBe(EPS);
    const sources = Object.entries(files)
      .filter(([file]) => file.endsWith(".tex"))
      .map(([, content]) => text(content))
      .join("\n");
    expect(sources).toContain("Größe und \\textbf{fetter} Text");
    for (const secret of ["geheime Bemerkung", "nicht im Druck", "Alte Notiz"])
      expect(sources).not.toContain(secret);
  }
});

test("Word: eine in sich stimmige Datei mit Text, Formel, Tabelle, Fußnote und Bild", async ({
  guest,
}) => {
  const page = await guest();
  await open(page);
  const download = await exportAs(page, "Word");
  expect(download.suggestedFilename()).toBe("Verschachtelte-Arbeit.docx");
  const files = await unzip(await readDownload(download));
  // Word refuses a file whose parts are missing or not announced.
  const types = text(files["[Content_Types].xml"]);
  for (const name of Object.keys(files)) {
    const extension = name.split(".").pop() ?? "";
    if (name !== "[Content_Types].xml")
      expect(
        types.includes(`PartName="/${name}"`) || types.includes(`Extension="${extension}"`),
        `${name} is announced`,
      ).toBe(true);
  }
  const links = [...text(files["word/_rels/document.xml.rels"]).matchAll(/<Relationship [^>]*>/g)]
    .map(([link]) => link)
    .filter((link) => !link.includes('TargetMode="External"'));
  for (const link of links)
    expect(files[`word/${/Target="([^"]+)"/.exec(link)?.[1]}`], link).toBeDefined();
  const pictures = Object.keys(files).filter((name) => name.startsWith("word/media/"));
  expect(pictures.some((name) => files[name]?.equals(picture))).toBe(true);
  const document = text(files["word/document.xml"]);
  for (const part of ["Tiefste Ebene", "Größe und ", "Alpha", "Zweiter Punkt", "Letztes Kapitel."])
    expect(document).toContain(part);
  for (const element of ["<w:tbl>", "<m:f>", "<m:rad>", "<w:footnoteReference ", "<w:drawing>"])
    expect(document).toContain(element);
  expect(text(files["word/footnotes.xml"])).toContain("Am Rand.");
});

test("Markdown: Text mit Abbildungen als ZIP", async ({ guest }) => {
  const page = await guest();
  await open(page);
  const download = await exportAs(page, "Markdown");
  expect(download.suggestedFilename()).toBe("Verschachtelte-Arbeit-markdown.zip");
  const files = await unzip(await readDownload(download));
  expect(files["figures/photos/plot.png"]?.equals(picture)).toBe(true);
  const markdown = text(files["dokument.md"]);
  for (const part of [
    "# Verschachtelte Arbeit",
    "Tiefste Ebene",
    "**fetter**",
    "$x^2$",
    "| Alpha | 1 |",
    "- Zweiter Punkt",
    "(<figures/photos/plot.png>)",
    "Am Rand.",
    "Knuth",
  ])
    expect(markdown).toContain(part);
});

test("Vollständiges Projekt: lässt sich wieder einlesen und ist dann dasselbe", async ({
  guest,
}) => {
  const page = await guest();
  await open(page);
  const backup = await readDownload(await exportAs(page, "Vollständiges Projekt"));
  const other = await guest();
  await importZip(other, backup);
  expect(await textOf(other)).toBe(project["main.tex"]);
  const again = await unzip(await readDownload(await exportAs(other, "Vollständiges Projekt")));
  for (const [name, content] of Object.entries(project))
    expect(again[name]?.equals(Buffer.from(content)), name).toBe(true);
  expect(Object.keys(again).sort()).toEqual(
    [...Object.keys(project), "README.md", "review_notes.md"].sort(),
  );
});
