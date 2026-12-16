'use strict';

/**
 * Lisensi yang boleh masuk koleksi publik. Semua artinya: legal dibagikan
 * gratis oleh Edulib. `permission` = izin tertulis dari pemegang hak.
 * Daftar ini juga dipakai frontend lewat GET /api/submissions/meta.
 */
const LICENSES = [
  { code: 'public-domain', label: 'Domain publik' },
  { code: 'CC0', label: 'CC0' },
  { code: 'CC-BY', label: 'CC BY' },
  { code: 'CC-BY-SA', label: 'CC BY-SA' },
  { code: 'CC-BY-NC', label: 'CC BY-NC' },
  { code: 'CC-BY-NC-SA', label: 'CC BY-NC-SA' },
  { code: 'CC-BY-ND', label: 'CC BY-ND' },
  { code: 'CC-BY-NC-ND', label: 'CC BY-NC-ND' },
  { code: 'government-open', label: 'Terbuka dari pemerintah (mis. buku sekolah Kemendikbud)' },
  { code: 'permission', label: 'Izin tertulis pemegang hak' },
];
const LICENSE_CODES = new Set(LICENSES.map(l => l.code));

const isLicense = value => typeof value === 'string' && LICENSE_CODES.has(value);

module.exports = { LICENSES, isLicense };
