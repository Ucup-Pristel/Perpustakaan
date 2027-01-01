/**
 * ucup-edu-lib :: service Rust (rust/reader) harus menjawab SAMA dengan Express
 *
 * Express dan edulib-reader membaca database PostgreSQL sintetis yang sama, lalu
 * status dan body JSON mentah (termasuk urutan key) dibandingkan per request.
 * Butuh dua hal, kalau tidak ada maka dilewati:
 *   IMPORT_TEST_PG_ADMIN_URL  PostgreSQL lokal sekali pakai
 *   READER_BIN                hasil `cargo build --release` di rust/reader
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
const knexFactory = require('knex');

const ROOT = path.resolve(__dirname, '..');
const { IMPORT_TEST_PG_ADMIN_URL: ADMIN_URL, READER_BIN } = process.env;
const skip = ADMIN_URL && READER_BIN ? false : 'NOT VERIFIED: set IMPORT_TEST_PG_ADMIN_URL dan READER_BIN';
const DATABASE = `edulib_reader_${process.pid}`;

const TITLES = ['Dasar Pemasaran Digital', 'Algoritma & Struktur Data', 'Jaringan Komputer', 'Basis Data', 'Teknik Komputer S1',
  'Machine Learning untuk Pemula', 'Matematika Diskrit', 'Desain Grafis', 'Pemrograman C++', 'Sejarah É Naïve 😀'];
const QUERIES = ['komputer', 'computer', 'algoritme', 'pemasran', 'jaringn komputer', 'machine learning', 's1 tk', 'it', 'basis data', 'budi',
  'C++', 'é', '😀', 'zzzzqqqq', 'a', '100%', '%', '_', '\\', '  Desain   Grafis ', 'buku tentang algoritma dan struktur data untuk mahasiswa tahun pertama',
  'x'.repeat(130)];

const children = [];
let admin;
let db;

async function start(command, args, env, ready) {
  const child = spawn(command, args, { cwd: ROOT, env: { PATH: process.env.PATH, ...env }, stdio: ['ignore', 'ignore', 'inherit'] });
  children.push(child);
  for (let i = 0; i < 100; i += 1) {
    if (child.exitCode !== null) throw new Error(`${command} keluar dengan kode ${child.exitCode}`);
    if (await fetch(ready).then((r) => r.ok, () => false)) return;
    await new Promise((resolve) => { setTimeout(resolve, 100); });
  }
  throw new Error(`${command} tidak siap`);
}

test.after(async () => {
  for (const child of children) {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await new Promise((resolve) => { child.once('exit', resolve); });
    }
  }
  if (db) await db.destroy();
  if (admin) {
    await admin.raw('DROP DATABASE IF EXISTS ?? WITH (FORCE)', [DATABASE]);
    await admin.destroy();
  }
});

test('reader answers exactly like Express', { skip, timeout: 120000 }, async (t) => {
  admin = knexFactory({ client: 'pg', connection: ADMIN_URL, pool: { min: 0, max: 1 } });
  await admin.raw('CREATE DATABASE ??', [DATABASE]);
  const url = new URL(ADMIN_URL);
  const env = {
    DB_CLIENT: 'pg', DB_HOST: url.hostname, DB_PORT: url.port || '5432', DB_DATABASE: DATABASE,
    DB_USER: decodeURIComponent(url.username), DB_PASSWORD: decodeURIComponent(url.password),
    R2_PUBLIC_URL: 'https://cdn.test.local', JWT_SECRET: 'isolated-reader-parity-secret', NODE_ENV: 'production',
  };
  db = knexFactory({ client: 'pg', connection: { host: env.DB_HOST, port: env.DB_PORT, database: DATABASE, user: env.DB_USER, password: env.DB_PASSWORD } });
  const log = console.log;
  console.log = () => {};
  try {
    await db.migrate.latest({ directory: path.join(ROOT, 'database/migrations') });
  } finally { console.log = log; }

  await db('fields').insert([1, 2, 3].map((n) => ({ slug: `f${n}`, name: `Bidang ${n}`, sort_order: n })));
  await db('sub_fields').insert([1, 2, 3, 4, 5].map((n) => ({ field_id: 1 + (n % 3), slug: `s${n}`, name: `Sub ${n}` })));
  await db('contents').insert(Array.from({ length: 120 }, (_, n) => ({
    sub_field_id: n % 11 === 0 ? null : 1 + (n % 5),
    title: `${TITLES[n % TITLES.length]}${n % 3 ? ` ${n}` : ''}`,
    author: n % 4 ? `Budi ${n % 9}` : null,
    description: [null, '', ' ', 'Buku "pengantar"\nuntuk pemula\u0001', 'Contoh kasus dan latihan'][n % 5],
    source_url: n % 2 ? 'https://sumber.example/a' : null,
    file_url: [null, '', '/pdfs/a b.pdf', 'https://cdn.example/x.pdf'][n % 4],
    cover_url: [null, 'covers/a.png', 'http://cdn.example/x.png'][n % 3],
    tags: [null, '', '["umum","é"]', 'rusak', '{"a":1}', '[]'][n % 6],
    page_count: n % 2 ? n : null,
    is_featured: [null, true, false][n % 3],
    created_at: `2026-0${1 + (n % 9)}-11T22:33:44.${String(n).padStart(3, '0')}Z`,
    updated_at: n % 2 ? null : '2026-09-12T00:30:55Z',
    license: [null, 'CC-BY', 'public-domain'][n % 3],
    source_name: n % 5 ? null : 'Proyek Gutenberg',
    kind: n % 4 ? 'book' : 'journal',
    doi: n % 4 ? null : `10.5555/edulib.${n}`,
    publication: n % 4 ? null : 'Jurnal Uji',
    content_type: n % 7 ? 'pdf' : 'epub',
  })));
  await db.raw('ANALYZE');

  // Port tetap di luar 3000/3101 dan DI BAWAH rentang port ephemeral Linux
  // (32768-60999): koneksi keluar (misalnya pool PostgreSQL milik Express)
  // bisa memakai port dalam rentang itu sebagai port sumber, lalu reader gagal
  // bind dengan AddrInUse. Test CI berjalan berurutan.
  const ports = ['28411', '28412'];
  const bases = ports.map((port) => `http://127.0.0.1:${port}`);
  await start(process.execPath, ['backend/server.js'], { ...env, PORT: ports[0] }, `${bases[0]}/api/health`);
  await start(READER_BIN, [], { ...env, PORT: ports[1] }, `${bases[1]}/healthz`);

  let client = 0;
  const compare = async (target) => {
    client += 1;
    const [express, reader] = await Promise.all(bases.map(async (base) => {
      const res = await fetch(base + target, { headers: { 'X-Forwarded-For': `10.0.${client >> 8}.${client & 255}` } });
      return {
        status: res.status,
        type: res.headers.get('content-type'),
        // Dihitung sendiri oleh tiap proses, jadi tidak ikut dibandingkan.
        body: (await res.text()).replace(/"read_count":\d+/g, '"read_count":0'),
      };
    }));
    assert.deepEqual(reader, express, target);
    return express;
  };

  // Pencarian dulu: Express tidak memakai ORDER BY di sini, dan kenaikan
  // read_count dari route detail mengubah urutan baris fisik di PostgreSQL.
  await t.test('/api/search', async () => {
    let hits = 0;
    for (const q of QUERIES) hits += JSON.parse((await compare(`/api/search?q=${encodeURIComponent(q)}`)).body).meta.total;
    assert.ok(hits > 100, `hanya ${hits} hasil: data uji tidak menguji urutan`);
    for (const qs of ['', '?q=', '?q=%20', '?q=a&q=b', '?q[]=a', '/?q=budi', '?q=%E0%A4%A', '?q=a+b']) await compare(`/api/search${qs}`);
  });
  await t.test('/api/contents', async () => {
    for (const qs of ['', '/', '?page=2', '?page=2&limit=7', '?limit=100', '?limit=101', '?limit=0', '?limit=-1', '?limit=1.5', '?limit=', '?limit=%2007%20',
      '?page=0', '?page=100000', '?page=100001', '?page=1&page=2', '?page[]=1', '?page=abc', '?page=99999999999999999999',
      '?field_id=1', '?field_id=2&limit=5&page=2', '?field_id=999', '?field_id=0', '?field_id=', '?field_id=x', '?limit=3&_=1',
      '?kind=journal', '?kind=book&limit=5&page=2', '?kind=', '?kind=x', '?kind=journal&kind=book', '?kind[]=book', '?field_id=2&kind=journal', '?field_id=1&kind=x']) await compare(`/api/contents${qs}`);
  });
  await t.test('/api/contents/search', async () => {
    for (const q of QUERIES) await compare(`/api/contents/search?q=${encodeURIComponent(q)}`);
    for (const qs of ['', '?q=', '?q=%20', '?q=a&q=b', '?q=a&level=1', '?q=a&level=1,%202,9,x', '?q=a&level=9', '?q=a&level=', '?q=a&level=1&level=2',
      '?q=a&limit=3', '?q=a&limit=0', '?q=a&limit=101', '?q=UMUM']) await compare(`/api/contents/search${qs}`);
  });
  await t.test('/api/contents/:id', async () => {
    for (const id of [1, 2, 3, 4, 5, 6, 12, 13, 14, 120, 121, 0, -1, '1/', '%201', '1.5', 'abc', '99999999999']) await compare(`/api/contents/${id}`);
  });
  await t.test('read_count reaches the database in a batch', async () => {
    const before = (await db('contents').where('id', 50).first('read_count')).read_count;
    for (let i = 0; i < 3; i += 1) await fetch(`${bases[1]}/api/contents/50`);
    children[1].kill('SIGTERM'); // flush terakhir saat berhenti
    await new Promise((resolve) => { children[1].once('exit', resolve); });
    assert.equal((await db('contents').where('id', 50).first('read_count')).read_count, before + 3);
  });
});
