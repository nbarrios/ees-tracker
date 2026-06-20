// EES Tracker — Service Worker
// App-shell caching so the PWA launches and works offline after the first successful load.
// NOTE: The first-ever visit still needs network (the Tailwind & Lucide CDNs must be fetched
// once). After that, everything below is cached and the app is fully offline-capable.

const VERSION = 'v1';
const CACHE = `ees-${VERSION}`;

// Precached on install. These are same-origin (no opaque-response issue), so addAll() works.
// './' resolves relative to this SW's own URL, i.e. the GitHub Pages subpath root.
const APP_SHELL = ['./', './index.html'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()) // activate the new SW immediately
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim()) // take control of open tabs right away
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Only cache GET requests.
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch { return; }
  // Ignore non-http(s) schemes (e.g. chrome-extension://, data:, blob:).
  if (!url.protocol.startsWith('http')) return;

  const sameOrigin = url.origin === self.location.origin;

  // 1) HTML navigations: network-first (pick up new HTML when online),
  //    fall back to the cached app shell when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => { cachePut(req, res); return res; })
        .catch(() =>
          caches.match(req)
            .then((r) => r || caches.match('./') || caches.match('./index.html'))
        )
    );
    return;
  }

  // 2) Same-origin assets: stale-while-revalidate (instant from cache, refresh in background).
  if (sameOrigin) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const network = fetch(req)
          .then((res) => { cachePut(req, res); return res; })
          .catch(() => cached);
        return cached || network;
      })
    );
    return;
  }

  // 3) Cross-origin CDN assets (Tailwind, Lucide): cache-first.
  //    These arrive as opaque (no-cors) responses; cache.put() can store those.
  event.respondWith(
    caches.match(req).then((cached) => {
      return cached || fetch(req)
        .then((res) => { cachePut(req, res); return res; })
        .catch(() => cached);
    })
  );
});

// Store a clone of the response in cache. Safe for opaque responses (type 'opaque')
// and normal successful responses (res.ok). Silently skips error responses.
function cachePut(req, res) {
  if (!res) return;
  if (res.type === 'opaque' || res.ok) {
    const copy = res.clone();
    caches.open(CACHE)
      .then((cache) => cache.put(req, copy))
      .catch(() => { /* ignore cache write failures */ });
  }
}
