'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ucup-google-login-'));

process.env.DB_FILENAME = path.join(temp, 'google-login.db');
process.env.JWT_SECRET = 'isolated-google-login-test-secret';
process.env.NODE_ENV = 'test';
process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';

execFileSync(process.execPath, ['node_modules/knex/bin/cli.js', 'migrate:latest'], {
  cwd: ROOT, env: process.env, stdio: 'pipe',
});

// Token palsu: "credential" berisi JSON identitas, atau "bad" untuk tanda tangan salah.
const googleAuth = require('../backend/utils/googleAuth');
googleAuth.verifyGoogleIdToken = async (credential) => {
  if (credential === 'bad') throw Object.assign(new Error('Invalid token signature'), { code: 'BAD_SIG' });
  return JSON.parse(credential);
};

const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const app = require('../backend/server');
const db = require('../backend/models/db');

let server;
let base;

const post = (url, body, headers = {}) => fetch(`${base}${url}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
});
const google = identity => post('/api/auth/google', { credential: typeof identity === 'string' ? identity : JSON.stringify(identity) });

test.before(async () => {
  await db('users').insert({
    id: 1, email: 'lama@example.com', full_name: 'Akun Lama',
    password_hash: await bcrypt.hash('old-password', 10),
  });
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await db.destroy();
  fs.rmSync(temp, { recursive: true, force: true });
});

test('rejects a missing or invalid Google credential', async () => {
  assert.equal((await post('/api/auth/google', {})).status, 400);
  assert.equal((await google('bad')).status, 401);
});

test('rejects a Google account without a verified email', async () => {
  const res = await google({ sub: 'g-unverified', email: 'x@example.com', emailVerified: false, name: 'X' });
  assert.equal(res.status, 401);
  assert.equal(await db('users').where({ email: 'x@example.com' }).first(), undefined);
});

test('creates a member account on first Google login', async () => {
  const res = await google({ sub: 'g-new', email: 'Baru@Example.com', emailVerified: true, name: 'Pembaca Baru' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.data.email, 'baru@example.com');
  assert.equal(body.data.full_name, 'Pembaca Baru');
  assert.equal(body.data.role, 'member');
  assert.equal(body.data.google_sub, undefined);
  assert.equal(body.data.password_hash, undefined);
  assert.equal(jwt.verify(body.token, process.env.JWT_SECRET).id, body.data.id);

  // Login kedua memakai akun yang sama.
  const again = await (await google({ sub: 'g-new', email: 'baru@example.com', emailVerified: true })).json();
  assert.equal(again.data.id, body.data.id);
  assert.equal((await db('users').where({ email: 'baru@example.com' })).length, 1);
});

test('links an existing password account and revokes its old password and sessions', async () => {
  const before = await post('/api/auth/login', { email: 'lama@example.com', password: 'old-password' });
  assert.equal(before.status, 200);
  const oldToken = (await before.json()).token;

  const res = await google({ sub: 'g-lama', email: 'lama@example.com', emailVerified: true, name: 'Nama Google' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.data.id, 1);
  assert.equal(body.data.full_name, 'Akun Lama');

  const oldPassword = await post('/api/auth/login', { email: 'lama@example.com', password: 'old-password' });
  assert.equal(oldPassword.status, 401);

  const oldSession = await fetch(`${base}/api/activity/favorites`, { headers: { Authorization: `Bearer ${oldToken}` } });
  assert.equal(oldSession.status, 401);
  const newSession = await fetch(`${base}/api/activity/favorites`, { headers: { Authorization: `Bearer ${body.token}` } });
  assert.equal(newSession.status, 200);
});

test('refuses to relink an email that belongs to another Google account', async () => {
  const res = await google({ sub: 'g-other', email: 'lama@example.com', emailVerified: true });
  assert.equal(res.status, 409);
  const row = await db('users').where({ id: 1 }).first();
  assert.equal(row.google_sub, 'g-lama');
});
