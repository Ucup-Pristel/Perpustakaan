'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ucup-media-urls-'));
process.env.DB_FILENAME = path.join(temp, 'media.db');
process.env.NODE_ENV = 'test';
execFileSync(process.execPath, ['node_modules/knex/bin/cli.js', 'migrate:latest'], { cwd: ROOT, env: process.env, stdio: 'pipe' });

const { parseArgs, rewriteUrl, main } = require('../scripts/rewrite-media-urls');
const db = require('../backend/models/db');

const OLD = 'https://pub-abc.r2.dev';
const NEW = 'https://media.edulib.id';

test.after(async () => { await db.destroy(); fs.rmSync(temp, { recursive: true, force: true }); });

test('parseArgs needs --from, an https target and two different bases', () => {
  assert.throws(() => parseArgs([], { R2_PUBLIC_URL: NEW }), /--from/);
  assert.throws(() => parseArgs(['--from', OLD], {}), /R2_PUBLIC_URL/);
  assert.throws(() => parseArgs(['--from', 'http://pub-abc.r2.dev'], { R2_PUBLIC_URL: NEW }), /https/);
  assert.throws(() => parseArgs(['--from', NEW + '/'], { R2_PUBLIC_URL: NEW }), /sama/);
  assert.deepEqual(parseArgs(['--from', OLD + '/', '--apply'], { R2_PUBLIC_URL: NEW }), { from: OLD, to: NEW, apply: true });
});

test('rewriteUrl only touches URLs under the old base', () => {
  assert.equal(rewriteUrl(`${OLD}/pdfs/a.pdf`, OLD, NEW), `${NEW}/pdfs/a.pdf`);
  assert.equal(rewriteUrl(`${OLD}.evil.com/a.pdf`, OLD, NEW), null);
  assert.equal(rewriteUrl('pdfs/relative.pdf', OLD, NEW), null);
  assert.equal(rewriteUrl(null, OLD, NEW), null);
});

test('dry-run changes nothing; --apply rewrites file_url and cover_url', async () => {
  const [{ id: field }] = await db('fields').insert({ slug: 'f', name: 'F' }).returning('id');
  const [{ id: sub }] = await db('sub_fields').insert({ field_id: field, slug: 's', name: 'S' }).returning('id');
  const base = { sub_field_id: sub, author: 'A', content_type: 'pdf' };
  await db('contents').insert([
    { ...base, title: 'Lama', file_url: `${OLD}/pdfs/a.pdf`, cover_url: `${OLD}/covers/a.jpg` },
    { ...base, title: 'Relatif', file_url: 'pdfs/b.pdf', cover_url: null },
    { ...base, title: 'Luar', file_url: 'https://example.org/c.pdf', cover_url: `${OLD}/covers/c.jpg` },
  ]);
  const log = console.log; console.log = () => {};
  try {
    assert.deepEqual(await main(['--from', OLD], { R2_PUBLIC_URL: NEW }, db), { changed: 0, planned: 2 });
    assert.equal((await db('contents').where({ title: 'Lama' }).first()).file_url, `${OLD}/pdfs/a.pdf`);
    assert.deepEqual(await main(['--from', OLD, '--apply'], { R2_PUBLIC_URL: NEW }, db), { changed: 2, planned: 2 });
  } finally { console.log = log; }
  const rows = Object.fromEntries((await db('contents').select('title', 'file_url', 'cover_url')).map(r => [r.title, r]));
  assert.deepEqual(rows.Lama, { title: 'Lama', file_url: `${NEW}/pdfs/a.pdf`, cover_url: `${NEW}/covers/a.jpg` });
  assert.deepEqual(rows.Relatif, { title: 'Relatif', file_url: 'pdfs/b.pdf', cover_url: null });
  assert.deepEqual(rows.Luar, { title: 'Luar', file_url: 'https://example.org/c.pdf', cover_url: `${NEW}/covers/c.jpg` });
});
