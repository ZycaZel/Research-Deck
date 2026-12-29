// Research Deck service worker: makes the site installable and readable offline.
// - The app shell and the small data files are saved at install.
// - Pages and data are served fresh when online and saved as you read them,
//   so anything you have opened before still works without a connection.
// The build script replaces __BUILD__ so each deploy gets a fresh cache.
const VERSION = 'rd-__BUILD__';
const SHELL = ['./', 'index.html', 'lib/lightweight-charts.js', 'lib/draw.js', 'lib/account.js', 'lib/ind.js', 'lib/gate.js', 'lib/pivots.js', 'lib/scan.js', 'lib/fan.js', 'lib/markets.js', 'lib/sizer.js', 'lib/journal.js', 'lib/hit.js', 'lib/stats.js', 'lib/brief.js', 'lib/story.js', 'lib/who.js', 'manifest.webmanifest', 'icons/icon-192.png',
  'data/index.json', 'data/scores.json', 'data/theses.json', 'data/latest-prices.json',
  'reports/', 'reports/scorecard.html', 'reports/theses.html', 'reports/status.html'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Network first (fresh data when online), cache as fallback (offline reading).
async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(req);
    if (res.ok && (res.type === 'basic' || res.type === 'cors')) cache.put(req, res.clone());
    return res;
  } catch {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') return (await cache.match('index.html')) || Response.error();
    return Response.error();
  }
}
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === self.location.origin;
  const extData = url.hostname === 'raw.githubusercontent.com' || url.hostname === 'fonts.gstatic.com' || url.hostname === 'fonts.googleapis.com';
  if (!same && !extData) return;
  if (same && url.pathname.includes('/api/')) return;
  e.respondWith(networkFirst(req));
});
// "Save everything for offline": the page posts {type:'save-all', urls:[...]}.
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'save-all') return;
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    let done = 0;
    for (const u of e.data.urls) {
      try { const r = await fetch(u); if (r.ok) await cache.put(u, r); } catch { /* skip */ }
      done++;
      if (done % 50 === 0 || done === e.data.urls.length) e.source?.postMessage({ type: 'save-progress', done, total: e.data.urls.length });
    }
  })());
});

// Phone notifications from the research-deck Worker (alerts on your drawings, price plans and ZycaScan breakouts).
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Research Deck', {
    body: d.body || '', tag: d.tag || undefined, data: { url: d.url || './' }, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const all = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if ('focus' in c) { await c.focus(); if ('navigate' in c) await c.navigate(url).catch(() => {}); return; } }
    await clients.openWindow(url);
  })());
});
