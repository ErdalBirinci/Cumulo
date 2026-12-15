/* Cumulo overview site service worker.
 *
 * The site lives under a sub-path (https://<user>.github.io/Cumulo/), so every URL is relative
 * to the worker location. It caches the shell so the page opens offline.
 */

const CACHE = "cumulo-site-v5";
const PRECACHE = [
  "./",
  "./favicon.ico",
  "./icon.svg",
  "./en/",
  "./tr/",
  "./de/",
  "./es/",
  "./fr/",
  "./ar/",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./landing/cumulus-day.jpg",
  "./landing/cumulus-night.jpg",
  "./landing/og-en.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(new URL("./", self.location).pathname)) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request, { ignoreSearch: true });

      // Pages: network first so a new deploy shows at once; fall back to the cached copy offline.
      if (request.mode === "navigate") {
        try {
          const response = await fetch(request);
          if (response.ok) await cache.put(request, response.clone());
          return response;
        } catch {
          return cached ?? (await cache.match("./index.html")) ?? Response.error();
        }
      }

      // Assets: cache first, then fill the cache from the network.
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch {
        return Response.error();
      }
    })(),
  );
});
