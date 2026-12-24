'use strict';
// The page a family member opens. The journey's id is after the # in the link, so it is not sent when the page itself loads.
const $ = s => document.querySelector(s);
let lang = 'en', trip = null, problem = '', fitted = false, skew = 0;
try { lang = JSON.parse(localStorage.getItem('mehfooz.lang')) === 'ur' ? 'ur' : 'en'; } catch { /* private mode */ }
const w = () => WORDS[lang], fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
const map = L.map('map', { zoomControl: false }).setView([24.8607, 67.0104], 12);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
L.control.zoom({ position: 'topright' }).addTo(map);
new ResizeObserver(() => map.invalidateSize({ animate: false })).observe($('#map'));
const layer = L.layerGroup().addTo(map);
const clock = t => new Date(t - skew).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' });

function draw() {
  const t = w(); document.documentElement.lang = lang; document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
  $('[data-t=brand]').textContent = t.brand; $('#lang').textContent = t.other; $('#lang').lang = lang === 'ur' ? 'en' : 'ur';
  $('#foot').textContent = trip ? t.watchFoot : '';
  if (!trip) { $('#title').textContent = problem === 'not_found' ? t.watchGone : problem ? t.errors.offline : t.watchLoading; $('#seen').textContent = $('#facts').textContent = ''; return; }
  const pts = trip.points, last = pts.at(-1), old = Math.floor((Date.now() + skew - trip.seen) / 60000);
  $('#title').textContent = trip.done ? t.watchDone : old >= 3 ? t.watchQuiet : t.watchOn;
  $('#seen').textContent = trip.done ? fill(t.watchDoneAt, { time: clock(trip.seen) }) : old < 1 ? t.watchNow : fill(t.watchAgo, { n: old, time: clock(trip.seen) });
  let far = 0; for (let i = 1; i < pts.length; i++) far += map.distance(pts[i - 1], pts[i]);
  $('#facts').textContent = fill(t.watchFacts, { time: clock(pts[0][2]), far: far < 950 ? `${Math.round(far / 10) * 10} ${t.m}` : `${(far / 1000).toFixed(1)} ${t.km}` });
  layer.clearLayers();
  L.polyline(pts, { color: '#1d5cf0', weight: 6, opacity: .85 }).addTo(layer);
  if (pts.length > 1) L.circleMarker(pts[0], { radius: 8, color: '#12235a', weight: 3, fillColor: '#fff', fillOpacity: 1 }).bindPopup(t.watchStart).addTo(layer);
  L.circleMarker(last, { radius: 11, color: '#fff', weight: 4, fillColor: trip.done ? '#0b7a43' : '#ff5a4a', fillOpacity: 1 }).bindPopup(t.watchHere).addTo(layer);
  // Show the whole route once, then only move the map when the person leaves the picture.
  if (!fitted) { map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 16, animate: false }); fitted = true; } else if (!map.getBounds().contains(last)) map.panTo(last);
}
let busy = false;
async function load() {
  if (busy) return; busy = true;
  try {
    const r = await fetch('/api/trips/' + encodeURIComponent(location.hash.slice(1)), { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (r.status === 404) { trip = null; problem = 'not_found'; layer.clearLayers(); } else if (r.ok) { trip = await r.json(); skew = trip.now - Date.now(); problem = ''; } else problem = 'any';
  } catch { problem = 'offline'; }
  busy = false; draw();
}
$('#lang').onclick = () => { lang = lang === 'en' ? 'ur' : 'en'; try { localStorage.setItem('mehfooz.lang', JSON.stringify(lang)); } catch { /* private mode */ } draw(); };
addEventListener('hashchange', () => { trip = null; fitted = false; load(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
setInterval(() => { if (!document.hidden && !trip?.done && problem !== 'not_found') load(); }, 15000);
draw(); load();
