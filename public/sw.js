const CACHE = "freereader-shell-v5";
const SHELL = [
  "/reader", "/manifest.webmanifest", "/icon.svg?v=4", "/favicon.ico",
  "/apple-touch-icon.png", "/icon-192.png", "/logo.png?v=4", "/icon-maskable.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys
    .filter((key) => key.startsWith("freereader-shell-") && key !== CACHE)
    .map((key) => caches.delete(key)))));
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  // Never cache or substitute shell HTML for private account data or file bytes.
  if (event.request.headers.has("Authorization") || url.pathname.startsWith("/api/reader-lms/")) return;
  // Ephemeral scan pages/status must use the network, never a cached reader fallback.
  if (url.pathname === "/scan-mobile" || /\/scans\/mobile(?:-sessions|\/)/.test(url.pathname)) return;
  event.respondWith(fetch(event.request).then((response) => {
    if (response.ok && !/private|no-store/i.test(response.headers.get("Cache-Control") ?? "")) {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(event.request, copy));
    }
    return response;
  }).catch(() => caches.match(event.request).then((response) => response || caches.match("/reader"))));
});
