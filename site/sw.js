// 上高田整骨院 — service worker.
// Deliberately caches NOTHING except the offline page: every page, booking
// and admin request always goes to the network, so a new deploy shows up
// immediately and no stale booking data can ever be displayed.
const OFFLINE = 'offline-v2';
const OFFLINE_URLS = ['/offline.html'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(OFFLINE).then(c => c.addAll(OFFLINE_URLS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== OFFLINE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || req.mode !== 'navigate') return; // everything else: browser as usual
  event.respondWith(fetch(req).catch(async () => (await caches.match('/offline.html')) || Response.error()));
});
