import { startLanguage, t, useLanguage } from "@/lib/i18n";
import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";
const Workspace = lazy(() => import("@/components/studio/Workspace"));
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
  return ready ? (
    <Suspense fallback={waiting}>
      <Workspace />
    </Suspense>
  ) : (
    waiting
  );
}
