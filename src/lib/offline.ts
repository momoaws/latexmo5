/** Lovable's editor shows the app on these hosts; a stored copy there would hide new changes. */
export const isPreviewHost = (host: string) =>
  /(^|\.)lovableproject\.com$/.test(host) || /(^|-)preview--/.test(host);

/** Stores the app in this browser (public/sw.js), so the studio also opens without a connection. */
export function enableOfflineStart(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  if (window.top !== window || isPreviewHost(window.location.hostname)) return;
  const start = () =>
    void navigator.serviceWorker
      .register("/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => registration.active?.postMessage("refresh"))
      .catch(() => undefined); // The app works as before, only not without a connection.
  // Not before the page itself has loaded: storing the copy must not slow down the first start.
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}
