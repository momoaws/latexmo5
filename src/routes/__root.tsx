import { t, useLanguage, usePageLanguage } from "@/lib/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { watchErrors } from "../lib/error-watch";
import { enableOfflineStart, isPreviewHost } from "../lib/offline";
import { START_SCRIPT } from "../lib/start-script";
import { watchTheme } from "../lib/theme";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { handleError } from "../services/error-report";

function NotFoundComponent() {
  usePageLanguage();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">{t("Seite nicht gefunden")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t("Diese Seite gibt es nicht oder sie wurde verschoben.")}</p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >{t("Zur Startseite")}</Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  usePageLanguage();
  const router = useRouter();
  const [report, setReport] = useState<(() => Promise<boolean>) | null>(null);
  const [sent, setSent] = useState<boolean | null>(null);
  useEffect(() => {
    // Only for Lovable's editor: the message of an error can quote the visitor's document.
    if (isPreviewHost(window.location.hostname))
      reportLovableError(error, { boundary: "tanstack_root_error_component" });
    void handleError(error, (send) => setReport(() => send));
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">{t("Diese Seite konnte nicht geladen werden")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t("Bei uns ist etwas schiefgelaufen. Versuche es erneut oder gehe zurück zur Startseite.")}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >{t("Erneut versuchen")}</button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >{t("Zur Startseite")}</a>
        </div>
        {report && sent === null && (
          <div className="mt-6 text-xs text-muted-foreground">
            <p>{t("Gesendet werden die Art des Fehlers, die Stelle im Programm, die Seite, Browser und Betriebssystem. Kein Text aus deiner Arbeit und kein Name.")}</p>
            <button className="mt-2 underline underline-offset-2" onClick={() => void report().then(setSent)}>{t("Fehlerbericht senden")}</button>
          </div>
        )}
        {sent !== null && (
          <p className="mt-6 text-xs text-muted-foreground" role="status">
            {sent ? t("Danke, der Fehlerbericht ist angekommen.") : t("Der Fehlerbericht konnte nicht gesendet werden.")}
          </p>
        )}
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "LaTeX AI Studio" },
      { name: "description", content: "Dein fokussierter wissenschaftlicher LaTeX-Arbeitsbereich." },
      { name: "author", content: "LaTeX AI Studio" },
      { property: "og:title", content: "LaTeX AI Studio" },
      { property: "og:description", content: "Dein fokussierter wissenschaftlicher LaTeX-Arbeitsbereich." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  const english = useRouterState({ select: (state) => state.location.pathname === "/en" });
  const nonce = useRouter().options.ssr?.nonce;
  return (
    <html lang={english ? "en" : "de"} suppressHydrationWarning>
      <head>
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: START_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  useEffect(enableOfflineStart, []);
  useEffect(watchErrors, []);
  useEffect(watchTheme, []);
  const router = useRouter();
  const language = useLanguage();
  const titled = useRef(language);
  useEffect(() => {
    // The page title comes from the route and has to be asked for again.
    if (titled.current !== language) void router.invalidate();
    titled.current = language;
  }, [language, router]);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
