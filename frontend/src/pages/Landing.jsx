import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  ArrowRight,
  BookOpen,
  FileText,
  GraduationCap,
  Heart,
  ListChecks,
  LogIn,
  ShieldCheck,
  Sparkles,
  StickyNote,
  TrendingUp,
  Users,
} from 'lucide-react'
import LandingNavbar from '../components/ui/LandingNavbar'
import LandingFooter from '../components/ui/LandingFooter'
import HeroParallax from '../components/ui/HeroParallax'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import { buildHeroCards, curatedForContent, isImageUrl } from '../lib/heroCovers'
import { useLang, usePageMeta } from '../lib/i18n'

const FEATURES = [
  {
    icon: BookOpen,
    title: { id: 'Perpustakaan digital', en: 'Digital library' },
    body: {
      id: 'Buku PDF dan EPUB, jurnal, dan materi belajar yang dibaca langsung di browser, lengkap dengan penulis, ISBN, dan lisensi.',
      en: 'PDF and EPUB books, journals and study material you read right in the browser, with author, ISBN and license.',
    },
  },
  {
    icon: ListChecks,
    title: { id: 'Kategori berbasis bidang', en: 'Browse by field' },
    body: {
      id: 'Koleksi dikelompokkan per bidang dan sub-bidang, jadi bacaan yang relevan mudah ditemukan.',
      en: 'The collection is organised by field and sub-field, so relevant reading is easy to find.',
    },
  },
  {
    icon: Heart,
    title: { id: 'Buku favorit', en: 'Favorites' },
    body: {
      id: 'Tandai buku yang ingin dibaca lagi dan temukan semuanya di dashboard.',
      en: 'Save books you want to come back to and find them all on your dashboard.',
    },
  },
  {
    icon: TrendingUp,
    title: { id: 'Progres bacaan', en: 'Reading progress' },
    body: {
      id: 'Posisi halaman terakhir tersimpan otomatis sehingga bacaan bisa dilanjutkan kapan saja.',
      en: 'Your last position is saved automatically, so you can pick up where you left off on any device.',
    },
  },
  {
    icon: StickyNote,
    title: { id: 'Catatan per halaman', en: 'Page notes' },
    body: {
      id: 'Simpan catatan pada halaman tertentu dan temukan kembali semuanya dari dashboard.',
      en: 'Write notes on any page and find them again from your dashboard.',
    },
  },
  {
    icon: FileText,
    title: { id: 'Pencarian materi', en: 'Smart search' },
    body: {
      id: 'Cari berdasarkan judul, penulis, dan kata sinonim yang relevan di seluruh koleksi.',
      en: 'Search by title, author and related synonyms across the whole collection.',
    },
  },
]

const MISSION = [
  {
    id: 'Membuka akses bacaan berkualitas yang gratis dan bisa dibaca siapa saja, di mana saja.',
    en: 'Open up quality reading that is free for anyone, anywhere.',
  },
  {
    id: 'Hanya menyajikan buku yang legal: domain publik, berlisensi terbuka, atau dengan izin pemilik haknya.',
    en: 'Only host books that are legal to share: public domain, openly licensed, or with the rights holder\'s permission.',
  },
  {
    id: 'Membuat membaca di layar senyaman buku fisik: progres, catatan, dan favorit selalu tersimpan.',
    en: 'Make reading on screen as comfortable as a printed book, with progress, notes and favorites always saved.',
  },
  {
    id: 'Bermitra dengan sekolah dan kampus agar koleksi digital mereka mudah diakses pelajar.',
    en: 'Partner with schools and universities so their students can reach digital collections easily.',
  },
]

/**
 * Ambil data dengan dua tahap supaya fetch kedua ringan:
 * 1. `/api/fields` (paralel dengan`) — untuk showcase kategori.
 * 2. `/api/contents?limit=...` per bidang dengan slug yang dikenal /library.
 * Semua kegagalan ditelan menjadi state kosong: landing tetap utuh tanpa backend.
 */
function useLandingData() {
  const [state, setState] = useState({ fields: [], contents: [], loading: true })

  useEffect(() => {
    const controller = new AbortController()
    let cancelled = false

    async function load() {
      try {
        const fieldsJson = await apiFetch('/api/fields', { signal: controller.signal })
        const fields = (fieldsJson?.data || []).filter(field => field.is_active !== false)
        const firstThree = fields.slice(0, 3)
        const results = await Promise.all(
          firstThree.map(field =>
            apiFetch(`/api/contents?limit=4&field_id=${encodeURIComponent(field.id)}`, {
              signal: controller.signal,
            }).catch(() => null)
          )
        )
        if (cancelled) return
        const contents = results.flatMap(json => json?.data || [])
        setState({ fields, contents, loading: false })
      } catch (err) {
        if (cancelled || err.name === 'AbortError') return
        setState({ fields: [], contents: [], loading: false })
      }
    }

    load()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [])

  return state
}

/** Scroll ke hash setelah landing dirender (Link dari halaman lain / navbar footer). */
function useHashScroll() {
  const { hash } = useLocation()

  useEffect(() => {
    if (!hash) return
    const id = hash.slice(1)
    // requestAnimationFrame memberi kesempatan layout (section + gambar) selesai.
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ block: 'start' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [hash])
}

function SectionHeading({ eyebrow, title, body, align = 'left' }) {
  return (
    <div className={align === 'center' ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl'}>
      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-clay-deep">{eyebrow}</p>
      <h2 className="mt-3 font-serif text-3xl leading-tight tracking-tight text-charcoal sm:text-4xl">{title}</h2>
      {body && <p className="mt-4 text-base leading-relaxed text-muted">{body}</p>}
    </div>
  )
}

function About() {
  const { t } = useLang()
  return (
    <section id="tentang" className="scroll-mt-24 border-t border-sand/70 bg-ivory">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16 lg:px-8 lg:py-24">
        <div>
          <SectionHeading
            eyebrow={t({ id: 'Tentang Edulib', en: 'About Edulib' })}
            title={t({
              id: 'Buku legal dan bebas dibaca, dalam satu rak digital.',
              en: 'Books that are free and legal to read, on one digital shelf.',
            })}
            body={t({
              id: 'Edulib mengumpulkan buku dan materi belajar dari domain publik dan berlisensi terbuka, lalu menyajikannya dalam pembaca yang nyaman di browser. Gratis untuk dibaca siapa saja.',
              en: 'Edulib collects public-domain and openly licensed books and study material and serves them in a comfortable in-browser reader. Free for anyone to read.',
            })}
          />
          <Link
            to="/tentang"
            className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-clay-deep hover:underline"
          >
            {t({ id: 'Kenali tim dan cerita kami', en: 'Meet the team and our story' })} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="rounded-2xl border border-sand bg-cream/60 p-6">
            <ShieldCheck className="h-6 w-6 text-clay" aria-hidden="true" />
            <h3 className="mt-4 font-serif text-xl text-charcoal">{t({ id: 'Lisensi jelas', en: 'Clear licensing' })}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {t({
                id: 'Setiap buku mencantumkan lisensi dan sumbernya. Pemilik hak bisa meminta buku diturunkan kapan saja.',
                en: 'Every book shows its license and source. Rights holders can request a takedown at any time.',
              })}
            </p>
          </div>
          <div className="rounded-2xl border border-sand bg-cream/60 p-6">
            <Users className="h-6 w-6 text-clay" aria-hidden="true" />
            <h3 className="mt-4 font-serif text-xl text-charcoal">{t({ id: 'Dikurasi bersama', en: 'Curated together' })}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {t({
                id: 'Kontributor komunitas bisa mengirim buku. Setiap kiriman diperiksa admin sebelum tampil di perpustakaan.',
                en: 'Community contributors can submit books. Every submission is reviewed by an admin before it goes live.',
              })}
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}

function Features() {
  const { t } = useLang()
  return (
    <section id="fitur" className="scroll-mt-24 bg-cream/50">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
        <SectionHeading
          eyebrow={t({ id: 'Fitur platform', en: 'Platform features' })}
          title={t({ id: 'Semua yang dibutuhkan untuk membaca dan belajar.', en: 'Everything you need to read and learn.' })}
          body={t({
            id: 'Fitur Edulib mengikuti alur baca nyata: menemukan buku, membaca, mencatat, lalu melanjutkan.',
            en: 'Edulib follows how people actually read: find a book, read it, take notes, and come back later.',
          })}
        />
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <article key={title.id} className="rounded-2xl border border-sand bg-ivory p-6 transition hover:border-clay/40 hover:shadow-sm">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-cream text-clay-deep">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 font-serif text-lg text-charcoal">{t(title)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{t(body)}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

function LibraryShowcase({ contents, loading }) {
  const shelves = contents.slice(0, 6)
  const { t } = useLang()

  return (
    <section id="koleksi" className="scroll-mt-24 bg-ivory">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <SectionHeading
            eyebrow={t({ id: 'Perpustakaan digital', en: 'Digital library' })}
            title={t({ id: 'Baca langsung di browser.', en: 'Read right in your browser.' })}
            body={t({
              id: 'Koleksi PDF dan e-book yang dikurasi per bidang. Buka dari perangkat mana pun dan lanjutkan tepat di halaman terakhir.',
              en: 'PDF and e-book collections curated by field. Open them on any device and continue exactly where you stopped.',
            })}
          />
          <Link
            to="/library"
            className="inline-flex shrink-0 items-center gap-2 rounded-full border border-charcoal/20 px-5 py-2.5 text-sm font-semibold text-charcoal transition hover:border-clay hover:text-clay-deep"
          >
            {t({ id: 'Lihat semua koleksi', en: 'See the full collection' })} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-12 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {loading && Array.from({ length: 6 }).map((_, i) => (
            <div key={`skeleton-${i}`} className="aspect-[3/4] animate-pulse rounded-xl border border-sand bg-cream/60" />
          ))}
          {!loading && shelves.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-sand bg-cream/40 p-8 text-center">
              <p className="font-serif text-lg text-charcoal">{t({ id: 'Koleksi sedang disiapkan.', en: 'The collection is loading.' })}</p>
              <p className="mt-1 text-sm text-muted">
                {t({
                  id: 'Buka perpustakaan untuk melihat daftar bidang dan materi yang tersedia.',
                  en: 'Open the library to see the available fields and books.',
                })}
              </p>
            </div>
          )}
          {!loading && shelves.map((content, index) => {
            const curated = curatedForContent(content, index)
            const src = isImageUrl(content.cover_url) ? content.cover_url : curated?.src
            return (
            <Link
              key={content.id}
              to="/library"
              className="group block overflow-hidden rounded-xl border border-sand bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-md"
            >
              <div className="aspect-[2/3] bg-cream">
                {src ? (
                  <img
                    src={src}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-serif text-sm text-muted">
                    Edulib
                  </div>
                )}
              </div>
              <div className="p-3">
                <p className="line-clamp-2 text-xs font-semibold leading-snug text-charcoal">{content.title}</p>
                {content.author && <p className="mt-1 line-clamp-1 text-[11px] text-muted">{content.author}</p>}
              </div>
            </Link>
            )
          })}
        </div>

      </div>
    </section>
  )
}

function CategoryShowcase({ fields, loading }) {
  const { t } = useLang()
  return (
    <section id="kategori" className="scroll-mt-24 bg-charcoal text-ivory">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
        <div className="grid gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-16">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-clay">{t({ id: 'Kategori', en: 'Categories' })}</p>
            <h2 className="mt-3 max-w-lg font-serif text-3xl leading-tight tracking-tight sm:text-4xl">
              {t({ id: 'Jelajahi koleksi per bidang.', en: 'Explore the collection by field.' })}
            </h2>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-ivory/65">
              {t({
                id: 'Koleksi dikelompokkan per bidang dan sub-bidang, sehingga kamu bisa menjelajah topik yang diminati lalu langsung membaca.',
                en: 'Books are grouped by field and sub-field, so you can browse the topics you care about and start reading right away.',
              })}
            </p>
            <Link
              to="/library"
              className="mt-8 inline-flex items-center gap-2 rounded-full bg-ivory px-5 py-2.5 text-sm font-semibold text-charcoal transition hover:bg-cream"
            >
              {t({ id: 'Buka perpustakaan', en: 'Open the library' })} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {loading && Array.from({ length: 4 }).map((_, i) => (
              <div key={`f-skeleton-${i}`} className="h-28 animate-pulse rounded-xl bg-ivory/10" />
            ))}
            {!loading && fields.length === 0 && (
              <p className="rounded-xl border border-ivory/15 p-6 text-sm text-ivory/60 sm:col-span-2">
                {t({
                  id: 'Daftar bidang belum dapat dimuat. Perpustakaan tetap dapat dibuka dari menu.',
                  en: 'Fields could not be loaded. The library is still available from the menu.',
                })}
              </p>
            )}
            {!loading && fields.slice(0, 4).map(field => (
              <Link
                key={field.id}
                to={`/field/${field.id}`}
                className="group rounded-xl border border-ivory/15 bg-ivory/[0.03] p-5 transition hover:border-clay/60 hover:bg-ivory/[0.06]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-2xl" aria-hidden="true">{field.icon || '📚'}</span>
                  <ArrowRight className="h-4 w-4 text-ivory/40 transition group-hover:text-clay" aria-hidden="true" />
                </div>
                <h3 className="mt-3 font-serif text-lg">{field.name}</h3>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ivory/55">{field.description}</p>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

function Mission() {
  const { t } = useLang()
  return (
    <section id="misi" className="scroll-mt-24 bg-ivory">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
        <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <SectionHeading
            eyebrow={t({ id: 'Misi kami', en: 'Our mission' })}
            title={t({ id: 'Bacaan berkualitas yang terbuka untuk semua orang.', en: 'Quality reading, open to everyone.' })}
          />
          <div className="space-y-6">
            {MISSION.map((item, index) => (
              <div key={item.id} className="flex gap-4 border-b border-sand pb-5 last:border-0">
                <span className="font-serif text-2xl text-clay/70">{String(index + 1).padStart(2, '0')}</span>
                <p className="text-base leading-relaxed text-ink/80">{t(item)}</p>
              </div>
            ))}
            <Link to="/institusi" className="inline-flex items-center gap-2 text-sm font-semibold text-clay-deep hover:underline">
              {t({ id: 'Edulib untuk sekolah dan kampus', en: 'Edulib for schools and universities' })} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

function CallToAction() {
  const { user } = useAuth()
  const isAuthenticated = Boolean(user)
  const { t } = useLang()

  return (
    <section className="bg-cream/60">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="relative overflow-hidden rounded-3xl border border-sand bg-charcoal px-6 py-12 text-center sm:px-12 sm:py-16">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(198,93,40,0.22),transparent_70%)]" />
          <div className="relative">
            <p className="inline-flex items-center gap-2 rounded-full border border-ivory/15 px-3 py-1 text-xs font-medium text-ivory/70">
              <Sparkles className="h-3.5 w-3.5 text-clay" aria-hidden="true" /> {t({ id: 'Gratis untuk mulai menjelajah', en: 'Free to start exploring' })}
            </p>
            <h2 className="mx-auto mt-5 max-w-2xl font-serif text-3xl leading-tight tracking-tight text-ivory sm:text-4xl">
              {t({ id: 'Mulai dari satu bacaan.', en: 'Start with one book.' })}
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-ivory/60 sm:text-base">
              {t({
                id: 'Buka perpustakaan untuk melihat bidang yang tersedia, atau masuk untuk melanjutkan progres dan catatanmu.',
                en: 'Open the library to see what is available, or sign in to continue your progress and notes.',
              })}
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                to="/library"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-ivory px-6 py-3 text-sm font-semibold text-charcoal transition hover:bg-cream"
              >
                <BookOpen className="h-4 w-4" aria-hidden="true" /> {t({ id: 'Jelajahi Perpustakaan', en: 'Explore the Library' })}
              </Link>
              {isAuthenticated ? (
                <Link
                  to="/dashboard"
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-ivory/25 px-6 py-3 text-sm font-semibold text-ivory transition hover:border-ivory/60"
                >
                  <GraduationCap className="h-4 w-4" aria-hidden="true" /> {t({ id: 'Buka Dashboard', en: 'Open Dashboard' })}
                </Link>
              ) : (
                <Link
                  to="/login"
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-ivory/25 px-6 py-3 text-sm font-semibold text-ivory transition hover:border-ivory/60"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" /> {t({ id: 'Masuk', en: 'Sign in' })}
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export default function Landing() {
  useHashScroll()
  const { t } = useLang()
  usePageMeta(null, t({
    id: 'Edulib adalah perpustakaan digital terbuka: baca buku dan materi belajar secara gratis, kapan saja.',
    en: 'Edulib is an open digital library: read books and study material for free, anytime.',
  }))
  const { fields, contents, loading } = useLandingData()

  // Data API diutamakan; sampul kurasi lokal mengisi sisanya sehingga hero
  // tetap 3 baris penuh walau backend offline. Lihat src/lib/heroCovers.js.
  const cards = useMemo(() => buildHeroCards(contents), [contents])

  return (
    <div className="min-h-screen bg-ivory">
      <LandingNavbar />
      <main>
        <HeroParallax cards={cards} />
        <About />
        <Features />
        <LibraryShowcase contents={contents} loading={loading} />
        <CategoryShowcase fields={fields} loading={loading} />
        <Mission />
        <CallToAction />
      </main>
      <LandingFooter />
    </div>
  )
}
