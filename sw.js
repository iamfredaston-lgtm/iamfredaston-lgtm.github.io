const CACHE = "love-wine-v37";
const IMAGE_CACHE = "love-wine-images-v1";
const MAX_IMAGES = 200;
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./api.js",
  "./vision.js",
  "./search.js",
  "./taxonomy.js",
  "./banner.jpg",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  const keep = [CACHE, IMAGE_CACHE];
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !keep.includes(k)).map((k) => caches.delete(k)))
      )
  );
  self.clients.claim();
});

function isImageRequest(url) {
  return (
    /\.(jpe?g|png|gif|webp|avif|svg)$/i.test(url.pathname) ||
    /\/images\//.test(url.pathname)
  );
}

// FIFO eviction: if the image cache exceeds MAX_IMAGES, drop the oldest entries
// (cache.keys() returns them in insertion order in practice).
async function trimImageCache() {
  const cache = await caches.open(IMAGE_CACHE);
  const keys = await cache.keys();
  if (keys.length <= MAX_IMAGES) return;
  const excess = keys.length - MAX_IMAGES;
  await Promise.all(keys.slice(0, excess).map((req) => cache.delete(req)));
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);

  // Images (same-origin or cross-origin, e.g. Unsplash / R2): cache-first so
  // they load instantly even on poor or no connection. They are still stored
  // in the database/upload bucket — this is only a client-side cache.
  if (isImageRequest(url)) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        try {
          const response = await fetch(event.request);
          if (response && (response.status === 200 || response.type === "opaque")) {
            await cache.put(event.request, response.clone());
            await trimImageCache();
          }
          return response;
        } catch (err) {
          const fallback = await cache.match(event.request);
          return fallback || Response.error();
        }
      })
    );
    return;
  }

  // Same-origin app assets: network-first with cache fallback.
  if (url.origin !== self.location.origin) return;

  // The page requests assets with cache-busting query strings (?v=N). Strip
  // them for cache matching/putting so a request like ./api.js?v=11 matches
  // the pre-cached ./api.js (otherwise offline fallback serves index.html for
  // every asset and the app renders blank).
  const cleanUrl = new URL(url);
  cleanUrl.search = "";
  const cleanRequest = new Request(cleanUrl, { method: "GET" });

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // Only cache successful responses — never cache 404s (so a transient
        // 404 during a Pages rebuild can never be served back later).
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(cleanRequest, copy));
        }
        return response;
      })
      .catch(() =>
        caches
          .match(cleanRequest)
          .then((match) => match || caches.match("./index.html"))
      )
  );
});
