'use strict';

/**
 * Favorit dan daftar progress baca (Fase 4): butuh login, terpisah per user,
 * idempoten, dan baris yang dikembalikan memakai URL publik yang sama dengan
 * katalog.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ucup-favorites-'));
process.env.DB_FILENAME = path.join(temp, 'favorites.db');
process.env.JWT_SECRET = 'isolated-favorites-test-secret';
process.env.R2_PUBLIC_URL = 'https://cdn.test.local';
process.env.NODE_ENV = 'test';
execFileSync(process.execPath, ['node_modules/knex/bin/cli.js', 'migrate:latest'], {
  cwd: path.resolve(__dirname, '..'), env: process.env, stdio: 'pipe',
});

const app = require('../backend/server');
const db = require('../backend/models/db');
const jwt = require('jsonwebtoken');

let server;
let base;
const token = (id) => jwt.sign({ id, role: 'member' }, process.env.JWT_SECRET);
const request = async (url, { method = 'GET', body, auth } = {}) => {
  const res = await fetch(`${base}${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};

test.before(async () => {
  await db('users').insert([
    { id: 1, email: 'a@fav.test', password_hash: 'x', full_name: 'A' },
    { id: 2, email: 'b@fav.test', password_hash: 'x', full_name: 'B' },
  ]);
  await db('contents').insert([
    { id: 1, title: 'Satu', content_type: 'pdf', file_url: '/pdfs/1.pdf', cover_url: '/covers/1.png' },
    { id: 2, title: 'Dua', content_type: 'pdf', file_url: 'https://x.test/2.pdf' },
    { id: 3, title: 'Tiga' },
  ]);
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await db.destroy();
  fs.rmSync(temp, { recursive: true, force: true });
});

test('favorites need login', async () => {
  for (const [url, method] of [['/api/activity/favorites', 'GET'], ['/api/activity/favorites/1', 'PUT'], ['/api/activity/favorites/1', 'DELETE'], ['/api/activity/reading-progress', 'GET']]) {
    assert.ok([401, 403].includes((await request(url, { method })).status), `${method} ${url}`);
  }
});

test('favorites are idempotent, per user, newest first, and use public URLs', async () => {
  const a = token(1);
  assert.equal((await request('/api/activity/favorites/1', { method: 'PUT', auth: a })).status, 200);
  await db('favorites').where({ user_id: 1, content_id: 1 }).update({ created_at: '2026-01-01T00:00:00.000Z' });
  assert.equal((await request('/api/activity/favorites/1', { method: 'PUT', auth: a })).status, 200);
  assert.equal((await request('/api/activity/favorites/2', { method: 'PUT', auth: a })).status, 200);
  assert.equal((await db('favorites').where({ user_id: 1 })).length, 2);

  const list = await request('/api/activity/favorites', { auth: a });
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.data.map(c => c.id), [2, 1]);
  assert.equal(list.body.data[1].cover_url, 'https://cdn.test.local/covers/1.png');
  assert.equal(list.body.data[1].file_url, 'https://cdn.test.local/pdfs/1.pdf');
  assert.deepEqual((await request('/api/activity/favorites', { auth: token(2) })).body.data, []);

  assert.equal((await request('/api/activity/favorites/1', { method: 'DELETE', auth: a })).status, 200);
  assert.equal((await request('/api/activity/favorites/1', { method: 'DELETE', auth: a })).status, 200);
  assert.deepEqual((await request('/api/activity/favorites', { auth: a })).body.data.map(c => c.id), [2]);
});

test('favorites reject invalid or missing content', async () => {
  const a = token(1);
  assert.equal((await request('/api/activity/favorites/999', { method: 'PUT', auth: a })).status, 404);
  for (const id of ['0', 'abc', '1.5']) {
    assert.equal((await request(`/api/activity/favorites/${id}`, { method: 'PUT', auth: a })).status, 400, id);
    assert.equal((await request(`/api/activity/favorites/${id}`, { method: 'DELETE', auth: a })).status, 400, id);
  }
});

test('deleting a book removes it from favorites', async () => {
  const [{ id }] = await db('contents').insert({ title: 'Hapus' }).returning('id');
  await request(`/api/activity/favorites/${id}`, { method: 'PUT', auth: token(2) });
  await db('contents').where({ id }).del();
  assert.deepEqual((await request('/api/activity/favorites', { auth: token(2) })).body.data, []);
});

test('reading-progress list returns the user\'s books with last_page, newest first', async () => {
  const b = token(2);
  await request('/api/activity/reading-progress', { method: 'POST', auth: b, body: { content_id: 1, last_page: 7 } });
  await db('reading_progress').where({ user_id: 2, content_id: 1 }).update({ updated_at: '2026-01-01T00:00:00.000Z' });
  await request('/api/activity/reading-progress', { method: 'POST', auth: b, body: { content_id: 2, last_page: 3 } });

  const list = await request('/api/activity/reading-progress', { auth: b });
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.data.map(c => [c.id, c.last_page]), [[2, 3], [1, 7]]);
  assert.equal(list.body.data[1].cover_url, 'https://cdn.test.local/covers/1.png');
  assert.deepEqual((await request('/api/activity/reading-progress', { auth: token(1) })).body.data, []);
});
