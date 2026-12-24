import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';

// A stand-in for Gemini, so tests are free and need no key.
let seen, reply;
const fake = http.createServer(async (req, res) => {
  let s = ''; for await (const c of req) s += c;
  seen = { key: req.headers['x-goog-api-key'], body: JSON.parse(s) };
  res.writeHead(reply ? 200 : 500, { 'content-type': 'application/json' });
  res.end(JSON.stringify(reply ? { steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: JSON.stringify(reply) }] }] } : { error: { message: 'down' } }));
}).listen(0);
await once(fake, 'listening');
Object.assign(process.env, { DB_FILE: ':memory:', PORT: '0', HOST: '127.0.0.1', GEMINI_API_KEY: 'test-key', GEMINI_URL: `http://127.0.0.1:${fake.address().port}` });
const { server } = await import('./server.mjs');
if (!server.listening) await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;
after(() => { for (const s of [server, fake]) { s.close(); s.closeAllConnections(); } });
const A = 'a'.repeat(32), B = 'b'.repeat(32);
const add = (o, who = A) => fetch(base + '/api/spots', { method: 'POST', headers: { 'x-device': who }, body: JSON.stringify({ type: 'manhole', lat: 24.86, lng: 67.01, note: '', ...o }) });
const list = who => fetch(base + '/api/spots', { headers: { 'x-device': who } }).then(r => r.json());

test('places are real Karachi entries', async () => {
  const p = await (await fetch(base + '/api/places')).json();
  assert.ok(p.filter(x => x.type === 'hospital').length > 300 && p.filter(x => x.type === 'police').length > 60);
});
test('spots: add, join a duplicate, remove only your own', async () => {
  const one = await (await add({ note: 'near the school' })).json();
  const two = await (await add({ lat: 24.86005 }, B)).json();
  assert.equal(two.joined, true); assert.equal(two.id, one.id);
  let s = await list(B); assert.equal(s.length, 1); assert.equal(s[0].reports, 2); assert.equal('owner' in s[0], false);
  const del = who => fetch(`${base}/api/spots/${one.id}`, { method: 'DELETE', headers: { 'x-device': who } });
  assert.equal((await del('c'.repeat(32))).status, 403);
  assert.equal((await del(A)).status, 200); assert.equal((await list(B)).length, 1);
  assert.equal((await del(B)).status, 200); assert.equal((await list(B)).length, 0);
});
test('a spot leaves the map when two other people say it is fixed', async () => {
  const { id } = await (await add({ lat: 24.9 })).json(), C = 'c'.repeat(32);
  const fixed = who => fetch(`${base}/api/spots/${id}/fixed`, { method: 'POST', headers: { 'x-device': who } });
  assert.equal((await fixed(A)).status, 403);
  assert.deepEqual(await (await fixed(B)).json(), { gone: false });
  assert.deepEqual(await (await fixed(B)).json(), { gone: false }); // the same person twice counts once
  assert.equal((await list(B))[0].saidFixed, true);
  await add({ lat: 24.9 }); assert.equal((await list(B))[0].saidFixed, false); // seen again, so start over
  await fixed(B); assert.deepEqual(await (await fixed(C)).json(), { gone: true });
  assert.equal((await list(A)).length, 0); assert.equal((await fixed(C)).status, 404);
});
test('bad spots are refused', async () => {
  for (const o of [{ lat: 31.5, lng: 74.3 }, { type: 'x' }, { lat: '24.8' }]) assert.equal((await add(o)).status, 400);
});
test('private files are not served', async () => {
  for (const u of ['/.env', '/server.mjs', '/..%2f.env', '/..%5cserver.mjs', '/data/mehfooz.db']) assert.equal((await fetch(base + u)).status, 404, u);
});
test('voice note becomes a message, and failures are clear', async () => {
  const send = () => fetch(base + '/api/voice', { method: 'POST', headers: { 'content-type': 'audio/webm;codecs=opus' }, body: Buffer.alloc(2000) });
  reply = { understood: true, english: 'I had an accident.', urdu: 'میرا حادثہ ہوا ہے۔', service: 'ambulance' };
  assert.deepEqual(await (await send()).json(), { en: reply.english, ur: reply.urdu, service: 'ambulance' });
  assert.equal(seen.key, 'test-key'); assert.equal(seen.body.store, false); assert.equal(seen.body.input[1].mime_type, 'audio/webm');
  reply = { understood: false, english: '', urdu: '', service: 'none' }; assert.equal((await send()).status, 422);
  reply = null; assert.equal((await send()).status, 502);
});

test('a journey can be followed by its link and changed only with its key', async () => {
  const ask = (m, p, b) => fetch(base + p, { method: m, body: b && JSON.stringify(b) });
  const { id, key, start } = await (await ask('POST', '/api/trips')).json();
  assert.equal((await ask('GET', '/api/trips/' + id)).status, 404); // nothing to see before the first point
  const points = [[24.86, 67.01, start], [24.87, 67.02, start + 1]], save = o => ask('PUT', '/api/trips', { key, start, points, seen: start + 1, done: false, ...o });
  assert.equal((await save()).status, 200);
  const seen = await (await ask('GET', '/api/trips/' + id)).json();
  assert.deepEqual(seen.points, points); assert.equal(seen.done, false); assert.equal('key' in seen, false);
  assert.equal((await save({ key: 'f'.repeat(32), done: true })).status, 200); // another key is another journey
  assert.equal((await (await ask('GET', '/api/trips/' + id)).json()).done, false);
  for (const bad of [{ points: [] }, { points: [[95, 67, start]] }, { points: [['24', 67, start]] }, { points: Array(1501).fill(points[0]) }, { key: 'x' }, { seen: start + 9e6 }, { start: start + 9e6 }]) assert.equal((await save(bad)).status, 400);
  assert.equal((await save({ start: start - 25 * 3600e3 })).status, 404); // older than 24 hours
  assert.equal((await ask('GET', '/api/trips/' + (start - 25 * 3600e3).toString(36) + id.slice(8))).status, 404);
  await save({ done: true }); assert.equal((await (await ask('GET', '/api/trips/' + id)).json()).done, true);
  await ask('PUT', '/api/trips', { key, start, remove: true });
  assert.equal((await ask('GET', '/api/trips/' + id)).status, 404);
});
test('a flooded place can be marked, an unknown kind cannot', async () => {
  const r = await add({ type: 'water', lat: 24.95 }); assert.equal(r.status, 201);
  assert.ok((await list(A)).some(s => s.type === 'water')); assert.equal((await add({ type: 'fire' })).status, 400);
  await fetch(`${base}/api/spots/${(await r.json()).id}`, { method: 'DELETE', headers: { 'x-device': A } });
});
