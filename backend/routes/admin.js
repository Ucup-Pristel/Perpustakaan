/**
 * backend/routes/admin.js
 * GET    /api/admin/contents    — daftar semua konten
 * POST   /api/admin/upload      — upload PDF + cover ke R2, insert ke contents
 * DELETE /api/admin/contents/:id
 */

const express  = require('express');
const auth     = require('../middleware/auth');
const { isAdmin } = require('../middleware/auth');
const db       = require('../models/db');
const { uploadToR2, deleteFromR2 } = require('../utils/r2Uploader');
const { uploadLimiter } = require('../middleware/rateLimiters');
const { FIELD_MIMES, verifySignature, pickBookFile, BOOK_FIELDS, upload, coverUpload, cleanupTmp, uploadErrorHandler } = require('../helpers/uploads');
const { parseMetadata } = require('../helpers/bookMeta');

const router = express.Router();

// Semua admin route butuh JWT valid
router.use(auth);

// GET /api/admin/contents — baca saja, tidak perlu isAdmin
router.get('/contents', async (req, res) => {
  try {
    const rows = await db('contents as c')
      .leftJoin('sub_fields as sf', 'c.sub_field_id', 'sf.id')
      .leftJoin('fields as f', 'sf.field_id', 'f.id')
      .orderBy('c.id', 'desc')
      .select(
        'c.id', 'c.title', 'c.author', 'c.content_type',
        'c.file_url', 'c.cover_url', 'c.created_at', 'c.license', 'c.source_name', 'c.kind',
        'sf.name as sub_field_name', 'f.name as field_name',
      );
    res.json({ status: 'success', data: rows });
  } catch (err) {
    console.error('[admin/contents]', err);
    res.status(500).json({ status: 'error', message: 'Gagal mengambil data konten' });
  }
});

// POST /api/admin/upload (multipart: pdf atau epub, cover?, metadata)
router.post(
  '/upload',
  isAdmin,
  uploadLimiter,
  upload.fields(BOOK_FIELDS),
  async (req, res) => {
    const book = pickBookFile(req.files);
    const coverFile = req.files?.cover?.[0];

    try {
      if (book.error) return res.status(400).json({ status: 'error', message: book.error });

      // Mimetype bisa dipalsukan client — cek magic bytes sebelum kirim ke R2.
      if (coverFile && !verifySignature(coverFile.path, FIELD_MIMES.cover)) {
        return res.status(400).json({ status: 'error', message: 'Cover bukan JPG/PNG yang valid' });
      }

      // Metadata divalidasi SEBELUM upload — gagal di sini berarti tidak ada
      // object yatim di R2 yang perlu dibersihkan. sub_field_id dicek ada di DB:
      // FK yang gagal setelah file terkirim meninggalkan object yatim.
      const { error, values } = await parseMetadata(req.body || {}, { requireLicense: false });
      if (error) return res.status(400).json({ status: 'error', message: error });

      // Lacak object yang sudah masuk R2 supaya bisa dibersihkan kalau langkah
      // berikutnya gagal. Tanpa ini, cover/DB yang gagal meninggalkan file yatim
      // di bucket yang tidak direferensikan baris mana pun.
      const uploaded = [];
      try {
        const fileUrl = await uploadToR2(book.file.path, book.file.originalname, book.folder);
        uploaded.push(fileUrl);

        let coverUrl = null;
        if (coverFile) {
          coverUrl = await uploadToR2(coverFile.path, coverFile.originalname, 'covers');
          uploaded.push(coverUrl);
        }

        // returning('id'): SQLite & PostgreSQL sama-sama mengembalikan [{ id }].
        const now = new Date().toISOString();
        const [{ id }] = await db('contents').insert({
          ...values,
          content_type: book.contentType,
          file_url:     fileUrl,
          cover_url:    coverUrl,
          created_at:   now,
          updated_at:   now,
        }).returning('id');

        res.status(201).json({
          status: 'success',
          message: 'Upload berhasil',
          data: { id, file_url: fileUrl, cover_url: coverUrl },
        });
      } catch (err) {
        // Compensating cleanup: hapus object yang sudah terkirim, lalu lempar
        // ulang supaya handler luar yang membalas error.
        for (const url of uploaded) {
          await deleteFromR2(url).catch((e) =>
            console.error('[admin/upload] rollback R2 gagal:', url, e.message));
        }
        throw err;
      }
    } catch (err) {
      console.error('[admin/upload]', err);
      res.status(500).json({ status: 'error', message: err.message || 'Upload gagal' });
    } finally {
      cleanupTmp(...Object.values(req.files || {}).flat());
    }
  },
);

// POST /api/admin/contents/:id/cover — upload/replace cover buku yang sudah ada
router.post(
  '/contents/:id/cover',
  isAdmin,
  uploadLimiter,
  coverUpload.single('cover'),
  async (req, res) => {
    const coverFile = req.file;
    try {
      if (!coverFile) return res.status(400).json({ status: 'error', message: 'File cover diperlukan' });

      // Mimetype berasal dari client dan bisa dipalsukan — cek magic bytes,
      // sama seperti /upload. Tanpa ini file apa pun bisa masuk bucket dengan
      // hanya menyetel Content-Type: image/png.
      if (!verifySignature(coverFile.path, FIELD_MIMES.cover)) {
        return res.status(400).json({ status: 'error', message: 'Cover bukan JPG/PNG yang valid' });
      }

      const existing = await db('contents').where('id', req.params.id).first('id', 'cover_url');
      if (!existing) return res.status(404).json({ status: 'error', message: 'Konten tidak ditemukan' });

      const coverUrl = await uploadToR2(coverFile.path, coverFile.originalname, 'covers');

      try {
        const changed = await db('contents').where({ id: existing.id, cover_url: existing.cover_url }).update({
          cover_url: coverUrl,
          updated_at: new Date().toISOString(),
        });
        if (!changed) throw Object.assign(new Error('Konten berubah atau dihapus; muat ulang sebelum mencoba lagi'), { status: 409 });
      } catch (err) {
        // DB gagal setelah file masuk R2: buang object baru itu, kalau tidak
        // bucket menyimpan file yang tidak direferensikan baris mana pun.
        await deleteFromR2(coverUrl).catch(e =>
          console.error('[admin/cover] rollback R2 gagal:', coverUrl, e.message));
        throw err;
      }

      // Hapus cover lama di R2 (best-effort, tidak boleh gagalkan response sukses)
      if (existing.cover_url) {
        deleteFromR2(existing.cover_url).catch(err => console.error('[admin/cover] gagal hapus cover lama:', err.message));
      }

      res.json({ status: 'success', message: 'Cover berhasil diperbarui', data: { id: existing.id, cover_url: coverUrl } });
    } catch (err) {
      console.error('[admin/cover]', err);
      res.status(err.status === 409 ? 409 : 500).json({ status: 'error', message: err.message || 'Upload cover gagal' });
    } finally {
      cleanupTmp(coverFile);
    }
  },
);

// DELETE /api/admin/contents/:id
router.delete('/contents/:id', isAdmin, async (req, res) => {
  try {
    const row = await db.transaction(async trx => {
      const content = await trx('contents').where('id', req.params.id).first('file_url', 'cover_url');
      if (content) await trx('contents').where('id', req.params.id).del();
      return content;
    });
    if (!row) return res.status(404).json({ status: 'error', message: 'Konten tidak ditemukan' });

    // ponytail: cleanup best-effort; tambahkan durable retry jika orphan harus nol.
    // DB lebih dulu: kegagalan cover tidak boleh meninggalkan PDF hilang di katalog.
    for (const url of [row.file_url, row.cover_url]) {
      await deleteFromR2(url).catch(err => console.error('[admin/delete] cleanup R2 gagal:', url, err.message));
    }
    res.json({ status: 'success', message: 'Konten dihapus' });
  } catch (err) {
    console.error('[admin/delete]', err);
    res.status(500).json({ status: 'error', message: 'Gagal menghapus konten' });
  }
});

const ROLES = ['member', 'community', 'admin'];

// GET /api/admin/users — daftar user + role
router.get('/users', isAdmin, async (req, res) => {
  try {
    const rows = await db('users').orderBy('id').select('id', 'email', 'full_name', 'role', 'created_at');
    res.json({ status: 'success', data: rows });
  } catch (err) {
    console.error('[admin/users]', err);
    res.status(500).json({ status: 'error', message: 'Gagal mengambil data user' });
  }
});

// PATCH /api/admin/users/:id/role — ubah role (member/community/admin)
router.patch('/users/:id/role', isAdmin, async (req, res) => {
  try {
    const { role } = req.body;
    if (!ROLES.includes(role)) {
      return res.status(400).json({ status: 'error', message: `Role harus salah satu dari: ${ROLES.join(', ')}` });
    }

    const target = await db('users').where('id', req.params.id).first('id', 'email', 'role');
    if (!target) return res.status(404).json({ status: 'error', message: 'User tidak ditemukan' });

    // Tanpa guard ini admin bisa menurunkan dirinya sendiri dan — kalau dia satu-satunya
    // admin — backoffice terkunci permanen, karena tidak ada endpoint lain yang bisa
    // menaikkan role kembali.
    if (target.id === req.user.id && role !== 'admin') {
      return res.status(400).json({ status: 'error', message: 'Tidak bisa menurunkan role diri sendiri' });
    }

    await db('users').where('id', target.id).update({ role });
    res.json({ status: 'success', message: `Role ${target.email} diubah ke ${role}`, data: { id: target.id, role } });
  } catch (err) {
    console.error('[admin/users/role]', err);
    res.status(500).json({ status: 'error', message: 'Gagal mengubah role' });
  }
});

// Error multer (fileFilter, limit ukuran) jadi 400, bukan 500 generik.
router.use(uploadErrorHandler);

module.exports = router;
