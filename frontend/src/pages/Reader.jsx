import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate, useParams } from 'react-router-dom'
import { Document, Page, pdfjs } from 'react-pdf'
import 'react-pdf/dist/Page/AnnotationLayer.css'
import 'react-pdf/dist/Page/TextLayer.css'
import { Link, useLocation } from 'react-router-dom'
import {
  AlertCircle, BookOpen, CheckCircle2, ChevronLeft, Heart, Loader2, Maximize, Minimize,
  PanelTopClose, PanelTopOpen, Send, StickyNote, Trash2, X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useUserLibrary } from '../context/UserLibraryContext'
import { apiFetch } from '../lib/api'
import { licenseLabel } from '../lib/licenses'

// epub.js hanya diunduh saat membuka EPUB.
const EpubView = lazy(() => import('../components/EpubView'))

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString()

const RESIZE_SETTLE_MS = 150
// Halaman dalam ±PROTECT dari halaman aktif (area terlihat + cadangan) selalu
// ter-mount dan tidak pernah dilepas. Juga dipakai untuk pengukuran awal dan
// sebagai jangkauan awal setelah buka buku atau lompat jauh.
const PROTECT = 2
// Arah baca normal ke depan. Buffer depan dua tingkat:
// - IMMEDIATE_AHEAD halaman di depan langsung di-mount (frame berikutnya, tanpa
//   menunggu idle), supaya selalu ada beberapa halaman siap di depan pembaca;
// - sampai AHEAD halaman disiapkan bertahap AHEAD_BATCH per browser idle.
// Scroll maju satu halaman hanya menambah satu render baru, ~4+ viewport di depan.
// Jangan turunkan lagi tanpa uji manual: di bawah ini scroll berurutan mulai
// menyusul render PDF.js dan placeholder kembali terlihat.
const IMMEDIATE_AHEAD = 4
const AHEAD = 6
const AHEAD_BATCH = 2
// Batas halaman ter-mount (canvas PDF). Jendela = 2 di belakang + aktif + 6 di
// depan = 9; 3 slot sisanya menahan halaman yang baru dilewati (total ±5 di
// belakang), jadi scroll bolak-balik di sekitarnya tidak me-mount ulang canvas.
// ponytail: memori canvas ≈ MAX_RESIDENT × lebar × tinggi × DPR² × 4 byte
// (±250 MB terburuk di lebar 992px DPR 2, ±140 MB di DPR 1.5, ±65 MB di DPR 1).
const MAX_RESIDENT = 12
// ponytail: batas DPR 2 menahan memori canvas di layar DPR 3. Naikkan bila
// teks terasa kurang tajam di ponsel kelas atas.
const MAX_DPR = 2
// Canvas dirender di lebar ini lalu diskalakan CSS ke lebar slot, supaya
// buka/tutup sidebar tidak memaksa render ulang (canvas disembunyikan
// react-pdf selama render → halaman berkedip). Render ulang hanya bila slot
// melebar atau menyusut di bawah batas ini.
const MIN_RENDER_SCALE = 0.7
// Lebar halaman maksimum = max-w-5xl (1024) − padding slot (32).
const MAX_PAGE_WIDTH = 992
// Lebar panel catatan (w-80). Di layar md+ panel mendorong halaman ke kiri.
const SIDEBAR_WIDTH = 320
const TOOLBAR_KEY = 'reader.toolbar'

// Slot halaman selalu setinggi halaman aslinya (lebar × rasio halaman), baik
// canvas ter-render maupun placeholder. Tanpa ini, perpindahan jendela render
// mengubah tinggi dokumen saat scroll → halaman lompat/berkedip.
const PdfPage = memo(function PdfPage({ page, render, pageWidth, renderWidth, ratio, setPageRef, hasNote, onNoteMarker }) {
  // Siap = onRenderSuccess untuk lebar canvas saat ini. Ter-mount ≠ siap.
  const [readyWidth, setReadyWidth] = useState(0)
  if (!render && readyWidth) setReadyWidth(0)
  const ready = render && readyWidth === renderWidth
  return (
    <section
      ref={element => setPageRef(page, element)}
      data-page={page}
      data-ready={ready ? '' : undefined}
      className="relative flex w-full scroll-mt-6 flex-col items-center rounded-2xl bg-white p-4 shadow-lg sm:p-6"
    >
      {hasNote && (
        <button
          type="button"
          onClick={() => onNoteMarker(page)}
          className="absolute right-1 top-1 z-10 inline-flex h-7 w-7 items-center justify-center rounded-full bg-amber-500 text-white shadow hover:bg-amber-600 sm:right-2 sm:top-2"
          title={`Lihat catatan halaman ${page}`}
          aria-label={`Lihat catatan halaman ${page}`}
          data-note-marker={page}
        >
          <StickyNote size={14} aria-hidden="true" />
        </button>
      )}
      <div className="relative flex items-center justify-center overflow-hidden" style={{ width: pageWidth, height: Math.floor(pageWidth * ratio) }}>
        <span className="text-sm text-amber-400">Halaman {page}</span>
        {render && (
          <div className="absolute left-0 top-0 origin-top-left" style={{ width: renderWidth, transform: `scale(${pageWidth / renderWidth})` }}>
            <Page
              pageNumber={page}
              width={renderWidth}
              devicePixelRatio={Math.min(MAX_DPR, window.devicePixelRatio || 1)}
              loading={null}
              // Default react-pdf: <Page> baru men-suspend sampai page proxy
              // siap → Suspense level route (App.jsx) mengganti SELURUH Reader
              // dengan spinner. Tanpa suspense, placeholder di belakang tetap
              // tampil sampai canvas selesai.
              suspense={false}
              onRenderSuccess={() => setReadyWidth(renderWidth)}
              onRenderError={() => setReadyWidth(0)}
              renderTextLayer
              renderAnnotationLayer
            />
          </div>
        )}
      </div>
    </section>
  )
})

// Set halaman ter-mount: Map halaman → tick terakhir berada di jendela.
// Jendela [aktif − PROTECT, aktif + reach] ditambahkan/diperbarui. Bila melebihi
// MAX_RESIDENT, hanya halaman di luar jendela yang boleh dilepas: yang paling
// jauh dari halaman aktif lebih dulu (seri: yang paling lama tidak terlihat).
// Jendela ≤ 9 < MAX_RESIDENT, jadi jendela sendiri tidak pernah terpotong.
function nextResident(prev, active, total, tick, reach) {
  const lo = Math.max(1, active - PROTECT)
  const hi = Math.min(total, active + reach)
  const pages = new Map(prev)
  for (const page of pages.keys()) if (page > total) pages.delete(page)
  for (let page = lo; page <= hi; page++) pages.set(page, tick)
  const excess = pages.size - MAX_RESIDENT
  if (excess > 0) {
    const distance = page => Math.abs(page - active)
    const evictable = [...pages]
      .filter(([page]) => page < lo || page > hi)
      .sort((a, b) => distance(b[0]) - distance(a[0]) || a[1] - b[1])
    for (const [page] of evictable.slice(0, excess)) pages.delete(page)
  }
  return pages
}

// Lebar canvas: pakai lebar terlebar yang mungkin (sidebar tertutup) supaya
// buka/tutup sidebar cukup menskalakan CSS. Render ulang hanya bila slot lebih
// lebar dari canvas atau jauh lebih sempit (hemat memori).
function nextRenderWidth(prev, width, widest) {
  if (prev && width <= prev && width >= prev * MIN_RENDER_SCALE) return prev
  return width >= widest * MIN_RENDER_SCALE ? Math.max(width, widest) : width
}

// Ukur rasio tinggi/lebar halaman. Satu getPage() per halaman per sesi:
// promise disimpan di `pending` sehingga pengukuran yang tumpang-tindih memakai
// hasil yang sama. pdf.js juga meng-cache PDFPageProxy, jadi <Page> nanti tidak
// meminta ulang ke worker. Hanya halaman yang didekati pembaca yang diukur.
function measureRatios(pdf, pages, { pending, ratios }) {
  return Promise.all(pages.map(page => {
    if (!pending.has(page)) {
      pending.set(page, pdf.getPage(page).then(proxy => {
        const { width, height } = proxy.getViewport({ scale: 1 })
        if (width > 0 && height > 0) ratios.set(page, height / width)
      }, () => {}))
    }
    return pending.get(page)
  }))
}

const idle = () => new Promise(resolve => {
  if (window.requestIdleCallback) window.requestIdleCallback(resolve, { timeout: 500 })
  else window.setTimeout(resolve, 16)
})

// Reader memakai scroll halaman (window), bukan kotak scroll sendiri, jadi
// hanya ada satu scrollbar. Viewport = 0 … innerHeight.
function scrollByInstant(top) {
  window.scrollBy({ top, behavior: 'instant' })
}

// Posisi baca relatif terhadap slot pertama yang terlihat, supaya bisa
// dipulihkan setelah tinggi slot berubah (lebar baru atau rasio terukur).
// Binary search: posisi slot naik monoton, jadi cukup O(log n) pembacaan layout.
function captureAnchor(slots) {
  const total = Object.keys(slots).length
  if (!total) return null
  let lo = 1
  let hi = total
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    const rect = slots[mid]?.getBoundingClientRect()
    if (!rect) return null
    if (rect.bottom > 0) hi = mid
    else lo = mid + 1
  }
  const rect = slots[lo]?.getBoundingClientRect()
  return rect ? { page: lo, offset: -rect.top / rect.height } : null
}

// Untuk koreksi rasio (tinggi satu slot berubah, bukan semua): pakai tepi atas
// slot pertama yang mulai di dalam viewport, dalam piksel. Anchor pecahan di
// atas akan ikut bergeser bila slot anchor sendiri yang tingginya dikoreksi.
function captureEdgeAnchor(slots) {
  const total = Object.keys(slots).length
  if (!total) return null
  let lo = 1
  let hi = total + 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    const rect = slots[mid]?.getBoundingClientRect()
    if (!rect) return null
    if (rect.top >= 0) hi = mid
    else lo = mid + 1
  }
  // Tidak ada slot yang mulai di viewport (satu slot tinggi menutupi semuanya):
  // pakai slot yang memuat tepi atas viewport.
  const rect = slots[lo]?.getBoundingClientRect()
  const page = rect && rect.top < window.innerHeight ? lo : Math.max(1, lo - 1)
  const anchorRect = slots[page]?.getBoundingClientRect()
  return anchorRect ? { page, px: anchorRect.top } : null
}

function restoreAnchor(slots, anchor) {
  const element = slots[anchor.page]
  if (!element) return
  const rect = element.getBoundingClientRect()
  if (anchor.px !== undefined) scrollByInstant(rect.top - anchor.px)
  else scrollByInstant(rect.top + anchor.offset * rect.height)
}

const atBottom = () => {
  const root = document.documentElement
  return root.scrollHeight > window.innerHeight && window.scrollY + window.innerHeight >= root.scrollHeight - 2
}

export default function Reader() {
  const { contentId } = useParams()
  const { token } = useAuth()
  return <ReaderSession key={`${contentId}:${token || ''}`} cid={Number(contentId)} token={token} />
}


function readToolbarPreference() {
  try { return localStorage.getItem(TOOLBAR_KEY) === 'open' } catch { return false }
}

// Tiap buku/sesi memiliki observer, state, dan request sendiri.
function ReaderSession({ cid, token }) {
  const navigate = useNavigate()
  const location = useLocation()
  const library = useUserLibrary()
  const [content, setContent] = useState(null)
  const [pageNumber, setPageNumber] = useState(1)
  // EPUB: posisi (CFI) dan persen dari EpubView; posisi tersimpan untuk dibuka lagi.
  const [epubAt, setEpubAt] = useState(null)
  const [epubStart, setEpubStart] = useState({ percent: 0, cfi: null })
  const savedEpubCfi = useRef(null)
  // Rasio tinggi/lebar tiap halaman. Yang belum terukur memakai estimasi dari
  // halaman tersimpan; diganti nilai asli saat halaman itu didekati.
  const [pageRatios, setPageRatios] = useState([])
  const numPages = pageRatios.length
  const [resident, setResident] = useState({ active: 0, total: 0, reach: PROTECT, tick: 0, pages: new Map() })
  const [renderWidth, setRenderWidth] = useState(0)
  const [savedPage, setSavedPage] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')
  // Toolbar hanya muncul/hilang lewat tombol toggle; tidak pernah otomatis
  // saat tap atau scroll. Pilihan terakhir diingat di browser ini.
  const [toolbarOpen, setToolbarOpen] = useState(readToolbarPreference)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  // Semua catatan buku ini (milik user), per halaman. Dimuat sekali per buku.
  const [notes, setNotes] = useState([])
  const [noteText, setNoteText] = useState('')
  const [notesLoading, setNotesLoading] = useState(Boolean(token))
  const [notesSaving, setNotesSaving] = useState(false)
  const [notesError, setNotesError] = useState('')
  const [favoriteError, setFavoriteError] = useState('')
  const [pageWidth, setPageWidth] = useState(0)
  const pageRefs = useRef({})
  const restoredPage = useRef(1)
  const restoredScroll = useRef(false)
  const noteRequest = useRef(0)
  const widthRef = useRef(0)
  const scrollAnchor = useRef(null)
  const sidebarOpenRef = useRef(sidebarOpen)
  useLayoutEffect(() => { sidebarOpenRef.current = sidebarOpen }, [sidebarOpen])
  // Cache rasio per halaman (lihat measureRatios).
  const ratioCache = useRef({ pending: new Map(), ratios: new Map() })
  const pdfRef = useRef(null)
  const ready = numPages > 0 && pageWidth > 0
  const notePages = useMemo(() => new Set(notes.map(note => note.page_number)), [notes])
  const pageNote = notes.find(note => note.page_number === pageNumber)

  // Set halaman ter-mount diperbarui hanya saat halaman aktif (atau jumlah
  // halaman) berubah — pola "adjust state during render", tanpa efek tambahan.
  // Buka buku atau lompat jauh (drag scrollbar) mengulang jangkauan dari
  // PROTECT: halaman tujuan dirender dulu, halaman di depannya menyusul.
  if (numPages && (resident.active !== pageNumber || resident.total !== numPages)) {
    const jumped = !resident.active || resident.total !== numPages || Math.abs(pageNumber - resident.active) > AHEAD
    const reach = jumped ? PROTECT : resident.reach
    const tick = resident.tick + 1
    setResident({ active: pageNumber, total: numPages, reach, tick, pages: nextResident(resident.pages, pageNumber, numPages, tick, reach) })
  }

  // Draft catatan mengikuti halaman aktif: pindah halaman memuat catatan
  // halaman itu (atau kosong). Catatan yang baru tersimpan untuk halaman lain
  // tidak menimpa draft halaman ini.
  const draftKey = `${pageNumber}:${notesLoading}`
  const [draftFor, setDraftFor] = useState('')
  if (draftFor !== draftKey) {
    setDraftFor(draftKey)
    setNoteText(pageNote?.note_text || '')
  }

  // Perluas jangkauan ke depan: langsung ke IMMEDIATE_AHEAD pada frame
  // berikutnya (setelah halaman tujuan di-commit), lalu AHEAD_BATCH per browser
  // idle sampai AHEAD. Sengaja tidak bergantung pada halaman aktif: scroll
  // terus-menerus tidak boleh terus membatalkan pertumbuhan jangkauan.
  useEffect(() => {
    if (!ready || resident.reach >= AHEAD) return
    let cancelled = false
    const immediate = resident.reach < IMMEDIATE_AHEAD
    const wait = immediate ? new Promise(resolve => window.requestAnimationFrame(resolve)) : idle()
    wait.then(() => {
      if (cancelled) return
      setResident(current => {
        const reach = current.reach < IMMEDIATE_AHEAD ? IMMEDIATE_AHEAD : Math.min(AHEAD, current.reach + AHEAD_BATCH)
        const tick = current.tick + 1
        return { ...current, reach, tick, pages: nextResident(current.pages, current.active, current.total, tick, reach) }
      })
    })
    return () => { cancelled = true }
  }, [ready, resident.reach])

  useEffect(() => () => { pdfRef.current = null }, [])

  // index.css memakai scroll-behavior: smooth untuk landing. Di Reader, scroll
  // programatik (pulihkan posisi, lompat ke catatan) harus langsung.
  useEffect(() => {
    const root = document.documentElement
    const previous = root.style.scrollBehavior
    root.style.scrollBehavior = 'auto'
    return () => { root.style.scrollBehavior = previous }
  }, [])

  useEffect(() => {
    try { localStorage.setItem(TOOLBAR_KEY, toolbarOpen ? 'open' : 'closed') } catch { /* mode privat */ }
  }, [toolbarOpen])

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  useEffect(() => {
    if (!Number.isInteger(cid) || cid < 1) {
      setError('Konten tidak valid')
      setLoading(false)
      return
    }

    let cancelled = false
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      try {
        const [contentJson, progressJson] = await Promise.all([
          apiFetch(`/api/contents/${cid}`, { signal: controller.signal }),
          // Progress gagal (mis. sesi berakhir) tidak boleh menghalangi PDF
          // terbuka. apiFetch tetap memicu logout global saat 401.
          token
            ? apiFetch(`/api/activity/reading-progress/${cid}`, { token, signal: controller.signal }).catch(() => null)
            : Promise.resolve(null),
        ])
        if (!contentJson.data.file_url || !['pdf', 'epub'].includes(contentJson.data.content_type)) throw new Error('Konten ini belum memiliki file PDF atau EPUB')
        if (cancelled) return
        const start = progressJson?.data?.updated_at
          ? { percent: Number(progressJson.data.last_page_read) || 0, cfi: progressJson.data.position || null }
          : { percent: 0, cfi: null }
        savedEpubCfi.current = start.cfi
        setEpubStart(start)
        const saved = Math.max(1, Number(progressJson?.data?.last_page_read) || 1)
        restoredPage.current = saved
        setContent(contentJson.data)
        // Belum pernah dibaca (tanpa updated_at): halaman pertama tetap disimpan,
        // supaya buku yang baru dibuka masuk "Baru saja dibaca".
        setSavedPage(progressJson?.data?.updated_at ? saved : 0)
        setPageNumber(saved)
      } catch (err) {
        if (!cancelled && err.name !== 'AbortError') setError(err.message || 'Gagal memuat konten')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => { cancelled = true; controller.abort() }
  }, [cid, token])

  useEffect(() => {
    if (!token || !Number.isInteger(cid) || cid < 1) {
      setNotesLoading(false)
      return
    }
    const controller = new AbortController()
    apiFetch(`/api/activity/notes/${cid}`, { token, signal: controller.signal })
      .then(json => setNotes(Array.isArray(json.data) ? json.data : []))
      .catch(err => { if (err.name !== 'AbortError') setNotesError(err.message || 'Gagal memuat catatan') })
      .finally(() => { if (!controller.signal.aborted) setNotesLoading(false) })
    return () => controller.abort()
  }, [cid, token])

  const saveProgress = useCallback(async page => {
    if (!token || page === savedPage) return
    setSaving(true)
    setSaveMsg('')
    try {
      await apiFetch('/api/activity/reading-progress', {
        method: 'POST',
        token,
        body: JSON.stringify({ content_id: cid, last_page: page }),
      })
      setSavedPage(page)
      setSaveMsg('ok')
      window.setTimeout(() => setSaveMsg(''), 2000)
    } catch {
      setSaveMsg('err')
    } finally {
      setSaving(false)
    }
  }, [cid, savedPage, token])

  useEffect(() => {
    if (!token || !numPages || pageNumber === savedPage) return
    const timer = window.setTimeout(() => saveProgress(pageNumber), 600)
    return () => window.clearTimeout(timer)
  }, [numPages, pageNumber, savedPage, saveProgress, token])

  // EPUB: simpan persen + CFI, tidak lebih sering dari sekali per detik.
  useEffect(() => {
    if (!token || !epubAt || epubAt.cfi === savedEpubCfi.current) return
    const timer = window.setTimeout(async () => {
      setSaving(true)
      setSaveMsg('')
      try {
        await apiFetch('/api/activity/reading-progress', {
          method: 'POST',
          token,
          body: JSON.stringify({ content_id: cid, last_page: epubAt.percent, position: epubAt.cfi }),
        })
        savedEpubCfi.current = epubAt.cfi
        setSaveMsg('ok')
        window.setTimeout(() => setSaveMsg(''), 2000)
      } catch {
        setSaveMsg('err')
      } finally {
        setSaving(false)
      }
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [cid, epubAt, token])
  const onEpubRelocated = useCallback((percent, cfi) => setEpubAt({ percent, cfi }), [])

  // Daftar "Baru saja dibaca" dan "Lanjutkan dari hal. X" diperbarui saat
  // pembaca keluar dari buku ini.
  const refreshLibrary = library.refresh
  useEffect(() => () => { refreshLibrary() }, [refreshLibrary])

  const setPageRef = useCallback((page, element) => {
    if (element) pageRefs.current[page] = element
    else delete pageRefs.current[page]
  }, [])

  const scrollToPage = useCallback(page => {
    pageRefs.current[page]?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [])

  const openNoteFor = useCallback(page => {
    setSidebarOpen(true)
    scrollToPage(page)
  }, [scrollToPage])

  // Callback ref: wrapper dokumen baru ada setelah <Document> selesai memuat PDF.
  const documentRef = useCallback(element => {
    if (!element) return
    let timer = 0
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.max(0, Math.floor(entry.contentRect.width - 32))
      const apply = () => {
        if (widthRef.current === width) return
        // Lebar baru mengubah tinggi semua slot; simpan posisi baca untuk
        // dipulihkan di layout effect sebelum paint.
        if (widthRef.current) scrollAnchor.current = captureAnchor(pageRefs.current)
        widthRef.current = width
        const widest = Math.min(MAX_PAGE_WIDTH, width + (sidebarOpenRef.current ? SIDEBAR_WIDTH : 0))
        setRenderWidth(prev => nextRenderWidth(prev, width, widest))
        setPageWidth(width)
      }
      window.clearTimeout(timer)
      // Lebar pertama langsung dipakai. Perubahan berikutnya (panel catatan,
      // resize window) ditunggu reda supaya tinggi slot tidak berubah per frame.
      if (!widthRef.current) apply()
      else timer = window.setTimeout(apply, RESIZE_SETTLE_MS)
    })
    observer.observe(element)
    return () => { window.clearTimeout(timer); observer.disconnect() }
  }, [])

  useLayoutEffect(() => {
    const anchor = scrollAnchor.current
    scrollAnchor.current = null
    if (anchor) restoreAnchor(pageRefs.current, anchor)
  }, [pageWidth, pageRatios])

  // Salin rasio dari cache ke state. Hanya commit bila ada yang berubah, dan
  // simpan anchor dulu karena tinggi slot di atas viewport bisa bergeser.
  const ratiosRef = useRef(pageRatios)
  useLayoutEffect(() => { ratiosRef.current = pageRatios }, [pageRatios])
  const flushRatios = useCallback(() => {
    const prev = ratiosRef.current
    const { ratios } = ratioCache.current
    let changed = false
    const next = prev.map((ratio, index) => {
      const measured = ratios.get(index + 1)
      if (!measured || measured === ratio) return ratio
      changed = true
      return measured
    })
    if (!changed) return
    // Keep capture and layout restoration in one commit. A deferred render can
    // otherwise restore this old anchor after the reader has scrolled elsewhere.
    flushSync(() => {
      scrollAnchor.current = captureEdgeAnchor(pageRefs.current)
      setPageRatios(next)
    })
  }, [])

  // Metadata berbasis permintaan: hanya halaman yang masuk set ter-mount
  // (halaman aktif, ±PROTECT, jendela depan, tujuan lompatan) yang diukur.
  // Halaman jauh tetap memakai estimasi; koreksi tinggi saat halaman itu
  // didekati dijaga anchor scroll di flushRatios.
  useEffect(() => {
    const pdf = pdfRef.current
    if (!pdf) return
    const pages = [...resident.pages.keys()].filter(page => !ratioCache.current.ratios.has(page))
    if (!pages.length) return
    measureRatios(pdf, pages, ratioCache.current).then(() => { if (pdfRef.current === pdf) flushRatios() })
  }, [resident.pages, flushRatios])

  // Scroll ke halaman tersimpan sekali, begitu slot pertama kali punya tinggi final.
  useLayoutEffect(() => {
    if (!ready || restoredScroll.current) return
    restoredScroll.current = true
    scrollToPage(Math.min(restoredPage.current, numPages))
  }, [ready, numPages, scrollToPage])

  useEffect(() => {
    if (!ready) return
    // Halaman aktif = slot yang memotong garis tengah viewport. Ambang
    // intersectionRatio 0.5 tidak pernah tercapai bila halaman lebih dari dua
    // kali tinggi viewport (layar pendek), sehingga halaman aktif macet.
    // Halaman terakhir yang pendek bisa tidak pernah menyentuh garis tengah.
    // Di dasar scroll, halaman terakhir dianggap aktif supaya progres 100%.
    const observer = new IntersectionObserver(entries => {
      if (atBottom()) return setPageNumber(numPages)
      const visible = entries.find(entry => entry.isIntersecting)
      if (visible) setPageNumber(Number(visible.target.dataset.page))
    }, { rootMargin: '-50% 0px -50% 0px', threshold: 0 })

    // Observer hanya melapor saat slot melintasi garis tengah; mencapai/
    // meninggalkan dasar tanpa lintasan itu ditangani di sini.
    let wasAtBottom = false
    function onScroll() {
      const bottom = atBottom()
      if (bottom) setPageNumber(numPages)
      else if (wasAtBottom) {
        const slot = Object.values(pageRefs.current).find(element => {
          const rect = element.getBoundingClientRect()
          return rect.top <= window.innerHeight / 2 && rect.bottom > window.innerHeight / 2
        })
        if (slot) setPageNumber(Number(slot.dataset.page))
      }
      wasAtBottom = bottom
    }

    Object.values(pageRefs.current).forEach(element => observer.observe(element))
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', onScroll)
    }
  }, [ready, numPages])

  async function onDocumentLoadSuccess(pdf) {
    // StrictMode memanggil efek onLoadSuccess react-pdf dua kali untuk pdf yang sama.
    if (pdfRef.current === pdf) return
    pdfRef.current = pdf
    const total = pdf.numPages
    const cache = ratioCache.current
    const start = Math.min(restoredPage.current, total)
    // Hanya halaman di sekitar halaman tersimpan yang ditunggu sebelum Reader
    // tampil; sisanya memakai estimasi rasio halaman tersimpan.
    const first = []
    for (let page = Math.max(1, start - PROTECT); page <= Math.min(total, start + PROTECT); page++) first.push(page)
    await measureRatios(pdf, first, cache)
    if (pdfRef.current !== pdf) return
    const { ratios } = cache
    const estimate = ratios.get(start) || ratios.values().next().value || Math.SQRT2
    setPageRatios(Array.from({ length: total }, (_, index) => ratios.get(index + 1) || estimate))
  }

  async function submitNote(event) {
    event.preventDefault()
    const text = noteText.trim()
    if (!text || !token || notesLoading || notesSaving) return
    const request = ++noteRequest.current
    const page = pageNumber
    setNotesSaving(true)
    setNotesError('')
    try {
      const json = await apiFetch('/api/activity/notes', {
        method: 'POST',
        token,
        body: JSON.stringify({ content_id: cid, page_number: page, note_text: text }),
      })
      setNotes(previous => [...previous.filter(note => note.page_number !== page), json.data]
        .sort((a, b) => a.page_number - b.page_number))
    } catch (err) {
      if (request === noteRequest.current) setNotesError(err.message || 'Gagal menyimpan catatan')
    } finally {
      if (request === noteRequest.current) setNotesSaving(false)
    }
  }

  async function deleteNote(note) {
    if (!token) return
    setNotesError('')
    try {
      await apiFetch(`/api/activity/notes/${note.id}`, { method: 'DELETE', token })
      setNotes(previous => previous.filter(item => item.id !== note.id))
      if (note.page_number === pageNumber) setNoteText('')
    } catch (err) {
      setNotesError(err.message || 'Gagal menghapus catatan')
    }
  }

  async function toggleFavorite() {
    if (!token) {
      navigate('/login', { state: { from: location.pathname } })
      return
    }
    if (!content) return
    setFavoriteError('')
    try {
      await library.setFavorite(content, !library.isFavorite(cid))
    } catch (err) {
      setFavoriteError(err.message || 'Gagal menyimpan favorit')
    }
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
    else document.documentElement.requestFullscreen?.().catch(() => {})
  }

  const isEpub = content?.content_type === 'epub'
  const progressPct = isEpub ? (epubAt?.percent ?? epubStart.percent) : numPages ? Math.round((pageNumber / numPages) * 100) : 0
  const favorite = library.isFavorite(cid)
  const canFullscreen = typeof document !== 'undefined' && document.fullscreenEnabled
  const toolButton = 'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-amber-700 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-clay'

  return (
    <div className="min-h-screen overflow-x-clip bg-amber-50">
      <button
        type="button"
        onClick={() => setToolbarOpen(open => !open)}
        className="fixed left-2 top-2 z-50 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-amber-200 bg-white/90 text-amber-700 shadow-sm backdrop-blur hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-clay"
        title={toolbarOpen ? 'Sembunyikan toolbar' : 'Tampilkan toolbar'}
        aria-label={toolbarOpen ? 'Sembunyikan toolbar' : 'Tampilkan toolbar'}
        aria-expanded={toolbarOpen}
        aria-controls="reader-toolbar"
      >
        {toolbarOpen ? <PanelTopClose size={18} /> : <PanelTopOpen size={18} />}
      </button>

      {/* Toolbar tetap di DOM (status halaman tetap terbaca), hanya digeser keluar
          layar dan inert saat disembunyikan. */}
      <header
        id="reader-toolbar"
        inert={!toolbarOpen}
        aria-hidden={!toolbarOpen}
        className={`fixed inset-x-0 top-0 z-40 flex items-center gap-2 border-b border-amber-100 bg-white/95 py-2 pl-14 pr-3 shadow-sm backdrop-blur transition-[transform,padding] duration-200 ${sidebarOpen ? 'md:pr-[21rem]' : ''} ${toolbarOpen ? 'translate-y-0' : '-translate-y-full'}`}
      >
        <button onClick={() => navigate(-1)} className="flex shrink-0 items-center gap-1 text-sm text-amber-700 hover:text-amber-900"><ChevronLeft size={18} /> <span className="hidden sm:inline">Kembali</span></button>
        <div className="flex min-w-0 flex-1 items-center gap-2"><BookOpen size={18} className="hidden shrink-0 text-amber-600 sm:block" /><span className="truncate text-sm font-semibold text-amber-900">{content?.title || `Konten #${cid}`}</span></div>
        <div className="flex shrink-0 items-center gap-2">
          {saving && <Loader2 size={14} className="animate-spin text-amber-500" />}
          {saveMsg === 'ok' && <CheckCircle2 size={14} className="text-green-500" />}
          {saveMsg === 'err' && <AlertCircle size={14} className="text-red-500" />}
          {!isEpub && <span className="hidden text-xs text-amber-600 sm:block">Hal. {pageNumber}/{numPages || '-'}</span>}
          <div className="hidden h-2 w-20 overflow-hidden rounded-full bg-amber-100 md:block"><div className="h-full rounded-full bg-amber-500" style={{ width: `${progressPct}%` }} /></div>
          <span className="w-8 text-right text-xs font-medium text-amber-700">{progressPct}%</span>
        </div>
        <button type="button" onClick={toggleFavorite} className={toolButton} title={!token ? 'Login untuk menyimpan favorit' : favorite ? 'Hapus dari favorit' : 'Tambah ke favorit'} aria-pressed={favorite}>
          <Heart size={18} className={favorite ? 'fill-current text-clay' : ''} />
        </button>
        {!isEpub && (
          <button type="button" onClick={() => setSidebarOpen(open => !open)} className={toolButton} title={sidebarOpen ? 'Tutup panel catatan' : 'Buka panel catatan'} aria-pressed={sidebarOpen}>
            <StickyNote size={18} />
          </button>
        )}
        {canFullscreen && (
          <button type="button" onClick={toggleFullscreen} className={toolButton} title={fullscreen ? 'Keluar dari layar penuh' : 'Layar penuh'}>
            {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>
        )}
      </header>
      {favoriteError && (
        <p role="alert" className="fixed left-1/2 top-14 z-50 -translate-x-1/2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700">{favoriteError}</p>
      )}

      {/* Satu scroll: halaman (window) yang bergulir, bukan kotak di dalamnya.
          md+: panel catatan mendorong halaman; ponsel: panel menutupi halaman. */}
      <main className={`px-3 pb-10 pt-14 transition-[padding] duration-300 sm:px-6 ${sidebarOpen ? 'md:pr-[22rem]' : ''}`}>
        {loading && <div className="flex justify-center pt-20"><Loader2 className="animate-spin text-amber-600" /></div>}
        {error && <div className="mx-auto max-w-2xl rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error}</div>}
        {!loading && !error && isEpub && (
          <Suspense fallback={<div className="flex justify-center py-20"><Loader2 className="animate-spin text-amber-600" /></div>}>
            <EpubView url={content.file_url} initialCfi={epubStart.cfi} onRelocated={onEpubRelocated} />
          </Suspense>
        )}
        {!loading && !error && content && !isEpub && (
          <Document suspense={false} file={content.file_url} onLoadSuccess={onDocumentLoadSuccess} loading={<div className="flex justify-center py-20"><Loader2 className="animate-spin text-amber-600" /></div>} error={<p className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">PDF gagal dimuat. Pastikan file dapat diakses dari browser.</p>}>
            <div ref={documentRef} className="mx-auto flex w-full max-w-5xl flex-col gap-2">
              {!ready && <div className="flex justify-center py-20"><Loader2 className="animate-spin text-amber-600" /></div>}
              {ready && pageRatios.map((ratio, index) => (
                <PdfPage
                  key={index + 1}
                  page={index + 1}
                  render={resident.pages.has(index + 1)}
                  pageWidth={pageWidth}
                  renderWidth={renderWidth}
                  ratio={ratio}
                  setPageRef={setPageRef}
                  hasNote={notePages.has(index + 1)}
                  onNoteMarker={openNoteFor}
                />
              ))}
            </div>
          </Document>
        )}
        {!loading && !error && content?.kind === 'journal' && (content.publication || content.doi) && (
          <p className="mx-auto mt-6 max-w-5xl text-center text-xs text-gray-500">
            {content.publication}
            {content.publication && content.doi && ' · '}
            {content.doi && <a href={`https://doi.org/${encodeURI(content.doi)}`} target="_blank" rel="noreferrer noopener" className="text-amber-700 hover:underline">DOI {content.doi}</a>}
          </p>
        )}
        {!loading && !error && content && (content.license || content.source_name || content.source_url) && (
          <p className="mx-auto mt-6 max-w-5xl text-center text-xs text-gray-500">
            {content.license && <>Lisensi: {licenseLabel(content.license)}</>}
            {content.license && (content.source_name || content.source_url) && ' · '}
            {(content.source_name || content.source_url) && (
              <>Sumber:{' '}
                {content.source_url
                  ? <a href={content.source_url} target="_blank" rel="noreferrer noopener" className="text-amber-700 hover:underline">{content.source_name || content.source_url}</a>
                  : content.source_name}
              </>
            )}
          </p>
        )}
      </main>

      <aside
        inert={!sidebarOpen}
        aria-hidden={!sidebarOpen}
        aria-label="Panel catatan"
        className={`fixed bottom-0 right-0 top-0 z-50 flex w-full max-w-xs flex-col border-l border-amber-100 bg-white shadow-xl transition-transform duration-300 md:w-80 ${sidebarOpen ? 'translate-x-0' : 'invisible translate-x-full'}`}
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-amber-100 px-4 py-3">
          <StickyNote size={16} className="text-amber-600" />
          <span className="text-sm font-semibold text-amber-900">Catatan</span>
          <button type="button" onClick={() => setSidebarOpen(false)} className={`${toolButton} ml-auto`} title="Tutup panel catatan"><X size={16} /></button>
        </div>
        <form onSubmit={submitNote} className="shrink-0 border-b border-amber-100 p-4">
          {notesError && <div className="mb-2 flex items-center gap-1.5 text-xs text-red-600"><AlertCircle size={12} />{notesError}<button type="button" onClick={() => setNotesError('')} className="ml-auto"><X size={12} /></button></div>}
          <p className="mb-1.5 text-xs font-medium text-amber-700">Catatan untuk halaman {pageNumber}</p>
          <textarea value={noteText} disabled={notesLoading || notesSaving || !token} onChange={event => setNoteText(event.target.value)} placeholder={token ? 'Tulis catatanmu...' : 'Login untuk menulis catatan'} rows={3} className="w-full resize-none rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 placeholder-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-400" />
          <button type="submit" disabled={!noteText.trim() || notesLoading || notesSaving || !token} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 py-2 text-sm font-medium text-white hover:bg-amber-600 disabled:bg-amber-200">{notesSaving ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Simpan Catatan</button>
          {!token && <p className="mt-2 text-center text-xs text-amber-600"><Link to="/login" state={{ from: location.pathname }} className="font-semibold underline">Login</Link> untuk menyimpan catatan</p>}
        </form>
        <div className="flex-1 space-y-2 overflow-y-auto overscroll-contain px-4 py-3">
          {notesLoading ? <div className="flex justify-center pt-8"><Loader2 size={20} className="animate-spin text-amber-400" /></div>
            : notes.length === 0 ? <p className="pt-6 text-center text-xs text-amber-400">Belum ada catatan di buku ini.</p>
              : notes.map(note => (
                <div key={note.id} className={`rounded-xl border p-3 ${note.page_number === pageNumber ? 'border-amber-300 bg-amber-100/60' : 'border-amber-100 bg-amber-50'}`}>
                  <div className="mb-1 flex items-center gap-1">
                    <button type="button" onClick={() => scrollToPage(note.page_number)} className="rounded bg-amber-200 px-1.5 py-0.5 font-mono text-[10px] text-amber-800 hover:bg-amber-300">Hal. {note.page_number}</button>
                    <span className="ml-auto text-[10px] text-amber-500">{note.updated_at || note.created_at ? new Date(note.updated_at || note.created_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }) : ''}</span>
                    <button type="button" onClick={() => deleteNote(note)} className="rounded p-0.5 text-amber-400 hover:text-red-600" title={`Hapus catatan halaman ${note.page_number}`}><Trash2 size={12} /></button>
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-amber-900">{note.note_text}</p>
                </div>
              ))}
        </div>
      </aside>
    </div>
  )
}
