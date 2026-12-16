// App shell: network first, cache fallback. Map tiles: cache first, capped.
const SHELL = 'shell-v12', TILES = 'tiles-v1', MAX = 1200;
const FILES = ['./', 'css/app.css', 'js/app.js', 'js/i18n.js', 'js/layers.js', 'js/osm.js', 'js/profile.js', 'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'themes/index.json', 'themes/dadu.json', 'data/catalog.json', 'data/legend.json', 'data/dadu-springs.geojson', 'data/dadu-walk.geojson', 'data/dadu-route.geojson', 'data/dadu-route-rivers.geojson', 'data/dadu-settlements.geojson', 'data/dadu-wells.geojson', 'data/dadu-flood.json', 'data/dadu-rivers.geojson', 'data/dadu-drains.geojson', 'data/dadu-dikes.geojson', 'data/dadu-stations.geojson', 'data/dadu-ctsp-water.geojson', 'data/dadu-ctsp-buildings.geojson', 'data/dadu-ctsp-power.geojson', 'data/dadu-power.geojson', 'data/dadu-power-buildings.geojson'];
// Languages: add each new folder's files here to make it available offline from the first visit.
for (const l of ['zh-Hant', 'en']) FILES.push(`i18n/${l}/ui.json`, `i18n/${l}/manifest.webmanifest`);
FILES.push('i18n/index.json', 'i18n/en/layers.json', 'i18n/en/theme-dadu.json', 'i18n/en/data-dadu.json');
const HOSTS = ['wmts.nlsc.gov.tw', 'gis.sinica.edu.tw', 's3.amazonaws.com', 'tiles.openfreemap.org', 'maps.wra.gov.tw', 'www.iacloud.ia.gov.tw'];
self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== SHELL && n !== TILES).map(n => caches.delete(n)))).then(() => self.clients.claim())));
let puts = 0;
async function tile(req) {
  const c = await caches.open(TILES), hit = await c.match(req); if (hit) return hit;
  const r = await fetch(req), type = r.headers.get('content-type') || '';
  // Only keep real tiles: a server's HTML error or challenge page must never be cached.
  if (r.ok && (type.startsWith('image/') || /protobuf|vector-tile/.test(type))) {
    c.put(req, r.clone()).catch(() => {});
    if (++puts % 100 === 0) c.keys().then(k => k.slice(0, Math.max(0, k.length - MAX)).forEach(x => c.delete(x)));
  }
  return r;
}
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return; const u = new URL(e.request.url);
  if (u.origin === location.origin) e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(SHELL).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  // The tile index names the current tile set, so prefer a fresh copy.
  else if (u.href === 'https://tiles.openfreemap.org/planet') e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(SHELL).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request)));
  else if (HOSTS.includes(u.hostname) && !u.pathname.endsWith('/identify')) e.respondWith(tile(e.request));
});
