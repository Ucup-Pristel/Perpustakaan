'use strict';

/**
 * Internet Archive lewat API resminya:
 * - Advanced Search  https://archive.org/advancedsearch.php (cari item)
 * - Metadata API     https://archive.org/metadata/<id>     (daftar file)
 * Hanya item dengan `licenseurl` Creative Commons / Public Domain Mark yang
 * diterima; item tanpa lisensi eksplisit dilewati.
 */
const BASE = 'https://archive.org';
const MAX_PDF_BYTES = 100 * 1024 * 1024;

/** licenseurl -> kode lisensi Edulib, atau null kalau tidak diterima. */
function licenseFromUrl(url) {
  if (typeof url !== 'string') return null;
  const u = url.toLowerCase();
  if (!u.includes('creativecommons.org/')) return null;
  if (u.includes('/publicdomain/mark')) return 'public-domain';
  if (u.includes('/publicdomain/zero')) return 'CC0';
  const m = u.match(/\/licenses\/(by(?:-nc)?(?:-sa|-nd)?)\//);
  if (!m) return null;
  return `CC-${m[1].toUpperCase()}`;
}

const first = v => (Array.isArray(v) ? v[0] : v);
const LANGS = { ind: 'id', indonesian: 'id', id: 'id', eng: 'en', english: 'en', en: 'en' };

function stripHtml(value) {
  return String(first(value) || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function searchUrl({ query, rows, page }) {
  const q = [
    'mediatype:texts',
    'format:PDF',
    '(licenseurl:*creativecommons.org*)',
    query ? `(${query})` : null,
  ].filter(Boolean).join(' AND ');
  const params = new URLSearchParams({ q, rows: String(rows), page: String(page), output: 'json' });
  for (const field of ['identifier', 'title', 'creator', 'description', 'language', 'licenseurl', 'subject']) params.append('fl[]', field);
  params.append('sort[]', 'downloads desc');
  return `${BASE}/advancedsearch.php?${params}`;
}

/** File PDF terbaik dari Metadata API: "Text PDF" dulu, lalu PDF lain. */
function pickPdf(files = []) {
  const pdfs = files.filter(f => /\.pdf$/i.test(f.name || '') && (!f.size || Number(f.size) <= MAX_PDF_BYTES));
  return pdfs.find(f => f.format === 'Text PDF') || pdfs[0] || null;
}

/**
 * @param client  bot/http.js
 * @param options { query, limit, page }
 * @returns kandidat: { external_ref, title, author, description, language, license, source_name, source_url, pdf_url, cover_url, tags }
 */
async function* candidates(client, { query = 'language:(ind OR Indonesian)', limit = 20, page = 1 } = {}) {
  const result = await client.json(searchUrl({ query, rows: Math.min(limit * 2, 100), page }));
  let yielded = 0;
  for (const doc of result?.response?.docs || []) {
    if (yielded >= limit) return;
    const license = licenseFromUrl(first(doc.licenseurl));
    if (!license || !doc.identifier || !doc.title) continue;
    const id = encodeURIComponent(doc.identifier);
    const meta = await client.json(`${BASE}/metadata/${id}`);
    if (meta?.is_dark || licenseFromUrl(first(meta?.metadata?.licenseurl)) !== license) continue;
    const pdf = pickPdf(meta?.files);
    if (!pdf) continue;
    yielded += 1;
    const subjects = [].concat(doc.subject || []).map(String).slice(0, 5);
    yield {
      external_ref: `archive:${doc.identifier}`,
      title: stripHtml(doc.title).slice(0, 255),
      author: stripHtml([].concat(doc.creator || []).join(', ')).slice(0, 255) || null,
      description: stripHtml(doc.description).slice(0, 5000) || null,
      language: LANGS[String(first(doc.language) || '').toLowerCase()] || 'id',
      license,
      source_name: 'Internet Archive',
      source_url: `${BASE}/details/${id}`,
      pdf_url: `${BASE}/download/${id}/${encodeURIComponent(pdf.name)}`,
      cover_url: `${BASE}/services/img/${id}`,
      tags: subjects,
    };
  }
}

module.exports = { name: 'archive', candidates, licenseFromUrl, pickPdf, searchUrl };
