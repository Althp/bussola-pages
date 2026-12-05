const CACHE_NAME = "bussola-pages-shell-v9";
const SHELL_FILES = [
  "./",
  "./index.html",
  "./styles.css?v=1.2.0",
  "./app.js?v=1.2.0",
  "./config.js?v=1.2.0",
  "./manifest.webmanifest",
  "./src/app-core.js?v=1.2.0",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(
    SHELL_FILES.map(path => new Request(new URL(path,self.registration.scope),{cache:"reload"}))
  )).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith("bussola-pages-shell-") && key !== CACHE_NAME).map(key => caches.delete(key)),
  )).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const scope = self.registration.scope;
  if (url.origin !== self.location.origin || !url.href.startsWith(scope)) return;

  if (request.mode === "navigate" && [new URL("./", scope).pathname, new URL("./index.html", scope).pathname].includes(url.pathname)) {
    event.respondWith(fetch(request, {cache: "no-store"}).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      return cache.match(new URL("./index.html", scope).href);
    }));
    return;
  }
  // Exact URLs only; version.json and arbitrary query strings bypass the cache.
  const cacheable = SHELL_FILES.some(path => new URL(path, scope).href === url.href);
  if (!cacheable) return;
  event.respondWith(caches.open(CACHE_NAME).then(async cache => (await cache.match(request)) || fetch(request)));
});
