// Keeps the studio usable without a connection: the app's own pages and code are stored in this
// browser. Only files of the app itself are kept. Requests to other services, server functions,
// sign-in links and project data never go through this cache.
const CACHE = "latex-studio-app";
const PAGES = ["/", "/en", "/studio", "/umzug", "/datenschutz", "/impressum"];
const PAGE_WAIT = 6000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const isAsset = (path) => path.startsWith("/assets/") || /^\/favicon\.(svg|ico)$/.test(path);

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    if (PAGES.includes(url.pathname)) event.respondWith(page(request, url.pathname));
  } else if (isAsset(url.pathname)) event.respondWith(asset(request, url.pathname));
});

/** The current page from the network; the stored one when that fails or takes too long. */
async function page(request, path) {
  const cache = await caches.open(CACHE);
  const stored = await cache.match(path);
  const live = fetch(request);
  if (!stored) return live;
  live.catch(() => undefined);
  let timer;
  const wait = new Promise((resolve) => (timer = setTimeout(resolve, PAGE_WAIT)));
  try {
    const response = await Promise.race([live, wait]);
    return response && response.status < 500 ? response : stored;
  } catch {
    return stored;
  } finally {
    clearTimeout(timer);
  }
}

/** Dictionaries and the English grammar are large: they are stored once someone uses them, not for every visitor. */
const onDemand = (path) => /^\/assets\/(dictionary-|hunspell-|harper_|mathlive)/.test(path);

/** Built files carry a hash in their name, so a stored one never goes stale. */
async function asset(request, path) {
  const cache = await caches.open(CACHE);
  const stored = await cache.match(path);
  if (stored) return stored;
  const response = await fetch(request);
  if (onDemand(path) && response.ok) await cache.put(path, response.clone()).catch(() => undefined);
  return response;
}

// After each start the page asks for a refresh of the stored copy ------------------------------

let refreshing = null;
self.addEventListener("message", (event) => {
  if (event.data !== "refresh") return;
  refreshing ??= refresh()
    .catch(() => undefined) // offline or mid-deployment: the previous copy stays as it is
    .finally(() => (refreshing = null));
  event.waitUntil(refreshing);
});

async function load(path) {
  const response = await fetch(path, { cache: "no-cache", credentials: "same-origin" });
  if (!response.ok || response.redirected) throw new Error(`${path}: ${response.status}`);
  return response;
}

/** Paths of built files that a page, script or stylesheet mentions. */
const mentioned = (text) =>
  [...text.matchAll(/(?:assets\/|\.\/)([\w.~-]+\.(?:js|css|woff2|wasm))(?![\w.])/g)].map(
    (match) => `/assets/${match[1]}`,
  );

/**
 * Stores the pages together with every file they need. The pages are replaced last and only when
 * everything arrived, so the stored copy is always one complete version of the app.
 */
async function refresh() {
  const cache = await caches.open(CACHE);
  const pages = await Promise.all(PAGES.map(async (path) => [path, await load(path)]));
  const wanted = new Set(["/favicon.svg"]);
  const queue = ["/favicon.svg"];
  const add = (text) => {
    for (const path of mentioned(text))
      if (!wanted.has(path)) {
        wanted.add(path);
        queue.push(path);
      }
  };
  for (const [, response] of pages) add(await response.clone().text());
  while (queue.length)
    await Promise.all(
      queue.splice(0, 6).map(async (path) => {
        let response = await cache.match(path);
        if (!response && onDemand(path)) return;
        if (!response) {
          response = await fetch(path);
          // A name that only looks like a file of the app (inside library code) is no failure.
          if (response.status === 404) return void wanted.delete(path);
          const type = response.headers.get("content-type") ?? "";
          if (!response.ok) throw new Error(`${path}: ${response.status}`);
          if (type.includes("text/html")) return void wanted.delete(path);
          await cache.put(path, response.clone());
        }
        if (/\.(js|css)$/.test(path)) add(await response.text());
      }),
    );
  for (const [path, response] of pages) await cache.put(path, response);
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    if (!wanted.has(pathname) && !PAGES.includes(pathname)) await cache.delete(request);
  }
}
