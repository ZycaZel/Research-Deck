// Research Deck service worker: makes the site installable and readable offline.
// - The app shell and the small data files are saved at install.
// - Pages and data are served fresh when online and saved as you read them,
//   so anything you have opened before still works without a connection.
// The build script replaces __BUILD__ so each deploy gets a fresh cache.
const VERSION = 'rd-__BUILD__';
const SHELL = ['./', 'index.html', 'lib/lightweight-charts.js', 'lib/draw.js', 'manifest.webmanifest', 'icons/icon-192.png',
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
