// Winston Training — service worker (offline app-shell caching)
const CACHE = 'winston-training-v10';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './winston.png',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './favicon-32.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network-first for our own assets: when online, always serve the freshest
// file and refresh the cache; the cache is only an offline fallback. This
// prevents stale app.js / firebase-config.js from lingering after an update.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // Only handle our own assets; let Firebase / other origins go straight to network.
  if (new URL(req.url).origin !== self.location.origin) return;
  const isNav = req.mode === 'navigate';
  e.respondWith(
    fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(isNav ? './index.html' : req, copy));
      return res;
    }).catch(() =>
      caches.match(req).then((m) => m || (isNav ? caches.match('./index.html') : undefined))
    )
  );
});
