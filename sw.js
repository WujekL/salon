// Salon – service worker (v21+). THIS FILE STAYS THE SAME IN EVERY RELEASE: the browser installs a changed
// sw.js on its own, and the app must update only when the user asks. The version number lives in version.json.
//
// - The installed app (all its files) is kept in the cache 'salon-app' and is always started from there,
//   with or without internet.
// - Message 'check'  : read version.json from the server and return it (nothing is installed).
// - Message 'install': download every file of the new version into 'salon-next'; only when all arrived,
//                      copy them over 'salon-app'. An interrupted download leaves the current version intact.
// Privacy: only the app's own files are requested (same origin). Client data is never read or sent.
const APP = 'salon-app', NEXT = 'salon-next';
const FILES = ['./', './index.html', './manifest.webmanifest', './version.json', './icon-180.png', './icon-192.png', './icon-512.png'];
const key = f => new URL(f, self.registration.scope).pathname;

async function download() {
  await caches.delete(NEXT);
  const next = await caches.open(NEXT);
  for (const f of FILES) {
    const r = await fetch(f, { cache: 'no-store' });
    if (!r.ok) throw new Error(f + ': ' + r.status);
    await next.put(key(f), r);
  }
}
async function promote() {
  const next = await caches.open(NEXT), app = await caches.open(APP);
  const got = await Promise.all(FILES.map(f => next.match(key(f))));
  if (got.some(r => !r)) throw new Error('incomplete download');
  await Promise.all(FILES.map((f, i) => app.put(key(f), got[i])));
  await caches.delete(NEXT);
}

self.addEventListener('install', e => e.waitUntil((async () => {
  // First install on this phone (or first time after v20): take the current files from the server.
  const app = await caches.open(APP);
  if (!(await app.match(key('./index.html')))) { await download(); await promote(); }
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== APP && k !== NEXT).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith((async () => {
    const app = await caches.open(APP);
    const hit = await app.match(url.pathname) || (url.pathname.endsWith('/') ? await app.match(key('./index.html')) : null);
    return hit || fetch(e.request); // not installed yet (very first start) → network
  })());
});

self.addEventListener('message', e => {
  const port = e.ports && e.ports[0];
  if (!port) return;
  const reply = p => p.then(v => port.postMessage({ ok: true, v }), err => port.postMessage({ ok: false, error: String(err && err.message || err) }));
  if (e.data === 'check') reply(fetch('./version.json', { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }));
  else if (e.data === 'install') reply(download().then(promote));
});
