import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
  type AnyRoute,
  useRouterState,
} from "@tanstack/react-router";
import { Route as IndexRoute } from "@/routes/index";
import { Route as EnglishRoute } from "@/routes/en";
import { Route as StudioRoute } from "@/routes/studio";
import { Route as MoveRoute } from "@/routes/umzug";
import { Route as PrivacyRoute } from "@/routes/datenschutz";
import { Route as ImprintRoute } from "@/routes/impressum";
import { Route as PasswordRoute } from "@/routes/reset-password";
import "@/styles.css";
import "./frame.css";
import { BLOCKED_EVENT, guardFetch } from "./blocked";

declare const __REVISION__: string;
declare const __BUILT__: string;

guardFetch();

// Im Artifact kann nur ein einfacher #name in der Adresse stehen, deshalb führt er zur Seite.
const PAGES = [
  { path: "/", hash: "", label: "Startseite" },
  { path: "/en", hash: "en", label: "Startseite (Englisch)" },
  { path: "/studio", hash: "studio", label: "Arbeitsbereich" },
  { path: "/umzug", hash: "umzug", label: "Umzug" },
  { path: "/datenschutz", hash: "datenschutz", label: "Datenschutz" },
  { path: "/impressum", hash: "impressum", label: "Impressum" },
  { path: "/reset-password", hash: "passwort", label: "Neues Passwort" },
];
const pathOfHash = () =>
  PAGES.find((page) => page.hash === window.location.hash.slice(1))?.path ?? "/";

function Frame() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const [open, setOpen] = useState(false);
  const [blocked, setBlocked] = useState("");

  useEffect(() => {
    const onBlocked = (event: Event) => {
      setBlocked((event as CustomEvent<string>).detail);
      setOpen(true);
    };
    const onHash = () => void router.history.push(pathOfHash());
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener(BLOCKED_EVENT, onBlocked);
    window.addEventListener("hashchange", onHash);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(BLOCKED_EVENT, onBlocked);
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    const hash = PAGES.find((page) => page.path === path)?.hash ?? "";
    if (window.location.hash.slice(1) !== hash)
      window.history.replaceState(null, "", hash ? `#${hash}` : window.location.pathname);
  }, [path]);

  const built = new Date(__BUILT__).toLocaleString("de-DE", {
    dateStyle: "short",
    timeStyle: "short",
  });
  return (
    <div className="test-frame">
      <div className="test-bar">
        <nav aria-label="Seiten der Testversion">
          {PAGES.map((page) => (
            <button
              key={page.path}
              aria-current={path === page.path ? "page" : undefined}
              onClick={() => router.history.push(page.path)}
            >
              {page.label}
            </button>
          ))}
        </nav>
        <button
          className="test-info"
          aria-expanded={open}
          onClick={() => {
            setBlocked("");
            setOpen(!open);
          }}
        >
          Testversion
        </button>
      </div>
      {open && (
        <section className="test-note" aria-label="Über diese Testversion">
          {blocked && (
            <p role="status">
              <strong>{blocked} geht hier nicht.</strong> Das liegt an der Testumgebung, nicht am
              Studio.
            </p>
          )}
          <p>
            Hier läuft der echte Code des Studios. Ein Artifact darf aber keine fremden Dienste
            aufrufen. Diese Teile lassen sich nur in der{" "}
            <a href="https://latexmo5.lovable.app" target="_blank" rel="noreferrer">
              Live-App
            </a>{" "}
            testen:
          </p>
          <ul>
            <li>Konto, Cloud-Projekte und Zusammenarbeit</li>
            <li>KI-Antworten</li>
            <li>PDF herunterladen und Vorschau drucken</li>
            <li>Literatursuche, Quellenprüfung und Zotero</li>
          </ul>
          <p className="test-meta">
            Code-Stand {__REVISION__}, gebaut am {built}. Dein Projekt bleibt nur in diesem Browser
            gespeichert.
          </p>
          <button onClick={() => setOpen(false)}>Schließen</button>
        </section>
      )}
      <div className="test-page">
        <Outlet />
      </div>
    </div>
  );
}

// Eigener Seitenbaum, weil die Wurzel der App das ganze HTML-Dokument auf dem Server zeichnet.
const rootRoute = createRootRoute({ component: Frame });
const under = (path: string) => ({ id: path, path, getParentRoute: () => rootRoute }) as never;
const router = createRouter({
  routeTree: rootRoute.addChildren([
    IndexRoute.update(under("/")),
    EnglishRoute.update(under("/en")),
    StudioRoute.update(under("/studio")),
    MoveRoute.update(under("/umzug")),
    PrivacyRoute.update(under("/datenschutz")),
    ImprintRoute.update(under("/impressum")),
    PasswordRoute.update(under("/reset-password")),
  ] as unknown as AnyRoute[]),
  history: createMemoryHistory({ initialEntries: [pathOfHash()] }),
});

const container = document.getElementById("root");
if (container)
  createRoot(container).render(
    <StrictMode>
      <RouterProvider router={router as never} />
    </StrictMode>,
  );
