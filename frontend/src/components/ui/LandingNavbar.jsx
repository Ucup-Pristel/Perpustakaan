import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Menu, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useLang } from '../../lib/i18n'
import { Wordmark } from './Logo'

// Bagian landing memakai `/#hash` supaya juga bekerja dari halaman Tentang/Institusi.
const NAV_LINKS = [
  { label: { id: 'Fitur', en: 'Features' }, to: '/#fitur' },
  { label: { id: 'Koleksi', en: 'Collection' }, to: '/#koleksi' },
  { label: { id: 'Untuk Institusi', en: 'For Institutions' }, to: '/institusi' },
  { label: { id: 'Tentang', en: 'About' }, to: '/tentang' },
]

/** Tombol ID/EN. Hanya halaman publik yang punya versi Inggris. */
export function LangToggle({ className = '' }) {
  const { lang, setLang } = useLang()
  return (
    <div className={`inline-flex rounded-full border border-sand bg-ivory p-0.5 text-xs font-semibold ${className}`} role="group" aria-label="Bahasa / Language">
      {['id', 'en'].map(code => (
        <button
          key={code}
          type="button"
          onClick={() => setLang(code)}
          aria-pressed={lang === code}
          className={`rounded-full px-2.5 py-1 uppercase transition ${lang === code ? 'bg-charcoal text-ivory' : 'text-ink/70 hover:text-clay-deep'}`}
        >
          {code}
        </button>
      ))}
    </div>
  )
}

/**
 * Navigasi landing. Terpisah dari Navbar perpustakaan supaya landing bisa
 * memakai latar terang yang berubah saat digulir, sementara halaman aplikasi
 * memakai Navbar aplikasi.
 *
 * `active` dipakai untuk memudarkan background saat di atas hero.
 */
export default function LandingNavbar({ active = true }) {
  const { isAuthenticated } = useAuth()
  const { t } = useLang()
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const panelRef = useRef(null)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = event => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <header
      className={`sticky top-0 z-50 transition-colors duration-300 ${
        active && !scrolled
          ? 'bg-transparent'
          : 'border-b border-sand/80 bg-ivory/90 backdrop-blur-md'
      }`}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center rounded-lg" aria-label="Edulib, beranda">
          <Wordmark />
        </Link>

        <nav className="hidden items-center gap-7 lg:flex" aria-label="Navigasi utama">
          <Link to="/library" className="text-sm font-semibold text-clay-deep transition hover:text-clay">
            {t({ id: 'Perpustakaan', en: 'Library' })}
          </Link>
          {NAV_LINKS.map(({ label, to }) => (
            <Link key={to} to={to} className="text-sm text-ink/70 transition hover:text-clay-deep">
              {t(label)}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          <LangToggle />
          {isAuthenticated ? (
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-full bg-charcoal px-4 py-2 text-sm font-semibold text-ivory transition hover:bg-clay-deep"
            >
              Dashboard <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : (
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-full bg-charcoal px-4 py-2 text-sm font-semibold text-ivory transition hover:bg-clay-deep"
            >
              {t({ id: 'Masuk', en: 'Sign in' })} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
        </div>

        <div className="flex items-center gap-2 lg:hidden">
        <LangToggle />
        <button
          type="button"
          onClick={() => setOpen(value => !value)}
          className="inline-flex items-center justify-center rounded-full border border-sand bg-ivory p-2 text-charcoal"
          aria-expanded={open}
          aria-controls="landing-mobile-menu"
          aria-label={open ? 'Tutup menu' : 'Buka menu'}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
        </div>
      </div>

      {open && (
        <div
          ref={panelRef}
          id="landing-mobile-menu"
          className="border-t border-sand bg-ivory px-4 pb-5 pt-3 lg:hidden"
        >
          <nav className="flex flex-col" aria-label="Navigasi mobile">
            <Link to="/library" onClick={() => setOpen(false)} className="border-b border-sand/60 py-3 text-sm font-semibold text-clay-deep">
              {t({ id: 'Perpustakaan', en: 'Library' })}
            </Link>
            {NAV_LINKS.map(({ label, to }) => (
              <Link
                key={to}
                to={to}
                onClick={() => setOpen(false)}
                className="border-b border-sand/60 py-3 text-sm text-ink/80"
              >
                {t(label)}
              </Link>
            ))}
            <Link
              to={isAuthenticated ? '/dashboard' : '/login'}
              onClick={() => setOpen(false)}
              className="mt-4 inline-flex items-center justify-center gap-2 rounded-full bg-charcoal px-4 py-2.5 text-sm font-semibold text-ivory"
            >
              {isAuthenticated ? 'Dashboard' : t({ id: 'Masuk', en: 'Sign in' })} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </nav>
        </div>
      )}
    </header>
  )
}
