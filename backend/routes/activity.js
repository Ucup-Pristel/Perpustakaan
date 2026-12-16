/**
 * Aktivitas Reader. Semua rute memakai JWT.
 */
const router = require('express').Router();
const auth = require('../middleware/authMiddleware');
const db = require('../models/db');
const { formatContent, toPublicUrl } = require('../helpers/contentUrls');

function validContentId(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

async function saveProgress(req, res) {
  try {
    const content_id = validContentId(req.body.content_id);
    const last_page = validContentId(req.body.last_page ?? req.body.last_page_read);
    if (!content_id || !last_page) {
      return res.status(400).json({ status: 'error', message: 'content_id dan last_page harus bilangan bulat ≥ 1' });
    }
    // EPUB: lokasi CFI di `position`, last_page = persen 1-100. PDF: tidak dikirim.
    const rawPosition = req.body.position;
    if (rawPosition !== undefined && rawPosition !== null && (typeof rawPosition !== 'string' || rawPosition.length > 1000)) {
      return res.status(400).json({ status: 'error', message: 'position harus teks maksimal 1000 karakter' });
    }
    const position = rawPosition || null;
    if (!await db('contents').where('id', content_id).first('id')) {
      return res.status(404).json({ status: 'error', message: 'Konten tidak ditemukan' });
    }

    const updated_at = new Date().toISOString();
    await db('reading_progress')
      .insert({ user_id: req.user.id, content_id, last_page, position, updated_at })
      .onConflict(['user_id', 'content_id'])
      .merge({ last_page, position, updated_at });

    res.json({ status: 'success', data: { user_id: req.user.id, content_id, last_page, position, updated_at } });
  } catch (err) {
    console.error('[reading-progress:post]', err);
    res.status(500).json({ status: 'error', message: 'Gagal menyimpan progress' });
  }
}

async function getProgress(req, res) {
  try {
    const content_id = validContentId(req.params.content_id);
    if (!content_id) return res.status(400).json({ status: 'error', message: 'content_id tidak valid' });

    const progress = await db('reading_progress').where({ user_id: req.user.id, content_id }).first();
    const last_page = progress?.last_page || 1;
    res.json({ status: 'success', data: { user_id: req.user.id, content_id, last_page, last_page_read: last_page, position: progress?.position || null, updated_at: progress?.updated_at || null } });
  } catch (err) {
    console.error('[reading-progress:get]', err);
    res.status(500).json({ status: 'error', message: 'Gagal mengambil progress' });
  }
}

// Semua progress milik user, terbaru dulu, beserta data buku untuk kartu
// ("Baru saja dibaca" dan tombol "Lanjutkan dari hal. X").
async function listProgress(req, res) {
  try {
    const rows = await db('reading_progress as progress')
      .join('contents', 'progress.content_id', 'contents.id')
      .where('progress.user_id', req.user.id)
      .orderBy([{ column: 'progress.updated_at', order: 'desc' }, { column: 'progress.id', order: 'desc' }])
      .select('contents.*', 'progress.last_page', 'progress.updated_at as progress_updated_at');
    res.json({ status: 'success', data: rows.map(formatContent) });
  } catch (err) {
    console.error('[reading-progress:list]', err);
    res.status(500).json({ status: 'error', message: 'Gagal mengambil progress' });
  }
}

router.get('/reading-progress', auth, listProgress);
router.post('/reading-progress', auth, saveProgress);
router.get('/reading-progress/:content_id', auth, getProgress);
// Kompatibilitas kontrak Reader lama.
router.post('/progress', auth, saveProgress);
router.get('/progress/:content_id', auth, getProgress);

router.get('/notes/:content_id', auth, async (req, res) => {
  try {
    const content_id = validContentId(req.params.content_id);
    const page_number = req.query.page_number === undefined ? null : validContentId(req.query.page_number);
    if (!content_id || (req.query.page_number !== undefined && !page_number)) {
      return res.status(400).json({ status: 'error', message: 'content_id atau page_number tidak valid' });
    }

    const query = db('notes').where({ user_id: req.user.id, content_id });
    if (page_number !== null) query.where({ page_number });
    const notes = await query.orderBy('page_number', 'asc').select('id', 'content_id', 'page_number', 'note_text', 'created_at', 'updated_at');
    res.json({ status: 'success', data: notes });
  } catch (err) {
    console.error('[notes:get]', err);
    res.status(500).json({ status: 'error', message: 'Gagal mengambil catatan' });
  }
});

router.post('/notes', auth, async (req, res) => {
  try {
    const content_id = validContentId(req.body.content_id);
    const page_number = validContentId(req.body.page_number);
    const note_text = typeof req.body.note_text === 'string' ? req.body.note_text.trim() : '';
    if (!content_id || !page_number || !note_text) {
      return res.status(400).json({ status: 'error', message: 'content_id, page_number, dan note_text wajib valid' });
    }
    if (!await db('contents').where('id', content_id).first('id')) {
      return res.status(404).json({ status: 'error', message: 'Konten tidak ditemukan' });
    }

    const updated_at = new Date().toISOString();
    await db('notes')
      .insert({ user_id: req.user.id, content_id, page_number, note_text, updated_at })
      .onConflict(['user_id', 'content_id', 'page_number'])
      .merge({ note_text, updated_at });
    const note = await db('notes').where({ user_id: req.user.id, content_id, page_number }).first();
    res.status(201).json({ status: 'success', data: note });
  } catch (err) {
    console.error('[notes:upsert]', err);
    res.status(500).json({ status: 'error', message: 'Gagal menyimpan catatan' });
  }
});

router.put('/notes/:id', auth, async (req, res) => {
  try {
    const id = validContentId(req.params.id);
    const note_text = typeof req.body.note_text === 'string' ? req.body.note_text.trim() : '';
    if (!id || !note_text) return res.status(400).json({ status: 'error', message: 'id dan note_text wajib valid' });
    const updated = await db('notes').where({ id, user_id: req.user.id }).update({ note_text, updated_at: new Date().toISOString() });
    if (!updated) return res.status(404).json({ status: 'error', message: 'Catatan tidak ditemukan' });
    res.json({ status: 'success', data: await db('notes').where({ id, user_id: req.user.id }).first() });
  } catch (err) {
    console.error('[notes:put]', err);
    res.status(500).json({ status: 'error', message: 'Gagal memperbarui catatan' });
  }
});

router.delete('/notes/:id', auth, async (req, res) => {
  try {
    const id = validContentId(req.params.id);
    if (!id) return res.status(400).json({ status: 'error', message: 'id tidak valid' });
    const deleted = await db('notes').where({ id, user_id: req.user.id }).del();
    if (!deleted) return res.status(404).json({ status: 'error', message: 'Catatan tidak ditemukan' });
    res.json({ status: 'success' });
  } catch (err) {
    console.error('[notes:delete]', err);
    res.status(500).json({ status: 'error', message: 'Gagal menghapus catatan' });
  }
});

// Favorit: daftar buku yang ditandai user, terbaru dulu.
router.get('/favorites', auth, async (req, res) => {
  try {
    const rows = await db('favorites')
      .join('contents', 'favorites.content_id', 'contents.id')
      .where('favorites.user_id', req.user.id)
      .orderBy([{ column: 'favorites.created_at', order: 'desc' }, { column: 'favorites.id', order: 'desc' }])
      .select('contents.*', 'favorites.created_at as favorited_at');
    res.json({ status: 'success', data: rows.map(formatContent) });
  } catch (err) {
    console.error('[favorites:list]', err);
    res.status(500).json({ status: 'error', message: 'Gagal mengambil favorit' });
  }
});

// PUT idempoten: menandai buku yang sudah favorit tetap sukses.
router.put('/favorites/:content_id', auth, async (req, res) => {
  try {
    const content_id = validContentId(req.params.content_id);
    if (!content_id) return res.status(400).json({ status: 'error', message: 'content_id tidak valid' });
    if (!await db('contents').where('id', content_id).first('id')) {
      return res.status(404).json({ status: 'error', message: 'Konten tidak ditemukan' });
    }
    await db('favorites')
      .insert({ user_id: req.user.id, content_id, created_at: new Date().toISOString() })
      .onConflict(['user_id', 'content_id'])
      .ignore();
    res.json({ status: 'success', data: { content_id, favorite: true } });
  } catch (err) {
    console.error('[favorites:put]', err);
    res.status(500).json({ status: 'error', message: 'Gagal menyimpan favorit' });
  }
});

router.delete('/favorites/:content_id', auth, async (req, res) => {
  try {
    const content_id = validContentId(req.params.content_id);
    if (!content_id) return res.status(400).json({ status: 'error', message: 'content_id tidak valid' });
    await db('favorites').where({ user_id: req.user.id, content_id }).del();
    res.json({ status: 'success', data: { content_id, favorite: false } });
  } catch (err) {
    console.error('[favorites:delete]', err);
    res.status(500).json({ status: 'error', message: 'Gagal menghapus favorit' });
  }
});

router.get('/summary', auth, async (req, res) => {
  try {
    const [recent_reads, my_notes] = await Promise.all([
      db('reading_progress as progress')
        .join('contents as content', 'progress.content_id', 'content.id')
        .where('progress.user_id', req.user.id)
        .orderBy('progress.updated_at', 'desc')
        .select('content.id as content_id', 'content.title', 'content.author', 'content.description', 'content.content_type', 'content.file_url', 'content.cover_url', 'progress.last_page as last_page_read', 'progress.updated_at'),
      db('notes as note')
        .join('contents as content', 'note.content_id', 'content.id')
        .where('note.user_id', req.user.id)
        .orderBy('note.updated_at', 'desc')
        .select('note.id', 'note.content_id', 'note.page_number', 'note.note_text', 'note.created_at', 'note.updated_at', 'content.title', 'content.author'),
    ]);
    for (const read of recent_reads) {
      read.cover_url = toPublicUrl(read.cover_url);
      read.file_url = toPublicUrl(read.file_url);
    }
    res.json({ status: 'success', data: { recent_reads, my_notes } });
  } catch (err) {
    console.error('[activity:summary]', err);
    res.status(500).json({ status: 'error', message: 'Gagal mengambil ringkasan aktivitas' });
  }
});

module.exports = router;
