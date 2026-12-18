'use strict';

/**
 * Upload PDF + sampul lewat multer, dipakai admin (/api/admin/upload) dan
 * Community (/api/submissions). File ditulis ke tmp/ lalu di-stream ke R2.
 */
const multer = require('multer');
const fs = require('fs');
const path = require('path');

const TMP_DIR = path.resolve(__dirname, '../../tmp');
fs.mkdirSync(TMP_DIR, { recursive: true });

const diskFilename = (req, file, cb) => cb(null, `${Date.now()}-${Math.random().toString(16).slice(2)}${path.extname(file.originalname)}`);

// Mimetype per FIELD, bukan satu daftar gabungan. Sebelumnya filter yang sama
// dipakai untuk 'pdf' dan 'cover', jadi JPEG bisa dikirim sebagai field 'pdf'
// dan tersimpan dengan content_type 'pdf' — konten rusak di reader.
const FIELD_MIMES = {
  pdf: ['application/pdf'],
  cover: ['image/jpeg', 'image/png'],
};

// Signature/magic bytes — mimetype berasal dari client dan bisa dipalsukan.
const SIGNATURES = {
  'application/pdf': [Buffer.from('%PDF-')],
  'image/jpeg': [Buffer.from([0xff, 0xd8, 0xff])],
  'image/png': [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
};

// Baca beberapa byte awal dan cocokkan dengan signature yang diizinkan.
function verifySignature(filePath, allowedMimes) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const head = Buffer.alloc(8);
    const read = fs.readSync(fd, head, 0, 8, 0);
    return allowedMimes.some((m) =>
      (SIGNATURES[m] || []).some((sig) => read >= sig.length && head.subarray(0, sig.length).equals(sig)),
    );
  } finally {
    fs.closeSync(fd);
  }
}

// Error yang harus jadi 400, bukan 500. Ditandai lewat properti — error handler
// TIDAK boleh mencocokkan teks pesan, karena pesan berubah dan mismatch-nya
// diam-diam mengubah 400 jadi 500.
const badFile = (message) => Object.assign(new Error(message), { status: 400 });

const upload = multer({
  storage: multer.diskStorage({ destination: TMP_DIR, filename: diskFilename }),
  limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB per file
  fileFilter: (req, file, cb) => {
    const allowed = FIELD_MIMES[file.fieldname];
    if (!allowed) return cb(badFile(`Field file tidak dikenal: ${file.fieldname}`));
    if (allowed.includes(file.mimetype)) return cb(null, true);
    cb(badFile(`Field ${file.fieldname} menolak tipe ${file.mimetype}`));
  },
});

// Multer khusus cover: hanya jpg/jpeg/png, maksimal 2 MB
const coverUpload = multer({
  storage: multer.diskStorage({ destination: TMP_DIR, filename: diskFilename }),
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB
  fileFilter: (req, file, cb) => {
    if (FIELD_MIMES.cover.includes(file.mimetype)) cb(null, true);
    else cb(badFile(`Format cover harus jpg/png, diterima: ${file.mimetype}`));
  },
});

// Hapus file sementara tanpa melempar error jika sudah tidak ada
function cleanupTmp(...files) {
  for (const f of files) {
    if (!f) continue;
    fs.unlink(f.path, (err) => {
      if (err && err.code !== 'ENOENT') console.error('[upload] gagal hapus tmp:', f.path, err.message);
    });
  }
}

// Error handler router: error multer (fileFilter, limit ukuran) jadi 400.
function uploadErrorHandler(err, req, res, next) {
  if (err instanceof multer.MulterError || err.status === 400) {
    return res.status(400).json({ status: 'error', message: err.message });
  }
  next(err);
}

module.exports = { FIELD_MIMES, verifySignature, upload, coverUpload, cleanupTmp, uploadErrorHandler, TMP_DIR };
