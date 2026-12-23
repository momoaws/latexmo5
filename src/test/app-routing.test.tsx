import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { START_SCRIPT } from "@/lib/start-script";
import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it.each(["/", "/studio", "/umzug", "/datenschutz"])("matches a page for %s", (path) => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes(path);

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });
});

describe("start script", () => {
  const run = (url: string, saved: string | null = null) => {
    const { pathname, search, hash } = new URL(url, "https://app.test");
    let target = "";
    const html = { dataset: {} as Record<string, string> };
    new Function("document", "localStorage", "window", "location", START_SCRIPT)(
      { documentElement: html },
      { getItem: () => saved },
      {},
      { pathname, search, hash, replace: (to: string) => (target = to) },
    );
    return { target, theme: html.dataset["theme"] };
  };

  it("sends old sign-in and invitation links from / to the studio", () => {
    expect(run("/?einladung=1").target).toBe("/studio?einladung=1");
    expect(run("/#access_token=a&type=signup").target).toBe("/studio#access_token=a&type=signup");
    expect(run("/?code=abc").target).toBe("/studio?code=abc");
    expect(run("/?utm_source=x").target).toBe("");
    expect(run("/reset-password#access_token=a").target).toBe("");
  });

  it("applies the saved design before the page is drawn", () => {
    expect(run("/", "light").theme).toBe("light");
    expect(run("/", "quatsch").theme).toBe("dark");
  });
});
