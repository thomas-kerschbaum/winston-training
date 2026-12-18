// Winston Training — service worker (offline app-shell caching + Web Push)
const CACHE = 'winston-training-v14';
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

// ---- Web Push (Stage 2) --------------------------------------------------
// The push Worker sends an encrypted JSON payload { title, body, url, tag }.
self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch (err) { data = { title: 'Winston Training', body: e.data ? e.data.text() : '' }; }
  const title = data.title || 'Winston Training';
  const options = {
    body: data.body || '',
    icon: './icon-192.png',
    badge: './icon-192.png',
    tag: data.tag || undefined,
    renotify: !!data.tag,
    data: { url: data.url || './' },
  };
  e.waitUntil(self.registration.showNotification(title, options));
});

// Tapping a notification focuses the app and deep-links to the slot / plan.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if ('focus' in c) {
        try { await c.navigate(url); } catch (x) { /* cross-scope or unsupported */ }
        return c.focus();
      }
    }
    if (self.clients.openWindow) return self.clients.openWindow(url);
  })());
});
