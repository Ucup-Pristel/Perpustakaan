/**
 * Tampilan EPUB (epub.js), dimuat lazy dari Reader. Satu gulir vertikal yang
 * memenuhi layar. Lokasi dilaporkan lewat onRelocated(percent 1-100, cfi).
 */
import { useEffect, useRef, useState } from 'react'
import ePub from 'epubjs'
import { Loader2 } from 'lucide-react'

export default function EpubView({ url, initialCfi, onRelocated }) {
  const host = useRef(null)
  const report = useRef(onRelocated)
  const [state, setState] = useState('loading')

  useEffect(() => { report.current = onRelocated }, [onRelocated])

  useEffect(() => {
    let cancelled = false
    const book = ePub(url, { openAs: 'epub' })
    const rendition = book.renderTo(host.current, {
      width: '100%',
      height: '100%',
      flow: 'scrolled',
      manager: 'continuous',
      spread: 'none',
    })
    rendition.themes.default({ body: { 'font-family': 'Georgia, serif', 'line-height': '1.6', padding: '0 4%' } })

    let percent = 0
    rendition.on('relocated', location => {
      const cfi = location?.start?.cfi
      if (!cfi || cancelled) return
      if (book.locations.length()) percent = Math.round(book.locations.percentageFromCfi(cfi) * 100)
      report.current?.(Math.min(100, Math.max(1, percent)), cfi)
    })

    rendition.display(initialCfi || undefined)
      .catch(() => rendition.display())
      .then(() => { if (!cancelled) setState('ready') })
      .catch(() => { if (!cancelled) setState('error') })
    // Persentase butuh peta lokasi; dihitung di belakang setelah buku tampil.
    book.ready.then(() => book.locations.generate(1600)).catch(() => {})

    return () => {
      cancelled = true
      book.destroy()
    }
    // url dan posisi awal hanya dipakai saat buku pertama dibuka.
  }, [url]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative mx-auto h-[calc(100vh-4rem)] w-full max-w-3xl rounded-xl bg-white shadow-sm">
      {state === 'loading' && <div className="absolute inset-0 flex justify-center pt-20"><Loader2 className="animate-spin text-amber-600" /></div>}
      {state === 'error' && <p className="m-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">EPUB gagal dimuat. Pastikan file dapat diakses dari browser.</p>}
      <div ref={host} className="h-full w-full" data-epub-view="" />
    </div>
  )
}
