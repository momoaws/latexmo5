// Baut das Studio als reine Browser-Seite für ein Claude-Artifact (siehe README.md hier).
// Der App-Code in ../src bleibt unverändert; nur was dort nicht läuft, wird hier ersetzt.
import { execFileSync } from "node:child_process";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const here = import.meta.dirname;
const root = path.resolve(here, "..");
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

/** Der Stand des App-Codes: letzter Commit an src, mit Plus bei nicht committeten Änderungen. */
const revision = `${git("log", "-1", "--format=%h", "--", "src")}${git("status", "--porcelain", "--", "src") ? "+" : ""}`;

const page = `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>LaTeX AI Studio</title>
<meta name="claude:search" content="Testversion des LaTeX AI Studio: ein dunkler, deutschsprachiger LaTeX-Editor im Browser mit Dateiliste, Code-Editor, Live-Vorschau, Vorlagen, Layoutprüfung, ZIP-Import und ZIP-Export. Ähnlich wie Overleaf oder Prism.">
<link rel="stylesheet" href="app.css">
</head>
<body>
<div id="root"><div class="studio-loading-screen">LaTeX AI Studio<span>Arbeitsbereich wird vorbereitet …</span></div></div>
<script src="app.js"></script>
</body>
</html>
`;

const artifactPage = (): Plugin => ({
  name: "artifact-page",
  enforce: "post",
  generateBundle(_, bundle) {
    // MathFonts.tsx bettet dieselben KaTeX-Schriften schon als woff2 ein; hier wären sie doppelt.
    for (const file of Object.values(bundle))
      if (file.type === "asset" && file.fileName.endsWith(".css"))
        file.source = String(file.source).replace(/@font-face\s*\{[^}]*KaTeX_[^}]*\}/g, "");
    this.emitFile({ type: "asset", fileName: "index.html", source: page });
  },
});

export default defineConfig({
  root: here,
  base: "./",
  publicDir: false,
  envDir: here, // die .env der App wird nicht gelesen, ihr Schlüssel landet nicht in der Seite
  plugins: [artifactPage(), tailwindcss(), react()],
  define: {
    __REVISION__: JSON.stringify(revision),
    __BUILT__: JSON.stringify(new Date().toISOString()),
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify("https://nicht-verbunden.invalid"),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify("nicht-verbunden"),
  },
  resolve: {
    alias: [
      { find: "@/lib/arxiv.functions", replacement: path.join(here, "shims/arxiv.ts") },
      { find: "@/lib/pdfjs", replacement: path.join(here, "shims/pdfjs.ts") },
      { find: "@/services/project", replacement: path.join(here, "shims/project.ts") },
      { find: "@", replacement: path.join(root, "src") },
    ],
    dedupe: ["react", "react-dom"],
  },
  build: {
    outDir: path.join(here, "dist"),
    emptyOutDir: true,
    assetsInlineLimit: 10_000_000,
    modulePreload: false,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 10_000,
    rollupOptions: {
      input: path.join(here, "main.tsx"),
      output: {
        format: "iife",
        inlineDynamicImports: true,
        entryFileNames: "app.js",
        assetFileNames: "app[extname]",
      },
    },
  },
});
