'use strict';

// Fase 6: kiriman Community, antrean review admin, lisensi di katalog.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ucup-submissions-'));
process.env.DB_CLIENT = 'sqlite3';
process.env.DB_FILENAME = path.join(temp, 'submissions.db');
process.env.JWT_SECRET = 'isolated-submissions-test-secret';
process.env.R2_PUBLIC_URL = 'https://cdn.test.local';
process.env.NODE_ENV = 'test';
execFileSync(process.execPath, ['node_modules/knex/bin/cli.js', 'migrate:latest'], {
  cwd: path.resolve(__dirname, '..'), env: process.env, stdio: 'pipe',
});

const storage = require('../backend/utils/r2Uploader');
const uploads = [];
const deletes = [];
storage.uploadToR2 = async (_p, _n, folder) => {
  const url = `https://cdn.test.local/${folder}/f${uploads.length}.bin`;
  uploads.push(url);
  return url;
};
storage.deleteFromR2 = async (url) => { deletes.push(url); };

const jwt = require('jsonwebtoken');
const app = require('../backend/server');
const db = require('../backend/models/db');

const sign = (id, role) => jwt.sign({ id, role, sv: 0 }, process.env.JWT_SECRET);
const ADMIN = sign(1, 'admin');
const COMMUNITY = sign(2, 'community');
const MEMBER = sign(3, 'member');
const PDF = () => new Blob([Buffer.from('%PDF-1.4\n%test\n')], { type: 'application/pdf' });

let server;
let base;
const call = (method, url, token, body) => fetch(`${base}${url}`, {
  method,
  headers: { Authorization: `Bearer ${token}`, ...(body && !(body instanceof FormData) && { 'Content-Type': 'application/json' }) },
  body: body instanceof FormData ? body : body && JSON.stringify(body),
});
function bookForm(fields) {
  const form = new FormData();
  form.append('pdf', PDF(), 'buku.pdf');
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return form;
}

test.before(async () => {
  await db('users').insert([
    { id: 1, email: 'admin@test', password_hash: 'x', full_name: 'Admin', role: 'admin' },
    { id: 2, email: 'komunitas@test', password_hash: 'x', full_name: 'Komunitas', role: 'community' },
    { id: 3, email: 'member@test', password_hash: 'x', full_name: 'Member', role: 'member' },
  ]);
  await db('fields').insert({ id: 1, slug: 'f', name: 'F' });
  await db('sub_fields').insert({ id: 1, field_id: 1, slug: 's', name: 'S' });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await db.destroy();
  fs.rmSync(temp, { recursive: true, force: true });
});

test('license list is public', async () => {
  const body = await (await fetch(`${base}/api/submissions/meta`)).json();
  assert.ok(body.data.licenses.some(l => l.code === 'public-domain'));
});

test('members cannot submit; a license is required', async () => {
  assert.equal((await call('POST', '/api/submissions', MEMBER, bookForm({ title: 'X', license: 'CC0' }))).status, 403);
  const noLicense = await call('POST', '/api/submissions', COMMUNITY, bookForm({ title: 'X' }));
  assert.equal(noLicense.status, 400);
  assert.equal(uploads.length, 0, 'nothing uploaded when metadata is invalid');
});

test('community submission waits in the queue and stays out of the catalog', async () => {
  const res = await call('POST', '/api/submissions', COMMUNITY, bookForm({
    title: 'Alice di Negeri Ajaib', author: 'Lewis Carroll', license: 'public-domain',
    source_name: 'Proyek Gutenberg', source_url: 'https://www.gutenberg.org/ebooks/11', sub_field_id: '1', tags: 'Fiksi, klasik',
  }));
  assert.equal(res.status, 201);
  const { data } = await res.json();
  assert.equal(data.status, 'pending');

  const catalog = await (await fetch(`${base}/api/contents`)).json();
  assert.equal(catalog.meta.total, 0);

  const mine = await (await call('GET', '/api/submissions/mine', COMMUNITY)).json();
  assert.deepEqual(mine.data.map(s => [s.title, s.status]), [['Alice di Negeri Ajaib', 'pending']]);

  assert.equal((await call('GET', '/api/submissions/queue', COMMUNITY)).status, 403);
  const queue = await (await call('GET', '/api/submissions/queue', ADMIN)).json();
  assert.equal(queue.data.length, 1);
  assert.equal(queue.data[0].submitter_email, 'komunitas@test');
  assert.deepEqual(queue.data[0].tags, ['fiksi', 'klasik']);
});

test('admin edits metadata, then bulk-approves into the catalog with license and source', async () => {
  const second = await call('POST', '/api/submissions', COMMUNITY, bookForm({ title: 'Buku Kedua', license: 'CC-BY' }));
  const secondId = (await second.json()).data.id;

  assert.equal((await call('PATCH', '/api/submissions/1', ADMIN, { license: 'bajakan' })).status, 400);
  assert.equal((await call('PATCH', '/api/submissions/1', ADMIN, { title: 'Petualangan Alice' })).status, 200);

  const res = await call('POST', '/api/submissions/review', ADMIN, { ids: [1, secondId], action: 'approve' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.data.approved, [1, secondId]);

  const catalog = await (await fetch(`${base}/api/contents`)).json();
  assert.equal(catalog.meta.total, 2);
  const alice = catalog.data.find(c => c.title === 'Petualangan Alice');
  assert.equal(alice.license, 'public-domain');
  assert.equal(alice.source_name, 'Proyek Gutenberg');
  assert.equal(alice.source_url, 'https://www.gutenberg.org/ebooks/11');
  assert.deepEqual(alice.tags, ['fiksi', 'klasik']);

  const again = await (await call('POST', '/api/submissions/review', ADMIN, { ids: [1], action: 'reject' })).json();
  assert.deepEqual(again.data.skipped, [{ id: 1, reason: 'sudah approved' }]);
});

test('reject keeps the record, deletes the files and shows the note to the sender', async () => {
  const res = await call('POST', '/api/submissions', COMMUNITY, bookForm({ title: 'Tidak Jelas', license: 'CC0' }));
  const id = (await res.json()).data.id;
  const fileUrl = uploads.at(-1);
  const review = await call('POST', '/api/submissions/review', ADMIN, { ids: [id], action: 'reject', note: 'Sumber tidak bisa dicek' });
  assert.equal(review.status, 200);
  assert.ok(deletes.includes(fileUrl));
  const mine = await (await call('GET', '/api/submissions/mine', COMMUNITY)).json();
  const row = mine.data.find(s => s.id === id);
  assert.equal(row.status, 'rejected');
  assert.equal(row.review_note, 'Sumber tidak bisa dicek');
});

test('review input is validated', async () => {
  assert.equal((await call('POST', '/api/submissions/review', ADMIN, { ids: [], action: 'approve' })).status, 400);
  assert.equal((await call('POST', '/api/submissions/review', ADMIN, { ids: [1], action: 'publish' })).status, 400);
});

test('admin can grant the community role', async () => {
  const res = await call('PATCH', '/api/admin/users/3/role', ADMIN, { role: 'community' });
  assert.equal(res.status, 200);
  assert.equal((await db('users').where({ id: 3 }).first()).role, 'community');
});
