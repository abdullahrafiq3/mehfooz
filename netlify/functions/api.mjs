// The online back end. Same rules as server.mjs, but spots are kept in Netlify Blobs instead of SQLite.
import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import places from '../../data/places.json' with { type: 'json' };
import { Problem, ownerOf, metres, readSpot, newTrip, readTrip, tripAlive, voiceOn, audioType, voiceMessage } from '../../shared.mjs';

const store = () => getStore({ name: 'mehfooz', consistency: 'strong' });
// Every spot, report and "it is fixed" is a file of its own, so people saving at the same moment cannot overwrite each other:
//   spot/<id> = the spot, own/<id>/<who> = reported by, fix/<id>/<who> = says it is fixed
const trips = () => getStore({ name: 'mehfooz-trips', consistency: 'strong' }); // one file per journey, written only by its own phone
const known = new Map(); // a spot never changes after it is saved, so it is read only once
async function load() {
  const { blobs } = await store().list(), all = new Map();
  for (const { key } of blobs) if (key.startsWith('spot/')) all.set(Number(key.slice(5)), { owners: [], fixes: [] });
  for (const { key } of blobs) {
    const [kind, id, who] = key.split('/'), s = all.get(Number(id));
    if (s && kind === 'own') s.owners.push(who);
    if (s && kind === 'fix') s.fixes.push(who);
  }
  for (const id of known.keys()) if (!all.has(id)) known.delete(id);
  const todo = [...all.keys()].filter(id => !known.has(id));
  for (let i = 0; i < todo.length; i += 25) await Promise.all(todo.slice(i, i + 25).map(async id => {
    const spot = await store().get('spot/' + id, { type: 'json' });
    if (spot) known.set(id, spot);
  }));
  return [...all].filter(([id]) => known.has(id)).map(([id, s]) => ({ id, ...known.get(id), ...s })).sort((a, b) => b.id - a.id);
}
const forget = keys => Promise.all(keys.map(k => store().delete(k)));
async function removeSpot(s) {
  await store().delete('spot/' + s.id); // first, so it leaves the map at once
  await forget([...s.owners.map(o => `own/${s.id}/${o}`), ...s.fixes.map(o => `fix/${s.id}/${o}`)]);
}
const hits = new Map();
function limit(key, max, seconds) {
  const now = Date.now(), recent = (hits.get(key) || []).filter(t => now - t < seconds * 1000);
  if (recent.length >= max) throw new Problem(429, 'too_many');
  if (hits.size > 5000) hits.clear();
  recent.push(now); hits.set(key, recent);
}
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

async function route(req, ip) {
  const { pathname } = new URL(req.url), r = req.method + ' ' + pathname, me = ownerOf(req.headers.get('x-device'));
  if (r === 'GET /api/config') return json(200, { voice: voiceOn() });
  if (r === 'GET /api/places') return json(200, places);
  if (r === 'GET /api/spots') {
    return json(200, (await load()).map(({ owners, fixes, ...s }) => ({ ...s, reports: owners.length, mine: owners.includes(me), saidFixed: fixes.includes(me) })));
  }
  if (r === 'POST /api/voice') {
    const mime = audioType(req.headers.get('content-type'));
    limit('voice' + ip, 20, 60);
    return json(200, await voiceMessage(Buffer.from(await req.arrayBuffer()), mime));
  }
  if (r === 'POST /api/spots') {
    if (!me) throw new Problem(400, 'bad_request');
    limit('spot' + me, 20, 600); limit('spots' + ip, 100, 600);
    const text = await req.text(); if (text.length > 5000) throw new Problem(413, 'too_big');
    const spot = readSpot(text);
    const spots = await load();
    const twin = spot.type === 'other' ? null : spots.find(s => s.type === spot.type && metres(spot.lat, spot.lng, s.lat, s.lng) < 20);
    if (twin) {
      await store().set(`own/${twin.id}/${me}`, '1');
      await forget(twin.fixes.map(o => `fix/${twin.id}/${o}`));
      return json(201, { id: twin.id, joined: true });
    }
    if (spots.length >= 1000) throw new Problem(503, 'full');
    const now = Date.now(), id = now * 4000 + crypto.randomInt(4000); // time first, so newer spots have bigger numbers
    await store().set(`own/${id}/${me}`, '1');
    await store().setJSON('spot/' + id, { ...spot, created_at: now });
    return json(201, { id, joined: false });
  }
  if (r === 'POST /api/trips') {
    limit('newtrip' + ip, 60, 600);
    const { blobs } = await trips().list();
    await Promise.all(blobs.filter(b => !tripAlive(b.key)).slice(0, 50).map(b => trips().delete(b.key)));
    return json(201, newTrip());
  }
  if (r === 'PUT /api/trips') {
    const text = await req.text(); if (text.length > 150000) throw new Problem(413, 'too_big');
    const { id, trip } = readTrip(text);
    limit('trip' + id, 30, 60);
    if (trip) await trips().setJSON(id, trip); else await trips().delete(id);
    return json(200, { ok: true });
  }
  if (r.startsWith('GET /api/trips/')) {
    const id = pathname.slice(11), trip = tripAlive(id) && await trips().get(id, { type: 'json' });
    if (!trip) throw new Problem(404, 'not_found');
    return json(200, { ...trip, now: Date.now() });
  }
  const m = pathname.match(/^\/api\/spots\/(\d+)(\/fixed)?$/), id = Number(m?.[1]);
  if (m && m[2] && req.method === 'POST') {
    if (!me) throw new Problem(400, 'bad_request');
    limit('fixed' + me, 20, 600); limit('fixes' + ip, 100, 600);
    const s = (await load()).find(x => x.id === id);
    if (!s) throw new Problem(404, 'not_found');
    if (s.owners.includes(me)) throw new Problem(403, 'own_spot');
    await store().set(`fix/${id}/${me}`, '1');
    const after = (await load()).find(x => x.id === id); // look again, in case two people pressed together
    if (after && after.fixes.length < 2) return json(200, { gone: false });
    if (after) await removeSpot(after);
    return json(200, { gone: true });
  }
  if (m && !m[2] && req.method === 'DELETE') {
    const s = (await load()).find(x => x.id === id);
    if (!me || !s?.owners.includes(me)) throw new Problem(403, 'not_yours');
    if (s.owners.length > 1) await forget([`own/${id}/${me}`]); else await removeSpot(s);
    return json(200, { ok: true });
  }
  throw new Problem(404, 'not_found');
}
export default async (req, context) => {
  try { return await route(req, context?.ip || ''); } catch (e) {
    if (!(e instanceof Problem)) console.error(e);
    return json(e.status || 500, { error: e instanceof Problem ? e.message : 'server_error' });
  }
};
export const config = { path: '/api/*' };
