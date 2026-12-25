import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contentSecurityPolicy, newNonce, protectPage } from "@/lib/security-headers";
import {
  buildReport,
  forgetSeenErrors,
  handleError,
  reportChoice,
  saveReportChoice,
} from "@/services/error-report";

const AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const where = { path: "/studio", agent: AGENT };

function thrown(name: string, message: string, stack?: string): Error {
  const error = new Error(message);
  error.name = name;
  error.stack =
    stack ??
    `${name}: ${message}\n    at Object.k [as Meine Kapitel] (https://app.example/assets/studio-C-dey1HL.js:12:3456)\n    at https://app.example/assets/index-o-f72FO6.js:1:22`;
  return error;
}

describe("content security policy", () => {
  const directives = (policy: string) =>
    new Map(policy.split("; ").map((part) => [part.split(" ")[0], part.split(" ").slice(1)]));

  it("runs no foreign or unmarked inline script", () => {
    const script = directives(contentSecurityPolicy("abc", false)).get("script-src") ?? [];
    expect(script).toContain("'nonce-abc'");
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
    expect(script.filter((source) => /^https?:|\*/.test(source))).toEqual([]);
  });

  it("lets the bot check in only when it is switched on", () => {
    expect(contentSecurityPolicy("abc", false)).not.toContain("cloudflare");
    const on = directives(contentSecurityPolicy("abc", true));
    expect(on.get("script-src")).toContain("https://challenges.cloudflare.com");
    expect(on.get("frame-src")).toEqual(["https://challenges.cloudflare.com"]);
  });

  it("uses a new nonce for every page", () => {
    expect(newNonce()).toMatch(/^[A-Za-z0-9+/]{24}$/);
    expect(newNonce()).not.toBe(newNonce());
  });

  it("protects published pages, but not data or Lovable's preview", () => {
    vi.stubEnv("PROD", true);
    const policy = (url: string, type: string) => {
      const headers = new Headers({ "content-type": type });
      protectPage(headers, url, "abc");
      return headers.get("content-security-policy");
    };
    expect(policy("https://latexmo5.lovable.app/studio", "text/html; charset=utf-8")).toContain(
      "'nonce-abc'",
    );
    expect(policy("https://latexmo5.lovable.app/_serverFn/x", "application/json")).toBeNull();
    expect(policy("https://id-preview--latexmo5.lovable.app/studio", "text/html")).toBeNull();
    vi.unstubAllEnvs();
  });
});

describe("error reports", () => {
  it("never carry text of the document, whatever the error quotes", () => {
    const secret = "Geheime These von Erika Mustermann, erika@uni.example";
    for (const [name, message] of [
      ["ParseError", `KaTeX parse error: Expected '}' at position 5: \\frac{${secret}`],
      ["SyntaxError", `Unexpected token 'G', "${secret}" is not valid JSON`],
      ["TypeError", `Cannot read properties of undefined (reading '${secret}')`],
      [secret, secret],
    ] as const) {
      const report = buildReport(thrown(name, message), {
        path: `/studio/${secret}`,
        agent: AGENT,
      });
      expect(report?.frames).toEqual(["studio-C-dey1HL.js:12:3456", "index-o-f72FO6.js:1:22"]);
      expect(JSON.stringify(report)).not.toMatch(/Geheime|Erika|erika|Kapitel|frac/);
    }
  });

  it("name the error, its place, the page and the browser", () => {
    const report = buildReport(
      thrown("TypeError", "Cannot read properties of undefined (reading 'a')"),
      where,
    );
    expect(report).toMatchObject({
      name: "TypeError",
      reason: "value missing",
      page: "/studio",
      browser: "Chrome 143, Windows",
    });
    // Firefox and Safari write their stacks differently.
    const firefox =
      "k@https://app.example/assets/studio-C-dey1HL.js:12:3456\n@https://app.example/studio:1:1";
    expect(buildReport(thrown("RangeError", "x", firefox), where)?.frames).toEqual([
      "studio-C-dey1HL.js:12:3456",
    ]);
  });

  it("leave out lost connections, cancelled requests and browser extensions", () => {
    expect(buildReport(thrown("TypeError", "Failed to fetch"), where)).toBeNull();
    expect(buildReport(thrown("AbortError", "aborted"), where)).toBeNull();
    expect(
      buildReport(thrown("TypeError", "x", "at chrome-extension://abc/content.js:1:2"), where),
    ).toBeNull();
    expect(buildReport("text", where)).toBeNull();
  });

  it("only use shapes the database accepts", () => {
    const sql = readFileSync("docs/datenbank/0010_fehlerberichte.sql", "utf8");
    const rule = (field: string) =>
      new RegExp(new RegExp(`v_${field} ~ '([^']+)'`).exec(sql)?.[1] ?? "missing");
    const agents = [
      AGENT,
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15",
      "Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0",
      "",
    ];
    for (const agent of agents)
      for (const message of [
        "x",
        "Failed to fetch dynamically imported module: https://a/b.js",
        "quota",
      ]) {
        const report = buildReport(thrown("TypeError", message), {
          path: "/reset-password",
          agent,
        });
        expect(report).not.toBeNull();
        expect(report?.name).toMatch(rule("name"));
        expect(report?.reason).toMatch(rule("reason"));
        expect(report?.page).toMatch(rule("page"));
        expect(report?.browser).toMatch(rule("browser"));
        expect(report?.frames.join("\n")).toMatch(rule("place"));
      }
  });

  describe("sending", () => {
    const answers = vi.fn();
    const bodies = () => answers.mock.calls.map(([, init]) => JSON.parse(init.body).p_report);
    beforeEach(() => {
      localStorage.clear();
      forgetSeenErrors();
      answers.mockReset().mockImplementation(async () => new Response("true"));
      vi.stubGlobal("fetch", answers);
    });
    afterEach(() => vi.unstubAllGlobals());

    it("asks first and sends only after a yes", async () => {
      const ask = vi.fn();
      await handleError(thrown("TypeError", "a"), ask);
      expect(bodies()).toEqual([null]);
      expect(ask).toHaveBeenCalledTimes(1);
      expect(await ask.mock.calls[0]?.[0]()).toBe(true);
      expect(bodies()[1]).toMatchObject({ name: "TypeError" });
      // The same error does not ask again.
      await handleError(thrown("TypeError", "a"), ask);
      expect(ask).toHaveBeenCalledTimes(1);
    });

    it("never sends the account along", async () => {
      saveReportChoice("always");
      await handleError(thrown("TypeError", "a"), vi.fn());
      expect(answers).toHaveBeenCalledTimes(1);
      const init = answers.mock.calls[0]?.[1];
      expect(Object.keys(init.headers)).not.toContain("Authorization");
      expect(init.credentials).toBe("omit");
    });

    it("respects a no, and stays silent while the database takes no reports", async () => {
      const ask = vi.fn();
      answers.mockImplementation(async () => new Response("{}", { status: 404 }));
      await handleError(thrown("TypeError", "a"), ask);
      expect(ask).not.toHaveBeenCalled();
      saveReportChoice("never");
      expect(reportChoice()).toBe("never");
      answers.mockClear();
      await handleError(thrown("RangeError", "b"), ask);
      expect(answers).not.toHaveBeenCalled();
    });
  });
});
