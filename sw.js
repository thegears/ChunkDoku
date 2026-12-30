const CACHE_VERSION = "chunkdoku-pwa-v53";

const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./src/achievements.js",
  "./src/atlas.js",
  "./src/audio.js",
  "./src/camera.js",
  "./src/constants.js",
  "./src/devTools.js",
  "./src/dioramas.js",
  "./src/expansion.js",
  "./src/fog.js",
  "./src/fx.js",
  "./src/generator.js",
  "./src/hints.js",
  "./src/i18n.js",
  "./src/input.js",
  "./src/main.js",
  "./src/meta.js",
  "./src/minimap.js",
  "./src/modals.js",
  "./src/modes.js",
  "./src/pwa.js",
  "./src/regions.js",
  "./src/relics.js",
  "./src/renderer.js",
  "./src/state.js",
  "./src/storage.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

function isIconRequest(url) {
  return url.pathname.includes("/icons/") || /\.(png|svg|ico)$/i.test(url.pathname);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Cache-First for icons / static media
  if (isIconRequest(url)) {
    event.respondWith(
      caches.match(req).then(
        (cached) =>
          cached ||
          fetch(req).then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
            }
            return res;
          })
      )
    );
    return;
  }

  // Network-First for HTML / JS / CSS / Manifest so updates land immediately when online
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => cached || caches.match("./index.html"))
      )
  );
});
