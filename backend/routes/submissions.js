/**
 * ucup-edu-lib :: Kiriman Community dan antrean review admin (Fase 6)
 *
 * GET   /api/submissions/meta     — daftar lisensi (publik)
 * POST  /api/submissions          — kirim buku (role community/admin), masuk antrean
 * GET   /api/submissions/mine     — kiriman milik user yang login
 * GET   /api/submissions/queue    — antrean (admin), ?status=pending|approved|rejected
 * PATCH /api/submissions/:id      — admin merapikan metadata kiriman pending
 * POST  /api/submissions/review   — admin setujui/tolak, satu atau banyak sekaligus
 *
 * Kiriman baru masuk `contents` setelah disetujui, jadi katalog publik tidak
 * pernah menampilkan kiriman yang belum direview.
 */
'use strict';

const express = require('express');
const auth = require('../middleware/auth');
const { isAdmin } = require('../middleware/auth');
const db = require('../models/db');
const r2 = require('../utils/r2Uploader');
const { uploadLimiter } = require('../middleware/rateLimiters');
const { FIELD_MIMES, verifySignature, upload, cleanupTmp, uploadErrorHandler } = require('../helpers/uploads');
const { LICENSES, isLicense } = require('../helpers/licenses');
const { toPublicUrl } = require('../helpers/contentUrls');

const router = express.Router();

const STATUSES = ['pending', 'approved', 'rejected'];
const MAX_REVIEW_BATCH = 100;

const canSubmit = (req, res, next) => {
  if (['community', 'admin'].includes(req.user?.role)) return next();
  return res.status(403).json({ status: 'error', message: 'Hanya akun Community yang bisa mengirim buku' });
};

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/**
 * Validasi metadata kiriman. `partial` = PATCH: hanya kolom yang dikirim.
 * @returns {{ error?: string, values: object }}
 */
async function parseMetadata(body, { partial = false } = {}) {
  const values = {};
  const has = key => body[key] !== undefined;

  if (!partial || has('title')) {
    const title = text(body.title, 255);
    if (!title) return { error: 'Judul diperlukan' };
    values.title = title;
  }
  for (const [key, max] of [['author', 255], ['source_name', 255]]) {
    if (!partial || has(key)) values[key] = text(body[key], max) || null;
  }
  if (!partial || has('description')) values.description = text(body.description, 5000) || null;

  if (!partial || has('language')) {
    const language = text(body.language, 2) || 'id';
    if (!['id', 'en'].includes(language)) return { error: "language harus 'id' atau 'en'" };
    values.language = language;
  }

  if (!partial || has('license')) {
    const license = text(body.license, 50);
    if (!isLicense(license)) return { error: 'Pilih lisensi yang sah' };
    values.license = license;
  }

  if (!partial || has('source_url')) {
    const url = text(body.source_url, 2000);
    if (url && !/^https?:\/\//i.test(url)) return { error: 'URL sumber harus http(s)' };
    values.source_url = url || null;
  }

  if (!partial || has('sub_field_id')) {
    const raw = body.sub_field_id;
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      values.sub_field_id = null;
    } else {
      const id = Number(raw);
      if (!Number.isInteger(id) || id < 1) return { error: 'sub_field_id tidak valid' };
      if (!(await db('sub_fields').where('id', id).first('id'))) return { error: 'sub_field_id tidak ditemukan' };
      values.sub_field_id = id;
    }
  }

  if (!partial || has('tags')) {
    const list = Array.isArray(body.tags) ? body.tags : String(body.tags || '').split(',');
    const tags = [...new Set(list.map(t => text(String(t), 40).toLowerCase()).filter(Boolean))].slice(0, 20);
    values.tags = tags.length ? JSON.stringify(tags) : null;
  }

  return { values };
}

const formatSubmission = row => ({
  ...row,
  file_url: toPublicUrl(row.file_url),
  cover_url: toPublicUrl(row.cover_url),
});

/** Dipakai route upload dan bot (Fase 7). File sudah ada di R2. */
async function createSubmission({ userId, values, fileUrl, coverUrl }) {
  const now = new Date().toISOString();
  const [{ id }] = await db('submissions').insert({
    ...values,
    submitted_by: userId,
    status: 'pending',
    file_url: fileUrl,
    cover_url: coverUrl || null,
    created_at: now,
    updated_at: now,
  }).returning('id');
  return id;
}

// GET /api/submissions/meta — publik, untuk dropdown lisensi
router.get('/meta', (req, res) => {
  res.json({ status: 'success', data: { licenses: LICENSES } });
});

router.use(auth);

// POST /api/submissions (multipart: pdf, cover?, metadata)
router.post(
  '/',
  canSubmit,
  uploadLimiter,
  upload.fields([{ name: 'pdf', maxCount: 1 }, { name: 'cover', maxCount: 1 }]),
  async (req, res) => {
    const pdfFile = req.files?.pdf?.[0];
    const coverFile = req.files?.cover?.[0];
    const uploaded = [];
    try {
      if (!pdfFile) return res.status(400).json({ status: 'error', message: 'File PDF diperlukan' });
      if (!verifySignature(pdfFile.path, FIELD_MIMES.pdf)) {
        return res.status(400).json({ status: 'error', message: 'File bukan PDF yang valid' });
      }
      if (coverFile && !verifySignature(coverFile.path, FIELD_MIMES.cover)) {
        return res.status(400).json({ status: 'error', message: 'Cover bukan JPG/PNG yang valid' });
      }

      // Metadata dicek sebelum upload: gagal di sini tidak meninggalkan object di R2.
      const { error, values } = await parseMetadata(req.body || {});
      if (error) return res.status(400).json({ status: 'error', message: error });

      const fileUrl = await r2.uploadToR2(pdfFile.path, pdfFile.originalname, 'pdfs');
      uploaded.push(fileUrl);
      let coverUrl = null;
      if (coverFile) {
        coverUrl = await r2.uploadToR2(coverFile.path, coverFile.originalname, 'covers');
        uploaded.push(coverUrl);
      }

      const id = await createSubmission({ userId: req.user.id, values, fileUrl, coverUrl });
      res.status(201).json({ status: 'success', message: 'Kiriman masuk antrean review', data: { id, status: 'pending' } });
    } catch (err) {
      for (const url of uploaded) {
        await r2.deleteFromR2(url).catch(e => console.error('[submissions] rollback R2 gagal:', url, e.message));
      }
      console.error('[submissions:create]', err);
      res.status(500).json({ status: 'error', message: 'Gagal mengirim buku' });
    } finally {
      cleanupTmp(pdfFile, coverFile);
    }
  },
);

// GET /api/submissions/mine
router.get('/mine', async (req, res) => {
  try {
    const rows = await db('submissions')
      .where('submitted_by', req.user.id)
      .orderBy('id', 'desc')
      .limit(200)
      .select('id', 'title', 'author', 'status', 'license', 'review_note', 'content_id', 'cover_url', 'file_url', 'created_at', 'reviewed_at');
    res.json({ status: 'success', data: rows.map(formatSubmission) });
  } catch (err) {
    console.error('[submissions:mine]', err);
    res.status(500).json({ status: 'error', message: 'Gagal mengambil kiriman' });
  }
});

// GET /api/submissions/queue?status=pending&page=1
router.get('/queue', isAdmin, async (req, res) => {
  try {
    const status = req.query.status === undefined ? 'pending' : req.query.status;
    if (!STATUSES.includes(status)) return res.status(400).json({ status: 'error', message: 'status tidak valid' });
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = 50;

    const base = () => db('submissions as s').where('s.status', status);
    const [{ total }] = await base().count('s.id as total');
    const rows = await base()
      .leftJoin('users as u', 's.submitted_by', 'u.id')
      .leftJoin('sub_fields as sf', 's.sub_field_id', 'sf.id')
      .orderBy('s.id', status === 'pending' ? 'asc' : 'desc')
      .limit(limit).offset((page - 1) * limit)
      .select('s.*', 'u.email as submitter_email', 'u.full_name as submitter_name', 'sf.name as sub_field_name');
    res.json({
      status: 'success',
      data: rows.map(row => ({ ...formatSubmission(row), tags: row.tags ? JSON.parse(row.tags) : [] })),
      meta: { page, limit, total: Number(total) },
    });
  } catch (err) {
    console.error('[submissions:queue]', err);
    res.status(500).json({ status: 'error', message: 'Gagal mengambil antrean' });
  }
});

// PATCH /api/submissions/:id — rapikan metadata sebelum disetujui
router.patch('/:id', isAdmin, async (req, res) => {
  try {
    const { error, values } = await parseMetadata(req.body || {}, { partial: true });
    if (error) return res.status(400).json({ status: 'error', message: error });
    if (!Object.keys(values).length) return res.status(400).json({ status: 'error', message: 'Tidak ada perubahan' });

    const count = await db('submissions')
      .where({ id: req.params.id, status: 'pending' })
      .update({ ...values, updated_at: new Date().toISOString() });
    if (!count) return res.status(404).json({ status: 'error', message: 'Kiriman pending tidak ditemukan' });
    res.json({ status: 'success', message: 'Metadata diperbarui' });
  } catch (err) {
    console.error('[submissions:patch]', err);
    res.status(500).json({ status: 'error', message: 'Gagal memperbarui kiriman' });
  }
});

// POST /api/submissions/review  body: { ids: [..], action: 'approve'|'reject', note? }
router.post('/review', isAdmin, async (req, res) => {
  const { action } = req.body || {};
  const ids = Array.isArray(req.body?.ids) ? [...new Set(req.body.ids.map(Number))] : [];
  if (!['approve', 'reject'].includes(action)) {
    return res.status(400).json({ status: 'error', message: "action harus 'approve' atau 'reject'" });
  }
  if (!ids.length || ids.length > MAX_REVIEW_BATCH || !ids.every(id => Number.isInteger(id) && id > 0)) {
    return res.status(400).json({ status: 'error', message: `ids harus 1-${MAX_REVIEW_BATCH} id kiriman` });
  }
  const note = text(req.body.note, 1000) || null;

  try {
    const done = [];
    const skipped = [];
    const rejectedFiles = [];
    await db.transaction(async (trx) => {
      const now = new Date().toISOString();
      // Kunci baris supaya dua admin tidak menyetujui kiriman yang sama dua kali.
      const rows = await trx('submissions').whereIn('id', ids).forUpdate();
      const byId = new Map(rows.map(r => [r.id, r]));

      for (const id of ids) {
        const row = byId.get(id);
        if (!row) { skipped.push({ id, reason: 'tidak ditemukan' }); continue; }
        if (row.status !== 'pending') { skipped.push({ id, reason: `sudah ${row.status}` }); continue; }
        const review = { reviewed_by: req.user.id, reviewed_at: now, review_note: note, updated_at: now };

        if (action === 'reject') {
          await trx('submissions').where({ id }).update({ ...review, status: 'rejected' });
          rejectedFiles.push(row.file_url, row.cover_url);
          done.push(id);
          continue;
        }

        if (!isLicense(row.license)) { skipped.push({ id, reason: 'lisensi belum valid' }); continue; }
        const [{ id: contentId }] = await trx('contents').insert({
          sub_field_id: row.sub_field_id,
          title: row.title,
          author: row.author,
          description: row.description,
          content_type: 'pdf',
          language: row.language,
          tags: row.tags,
          page_count: row.page_count,
          license: row.license,
          source_name: row.source_name,
          source_url: row.source_url,
          file_url: row.file_url,
          cover_url: row.cover_url,
          created_at: now,
          updated_at: now,
        }).returning('id');
        await trx('submissions').where({ id }).update({ ...review, status: 'approved', content_id: contentId });
        done.push(id);
      }
    });

    // File kiriman yang ditolak tidak dipakai lagi. Best-effort, setelah commit.
    for (const url of rejectedFiles.filter(Boolean)) {
      await r2.deleteFromR2(url).catch(err => console.error('[submissions:reject] hapus R2 gagal:', url, err.message));
    }

    res.json({
      status: 'success',
      message: `${done.length} kiriman ${action === 'approve' ? 'disetujui' : 'ditolak'}`,
      data: { [action === 'approve' ? 'approved' : 'rejected']: done, skipped },
    });
  } catch (err) {
    console.error('[submissions:review]', err);
    res.status(500).json({ status: 'error', message: 'Gagal memproses review' });
  }
});

router.use(uploadErrorHandler);

module.exports = router;
module.exports.createSubmission = createSubmission;
module.exports.parseMetadata = parseMetadata;
