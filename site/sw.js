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

// ---- Staff push notifications (new / changed / cancelled Web bookings) ----
// The payload never contains the customer's name; see functions/lib/webpush.js.
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { title: event.data && event.data.text() }; }
  const title = data.title || '上高田整骨院';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/images/admin-icon-192.png',
    badge: '/images/admin-icon-192.png',
    tag: data.tag || undefined,
    renotify: !!data.tag,
    data: { url: data.url || '/admin.html' },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/admin.html', self.location.origin);
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const admin = wins.find(w => new URL(w.url).pathname.startsWith('/admin'));
    if (admin) {
      admin.postMessage({ type: 'open-date', date: url.searchParams.get('date') });
      return admin.focus();
    }
    return self.clients.openWindow(url.href);
  })());
});
