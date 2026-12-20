'use strict';

// scripts/backup-offsite.sh: local behaviour only (no network). The real
// upload is proven on the VPS with `backup-offsite.sh check`.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'backup-offsite.sh');

function run(args, env = {}, cwd) {
  return spawnSync('bash', [SCRIPT, ...args], {
    cwd,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env },
  });
}

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'offsite-'));
  const dump = path.join(dir, 'edulib-edulib-20261219T021500Z.sql.gz');
  fs.writeFileSync(dump, crypto.randomBytes(4096));
  const hash = crypto.createHash('sha256').update(fs.readFileSync(dump)).digest('hex');
  fs.writeFileSync(`${dump}.sha256`, `${hash}  ${path.basename(dump)}\n`);
  const pass = path.join(dir, 'pass');
  fs.writeFileSync(pass, crypto.randomBytes(32).toString('hex'));
  const envFile = path.join(dir, 'offsite.env');
  fs.writeFileSync(envFile, [
    'OFFSITE_BUCKET=edulib-backup-test',
    'OFFSITE_HMAC_ID=GOOG1ETEST',
    'OFFSITE_HMAC_SECRET=test-secret',
    `OFFSITE_PASSPHRASE_FILE=${pass}`,
  ].join('\n'));
  return { dir, dump, pass, envFile };
}

test('upload refuses a dump whose checksum does not match', () => {
  const { dir, dump, envFile } = setup();
  fs.appendFileSync(dump, 'tampered');
  const result = run(['upload', dump], { OFFSITE_ENV_FILE: envFile }, dir);
  assert.notStrictEqual(result.status, 0);
  assert.match(result.stderr, /checksum mismatch/);
});

test('upload refuses to run without an env file', () => {
  const { dir, dump } = setup();
  const result = run(['upload', dump], {}, dir);
  assert.notStrictEqual(result.status, 0);
  assert.match(result.stderr, /OFFSITE_ENV_FILE/);
});

test('decrypt restores a file encrypted with the script cipher', () => {
  const { dir, dump, pass } = setup();
  const enc = path.join(dir, 'dump.enc');
  const encrypt = spawnSync('openssl', ['enc', '-aes-256-cbc', '-pbkdf2', '-iter', '200000', '-md', 'sha256', '-salt',
    '-pass', `file:${pass}`, '-in', dump, '-out', enc]);
  assert.strictEqual(encrypt.status, 0, String(encrypt.stderr));
  const out = path.join(dir, 'restored.sql.gz');
  const result = run(['decrypt', enc, out], { OFFSITE_PASSPHRASE_FILE: pass }, dir);
  assert.strictEqual(result.status, 0, result.stderr);
  assert.deepStrictEqual(fs.readFileSync(out), fs.readFileSync(dump));
  // Never overwrites an existing output file.
  assert.notStrictEqual(run(['decrypt', enc, out], { OFFSITE_PASSPHRASE_FILE: pass }, dir).status, 0);
});

test('the HMAC secret is never passed on the command line', () => {
  const source = fs.readFileSync(SCRIPT, 'utf8');
  assert.match(source, /curl --config -/);
  assert.doesNotMatch(source, /--user\s/);
});
