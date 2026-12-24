// Mehfooz server: serves the app, keeps unsafe spots in SQLite, and passes voice notes to Gemini.
// No packages to install. Needs Node 22.13 or newer.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Problem, ownerOf, metres, readSpot, TRIP_LIFE, newTrip, readTrip, tripStart, tripAlive, voiceOn, audioType, voiceMessage } from './shared.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
const env = process.env;
const PORT = Number(env.PORT || 5300);
const HOST = env.HOST || '127.0.0.1';

/* ---------- database ---------- */
const db = new DatabaseSync(env.DB_FILE || path.join(root, 'data', 'mehfooz.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS places (
    id TEXT PRIMARY KEY, type TEXT NOT NULL CHECK (type IN ('hospital','police')),
    name TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL,
    phone TEXT, major INTEGER NOT NULL DEFAULT 0, area TEXT
  );
  CREATE TABLE IF NOT EXISTS spots (
    id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL,
    lat REAL NOT NULL, lng REAL NOT NULL, note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS spot_reports (
    spot_id INTEGER NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
    owner TEXT NOT NULL, created_at INTEGER NOT NULL,
    PRIMARY KEY (spot_id, owner)
  );
  CREATE TABLE IF NOT EXISTS spot_fixes (
    spot_id INTEGER NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
    owner TEXT NOT NULL, created_at INTEGER NOT NULL,
    PRIMARY KEY (spot_id, owner)
  );
  CREATE TABLE IF NOT EXISTS trips (id TEXT PRIMARY KEY, start INTEGER NOT NULL, data TEXT NOT NULL);
`);
{ // The places list always mirrors data/places.json.
  const rows = JSON.parse(fs.readFileSync(path.join(root, 'data', 'places.json'), 'utf8'));
  const add = db.prepare('INSERT INTO places VALUES (?,?,?,?,?,?,?,?)');
  db.exec('BEGIN; DELETE FROM places;');
  for (const p of rows) add.run(p.id, p.type, p.name, p.lat, p.lng, p.phone, p.major ? 1 : 0, p.area);
  db.exec('COMMIT');
}
const q = {
  places: db.prepare('SELECT * FROM places'),
  spots: db.prepare(`SELECT s.*, (SELECT COUNT(*) FROM spot_reports r WHERE r.spot_id = s.id) AS reports,
    EXISTS (SELECT 1 FROM spot_reports r WHERE r.spot_id = s.id AND r.owner = ?) AS mine,
    EXISTS (SELECT 1 FROM spot_fixes f WHERE f.spot_id = s.id AND f.owner = ?) AS saidFixed
    FROM spots s ORDER BY s.created_at DESC LIMIT 3000`),
  sameType: db.prepare('SELECT * FROM spots WHERE type = ? AND abs(lat - ?) < 0.0003 AND abs(lng - ?) < 0.0003'),
  addSpot: db.prepare('INSERT INTO spots (type, lat, lng, note, created_at) VALUES (?,?,?,?,?)'),
  addReport: db.prepare('INSERT OR IGNORE INTO spot_reports VALUES (?,?,?)'),
  dropReport: db.prepare('DELETE FROM spot_reports WHERE spot_id = ? AND owner = ?'),
  spot: db.prepare('SELECT id FROM spots WHERE id = ?'),
  isReporter: db.prepare('SELECT 1 FROM spot_reports WHERE spot_id = ? AND owner = ?'),
  addFix: db.prepare('INSERT OR IGNORE INTO spot_fixes VALUES (?,?,?)'),
  countFixes: db.prepare('SELECT COUNT(*) AS n FROM spot_fixes WHERE spot_id = ?'),
  clearFixes: db.prepare('DELETE FROM spot_fixes WHERE spot_id = ?'),
  dropSpot: db.prepare('DELETE FROM spots WHERE id = ?'),
  saveTrip: db.prepare('INSERT INTO trips VALUES (?,?,?) ON CONFLICT (id) DO UPDATE SET data = excluded.data'),
  trip: db.prepare('SELECT data FROM trips WHERE id = ?'),
  dropTrip: db.prepare('DELETE FROM trips WHERE id = ?'),
  dropOldTrips: db.prepare('DELETE FROM trips WHERE start < ?'),
  dropEmpty: db.prepare('DELETE FROM spots WHERE id = ? AND NOT EXISTS (SELECT 1 FROM spot_reports WHERE spot_id = ?)'),
};

/* ---------- helpers ---------- */
const owner = req => ownerOf(req.headers['x-device']);
const hits = new Map();
function limit(req, name, max, seconds) {
  const fwd = env.TRUST_PROXY === '1' ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() : '';
  const key = name + (fwd || req.socket.remoteAddress), now = Date.now();
  const recent = (hits.get(key) || []).filter(t => now - t < seconds * 1000);
  if (recent.length >= max) throw new Problem(429, 'too_many');
  recent.push(now); hits.set(key, recent);
}
setInterval(() => { const old = Date.now() - 3600e3; for (const [k, v] of hits) if (v.at(-1) < old) hits.delete(k); }, 600e3).unref();
async function body(req, max) {
  const parts = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > max) throw new Problem(413, 'too_big'); parts.push(c); }
  return Buffer.concat(parts);
}
function json(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

/* ---------- routes ---------- */
async function api(req, res, url) {
  const route = `${req.method} ${url.pathname}`;
  if (route === 'GET /api/config') return json(res, 200, { voice: voiceOn() });
  if (route === 'GET /api/places') return json(res, 200, q.places.all().map(p => ({ ...p, major: !!p.major })));
  if (route === 'GET /api/spots') return json(res, 200, q.spots.all(owner(req) || '', owner(req) || '').map(s => ({ ...s, mine: !!s.mine, saidFixed: !!s.saidFixed })));
  if (route === 'POST /api/voice') {
    const mime = audioType(req.headers['content-type']);
    limit(req, 'voice', 8, 60);
    return json(res, 200, await voiceMessage(await body(req, 6e6), mime));
  }

  if (route === 'POST /api/spots') {
    const me = owner(req);
    if (!me) throw new Problem(400, 'bad_request');
    limit(req, 'spot', 20, 600);
    const { type, lat, lng, note } = readSpot(await body(req, 5000));
    const now = Date.now();
    // The same problem marked again within 20 metres counts as one more report, not a new spot.
    const twin = type === 'other' ? null : q.sameType.all(type, lat, lng).find(s => metres(lat, lng, s.lat, s.lng) < 20);
    const id = twin ? twin.id : Number(q.addSpot.run(type, lat, lng, note, now).lastInsertRowid);
    q.addReport.run(id, me, now);
    q.clearFixes.run(id); // someone has just seen it, so it is not fixed
    return json(res, 201, { id, joined: !!twin });
  }
  const fix = req.method === 'POST' && url.pathname.match(/^\/api\/spots\/(\d+)\/fixed$/);
  if (fix) { // two people who did not report it must agree before it leaves the map
    const me = owner(req), id = Number(fix[1]);
    if (!me) throw new Problem(400, 'bad_request');
    limit(req, 'fixed', 20, 600);
    if (!q.spot.get(id)) throw new Problem(404, 'not_found');
    if (q.isReporter.get(id, me)) throw new Problem(403, 'own_spot');
    q.addFix.run(id, me, Date.now());
    const gone = q.countFixes.get(id).n >= 2;
    if (gone) q.dropSpot.run(id);
    return json(res, 200, { gone });
  }
  const del = req.method === 'DELETE' && url.pathname.match(/^\/api\/spots\/(\d+)$/);
  if (del) {
    const me = owner(req), id = Number(del[1]);
    if (!me || !q.dropReport.run(id, me).changes) throw new Problem(403, 'not_yours');
    q.dropEmpty.run(id, id);
    return json(res, 200, { ok: true });
  }
  if (route === 'POST /api/trips') { limit(req, 'newtrip', 20, 600); q.dropOldTrips.run(Date.now() - TRIP_LIFE); return json(res, 201, newTrip()); }
  if (route === 'PUT /api/trips') {
    limit(req, 'trip', 200, 60);
    const { id, trip } = readTrip(await body(req, 150000));
    if (trip) q.saveTrip.run(id, tripStart(id), JSON.stringify(trip)); else q.dropTrip.run(id);
    return json(res, 200, { ok: true });
  }
  if (route.startsWith('GET /api/trips/')) {
    const id = url.pathname.slice(11), row = tripAlive(id) && q.trip.get(id);
    if (!row) throw new Problem(404, 'not_found');
    return json(res, 200, { ...JSON.parse(row.data), now: Date.now() });
  }
  throw new Problem(404, 'not_found');
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const pub = path.join(root, 'public');
function file(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new Problem(405, 'not_allowed');
  let name; try { name = decodeURIComponent(url.pathname); } catch { throw new Problem(400, 'bad_request'); }
  const full = path.join(pub, name === '/' ? 'index.html' : name);
  if (!full.startsWith(pub + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) throw new Problem(404, 'not_found');
  res.writeHead(200, { 'content-type': TYPES[path.extname(full)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(full).pipe(res);
}

export const server = http.createServer(async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
  res.setHeader('permissions-policy', 'geolocation=(self), microphone=(self)');
  res.setHeader('content-security-policy', "default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'");
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) await api(req, res, url); else file(req, res, url);
  } catch (e) {
    if (!(e instanceof Problem)) console.error(e);
    if (res.headersSent) return res.destroy();
    json(res, e.status || 500, { error: e instanceof Problem ? e.message : 'server_error' });
  }
});
server.listen(PORT, HOST, () => console.log(`Mehfooz is running: http://localhost:${server.address().port}   voice notes: ${voiceOn() ? 'on' : 'off (no Gemini key yet)'}`));
