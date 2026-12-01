/* Real Madrid / Thrutle Inventory Service Worker v9.4 */
const CACHE_NAME = 'thrutle-inv-v9.4';
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.png',
  '/css/styles.css?v=9.4',
  '/css/ai-radar.css?v=9.4',
  '/css/buckle-system.css?v=9.4',
  '/js/core.js?v=9.4',
  '/js/modules.js?v=9.4',
  '/js/dead-stock.js?v=9.4',
  '/js/ai-engine.js?v=9.4',
  '/js/buckle-vision-v3.1.js?v=9.4',
  '/js/buckle-scanner.js?v=9.4',
  '/js/buckle-scanner-patch-v3.1.js?v=9.4',
  '/js/catalog-linter-v3.1.js?v=9.4',
  '/js/v3.1-bridge.js?v=9.4'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    if (url.hostname === 'fonts.gstatic.com' || url.hostname === 'fonts.googleapis.com') {
      event.respondWith(
        caches.open(CACHE_NAME).then((cache) =>
          cache.match(req).then((hit) => {
            const net = fetch(req).then((res) => {
              if (res && res.ok) cache.put(req, res.clone());
              return res;
            }).catch(() => hit);
            return hit || net;
          })
        )
      );
    }
    return;
  }

  if (req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((m) => m || caches.match('/index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
