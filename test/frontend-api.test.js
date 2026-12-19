'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Native data-URL module: substitute Vite env only, execute actual API implementation.
const source = fs.readFileSync(path.resolve(__dirname, '../frontend/src/lib/api.js'), 'utf8')
  .replaceAll('import.meta.env', '({ DEV: true })');
const load = () => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

test('login 401 preserves credential error and does not expire another session', async t => {
  const api = await load();
  let unauthorized = 0;
  api.setUnauthorizedHandler(() => unauthorized++);
  t.after(() => api.setUnauthorizedHandler(null));
  t.mock.method(global, 'fetch', async () => Response.json({ message: 'Email atau password salah' }, { status: 401 }));
  await assert.rejects(api.apiFetch('/api/auth/login', { method: 'POST', body: '{}' }), { message: 'Email atau password salah', status: 401 });
  assert.equal(unauthorized, 0);
});

test('authenticated 401 identifies failed token; public errors never trigger logout', async t => {
  const api = await load();
  const tokens = [];
  api.setUnauthorizedHandler(token => tokens.push(token));
  t.after(() => api.setUnauthorizedHandler(null));
  t.mock.method(global, 'fetch', async () => Response.json({ message: 'Denied' }, { status: 401 }));
  await assert.rejects(api.apiFetch('/api/activity/summary', { token: 'old-session' }), { status: 401 });
  assert.deepEqual(tokens, ['old-session']);
});

test('API preserves aborts, rate limits, JSON and multipart boundaries', async t => {
  const api = await load();
  const calls = [];
  const fetchMock = t.mock.method(global, 'fetch', async (url, options) => { calls.push({ url, options }); return Response.json({ data: [] }); });
  await api.apiFetch('/api/test', { method: 'POST', body: '{}' });
  assert.equal(calls[0].options.headers['Content-Type'], 'application/json');
  await api.apiFetch('/api/test', { method: 'POST', body: new FormData() });
  assert.equal(calls[1].options.headers['Content-Type'], undefined);
  fetchMock.mock.mockImplementation(async () => { throw new DOMException('Aborted', 'AbortError'); });
  await assert.rejects(api.apiFetch('/api/test'), { name: 'AbortError' });
  fetchMock.mock.mockImplementation(async () => new Response('', { status: 429 }));
  await assert.rejects(api.apiFetch('/api/test'), { status: 429 });
});

test('catalog write bypasses public read caches in this browser for 5 minutes', async t => {
  const api = await load();
  const store = new Map();
  const previous = Object.getOwnPropertyDescriptor(global, 'localStorage');
  Object.defineProperty(global, 'localStorage', {
    configurable: true,
    value: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
  });
  t.after(() => (previous ? Object.defineProperty(global, 'localStorage', previous) : delete global.localStorage));
  const urls = [];
  t.mock.method(global, 'fetch', async url => { urls.push(url); return Response.json({ data: [] }); });

  await api.apiFetch('/api/contents?limit=12&page=1');
  assert.equal(urls.at(-1), '/api/contents?limit=12&page=1');

  // Non-catalog writes and failed writes do not mark anything.
  await api.apiFetch('/api/activity/notes', { method: 'POST', token: 't', body: '{}' });
  assert.equal(store.size, 0);

  await api.apiFetch('/api/submissions/review', { method: 'POST', token: 't', body: '{}' });
  const changedAt = Number(store.get('edulib_catalog_changed_at'));
  assert.ok(changedAt > 0);

  await api.apiFetch('/api/contents?limit=12&page=1');
  assert.equal(urls.at(-1), `/api/contents?limit=12&page=1&fresh=${changedAt}`);
  await api.apiFetch('/api/fields');
  assert.equal(urls.at(-1), `/api/fields?fresh=${changedAt}`);
  await api.apiFetch('/api/activity/summary', { token: 't' });
  assert.equal(urls.at(-1), '/api/activity/summary');

  assert.equal(api.withCatalogFreshness('/api/search?q=a', 'GET', changedAt + api.CATALOG_FRESH_MS + 1), '/api/search?q=a');
  assert.equal(api.withCatalogFreshness('/api/contents', 'POST', changedAt), '/api/contents');
});
