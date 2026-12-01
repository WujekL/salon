// Offline cache: the app works without internet once installed.
// Bump VERSION (and APP_VERSION in index.html) when files change so phones pick up the new version.
// Privacy: this worker only ever downloads the app's own files (same origin, GET). It never reads
// localStorage/IndexedDB and never sends client data anywhere.
const VERSION = 'salon-v20';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first, always revalidated with the server (never a stale browser-cache copy); the offline cache
// is only a fallback without internet. Cached by path, so "?u=…" update links still work offline.
// Other origins are not touched.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(url.pathname, copy)); }
      return r;
    }).catch(() => caches.match(url.pathname)
      .then(r => r || caches.match(e.request, { ignoreSearch: true }))
      .then(r => r || caches.match('./index.html')))
  );
});
