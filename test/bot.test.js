'use strict';

// Fase 7: bot pengumpul buku. Tanpa jaringan: HTTP, robots dan R2 di-stub.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ucup-bot-'));
process.env.DB_CLIENT = 'sqlite3';
process.env.DB_FILENAME = path.join(temp, 'bot.db');
process.env.NODE_ENV = 'test';
execFileSync(process.execPath, ['node_modules/knex/bin/cli.js', 'migrate:latest'], {
  cwd: path.resolve(__dirname, '..'), env: process.env, stdio: 'pipe',
});

const db = require('../backend/models/db');
const { parseRobots, isAllowed } = require('../bot/robots');
const archive = require('../bot/sources/internetArchive');
const { parseArgs, run } = require('../bot/run');
const { verifySignature } = require('../backend/helpers/uploads');
const { createSubmission, parseMetadata } = require('../backend/routes/submissions');

test.after(async () => { await db.destroy(); fs.rmSync(temp, { recursive: true, force: true }); });

test('robots.txt: specific agent group wins, longest rule wins, wildcards work', () => {
  const rules = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: EdulibBot\nDisallow: /private\nAllow: /private/ok\nDisallow: /*.zip$\n');
  assert.equal(isAllowed(rules, '/download/a.pdf'), true);
  assert.equal(isAllowed(rules, '/private/x'), false);
  assert.equal(isAllowed(rules, '/private/ok/x'), true);
  assert.equal(isAllowed(rules, '/a/b.zip'), false);
  assert.equal(isAllowed(parseRobots('User-agent: *\nDisallow: /\n'), '/x'), false);
  assert.equal(isAllowed(parseRobots(''), '/x'), true);
});

test('Internet Archive licenseurl mapping accepts only open licenses', () => {
  assert.equal(archive.licenseFromUrl('http://creativecommons.org/publicdomain/mark/1.0/'), 'public-domain');
  assert.equal(archive.licenseFromUrl('https://creativecommons.org/publicdomain/zero/1.0/'), 'CC0');
  assert.equal(archive.licenseFromUrl('http://creativecommons.org/licenses/by-nc-sa/4.0/'), 'CC-BY-NC-SA');
  assert.equal(archive.licenseFromUrl('https://creativecommons.org/licenses/by/3.0/'), 'CC-BY');
  assert.equal(archive.licenseFromUrl('https://example.com/all-rights-reserved'), null);
  assert.equal(archive.licenseFromUrl(undefined), null);
});

function fakeArchive() {
  const docs = [
    { identifier: 'buku-a', title: 'Buku <b>A</b>', creator: ['Penulis A'], language: 'ind', licenseurl: 'http://creativecommons.org/licenses/by/4.0/', subject: ['sejarah'] },
    { identifier: 'tanpa-lisensi', title: 'Buku B' },
    { identifier: 'buku-c', title: 'Buku C', licenseurl: 'http://creativecommons.org/publicdomain/mark/1.0/' },
  ];
  const meta = {
    'buku-a': { metadata: { licenseurl: 'http://creativecommons.org/licenses/by/4.0/' }, files: [{ name: 'a.pdf', format: 'Image Container PDF' }, { name: 'a_text.pdf', format: 'Text PDF', size: '1000' }] },
    'buku-c': { metadata: { licenseurl: 'http://creativecommons.org/publicdomain/mark/1.0/' }, files: [{ name: 'c.epub' }] },
  };
  const downloads = [];
  return {
    downloads,
    json: async (url) => {
      if (url.includes('advancedsearch.php')) return { response: { docs } };
      return meta[decodeURIComponent(url.split('/metadata/')[1])];
    },
    download: async (url, file) => {
      downloads.push(url);
      fs.writeFileSync(file, url.includes('/services/img/') ? Buffer.from([0xff, 0xd8, 0xff, 0xe0]) : Buffer.from('%PDF-1.7\n'));
      return 10;
    },
  };
}

test('Internet Archive source yields only licensed items with a PDF', async () => {
  const items = [];
  for await (const item of archive.candidates(fakeArchive(), { limit: 5 })) items.push(item);
  assert.equal(items.length, 1);
  assert.deepEqual(items[0], {
    external_ref: 'archive:buku-a',
    title: 'Buku A',
    author: 'Penulis A',
    description: null,
    language: 'id',
    license: 'CC-BY',
    source_name: 'Internet Archive',
    source_url: 'https://archive.org/details/buku-a',
    pdf_url: 'https://archive.org/download/buku-a/a_text.pdf',
    cover_url: 'https://archive.org/services/img/buku-a',
    tags: ['sejarah'],
  });
  assert.match(archive.searchUrl({ query: 'x', rows: 10, page: 1 }), /licenseurl%3A\*creativecommons\.org\*/);
});

test('parseArgs validates source and limit', () => {
  assert.throws(() => parseArgs(['--source', 'nope']), /--source/);
  assert.throws(() => parseArgs(['--source', 'archive', '--limit', '0']), /--limit/);
  assert.deepEqual(parseArgs(['--source', 'archive', '--dry-run']), { source: 'archive', limit: 10, query: undefined, dryRun: true });
});

test('run sends new items to the review queue as the community bot, once', async () => {
  await db('users').insert([
    { id: 7, email: 'bot@edulib.test', password_hash: 'x', full_name: 'Bot', role: 'community' },
    { id: 8, email: 'member@edulib.test', password_hash: 'x', full_name: 'M', role: 'member' },
  ]);
  const uploaded = [];
  const r2 = { uploadToR2: async (_p, _n, folder) => { const u = `https://cdn.test/${folder}/${uploaded.length}`; uploaded.push(u); return u; }, deleteFromR2: async () => {} };
  const deps = (client, robots = async () => true) => ({ db, r2, verifySignature, createSubmission, parseMetadata, client, robots, log: () => {} });
  const args = { source: 'archive', limit: 5, dryRun: false };

  await assert.rejects(run(args, { BOT_USER_EMAIL: 'member@edulib.test' }, deps(fakeArchive())), /community/);

  const dry = fakeArchive();
  assert.deepEqual(await run({ ...args, dryRun: true }, { BOT_USER_EMAIL: 'bot@edulib.test' }, deps(dry)), { sent: 1, skipped: 0, failed: 0 });
  assert.equal(dry.downloads.length, 0);

  const blocked = await run(args, { BOT_USER_EMAIL: 'bot@edulib.test' }, deps(fakeArchive(), async () => false));
  assert.deepEqual(blocked, { sent: 0, skipped: 1, failed: 0 });

  assert.deepEqual(await run(args, { BOT_USER_EMAIL: 'bot@edulib.test' }, deps(fakeArchive())), { sent: 1, skipped: 0, failed: 0 });
  const rows = await db('submissions').select('submitted_by', 'status', 'external_ref', 'license', 'source_url', 'file_url', 'cover_url', 'tags');
  assert.deepEqual(rows, [{
    submitted_by: 7, status: 'pending', external_ref: 'archive:buku-a', license: 'CC-BY',
    source_url: 'https://archive.org/details/buku-a', file_url: 'https://cdn.test/pdfs/0', cover_url: 'https://cdn.test/covers/1', tags: '["sejarah"]',
  }]);

  assert.deepEqual(await run(args, { BOT_USER_EMAIL: 'bot@edulib.test' }, deps(fakeArchive())), { sent: 0, skipped: 1, failed: 0 });
});

test('http client sends the bot User-Agent, waits between requests and caps download size', async () => {
  const http = require('node:http');
  const { createClient, USER_AGENT } = require('../bot/http');
  const agents = [];
  const server = http.createServer((req, res) => { agents.push(req.headers['user-agent']); res.end(Buffer.alloc(5000)); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/f`;
  const waits = [];
  const client = createClient({ minDelayMs: 50, sleep: ms => { waits.push(ms); return new Promise(r => setTimeout(r, ms)); } });
  try {
    const file = path.join(temp, 'dl');
    assert.equal(await client.download(url, file, 10_000), 5000);
    await assert.rejects(client.download(url, file, 100), /terlalu besar/);
    assert.equal(waits.length, 1);
    assert.deepEqual(agents, [USER_AGENT, USER_AGENT]);
  } finally {
    await new Promise(r => server.close(r));
  }
});
