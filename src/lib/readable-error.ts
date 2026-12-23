import { t } from "@/lib/i18n";
export const NO_CONNECTION =
  "Keine Verbindung. Bitte Internetverbindung prüfen und erneut versuchen.";

/**
 * The message to show for a failed action. Browsers report a failed request in English and each in
 * its own words ("Failed to fetch", "Load failed", "NetworkError …"), so those become one German
 * sentence; messages written by the app pass through.
 */
export function readableError(error: unknown, fallback: string): string {
  if (!(error instanceof Error) || !error.message) return fallback;
  if (
    /failed to fetch|load failed|networkerror|network request failed|fetch failed/i.test(
      error.message,
    )
  )
    return t(NO_CONNECTION);
  return error instanceof TypeError || error instanceof SyntaxError ? fallback : t(error.message);
}
