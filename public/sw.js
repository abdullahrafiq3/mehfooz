// Keeps the app and the places list on the phone, so SOS by SMS still works without internet.
const CACHE = 'mehfooz-9';
const FILES = ['/', '/app.html', '/landing.css', '/landing.js', '/landing-words.js', '/city.js', '/vendor/three.min.js', '/style.css', '/words.js', '/app.js', '/trip.html', '/trip.js', '/icon.svg', '/manifest.webmanifest', '/vendor/leaflet.js', '/vendor/leaflet.css', '/fonts/lexend.woff2', '/fonts/nastaliq.woff2', '/api/places', '/api/spots', '/api/config'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/trips')) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const fresh = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    const saved = await c.match(e.request, { ignoreVary: true });
    if (!saved) return fresh;
    // A weak signal must not hold up the app: use the saved copy after 2.5 seconds.
    fresh.catch(() => {});
    return Promise.race([fresh.catch(() => saved), new Promise(r => setTimeout(r, 2500, saved))]);
  })());
});
