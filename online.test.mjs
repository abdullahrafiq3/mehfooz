// Tests the online back end against Netlify's own local Blobs server.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BlobsServer } from '@netlify/blobs/server';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mehfooz-'));
const blobs = new BlobsServer({ directory, token: 'test' });
const { port } = await blobs.start();
after(async () => { await blobs.stop(); fs.rmSync(directory, { recursive: true, force: true }); });
const edgeURL = `http://localhost:${port}`;
process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL, uncachedEdgeURL: edgeURL, token: 'test', siteID: 'test' })).toString('base64');
Object.assign(process.env, { GEMINI_API_KEY: 'added-by-netlify', GOOGLE_GEMINI_BASE_URL: 'http://127.0.0.1:1' }); // must stay unused
const { default: api } = await import('./netlify/functions/api.mjs');

const id = c => c.repeat(32), [A, B, C] = ['a', 'b', 'c'].map(id);
const call = (method, url, who, body) => api(new Request('http://x' + url, { method, headers: who ? { 'x-device': who } : {}, body: body && JSON.stringify(body) }), { ip: '1.1.1.1' });
const spot = { type: 'manhole', lat: 24.86, lng: 67.01, note: 'near the school' };

test('online: spots work the same as on the local server', async () => {
  assert.deepEqual(await (await call('GET', '/api/spots', A)).json(), []);
  const one = await (await call('POST', '/api/spots', A, spot)).json();
  assert.equal((await (await call('POST', '/api/spots', B, spot)).json()).joined, true);
  const [s] = await (await call('GET', '/api/spots', B)).json();
  assert.equal(s.reports, 2); assert.equal(s.mine, true); assert.equal('owners' in s || 'fixes' in s, false);
  assert.equal((await call('POST', `/api/spots/${one.id}/fixed`, A)).status, 403);
  assert.equal((await (await call('POST', `/api/spots/${one.id}/fixed`, C)).json()).gone, false);
  assert.equal((await (await call('POST', `/api/spots/${one.id}/fixed`, id('d'))).json()).gone, true);
  const two = await (await call('POST', '/api/spots', A, spot)).json();
  assert.equal((await call('DELETE', `/api/spots/${two.id}`, C)).status, 403);
  assert.equal((await call('DELETE', `/api/spots/${two.id}`, A)).status, 200);
  assert.equal((await call('POST', '/api/spots', A, { ...spot, lat: 31 })).status, 400);
  assert.equal((await call('POST', '/api/voice', A)).status, 503);
  assert.deepEqual(await (await call('GET', '/api/config')).json(), { voice: false });
});
test('online: people marking at the same moment do not lose each other\'s spots', async () => {
  const all = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(n => call('POST', '/api/spots', A, { ...spot, lat: 24.86 + n / 100 })));
  assert.ok(all.every(r => r.status === 201), all.map(r => r.status).join());
  assert.equal((await (await call('GET', '/api/spots', A)).json()).length, 8);
});
test('online: two people saying "fixed" at the same moment removes the spot', async () => {
  const s = await (await call('POST', '/api/spots', A, { ...spot, lat: 25 })).json();
  await Promise.all([B, C].map(who => call('POST', `/api/spots/${s.id}/fixed`, who)));
  assert.equal((await (await call('GET', '/api/spots', A)).json()).some(x => x.id === s.id), false);
});

test('online: a journey can be followed by its link and changed only with its key', async () => {
  const ask = (m, p, b) => call(m, p, null, b);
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
