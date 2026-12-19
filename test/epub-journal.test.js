'use strict';

// Fase 8: EPUB dan jurnal.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ucup-epub-'));
process.env.DB_CLIENT = 'sqlite3';
process.env.DB_FILENAME = path.join(temp, 'epub.db');
process.env.JWT_SECRET = 'isolated-epub-test-secret';
process.env.R2_PUBLIC_URL = 'https://cdn.test.local';
process.env.NODE_ENV = 'test';
execFileSync(process.execPath, ['node_modules/knex/bin/cli.js', 'migrate:latest'], {
  cwd: path.resolve(__dirname, '..'), env: process.env, stdio: 'pipe',
});

const storage = require('../backend/utils/r2Uploader');
const folders = [];
storage.uploadToR2 = async (_p, _n, folder) => { folders.push(folder); return `https://cdn.test.local/${folder}/f${folders.length}`; };
storage.deleteFromR2 = async () => {};

const jwt = require('jsonwebtoken');
const app = require('../backend/server');
const db = require('../backend/models/db');

const ADMIN = jwt.sign({ id: 1, role: 'admin', sv: 0 }, process.env.JWT_SECRET);
const COMMUNITY = jwt.sign({ id: 2, role: 'community', sv: 0 }, process.env.JWT_SECRET);
// Cukup untuk verifyEpub: header ZIP lokal (30 byte) + entri "mimetype" tanpa kompresi.
const EPUB = () => {
  const header = Buffer.alloc(30);
  Buffer.from([0x50, 0x4b, 0x03, 0x04]).copy(header);
  header.writeUInt16LE(8, 26);
  return new Blob([Buffer.concat([header, Buffer.from('mimetypeapplication/epub+zip'), Buffer.from('rest')])], { type: 'application/epub+zip' });
};
const FAKE_ZIP = () => new Blob([Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(60)])], { type: 'application/epub+zip' });
const PDF = () => new Blob([Buffer.from('%PDF-1.4\n')], { type: 'application/pdf' });

let server;
let base;
const call = (method, url, token, body) => fetch(`${base}${url}`, {
  method,
  headers: { Authorization: `Bearer ${token}`, ...(body && !(body instanceof FormData) && { 'Content-Type': 'application/json' }) },
  body: body instanceof FormData ? body : body && JSON.stringify(body),
});
function form(files, fields) {
  const fd = new FormData();
  for (const [name, blob, filename] of files) fd.append(name, blob, filename);
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fd;
}

test.before(async () => {
  await db('users').insert([
    { id: 1, email: 'admin@test', password_hash: 'x', full_name: 'Admin', role: 'admin' },
    { id: 2, email: 'komunitas@test', password_hash: 'x', full_name: 'K', role: 'community' },
  ]);
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await db.destroy();
  fs.rmSync(temp, { recursive: true, force: true });
});

test('admin uploads an EPUB book; a fake EPUB and two files at once are refused', async () => {
  const bad = await call('POST', '/api/admin/upload', ADMIN, form([['epub', FAKE_ZIP(), 'x.epub']], { title: 'X' }));
  assert.equal(bad.status, 400);
  const both = await call('POST', '/api/admin/upload', ADMIN, form([['epub', EPUB(), 'a.epub'], ['pdf', PDF(), 'a.pdf']], { title: 'X' }));
  assert.equal(both.status, 400);
  assert.equal(folders.length, 0);

  const res = await call('POST', '/api/admin/upload', ADMIN, form([['epub', EPUB(), 'buku.epub']], { title: 'Buku EPUB' }));
  assert.equal(res.status, 201);
  const { data } = await res.json();
  assert.deepEqual(folders, ['epubs']);
  const row = await db('contents').where({ id: data.id }).first();
  assert.equal(row.content_type, 'epub');
  assert.equal(row.kind, 'book');
});

test('community journal submission keeps DOI, publication and abstract through approval', async () => {
  const invalid = await call('POST', '/api/submissions', COMMUNITY, form([['pdf', PDF(), 'a.pdf']], { title: 'A', license: 'CC-BY', kind: 'journal', doi: 'bukan-doi' }));
  assert.equal(invalid.status, 400);

  const res = await call('POST', '/api/submissions', COMMUNITY, form([['pdf', PDF(), 'a.pdf']], {
    title: 'Pengaruh Membaca', license: 'CC-BY', kind: 'journal', doi: 'https://doi.org/10.5555/edulib.1',
    publication: 'Jurnal Literasi', description: 'Abstrak penelitian.',
  }));
  assert.equal(res.status, 201);
  const { id } = (await res.json()).data;
  const review = await call('POST', '/api/submissions/review', ADMIN, { ids: [id], action: 'approve' });
  assert.equal(review.status, 200);

  const journals = await (await fetch(`${base}/api/contents?kind=journal`)).json();
  assert.equal(journals.meta.total, 1);
  const article = journals.data[0];
  assert.equal(article.doi, '10.5555/edulib.1');
  assert.equal(article.publication, 'Jurnal Literasi');
  assert.equal(article.description, 'Abstrak penelitian.');
  assert.equal(article.content_type, 'pdf');

  const books = await (await fetch(`${base}/api/contents?kind=book`)).json();
  assert.deepEqual(books.data.map(b => b.title), ['Buku EPUB']);
  assert.equal((await fetch(`${base}/api/contents?kind=majalah`)).status, 400);
  assert.equal((await fetch(`${base}/api/contents?kind=book&kind=journal`)).status, 400);
});

test('EPUB reading progress stores a percentage and the CFI position', async () => {
  const save = await call('POST', '/api/activity/reading-progress', ADMIN, { content_id: 1, last_page: 42, position: 'epubcfi(/6/4!/4/2/1:0)' });
  assert.equal(save.status, 200);
  const got = await (await call('GET', '/api/activity/reading-progress/1', ADMIN)).json();
  assert.equal(got.data.last_page_read, 42);
  assert.equal(got.data.position, 'epubcfi(/6/4!/4/2/1:0)');
  assert.equal((await call('POST', '/api/activity/reading-progress', ADMIN, { content_id: 1, last_page: 1, position: 5 })).status, 400);
});
