import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PROVIDERS } from "@/services/ai";
import { PDF_SERVICE } from "@/services/pdf";
import { PDF_RECIPIENT, RECIPIENTS } from "@/services/privacy";

const root = path.resolve(__dirname, "..");
const functions = path.resolve(root, "../supabase/functions");
const sources = ["services", "lib", "components/studio", "routes", "hooks"]
  .flatMap((folder) =>
    readdirSync(path.join(root, folder))
      .filter((name) => /\.tsx?$/.test(name) && name !== "privacy.ts")
      .map((name) => path.join(root, folder, name)),
  )
  .concat(
    // Functions on the database server send data on as well.
    readdirSync(functions).map((name) => path.join(functions, name, "index.ts")),
  );
/** Pages the app only links to or names; nothing is sent there unless the visitor follows the link. */
const LINKS = new Set([
  ...Object.values(PROVIDERS).map((provider) => new URL(provider.keyUrl).hostname),
  "doi.org",
  "arxiv.org",
  "pubmed.ncbi.nlm.nih.gov",
  "www.zotero.org",
  "latexmo5.lovable.app",
  "www.mendeley.com",
  "dev.mendeley.com",
  "info.arxiv.org",
  "dl.acm.org",
  // The page where a visitor creates an access token; data goes to api.github.com.
  "github.com",
  "ctan.org",
  // Where people ask OpenAI for their Prism projects.
  "privacy.openai.com",
  "help.openai.com",
  // Where the requirements behind the university templates are published.
  "www.cit.tum.de",
  "www.ifi.lmu.de",
  "www.medien.ifi.lmu.de",
  "sc.informatik.rwth-aachen.de",
  "sc-static.informatik.rwth-aachen.de",
  "sar.informatik.hu-berlin.de",
  "backend.mathinf.uni-heidelberg.de",
  "www.f05.uni-stuttgart.de",
  "www.physik.kit.edu",
  "www.bfit.uni-koeln.de",
  "wiso.uni-koeln.de",
  "tu-dresden.de",
  "www.slm.uni-hamburg.de",
  "www.math.uni-freiburg.de",
  // Names of XML formats inside Word files, never contacted.
  "schemas.openxmlformats.org",
]);

describe("privacy page", () => {
  it("names every outside address the code contacts", () => {
    const known = new Set(RECIPIENTS.flatMap((recipient) => recipient.hosts));
    const unknown = sources.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)]
        .map((match) => match[1] ?? "")
        .filter((host) => !known.has(host) && !LINKS.has(host))
        .map((host) => `${path.relative(root, file)}: ${host}`),
    );
    expect(unknown).toEqual([]);
  });

  it("promises EU typesetting only when the service is marked as proven", () => {
    expect(PDF_RECIPIENT.place.kind).toBe(PDF_SERVICE.location === "eu" ? "eu" : "unverified");
  });
});
