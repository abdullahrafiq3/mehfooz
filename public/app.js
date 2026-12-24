'use strict';
const $ = s => document.querySelector(s);
const KARACHI = [24.8607, 67.0104];
const LINES = ['15', '1122', '115', '1020'];
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('mehfooz.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('mehfooz.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const state = {
  lang: store.get('lang', 'en'), contacts: store.get('contacts', []), name: store.get('name', ''),
  pos: null, locState: 'finding', places: [], spots: [], kind: 'hospital', type: 'manhole', voice: false, tab: 'sos', warned: new Set(),
};
let device = store.get('device', '');
if (!device) { device = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); store.set('device', device); }

const w = () => WORDS[state.lang];
const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
function el(tag, props = {}, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(k => k != null)); return n; }
function metres(aLat, aLng, bLat, bLng) {
  const r = Math.PI / 180, x = (bLng - aLng) * r * Math.cos((aLat + bLat) / 2 * r), y = (bLat - aLat) * r;
  return Math.hypot(x, y) * 6371000;
}
const away = m => m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} ${w().m}` : `${(m / 1000).toFixed(1)} ${w().km}`;
async function api(url, opt = {}) {
  let r;
  try { r = await fetch(url, { ...opt, headers: { 'x-device': device, ...opt.headers } }); } catch { throw new Error('offline'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'any');
  return d;
}
const errorText = e => w().errors[e.message] || w().errors.any;

/* ---------- location ---------- */
let watchId;
function startLocation() {
  if (!navigator.geolocation) { state.locState = 'off'; return drawLocation(); }
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  if (!state.pos) state.locState = 'finding';
  drawLocation();
  watchId = navigator.geolocation.watchPosition(p => {
    const first = !state.pos;
    state.pos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy), at: Date.now() };
    state.locState = 'ready';
    if (first) goToMe();
    drawLocation(); drawMe(); drawPlaces(); drawSheet(); checkDanger(); tripPoint();
  }, e => {
    // Code 1 is "not allowed". Others can pass, so keep any location we already have.
    if (e.code === 1) { state.locState = 'off'; state.pos = null; drawMe(); } else if (!state.pos) state.locState = 'off';
    drawLocation(); drawPlaces(); drawSheet();
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}
const minutesOld = () => state.pos ? Math.floor((Date.now() - state.pos.at) / 60000) : 0;
function drawLocation() {
  const t = w(), old = minutesOld();
  const s = state.locState === 'ready' && old >= 3 ? 'old' : state.locState;
  $('#loc').dataset.state = s;
  $('#loc span').textContent = { finding: t.locFinding, off: t.locOff, old: fill(t.locOld, { n: old }), ready: fill(t.locReady, { m: state.pos?.acc }) }[s];
}

/* ---------- message ---------- */
function nearestPlace() {
  if (!state.pos) return null;
  let best = null, d = 700;
  for (const p of state.places) { const m = metres(state.pos.lat, state.pos.lng, p.lat, p.lng); if (m < d) { d = m; best = p; } }
  return best && { place: best, m: d };
}
function message() {
  const t = w(), lines = [state.name ? fill(t.msgName, { name: state.name }) : t.msg];
  const detail = $('#detail').value.trim();
  if (detail) lines.push(detail);
  return [...lines, ...whereAmI()].join('\n');
}
// For example: Friday, 25 December 2026, 4:32 am
function fullDate(ms) {
  const d = new Date(ms), part = o => d.toLocaleDateString(state.lang === 'ur' ? 'ur-PK-u-nu-latn' : 'en-GB', o);
  return `${part({ weekday: 'long' })}${state.lang === 'ur' ? '،' : ','} ${d.getDate()} ${part({ month: 'long' })} ${d.getFullYear()}${state.lang === 'ur' ? '،' : ','} ${d.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })}`;
}
function whereAmI() {
  const t = w(), lines = [];
  if (state.pos) {
    lines.push(`${t.msgLoc}https://maps.google.com/?q=${state.pos.lat.toFixed(6)},${state.pos.lng.toFixed(6)}`, fill(t.msgAcc, { m: state.pos.acc }));
    const near = nearestPlace();
    if (near) lines.push(fill(t.msgNear, { place: near.place.name }));
  }
  lines.push(t.msgDate + fullDate(state.pos ? state.pos.at : Date.now()));
  return lines;
}
const waLink = (phone, text = message()) => `https://wa.me/${phone || ''}?text=${encodeURIComponent(text)}`;
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function smsLink(phones, words = message()) {
  const text = encodeURIComponent(words), nums = phones.map(p => '+' + p);
  if (!isApple) return `sms:${nums.join(',')}?body=${text}`;
  return nums.length > 1 ? `sms:/open?addresses=${nums.join(',')}&body=${text}` : `sms:${nums[0] || ''}&body=${text}`;
}

/* ---------- SOS ---------- */
$('#sos').onclick = () => {
  navigator.vibrate?.(200);
  const first = state.contacts[0];
  drawSheet(true);
  if (!$('#sheet').open) $('#sheet').showModal();
  // Straight to the first person when everything is ready. The sheet stays behind for the rest.
  if (first && state.pos && minutesOld() < 3) {
    sosSent();
    if (navigator.onLine) window.open(waLink(first.phone), '_blank', 'noopener');
    else location.href = smsLink(state.contacts.map(c => c.phone));
  }
};
$('#close').onclick = () => $('#sheet').close();
function drawSheet(force) {
  if (!force && !$('#sheet').open) return;
  const t = w(), link = (cls, href, text) => el('a', { className: 'btn ' + cls, href, textContent: text, ...(href.startsWith('http') ? { target: '_blank', rel: 'noopener' } : {}) });
  $('#sheetLoc').textContent = !navigator.onLine ? t.sheetOffline : state.pos ? t.sheetOk : state.locState === 'off' ? t.sheetNoLoc : t.sheetWait;
  $('#preview').textContent = message();
  const box = $('#send'); box.replaceChildren();
  for (const c of state.contacts) box.append(el('div', { className: 'to' }, el('b', { textContent: c.name }), link('wa', waLink(c.phone), t.wa), link('line', smsLink([c.phone]), t.sms)));
  const more = el('div', { className: 'to' });
  if (state.contacts.length > 1) more.append(link('solid', smsLink(state.contacts.map(c => c.phone)), t.smsAll));
  more.append(link(state.contacts.length ? 'line' : 'wa', waLink(), t.pick));
  if (!state.contacts.length) more.append(link('line', smsLink([]), t.pickSms));
  box.append(more);
}

/* ---------- after an SOS: tell them you are safe ---------- */
const sosSent = () => { store.set('sosAt', Date.now()); drawSafe(); };
$('#send').onclick = e => { if (e.target.closest('a')) sosSent(); };
function drawSafe() {
  const t = w(), box = $('#safe'), at = store.get('sosAt', 0);
  box.hidden = !at || Date.now() - at > 12 * 3600e3; box.replaceChildren();
  if (box.hidden) return;
  const text = () => [state.name ? fill(t.safeMsgName, { name: state.name }) : t.safeMsg, ...whereAmI()].join('\n'), row = el('div');
  // The link is made again at the moment of pressing, so it carries the place where the person is now.
  const link = (cls, make, label) => { const a = el('a', { className: 'btn ' + cls, href: make(), textContent: label, onclick: () => { a.href = make(); } }); if (a.href.startsWith('http')) Object.assign(a, { target: '_blank', rel: 'noopener' }); return a; };
  for (const c of state.contacts) row.append(link('wa', () => waLink(c.phone, text()), c.name));
  if (!state.contacts.length) row.append(link('wa', () => waLink('', text()), t.wa));
  row.append(link('line', () => smsLink(state.contacts.map(c => c.phone), text()), state.contacts.length > 1 ? t.smsAll : t.sms));
  const hide = el('button', { type: 'button', className: 'btn line', textContent: t.safeHide });
  hide.onclick = () => { store.set('sosAt', 0); drawSafe(); };
  row.append(hide); box.append(el('b', { textContent: t.safeAsk }), row);
}

/* ---------- share my journey ---------- */
// Points are kept on the phone and the whole route is sent each time, so a gap in the internet leaves no hole in it.
let trip = store.get('trip', null), tripBusy = false, tripDirty = false, tripNote = '', wake = null;
const tripNow = () => Date.now() + trip.skew, tripOn = () => !!trip && !trip.done;
const keepTrip = () => store.set('trip', trip);
if (trip && tripNow() - trip.start > 24 * 3600e3) { trip = null; keepTrip(); }
async function keepAwake() { // the browser stops giving location when the screen turns off
  if (!tripOn() || document.hidden || wake) return;
  try { wake = await navigator.wakeLock.request('screen'); wake.onrelease = () => { wake = null; }; if (!tripOn()) wake.release(); } catch { /* not supported */ }
}
function tripPoint() {
  if (!tripOn() || !state.pos) return;
  const { lat, lng, acc } = state.pos, last = trip.points.at(-1), row = [+lat.toFixed(6), +lng.toFixed(6), tripNow()];
  if (last && acc > 100 && trip.acc <= 100) return; // a rough guess must not bend a good route
  if (last && trip.acc > 100 && acc <= 100) trip.points[trip.points.length - 1] = row;
  else if (!last || metres(last[0], last[1], lat, lng) > Math.max(15, acc)) trip.points.push(row);
  else { trip.seen = tripNow(); keepTrip(); if (trip.seen - trip.sent > 50000) sendTrip(); return; }
  if (trip.points.length > 1200) trip.points = trip.points.filter((p, i, a) => i % 2 === 0 || i === a.length - 1);
  trip.acc = acc; trip.seen = tripNow(); tripDirty = true; keepTrip();
  if (tripNow() - trip.sent > 10000) sendTrip();
}
async function sendTrip() {
  if (!trip || tripBusy || !trip.points.length) return;
  tripBusy = true; tripDirty = false; const mine = trip, { key, start, points, seen, done } = trip;
  try {
    await api('/api/trips', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, start, points, seen, done }), signal: AbortSignal.timeout(20000) });
    mine.sent = Date.now() + mine.skew; if (done) mine.doneSent = true; tripNote = '';
  } catch (e) { tripDirty = true; tripNote = e.message === 'offline' ? w().tripOffline : errorText(e); }
  tripBusy = false;
  if (trip === mine) { keepTrip(); drawTrip(); if (trip.done && !trip.doneSent && !tripNote) sendTrip(); }
}
async function startTrip() {
  if (!state.pos) { tripNote = w().tripNoLoc; startLocation(); return drawTrip(); }
  if (tripBusy) return;
  tripBusy = true; tripNote = w().tripWait; drawTrip();
  try {
    const asked = Date.now(), t = await api('/api/trips', { method: 'POST' });
    trip = { ...t, skew: t.start - Math.round((asked + Date.now()) / 2), points: [], seen: 0, sent: 0, acc: 0, done: false }; tripNote = '';
  } catch (e) { tripNote = errorText(e); }
  tripBusy = false;
  if (tripOn()) { tripPoint(); keepAwake(); }
  drawTrip();
}
async function removeTrip() {
  if (tripBusy) return;
  tripBusy = true;
  try { await api('/api/trips', { method: 'PUT', body: JSON.stringify({ key: trip.key, start: trip.start, remove: true }) }); trip = null; keepTrip(); tripNote = ''; } catch (e) { tripNote = errorText(e); }
  tripBusy = false; drawTrip();
}
function drawTrip() {
  const t = w(), box = $('#trip'), btn = (cls, text, fn) => el('button', { type: 'button', className: 'btn wide ' + cls, textContent: text, onclick: fn });
  const time = ms => new Date(ms - trip.skew).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' });
  const note = tripNote ? el('p', { className: 'note', textContent: tripNote }) : null, parts = [];
  if (!trip) parts.push(el('b', { textContent: t.tripTitle }), el('p', { textContent: t.tripHelp }), btn('solid', t.tripStart, startTrip), note);
  else if (!trip.done) {
    parts.push(el('b', { textContent: t.tripOn }));
    if (trip.sent) { // the link works only after the first point has been saved
      const url = location.origin + '/trip.html#' + trip.id, text = fill(state.name ? t.tripMsgName : t.tripMsg, { name: state.name, url }) + '\n' + t.tripMsgDate + fullDate(trip.start - trip.skew), row = el('div');
      const link = (cls, href, label) => el('a', { className: 'btn ' + cls, href, textContent: label, ...(href.startsWith('http') ? { target: '_blank', rel: 'noopener' } : {}) });
      for (const c of state.contacts) row.append(link('wa', waLink(c.phone, text), c.name));
      if (!state.contacts.length) row.append(link('wa', waLink('', text), t.wa));
      row.append(link('line', smsLink(state.contacts.map(c => c.phone), text), state.contacts.length > 1 ? t.smsAll : t.sms));
      parts.push(el('p', { textContent: t.tripSend }), row);
    }
    parts.push(el('p', { textContent: t.tripKeep }), note || (trip.sent ? el('p', { className: 'note', textContent: fill(t.tripSaved, { time: time(trip.sent) }) }) : null),
      btn('line', t.tripStop, () => { trip.done = true; trip.seen = tripNow(); keepTrip(); wake?.release(); drawTrip(); sendTrip(); }));
  } else parts.push(el('b', { textContent: t.tripTitle }), el('p', { textContent: fill(t.tripDone, { time: time(trip.start) }) }), note, btn('line', t.tripDelete, removeTrip), btn('solid', t.tripNew, () => { trip = null; keepTrip(); startTrip(); }));
  box.replaceChildren(...parts.filter(Boolean));
}
setInterval(() => { if (tripDirty || (trip?.done && !trip.doneSent)) sendTrip(); }, 12000);

/* ---------- siren: made by the phone itself, so it works offline ---------- */
let siren = null;
// Like a police car: a slow rise and fall for four seconds, then four seconds of quick ones.
function policeSound(ctx) {
  const osc = (type, hz) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = hz; o.start(); return o; };
  const gain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const sweep = osc('triangle', 1.75), loud = gain(.45), depth = gain(450);
  osc('square', .125).connect(gain(-1.35)).connect(sweep.frequency); // changes the sweep between slow and quick
  sweep.connect(depth); loud.connect(ctx.destination);
  for (const type of ['square', 'sawtooth']) { const tone = osc(type, 1150); depth.connect(tone.frequency); tone.connect(loud); }
}
function drawSiren() { document.querySelectorAll('.siren').forEach(b => { b.textContent = siren ? w().sirenStop : w().siren; b.classList.toggle('on', !!siren); }); }
document.querySelectorAll('.siren').forEach(b => { b.onclick = () => {
  if (siren) { siren.close(); siren = null; } else {
    siren = new (window.AudioContext || window.webkitAudioContext)(); siren.resume();
    policeSound(siren);
  }
  drawSiren();
}; });

/* ---------- contacts ---------- */
function cleanPhone(raw) {
  const western = raw.replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6f0).replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660);
  const d = western.replace(/\D/g, '').replace(/^00/, '').replace(/^92/, '').replace(/^0/, '');
  return /^3\d{9}$/.test(d) ? '92' + d : null;
}
function drawContacts() {
  const t = w(), list = $('#contacts'); list.replaceChildren();
  if (!state.contacts.length) list.append(el('li', { className: 'empty', textContent: t.noPeople }));
  state.contacts.forEach((c, i) => {
    const b = el('button', { type: 'button', className: 'btn line', textContent: t.remove });
    b.onclick = () => { state.contacts.splice(i, 1); store.set('contacts', state.contacts); drawContacts(); };
    list.append(el('li', {}, el('div', {}, el('b', { textContent: c.name }), el('small', { textContent: '0' + c.phone.slice(2), dir: 'ltr' })), b));
  });
  $('#addContact').hidden = state.contacts.length >= 5; drawSafe(); drawTrip();
}
$('#addContact').onsubmit = e => {
  e.preventDefault();
  const name = $('#cName').value.trim(), phone = cleanPhone($('#cPhone').value), t = w();
  const err = !name || !phone ? t.badPhone : state.contacts.some(c => c.phone === phone) ? t.dupPhone : state.contacts.length >= 5 ? t.maxPeople : '';
  $('#cError').textContent = err;
  if (err) return;
  state.contacts.push({ name, phone }); store.set('contacts', state.contacts);
  e.target.reset(); drawContacts();
};
$('#myName').value = state.name;
$('#myName').oninput = e => { state.name = e.target.value.trim(); store.set('name', state.name); drawSafe(); drawTrip(); };

/* ---------- voice note ---------- */
let rec, recTimer;
function drawRec() {
  const on = rec?.state === 'recording', b = $('#rec');
  b.hidden = !state.voice || !window.MediaRecorder || !navigator.mediaDevices;
  b.classList.toggle('on', on);
  b.querySelector('span').textContent = on ? w().recStop : w().rec;
}
$('#rec').onclick = async () => {
  if (rec?.state === 'recording') return rec.stop();
  const note = $('#recNote'); note.textContent = '';
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { note.textContent = w().mic; return; }
  const parts = [];
  rec = new MediaRecorder(stream);
  rec.ondataavailable = e => parts.push(e.data);
  rec.onstop = async () => {
    clearTimeout(recTimer); stream.getTracks().forEach(t => t.stop()); drawRec();
    $('#rec').disabled = true; note.textContent = w().recBusy;
    try {
      const blob = new Blob(parts, { type: rec.mimeType || 'audio/webm' });
      const out = await api('/api/voice', { method: 'POST', body: blob, headers: { 'content-type': blob.type } });
      $('#detail').value = out[state.lang];
      note.textContent = [w().recDone, w().recService[out.service]].filter(Boolean).join(' ');
      drawSheet();
    } catch (e) { note.textContent = errorText(e); }
    $('#rec').disabled = false;
  };
  rec.start(); recTimer = setTimeout(() => rec.state === 'recording' && rec.stop(), 45000);
  drawRec();
};

/* ---------- map ---------- */
const map = L.map('map', { zoomControl: false }).setView(KARACHI, 12);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
L.control.zoom({ position: 'topright' }).addTo(map);
const placeLayer = L.layerGroup().addTo(map), spotLayer = L.layerGroup().addTo(map);
new ResizeObserver(() => map.invalidateSize({ animate: false })).observe($('#map'));
let meDot, meRing;
function drawMe() {
  meDot?.remove(); meRing?.remove(); meDot = meRing = null;
  if (!state.pos) return;
  const at = [state.pos.lat, state.pos.lng];
  meRing = L.circle(at, { radius: state.pos.acc, stroke: false, fillColor: '#2463eb', fillOpacity: .12, interactive: false }).addTo(map);
  meDot = L.circleMarker(at, { radius: 8, color: '#fff', weight: 3, fillColor: '#2463eb', fillOpacity: 1, interactive: false }).addTo(map);
}
function goToMe() { if (state.pos) map.setView([state.pos.lat, state.pos.lng], state.tab === 'near' ? 14 : 17); }
$('#recentre').onclick = () => state.pos ? goToMe() : startLocation();
const marker = (lat, lng, cls, text) => L.marker([lat, lng], { icon: L.divIcon({ className: '', html: `<span class="mk ${cls}">${text}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] }) });

/* ---------- traffic, no internet, keep on phone ---------- */
$('#traffic').onclick = e => { const [lat, lng] = state.pos ? [state.pos.lat, state.pos.lng] : KARACHI; e.currentTarget.href = `https://www.google.com/maps/@?api=1&map_action=map&center=${lat.toFixed(5)},${lng.toFixed(5)}&zoom=${state.pos ? 15 : 12}&layer=traffic`; };
$('#traffic').href = 'https://www.google.com/maps/@?api=1&map_action=map&layer=traffic';
const drawOnline = () => { $('#offline').hidden = navigator.onLine; };
let installer;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; $('#install').hidden = false; });
$('#install').onclick = async () => { await installer.prompt(); $('#install').hidden = true; };

/* ---------- nearest help ---------- */
function drawLines(box) {
  box.replaceChildren(...LINES.map(n => el('a', { href: 'tel:' + n }, el('b', { textContent: n }), el('span', { textContent: w().lines[n] }))));
}
let placesAt = null;
function drawPlaces(force) {
  // Redraw only after a real move, so buttons do not jump under the thumb.
  if (!force && placesAt && state.pos && metres(placesAt.lat, placesAt.lng, state.pos.lat, state.pos.lng) < 40) return;
  placesAt = state.pos;
  const t = w(), list = $('#places'); list.replaceChildren(); placeLayer.clearLayers();
  document.querySelectorAll('#kind button').forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === state.kind));
  if (!state.pos) { $('#nearNote').textContent = t.nearNoLoc; return; }
  const all = state.places.filter(p => p.type === state.kind).map(p => ({ ...p, m: metres(state.pos.lat, state.pos.lng, p.lat, p.lng) })).sort((a, b) => a.m - b.m);
  if (!all.length) { $('#nearNote').textContent = t.errors.offline; return; }
  let show = all.slice(0, 8);
  if (state.kind === 'hospital') { // make sure two large hospitals are always in view
    for (const p of all.filter(p => p.major).slice(0, 2)) if (!show.includes(p)) show.push(p);
  }
  $('#nearNote').textContent = all[0].m > 40000 ? t.far : t.nearFoot;
  for (const p of show) {
    const call = p.phone || (p.type === 'police' ? '15' : '1122');
    const callText = p.phone ? t.call : p.type === 'police' ? t.viaPolice : t.viaAmb;
    list.append(el('li', {},
      el('div', {}, el('b', { textContent: p.name, dir: 'auto' }), el('small', {}, away(p.m), p.major ? el('em', { textContent: t.major }) : null)),
      el('a', { className: 'btn line', target: '_blank', rel: 'noopener', textContent: t.route, href: `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}` }),
      el('a', { className: 'btn solid', href: 'tel:' + call, textContent: callText })));
    marker(p.lat, p.lng, p.type, p.type === 'police' ? 'P' : '+').bindPopup(el('b', { textContent: p.name })).addTo(placeLayer);
  }
}
$('#kind').onclick = e => { const k = e.target.dataset.kind; if (k) { state.kind = k; drawPlaces(true); } };

/* ---------- unsafe spots ---------- */
function drawTypes() {
  $('#types').replaceChildren(...Object.entries(w().types).map(([k, name]) => {
    const b = el('button', { type: 'button', textContent: name }); b.setAttribute('aria-pressed', k === state.type);
    b.onclick = () => { state.type = k; drawTypes(); }; return b;
  }));
}
function drawSpots() {
  const t = w(), list = $('#spots'), n = state.spots.length; list.replaceChildren(); spotLayer.clearLayers();
  $('#spotCount').textContent = n === 0 ? t.count0 : n === 1 ? t.count1 : fill(t.count, { n });
  if (!n) list.append(el('li', { className: 'empty', textContent: t.firstSpot }));
  const rows = state.spots.map(s => ({ ...s, m: state.pos ? metres(state.pos.lat, state.pos.lng, s.lat, s.lng) : null }));
  if (state.pos) rows.sort((a, b) => a.m - b.m);
  for (const s of rows) marker(s.lat, s.lng, 'spot', '!').bindPopup(el('div', { dir: 'auto' }, el('b', { textContent: t.types[s.type] }), s.note ? el('div', { textContent: s.note }) : null)).addTo(spotLayer);
  for (const s of rows.slice(0, 30)) {
    const info = [s.m == null ? new Date(s.created_at).toLocaleDateString('en-PK') : away(s.m), s.reports > 1 ? fill(t.reports, { n: s.reports }) : null].filter(Boolean).join(' · ');
    const go = el('button', { type: 'button', className: 'row' }, el('b', { textContent: t.types[s.type] }), el('small', { textContent: info }), s.note ? el('span', { textContent: s.note, dir: 'auto' }) : null);
    go.onclick = () => map.setView([s.lat, s.lng], 18);
    const li = el('li', {}, go);
    if (s.mine) {
      const u = el('button', { type: 'button', className: 'btn line', textContent: t.undo });
      u.onclick = async () => { u.disabled = true; try { await api('/api/spots/' + s.id, { method: 'DELETE' }); await loadSpots(); } catch (e) { $('#spotMsg').textContent = errorText(e); u.disabled = false; } };
      li.append(u);
    } else {
      const f = el('button', { type: 'button', className: 'btn line', textContent: s.saidFixed ? t.fixedSaid : t.fixed, disabled: s.saidFixed });
      f.onclick = async () => { f.disabled = true; try { const r = await api('/api/spots/' + s.id + '/fixed', { method: 'POST' }); $('#spotMsg').textContent = r.gone ? w().fixedGone : w().fixedOne; await loadSpots(); } catch (e) { $('#spotMsg').textContent = errorText(e); f.disabled = false; } };
      li.append(f);
    }
    list.append(li);
  }
}
async function loadSpots() { state.spots = await api('/api/spots'); drawSpots(); checkDanger(); }
$('#addSpot').onsubmit = async e => {
  e.preventDefault();
  const c = map.getCenter(), btn = e.target.querySelector('.wide'), msg = $('#spotMsg');
  btn.disabled = true; msg.textContent = '';
  try {
    const r = await api('/api/spots', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: state.type, lat: c.lat, lng: c.lng, note: $('#spotNote').value }) });
    $('#spotNote').value = ''; msg.textContent = r.joined ? w().joined : w().marked;
    await loadSpots();
  } catch (err) { msg.textContent = errorText(err); }
  btn.disabled = false;
};
function checkDanger() {
  const bar = $('#danger');
  let near = null;
  if (state.pos && state.pos.acc <= 150) for (const s of state.spots) {
    const m = metres(state.pos.lat, state.pos.lng, s.lat, s.lng);
    if (m <= 100 && (!near || m < near.m)) near = { s, m };
  }
  bar.hidden = !near;
  if (!near) return;
  const text = fill(w().warn, { type: w().types[near.s.type], m: Math.max(10, Math.round(near.m / 10) * 10) });
  if (bar.textContent !== text) bar.textContent = text;
  if (!state.warned.has(near.s.id)) { state.warned.add(near.s.id); if (!near.s.mine) navigator.vibrate?.([150, 80, 150]); }
}

/* ---------- tabs and language ---------- */
function show(tab) {
  state.tab = tab; document.body.dataset.tab = tab;
  document.querySelectorAll('.tab').forEach(s => { s.hidden = s.id !== 'tab-' + tab; });
  document.querySelectorAll('nav button').forEach(b => b.dataset.go === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  map.invalidateSize({ animate: false }); $('.panel').scrollTop = 0; scrollTo(0, 0);
  if (tab !== 'sos') goToMe();
}
document.querySelector('nav').onclick = e => { const b = e.target.closest('[data-go]'); if (b) show(b.dataset.go); };
function draw() {
  const t = w(); document.documentElement.lang = state.lang; document.documentElement.dir = state.lang === 'ur' ? 'rtl' : 'ltr';
  document.querySelectorAll('[data-t]').forEach(n => { n.textContent = t[n.dataset.t]; });
  $('#lang').textContent = t.other; $('#lang').lang = state.lang === 'ur' ? 'en' : 'ur';
  for (const [id, k] of [['detail', 'detailPh'], ['cName', 'cName'], ['cPhone', 'cPhone'], ['spotNote', 'spotNote']]) { $('#' + id).placeholder = t[k]; if (id !== 'detail') $('#' + id).setAttribute('aria-label', t[k]); }
  $('#recentre').setAttribute('aria-label', t.centre);
  if (!tripBusy) tripNote = '';
  $('#cError').textContent = $('#recNote').textContent = $('#spotMsg').textContent = '';
  drawLines($('#lines')); drawLines($('#sheetLines'));
  drawLocation(); drawContacts(); drawSiren(); drawRec(); drawTypes(); drawPlaces(true); drawSpots(); checkDanger(); drawSheet();
}
$('#lang').onclick = () => { state.lang = state.lang === 'en' ? 'ur' : 'en'; store.set('lang', state.lang); draw(); };
$('#loc').onclick = startLocation;

if (window.top !== window) document.documentElement.classList.add('in-frame');
draw(); drawOnline(); show('sos'); startLocation(); keepAwake();
api('/api/config').then(c => { state.voice = c.voice; drawRec(); }).catch(() => {});
api('/api/places').then(p => { state.places = p; drawPlaces(true); }).catch(() => drawPlaces(true));
loadSpots().catch(() => {});
// Some phones stop sending updates while standing still, so ask again after a minute.
setInterval(() => { if (!document.hidden && state.pos && minutesOld() >= 1) startLocation(); drawLocation(); if (!document.hidden) loadSpots().catch(() => {}); }, 30000);
addEventListener('online', () => { drawOnline(); drawSheet(); loadSpots().catch(() => {}); if (tripDirty) sendTrip(); });
addEventListener('offline', () => { drawOnline(); drawSheet(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { startLocation(); keepAwake(); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
