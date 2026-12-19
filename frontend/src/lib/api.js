// Base URL backend API — dev pakai proxy Vite (relatif), production default ke domain API asli
export const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? '' : 'https://api.edulib.id')

// Decode payload JWT tanpa verifikasi tanda tangan. HANYA untuk cek kedaluwarsa
// di sisi UI — otorisasi sebenarnya tetap milik backend. Jangan pernah percaya
// isi token ini untuk keputusan keamanan.
export function decodeToken(token) {
  try {
    const part = token.split('.')[1]
    if (!part) return null
    return JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')))
  } catch {
    return null
  }
}

// Token kadaluarsa dideteksi SEBELUM request dikirim, supaya UI tidak terlihat
// login padahal setiap panggilan diam-diam gagal.
export function isTokenExpired(token) {
  const payload = decodeToken(token)
  if (!payload?.exp) return false // tanpa exp: biarkan backend yang memutuskan
  return payload.exp * 1000 <= Date.now()
}

// Dipasang oleh AuthContext. Dipanggil saat backend membalas 401 atau token sudah
// kadaluarsa, supaya state auth tidak tertinggal basi di localStorage.
let onUnauthorized = null
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

// Bacaan publik (katalog, bidang, pencarian) di-cache nginx + Cloudflare + browser,
// jadi perubahan katalog baru terlihat publik setelah ±2-3 menit (infra/nginx/prod.conf).
// Supaya admin yang baru upload/approve/edit/hapus langsung melihat hasilnya, browser
// itu menandai waktu perubahannya, lalu selama CATALOG_FRESH_MS bacaan publik diberi
// `fresh=<waktu>`: URL baru = cache miss di semua lapisan. Nilainya tetap selama
// jendela itu, jadi cache tetap terpakai sampai ada perubahan berikutnya.
const CATALOG_WRITE_RE = /^\/api\/(admin|submissions|contents)(\/|\?|$)/
const PUBLIC_READ_RE = /^\/api\/(contents|fields|subfields|search)(\/|\?|$)/
const CATALOG_CHANGED_KEY = 'edulib_catalog_changed_at'
export const CATALOG_FRESH_MS = 5 * 60 * 1000

function readCatalogChangedAt() {
  try {
    return Number(localStorage.getItem(CATALOG_CHANGED_KEY)) || 0
  } catch {
    return 0
  }
}

export function markCatalogChanged(now = Date.now()) {
  try {
    localStorage.setItem(CATALOG_CHANGED_KEY, String(now))
  } catch {
    // localStorage tidak tersedia (mode privat ketat): cukup tunggu cache habis.
  }
}

export function withCatalogFreshness(path, method = 'GET', now = Date.now()) {
  if (method.toUpperCase() !== 'GET' || !PUBLIC_READ_RE.test(path)) return path
  const changedAt = readCatalogChangedAt()
  if (!changedAt || now - changedAt > CATALOG_FRESH_MS) return path
  return `${path}${path.includes('?') ? '&' : '?'}fresh=${changedAt}`
}

/**
 * Wrapper fetch tunggal untuk semua panggilan API.
 *
 * Alasan ada: sebelumnya setiap komponen memanggil fetch sendiri, jadi respons 401
 * (token kadaluarsa atau role dicabut) hanya memunculkan pesan error generik —
 * pengguna tetap terlihat login sementara semua aksi gagal. Di sini 401 memicu
 * logout, sekali, di satu tempat.
 *
 * @param {string} path  contoh: '/api/contents'
 * @param {object} opts  { token, signal, method, body, headers }
 */
export async function apiFetch(path, { token, headers, ...opts } = {}) {
  const finalHeaders = { ...headers }

  if (token) {
    if (isTokenExpired(token)) {
      onUnauthorized?.(token)
      throw new ApiError('Sesi berakhir. Silakan masuk kembali.', 401)
    }
    finalHeaders.Authorization = `Bearer ${token}`
  }

  // FormData menentukan boundary-nya sendiri — jangan set Content-Type manual.
  const isForm = typeof FormData !== 'undefined' && opts.body instanceof FormData
  if (opts.body && !isForm && !finalHeaders['Content-Type']) {
    finalHeaders['Content-Type'] = 'application/json'
  }

  const method = (opts.method || 'GET').toUpperCase()
  let res
  try {
    res = await fetch(`${API_URL}${withCatalogFreshness(path, method)}`, { ...opts, headers: finalHeaders })
  } catch (err) {
    if (err.name === 'AbortError') throw err
    throw new ApiError('Tidak dapat menghubungi server. Cek koneksi internet.', 0)
  }

  const authenticatedUnauthorized = res.status === 401 && Boolean(token)
  if (authenticatedUnauthorized) {
    onUnauthorized?.(token)
    throw new ApiError('Sesi berakhir. Silakan masuk kembali.', 401)
  }

  // 429 punya penyebab spesifik; pesan generik membuat pengguna mengira app rusak.
  if (res.status === 429) {
    throw new ApiError('Terlalu banyak permintaan. Coba lagi beberapa saat lagi.', 429)
  }

  let json = null
  try {
    json = await res.json()
  } catch {
    throw new ApiError(res.ok ? 'Respons server tidak valid' : `Server membalas ${res.status}`, res.status)
  }

  if (!res.ok) throw new ApiError(json?.message || `Server membalas ${res.status}`, res.status)
  if (method !== 'GET' && method !== 'HEAD' && CATALOG_WRITE_RE.test(path)) markCatalogChanged()
  return json
}
