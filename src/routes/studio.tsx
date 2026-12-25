import { startLanguage, t, useLanguage } from "@/lib/i18n";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { prepareWorkspace } from "@/services/workspace-storage";
import { lazy, Suspense, useEffect, useState } from "react";
const Workspace = lazy(async () => {
  const [page] = await Promise.all([import("@/components/studio/Workspace"), openLarge()]);
  return page;
});
/** A very large project has to be read before the workspace is drawn. */
async function openLarge(): Promise<void> {
  if (!(await prepareWorkspace()))
    toast.error(t("Das zuletzt geöffnete Projekt konnte nicht aus dem Browserspeicher gelesen werden."));
}
const PdfWindow = lazy(() => import("@/components/studio/PdfWindow"));
export const Route = createFileRoute("/studio")({
  head: () => ({
    meta: [
      { title: t("Arbeitsbereich | LaTeX AI Studio") },
      {
        name: "description",
        content:
          "Ein fokussierter LaTeX-Arbeitsbereich mit KI-Gutachten, Literaturprüfung und einer klaren akademischen Vorschau.",
      },
      { property: "og:title", content: "LaTeX AI Studio — Gemeinsam weiterdenken" },
      {
        property: "og:description",
        content:
          "Schreibe, prüfe und verfeinere dein Paper in einem wissenschaftlichen Arbeitsbereich.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Studio,
});
function Studio() {
  // Drawn in the browser only: the project and the language are stored there.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    startLanguage(true);
    setReady(true);
  }, []);
  const language = useLanguage();
  // The server names the tab in German.
  useEffect(() => {
    if (ready) document.title = t("Arbeitsbereich | LaTeX AI Studio");
  }, [ready, language]);
  const waiting = (
    <div className="studio-loading-screen">
      LaTeX AI Studio<span>{t("Arbeitsbereich wird vorbereitet …")}</span>
    </div>
  );
  // The studio opens a second tab for the PDF alone (pdf-window.ts).
  const [pdf] = useState(() => {
    if (typeof window === "undefined") return null;
    const query = new URLSearchParams(window.location.search);
    return query.get("ansicht") === "pdf" ? query.get("pdf") : null;
  });
  return ready ? (
    <Suspense fallback={waiting}>
      {pdf ? <PdfWindow id={pdf} /> : <Workspace />}
    </Suspense>
  ) : (
    waiting
  );
}
