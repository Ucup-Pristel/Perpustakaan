/**
 * ucup-edu-lib :: Pindahkan URL media (PDF + sampul) ke base R2 baru.
 *
 * Upload lama menyimpan URL absolut, misalnya https://pub-xxx.r2.dev/pdfs/a.pdf.
 * Setelah R2_PUBLIC_URL diganti ke custom domain (https://media.edulib.id),
 * baris lama masih menunjuk ke r2.dev. Skrip ini mengganti prefix-nya saja;
 * object di R2 tidak disentuh (bucket sama, hanya hostname-nya beda).
 *
 * Default dry-run. Tulis ke DB hanya dengan --apply.
 *   $DC run --rm api node scripts/rewrite-media-urls.js --from https://pub-xxx.r2.dev
 *   $DC run --rm api node scripts/rewrite-media-urls.js --from https://pub-xxx.r2.dev --apply
 * Base tujuan diambil dari R2_PUBLIC_URL (atau --to).
 */
'use strict';

function parseBase(value, label) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { throw new Error(`${label} bukan URL yang valid.`); }
  if (url.protocol !== 'https:') throw new Error(`${label} harus https.`);
  if (url.search || url.hash) throw new Error(`${label} tidak boleh punya query/hash.`);
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

function parseArgs(argv, env) {
  const args = { apply: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') args.apply = true;
    else if (arg === '--from' || arg === '--to') args[arg.slice(2)] = argv[++i];
    else throw new Error(`Argumen tidak dikenal: ${arg}`);
  }
  if (!args.from) throw new Error('Wajib: --from <base lama>, misalnya https://pub-xxx.r2.dev');
  const from = parseBase(args.from, '--from');
  const to = parseBase(args.to || env.R2_PUBLIC_URL, '--to/R2_PUBLIC_URL');
  if (from === to) throw new Error('--from dan base tujuan sama, tidak ada yang diubah.');
  return { from, to, apply: args.apply };
}

/** URL baru, atau null bila nilai tidak berada di bawah base lama. */
function rewriteUrl(value, from, to) {
  if (typeof value !== 'string' || !value.startsWith(`${from}/`)) return null;
  return `${to}${value.slice(from.length)}`;
}

function planChanges(rows, from, to) {
  const changes = [];
  for (const row of rows) {
    const patch = {};
    for (const column of ['file_url', 'cover_url']) {
      const next = rewriteUrl(row[column], from, to);
      if (next) patch[column] = next;
    }
    if (Object.keys(patch).length) changes.push({ id: row.id, patch });
  }
  return changes;
}

async function main(argv, env, db) {
  const { from, to, apply } = parseArgs(argv, env);
  const rows = await db('contents').select('id', 'file_url', 'cover_url');
  const changes = planChanges(rows, from, to);
  console.log(`[media-urls] ${from} -> ${to}`);
  console.log(`[media-urls] ${changes.length} dari ${rows.length} konten perlu diubah${apply ? '' : ' (dry-run, tambahkan --apply untuk menulis)'}`);
  for (const { id, patch } of changes.slice(0, 5)) console.log(`  #${id}`, patch);
  if (!apply || !changes.length) return { changed: 0, planned: changes.length };

  await db.transaction(async (trx) => {
    for (const { id, patch } of changes) await trx('contents').where({ id }).update(patch);
  });
  console.log(`[media-urls] selesai: ${changes.length} konten diperbarui. Kosongkan cache nginx dan Cloudflare untuk /api/.`);
  return { changed: changes.length, planned: changes.length };
}

if (require.main === module) {
  require('dotenv').config();
  const db = require('../backend/models/db');
  main(process.argv.slice(2), process.env, db)
    .catch((err) => { console.error('[media-urls] GAGAL:', err.message); process.exitCode = 1; })
    .finally(() => db.destroy());
}

module.exports = { parseArgs, rewriteUrl, planChanges, main };
