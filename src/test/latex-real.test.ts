import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { dataUrlBase64, isImageDataUrl } from "../services/assets";
import { findMainFile, findProjects } from "../services/migrate";
import { buildSubmission } from "../services/submission";
import { TEMPLATES } from "../services/templates";
import { overleafExport, prismExport, zipFile } from "./sample-exports";

/**
 * Typesets templates, imports and packages with a real LaTeX. Runs only where TeX Live with
 * latexmk and the publisher classes is installed; everywhere else these tests are skipped.
 */
const installed = (() => {
  try {
    const found = [
      "acmart.cls",
      "IEEEtran.cls",
      "llncs.cls",
      "elsarticle.cls",
      "binhex.tex",
      "lmodern.sty",
    ].map((file) => execFileSync("kpsewhich", [file], { encoding: "utf8" }).trim());
    execFileSync("latexmk", ["-version"], { stdio: "ignore" });
    execFileSync("which", ["repstopdf", "gs"], { stdio: "ignore" }); // EPS figures
    return found.every(Boolean);
  } catch {
    return false;
  }
})();

/** Runs LaTeX on a project and returns what its log complains about. */
async function typeset(files: Record<string, string>): Promise<string[]> {
  const folder = mkdtempSync(path.join(tmpdir(), "latex-"));
  try {
    for (const [name, content] of Object.entries(files)) {
      const target = path.join(folder, name);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(
        target,
        isImageDataUrl(content) ? Buffer.from(dataUrlBase64(content), "base64") : content,
      );
    }
    const main = findMainFile(files);
    const code = await new Promise<number | null>((resolve) =>
      spawn("latexmk", ["-pdf", "-interaction=nonstopmode", "-halt-on-error", main], {
        cwd: folder,
        stdio: "ignore",
      }).on("close", resolve),
    );
    const log = readFileSync(path.join(folder, main.replace(/\.tex$/, ".log")), "latin1");
    const problems = log
      .split("\n")
      .filter((line) =>
        /^!|(Citation|Reference) .* undefined|There were undefined|File .* not found/.test(line),
      );
    return code === 0 ? problems : [`latexmk: ${code}`, ...problems];
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

describe.skipIf(!installed)("Mit echtem LaTeX", () => {
  it.concurrent.each(TEMPLATES.map((template) => [template.id, template.files] as const))(
    "typesets the template %s",
    async (_, files) => {
      expect(await typeset(files)).toEqual([]);
    },
    120_000,
  );

  it.concurrent(
    "typesets imported Overleaf and Prism projects, and their packages",
    async () => {
      const [overleaf] = await findProjects([await zipFile(overleafExport)]);
      const prism = await findProjects([await zipFile(prismExport)]);
      for (const found of [overleaf, ...prism]) {
        const files = (await found?.load())?.files ?? {};
        expect(await typeset(files)).toEqual([]);
        expect(await typeset(buildSubmission(files, "abgabe").files)).toEqual([]);
      }
    },
    120_000,
  );
});
