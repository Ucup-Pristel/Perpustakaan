// Sama dengan backend/helpers/licenses.js (test/licenses-sync.test.js memastikannya).
export const LICENSES = [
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
]

export const licenseLabel = code => LICENSES.find(l => l.code === code)?.label || code || ''
