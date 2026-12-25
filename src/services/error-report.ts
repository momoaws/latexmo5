/**
 * Error reports to the app's own database, sent only with the visitor's consent.
 *
 * Messages of errors can quote the document ("KaTeX parse error … \frac{…"), so a report never
 * carries one. It holds nothing but values from fixed lists and places in the app's own built
 * files. The database checks the same shapes again (docs/datenbank/0010).
 */
export type ErrorReport = {
  /** Kind of error, for example "TypeError". */
  name: string;
  /** One of REASONS, or "". */
  reason: string;
  /** Where in the app's own code, innermost first: "studio-C-dey1HL.js:12:345". */
  frames: string[];
  page: string;
  /** For example "Firefox 146, Windows". */
  browser: string;
};
export type ReportChoice = "ask" | "always" | "never";

const CHOICE_KEY = "latex-studio-error-reports";
const MAX_FRAMES = 8;
const PAGES = ["/", "/en", "/studio", "/umzug", "/datenschutz", "/impressum", "/reset-password"];
const NAMES = [
  "Error",
  "TypeError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "URIError",
  "AggregateError",
  "ParseError",
  "DataError",
  "DataCloneError",
  "InvalidStateError",
  "NotFoundError",
  "NotReadableError",
  "QuotaExceededError",
  "SecurityError",
  "TransactionInactiveError",
  "UnknownError",
];
/** What a message is reduced to. The text in the report is always the fixed one on the right. */
const REASONS: [RegExp, string][] = [
  [
    /dynamically imported module|importing a module script|preload CSS/i,
    "code of the app not loaded",
  ],
  [
    /of (undefined|null)|(undefined|null) \(|is (undefined|null)\b|(undefined|null) is not/i,
    "value missing",
  ],
  [/is not a function/i, "not a function"],
  [/is not iterable/i, "not iterable"],
  [/is not defined|before initialization/i, "name unknown"],
  [/maximum call stack|too much recursion/i, "endless recursion"],
  [/maximum update depth|Minified React error #185\b/i, "endless redrawing"],
  [/Minified React error #(418|419|42[1-5])\b|hydrat/i, "page differs from server"],
  [/Minified React error #/i, "React error"],
  [/quota/i, "storage full"],
  [/out of memory|allocation failed/i, "out of memory"],
  [/invalid (array|string) length/i, "too long"],
  [/Content Security Policy|unsafe-eval/i, "blocked by security policy"],
];

/** No faults of the app: cancelled requests, a lost connection, a harmless browser notice. */
const HARMLESS =
  /ResizeObserver loop|failed to fetch$|^load failed$|networkerror|network request failed|^Script error/i;

const browserOf = (agent: string): string => {
  const version = (pattern: RegExp) => pattern.exec(agent)?.[1];
  const [name, number] = version(/\bEdg\w*\/(\d+)/)
    ? ["Edge", version(/\bEdg\w*\/(\d+)/)]
    : version(/\bFirefox\/(\d+)/)
      ? ["Firefox", version(/\bFirefox\/(\d+)/)]
      : version(/\bChrome\/(\d+)/)
        ? ["Chrome", version(/\bChrome\/(\d+)/)]
        : /\bSafari\//.test(agent)
          ? ["Safari", version(/\bVersion\/(\d+)/)]
          : ["other", undefined];
  const system = /Android/.test(agent)
    ? "Android"
    : /iPhone|iPad/.test(agent)
      ? "iOS"
      : /Windows/.test(agent)
        ? "Windows"
        : /Mac OS X/.test(agent)
          ? "macOS"
          : /Linux|CrOS/.test(agent)
            ? "Linux"
            : "other";
  return `${name}${number ? ` ${number.slice(0, 3)}` : ""}, ${system}`;
};

/** The report for an error, or null when it is not one of this app. */
export function buildReport(
  error: unknown,
  where: { path: string; agent: string } = {
    path: window.location.pathname,
    agent: navigator.userAgent,
  },
): ErrorReport | null {
  if (typeof error !== "object" || error === null) return null;
  const { name, message, stack } = error as Record<string, unknown>;
  const text = typeof message === "string" ? message : "";
  if (name === "AbortError" || HARMLESS.test(text)) return null;
  const reason = REASONS.find(([pattern]) => pattern.test(text))?.[1] ?? "";
  // Only the file name and the position: names of functions can come from the document's data.
  const frames = [
    ...(typeof stack === "string" ? stack : "").matchAll(
      /\/assets\/([\w.~-]{1,80}\.m?js)(?:\?[^\s:)]*)?:(\d{1,7}):(\d{1,7})/g,
    ),
  ]
    .slice(0, MAX_FRAMES)
    .map((match) => `${match[1]}:${match[2]}:${match[3]}`);
  // Without a place in our own files it comes from a browser extension or cannot be found anyway.
  if (!frames.length && reason !== "code of the app not loaded") return null;
  return {
    name: NAMES.find((known) => known === name) ?? "Error",
    reason,
    frames,
    page: PAGES.find((page) => page === where.path) ?? "other",
    browser: browserOf(where.agent),
  };
}

export function reportChoice(): ReportChoice {
  try {
    const value = localStorage.getItem(CHOICE_KEY);
    return value === "always" || value === "never" ? value : "ask";
  } catch {
    return "ask";
  }
}
export function saveReportChoice(choice: ReportChoice): void {
  try {
    if (choice === "ask") localStorage.removeItem(CHOICE_KEY);
    else localStorage.setItem(CHOICE_KEY, choice);
  } catch {
    /* Without storage the question simply comes again. */
  }
}

/**
 * Calls the database without the session, so the report arrives without the person's account. With
 * null it only asks whether reports are accepted; that is false until 0010 has been applied.
 */
export async function sendReport(report: ErrorReport | null): Promise<boolean> {
  try {
    const response = await fetch(
      `${import.meta.env["VITE_SUPABASE_URL"]}/rest/v1/rpc/report_error`,
      {
        method: "POST",
        headers: {
          apikey: String(import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"]),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_report: report }),
        credentials: "omit",
        referrerPolicy: "no-referrer",
        keepalive: true,
      },
    );
    return response.ok && (await response.json()) === true;
  } catch {
    return false;
  }
}

const seen = new Set<string>();

/**
 * Handles one error: sends it, asks through `ask`, or does nothing, as the visitor chose. The same
 * error counts once per visit, and at most five different ones do.
 */
export async function handleError(
  error: unknown,
  ask: (send: () => Promise<boolean>) => void,
): Promise<void> {
  const choice = reportChoice();
  if (choice === "never") return;
  const report = buildReport(error);
  if (!report) return;
  const key = JSON.stringify(report);
  if (seen.has(key) || seen.size >= 5) return;
  seen.add(key);
  if (choice === "always") await sendReport(report);
  // Never offer what cannot be sent.
  else if (await sendReport(null)) ask(() => sendReport(report));
}

/** For tests: a new visit. */
export const forgetSeenErrors = () => seen.clear();
