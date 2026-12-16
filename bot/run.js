/**
 * ucup-edu-lib :: Bot pengumpul buku (Fase 7)
 *
 * Mengambil buku berlisensi terbuka dari API resmi, lalu mengirimnya ke
 * antrean review sebagai akun Community. Tidak ada yang langsung tampil di
 * Perpustakaan: admin tetap menyetujui setiap kiriman.
 *
 *   node bot/run.js --source archive --limit 10 --dry-run
 *   node bot/run.js --source archive --limit 10 --query 'subject:(sejarah)'
 *
 * Env: BOT_USER_EMAIL (akun ber-role community), DB_*, R2_* seperti API.
 * Opsional: BOT_DELAY_MS (jeda minimum per host, default 3000).
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { createClient } = require('./http');
const { createRobots } = require('./robots');
const SOURCES = { archive: require('./sources/internetArchive') };

const MAX_PDF_BYTES = 100 * 1024 * 1024;
const MAX_COVER_BYTES = 2 * 1024 * 1024;

function parseArgs(argv) {
  const args = { source: null, limit: 10, query: undefined, dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--source') args.source = argv[++i];
    else if (arg === '--query') args.query = argv[++i];
    else if (arg === '--limit') args.limit = Number(argv[++i]);
    else throw new Error(`Argumen tidak dikenal: ${arg}`);
  }
  if (!SOURCES[args.source]) throw new Error(`--source harus salah satu dari: ${Object.keys(SOURCES).join(', ')}`);
  if (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 50) throw new Error('--limit harus 1-50');
  return args;
}

/**
 * @param deps { db, r2, verifySignature, createSubmission, parseMetadata, client, robots, log }
 * @returns ringkasan { sent, skipped, failed }
 */
async function run(args, env, deps) {
  const { db, r2, verifySignature, createSubmission, parseMetadata, client, robots, log = console.log } = deps;
  const email = (env.BOT_USER_EMAIL || '').trim().toLowerCase();
  if (!email) throw new Error('BOT_USER_EMAIL belum diset');
  const bot = await db('users').where({ email }).first('id', 'role');
  if (!bot) throw new Error(`Akun bot ${email} tidak ditemukan`);
  if (bot.role !== 'community') throw new Error(`Akun bot harus ber-role community (sekarang: ${bot.role})`);

  const summary = { sent: 0, skipped: 0, failed: 0 };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'edulib-bot-'));
  try {
    for await (const item of SOURCES[args.source].candidates(client, { query: args.query, limit: args.limit })) {
      const label = `${item.external_ref} "${item.title}"`;
      if (await db('submissions').where({ external_ref: item.external_ref }).first('id')) {
        summary.skipped += 1; log(`[bot] lewati (sudah pernah dikirim) ${label}`); continue;
      }
      const { error, values } = await parseMetadata(item);
      if (error) { summary.skipped += 1; log(`[bot] lewati (${error}) ${label}`); continue; }
      if (!(await robots(item.pdf_url))) { summary.skipped += 1; log(`[bot] lewati (robots.txt) ${label}`); continue; }
      if (args.dryRun) { summary.sent += 1; log(`[bot] dry-run: akan dikirim ${label} [${item.license}]`); continue; }

      const uploaded = [];
      try {
        const pdfPath = path.join(tmp, 'book.pdf');
        await client.download(item.pdf_url, pdfPath, MAX_PDF_BYTES);
        if (!verifySignature(pdfPath, ['application/pdf'])) throw new Error('bukan PDF');
        const fileUrl = await r2.uploadToR2(pdfPath, `${item.title}.pdf`, 'pdfs');
        uploaded.push(fileUrl);

        let coverUrl = null;
        if (item.cover_url && await robots(item.cover_url)) {
          const coverPath = path.join(tmp, 'cover');
          try {
            await client.download(item.cover_url, coverPath, MAX_COVER_BYTES);
            const isPng = verifySignature(coverPath, ['image/png']);
            if (isPng || verifySignature(coverPath, ['image/jpeg'])) {
              coverUrl = await r2.uploadToR2(coverPath, `${item.title}.${isPng ? 'png' : 'jpg'}`, 'covers');
              uploaded.push(coverUrl);
            }
          } catch (err) {
            log(`[bot] sampul dilewati untuk ${label}: ${err.message}`);
          }
        }

        await createSubmission({ userId: bot.id, values: { ...values, external_ref: item.external_ref }, fileUrl, coverUrl });
        summary.sent += 1;
        log(`[bot] terkirim ke antrean: ${label} [${item.license}]`);
      } catch (err) {
        summary.failed += 1;
        log(`[bot] gagal ${label}: ${err.message}`);
        for (const url of uploaded) await r2.deleteFromR2(url).catch(() => {});
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  log(`[bot] selesai: ${summary.sent} ${args.dryRun ? 'akan dikirim' : 'terkirim'}, ${summary.skipped} dilewati, ${summary.failed} gagal`);
  return summary;
}

if (require.main === module) {
  require('dotenv').config();
  const db = require('../backend/models/db');
  const r2 = require('../backend/utils/r2Uploader');
  const { verifySignature } = require('../backend/helpers/uploads');
  const { createSubmission, parseMetadata } = require('../backend/routes/submissions');
  const client = createClient({ minDelayMs: Number(process.env.BOT_DELAY_MS) || 3000 });
  Promise.resolve()
    .then(() => run(parseArgs(process.argv.slice(2)), process.env, {
      db, r2, verifySignature, createSubmission, parseMetadata, client, robots: createRobots(client),
    }))
    .then(summary => { if (summary.failed) process.exitCode = 2; })
    .catch(err => { console.error('[bot] GAGAL:', err.message); process.exitCode = 1; })
    .finally(() => db.destroy());
}

module.exports = { parseArgs, run, SOURCES };
