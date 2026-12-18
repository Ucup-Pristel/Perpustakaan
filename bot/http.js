'use strict';

/**
 * HTTP untuk bot: User-Agent yang jujur, timeout, batas ukuran, dan jeda
 * minimum antar-request ke host yang sama.
 */
const fs = require('fs');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const USER_AGENT = process.env.BOT_USER_AGENT || 'EdulibBot/1.0 (+https://edulib.id)';
const TIMEOUT_MS = 60_000;

function createClient({ minDelayMs = 1000, fetchImpl = globalThis.fetch, sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const lastHit = new Map();

  async function request(url, init = {}) {
    const { host } = new URL(url);
    const wait = (lastHit.get(host) || 0) + minDelayMs - Date.now();
    if (wait > 0) await sleep(wait);
    lastHit.set(host, Date.now());
    const res = await fetchImpl(url, {
      ...init,
      headers: { 'User-Agent': USER_AGENT, ...init.headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'follow',
    });
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} ${url}`), { status: res.status });
    return res;
  }

  async function json(url) {
    return (await request(url, { headers: { Accept: 'application/json' } })).json();
  }

  async function text(url) {
    return (await request(url)).text();
  }

  /** Unduh ke file; gagal kalau lebih besar dari maxBytes. */
  async function download(url, filePath, maxBytes) {
    const res = await request(url);
    const declared = Number(res.headers.get('content-length'));
    if (declared && declared > maxBytes) throw new Error(`File terlalu besar (${declared} byte)`);
    let seen = 0;
    const limiter = async function* (source) {
      for await (const chunk of source) {
        seen += chunk.length;
        if (seen > maxBytes) throw new Error(`File terlalu besar (> ${maxBytes} byte)`);
        yield chunk;
      }
    };
    await pipeline(Readable.fromWeb(res.body), limiter, fs.createWriteStream(filePath));
    return seen;
  }

  return { request, json, text, download };
}

module.exports = { createClient, USER_AGENT };
