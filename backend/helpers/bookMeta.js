'use strict';

/**
 * Metadata buku/jurnal bersama: upload admin, kiriman Community, edit di
 * antrean review, dan bot.
 */
const db = require('../models/db');
const { isLicense } = require('./licenses');

const KINDS = ['book', 'journal'];
const DOI_RE = /^10\.\d{4,9}\/\S+$/;

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/**
 * Validasi metadata buku/jurnal. `partial` = PATCH: hanya kolom yang dikirim.
 * `requireLicense: false` dipakai upload admin (lisensi boleh kosong).
 * @returns {{ error?: string, values: object }}
 */
async function parseMetadata(body, { partial = false, requireLicense = true } = {}) {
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
    if (license ? !isLicense(license) : requireLicense) return { error: 'Pilih lisensi yang sah' };
    values.license = license || null;
  }

  if (!partial || has('kind')) {
    const kind = text(body.kind, 20) || 'book';
    if (!KINDS.includes(kind)) return { error: "kind harus 'book' atau 'journal'" };
    values.kind = kind;
  }
  if (!partial || has('doi')) {
    // DOI disimpan tanpa prefix resolver: "10.1234/abc".
    const doi = text(body.doi, 255).replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:)/i, '');
    if (doi && !DOI_RE.test(doi)) return { error: 'DOI tidak valid (contoh: 10.1234/abcd)' };
    values.doi = doi || null;
  }
  if (!partial || has('publication')) values.publication = text(body.publication, 255) || null;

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

module.exports = { parseMetadata, text, KINDS };
