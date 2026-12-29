import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { readExport } from "../services/migrate";
import { exportProject, importProject } from "../services/project";

const MB = 1024 * 1024;
const TEX = "\\documentclass{article}\\begin{document}x\\end{document}";

async function zipOf(files: Record<string, string | Uint8Array>): Promise<File> {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files)) zip.file(name, content);
  return new File([await zip.generateAsync({ type: "arraybuffer" })], "projekt.zip");
}
const pictures = (count: number, size: number) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, n) => [`${n}.png`, new Uint8Array(size).fill(n)]),
  );

describe("how large an imported project may be", () => {
  it("takes 39 MB of pictures, counted as files and not as base64, and exports them again", async () => {
    const project = await readExport([await zipOf({ "main.tex": TEX, ...pictures(13, 3 * MB) })]);
    expect(Object.keys(project.files)).toHaveLength(14);
    const again = await importProject(new File([await exportProject(project.files, [])], "p.zip"));
    expect(Object.keys(again)).toHaveLength(14);
  }, 60_000);

  it("refuses more than 40 MB", async () => {
    const archive = await zipOf({ "main.tex": TEX, ...pictures(14, 3 * MB) });
    await expect(readExport([archive])).rejects.toThrow("Das Projekt ist zu groß (max. 40 MB).");
  }, 60_000);

  it("refuses more than 10 MB of text", async () => {
    const archive = await zipOf({ "main.tex": TEX, "daten.csv": "1;2;3;4\n".repeat(1_400_000) });
    await expect(readExport([archive])).rejects.toThrow("Textdateien");
  }, 60_000);
});
