import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, BookOpen, Building2, Cloud, ExternalLink, Mail, MapPin, Phone, ShieldCheck, Users } from 'lucide-react'
import LandingNavbar from '../components/ui/LandingNavbar'
import LandingFooter from '../components/ui/LandingFooter'
import { apiFetch } from '../lib/api'
import { CONTACT, FOUNDED, FOUNDER, FULL_ADDRESS } from '../lib/contact'
import { useLang, usePageMeta } from '../lib/i18n'

// Angka koleksi diambil langsung dari API publik, bukan ditulis tangan,
// supaya halaman ini tidak pernah membesar-besarkan ukuran koleksi.
function useCollectionStats() {
  const [stats, setStats] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      apiFetch('/api/contents?limit=1', { signal: controller.signal }),
      apiFetch('/api/fields', { signal: controller.signal }),
    ])
      .then(([contents, fields]) => {
        const books = Number(contents?.meta?.total)
        const fieldCount = (fields?.data || []).filter(field => field.is_active !== false).length
        if (Number.isFinite(books)) setStats({ books, fields: fieldCount })
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])
  return stats
}

const BUILT = [
  {
    icon: BookOpen,
    title: { id: 'Pembaca PDF & EPUB', en: 'PDF & EPUB reader' },
    body: {
      id: 'Membaca langsung di browser, dengan progres, catatan per halaman, dan favorit yang tersimpan di akun.',
      en: 'Read in the browser, with progress, page notes and favorites saved to your account.',
    },
  },
  {
    icon: ShieldCheck,
    title: { id: 'Koleksi yang legal', en: 'A legal collection' },
    body: {
      id: 'Setiap buku punya lisensi dan sumber. Pengumpul otomatis kami hanya mengambil buku domain publik atau berlisensi Creative Commons, dan menghormati robots.txt.',
      en: 'Every book carries a license and source. Our collection bot only takes public-domain or Creative Commons books and respects robots.txt.',
    },
  },
  {
    icon: Users,
    title: { id: 'Kontribusi komunitas', en: 'Community contributions' },
    body: {
      id: 'Kontributor bisa mengirim buku. Semua kiriman masuk antrean review dan baru tampil setelah disetujui admin.',
      en: 'Contributors can submit books. Every submission waits in a review queue and goes live only after an admin approves it.',
    },
  },
  {
    icon: Cloud,
    title: { id: 'Infrastruktur sendiri', en: 'Our own infrastructure' },
    body: {
      id: 'API Node.js dan layanan baca Rust di atas PostgreSQL, file di Cloudflare R2, dengan deploy otomatis dan backup terverifikasi.',
      en: 'A Node.js API and a Rust read service on PostgreSQL, files on Cloudflare R2, with automated deploys and verified backups.',
    },
  },
]

function FounderCard() {
  const { t } = useLang()
  const initials = FOUNDER.name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase()
  return (
    <article className="flex flex-col gap-6 rounded-2xl border border-sand bg-white/70 p-6 sm:flex-row sm:items-center sm:p-8">
      {FOUNDER.photo ? (
        <img
          src={FOUNDER.photo}
          alt={FOUNDER.name}
          width="128"
          height="128"
          className="h-28 w-28 shrink-0 rounded-full object-cover sm:h-32 sm:w-32"
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex h-28 w-28 shrink-0 items-center justify-center rounded-full bg-cream font-serif text-4xl text-clay-deep sm:h-32 sm:w-32"
        >
          {initials}
        </span>
      )}
      <div>
        <h3 className="font-serif text-2xl text-charcoal">{FOUNDER.name}</h3>
        <p className="mt-1 text-sm font-semibold text-clay-deep">{t(FOUNDER.role)}</p>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink/80">{t(FOUNDER.bio)}</p>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          {FOUNDER.linkedin && (
            <a
              href={FOUNDER.linkedin}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-sand px-3 py-1.5 font-medium text-charcoal hover:border-clay hover:text-clay-deep"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" /> LinkedIn
            </a>
          )}
          <a
            href={`mailto:${CONTACT.email}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-sand px-3 py-1.5 font-medium text-charcoal hover:border-clay hover:text-clay-deep"
          >
            <Mail className="h-4 w-4" aria-hidden="true" /> {CONTACT.email}
          </a>
        </div>
      </div>
    </article>
  )
}

export default function About() {
  const { t, lang } = useLang()
  const stats = useCollectionStats()
  usePageMeta(
    t({ id: 'Tentang Kami', en: 'About Us' }),
    t({
      id: 'Edulib adalah startup perpustakaan digital dari Bekasi, Indonesia. Kenali misi, produk, dan tim di balik Edulib.',
      en: 'Edulib is a digital library startup from Bekasi, Indonesia. Learn about our mission, product and team.',
    }),
  )
  const number = value => value.toLocaleString(lang === 'en' ? 'en-US' : 'id-ID')

  const facts = [
    { label: { id: 'Nama', en: 'Name' }, value: 'Edulib' },
    { label: { id: 'Produk', en: 'Product' }, value: t({ id: 'Perpustakaan digital terbuka (web)', en: 'Open digital library (web)' }) },
    { label: { id: 'Mulai dibangun', en: 'Started' }, value: t(FOUNDED.month) },
    { label: { id: 'Tahap', en: 'Stage' }, value: t({ id: 'Tahap awal, didanai sendiri', en: 'Early stage, self-funded' }) },
    { label: { id: 'Lokasi', en: 'Location' }, value: 'Cikarang, Kabupaten Bekasi, Indonesia' },
    { label: { id: 'Situs', en: 'Website' }, value: 'edulib.id' },
  ]

  return (
    <div className="min-h-screen bg-ivory">
      <LandingNavbar active={false} />
      <main>
        <section className="border-b border-sand/70 bg-cream/40">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-clay-deep">{t({ id: 'Tentang Kami', en: 'About Us' })}</p>
            <h1 className="mt-4 max-w-3xl font-serif text-4xl leading-tight tracking-tight text-charcoal sm:text-5xl">
              {t({
                id: 'Kami membangun perpustakaan digital yang terbuka untuk semua orang.',
                en: 'We are building a digital library that is open to everyone.',
              })}
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted">
              {t({
                id: 'Edulib adalah startup dari Bekasi, Indonesia. Kami mengumpulkan buku dan materi belajar yang legal untuk dibagikan, lalu membuatnya nyaman dibaca di perangkat apa pun, gratis.',
                en: 'Edulib is a startup from Bekasi, Indonesia. We gather books and study material that are legal to share and make them comfortable to read on any device, for free.',
              })}
            </p>
            {stats && stats.books > 0 && (
              <dl className="mt-10 flex flex-wrap gap-x-12 gap-y-6">
                <div>
                  <dt className="text-xs uppercase tracking-[0.18em] text-muted">{t({ id: 'Buku & materi', en: 'Books & titles' })}</dt>
                  <dd className="mt-1 font-serif text-4xl text-charcoal">{number(stats.books)}</dd>
                </div>
                {stats.fields > 0 && (
                  <div>
                    <dt className="text-xs uppercase tracking-[0.18em] text-muted">{t({ id: 'Bidang', en: 'Fields' })}</dt>
                    <dd className="mt-1 font-serif text-4xl text-charcoal">{number(stats.fields)}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-xs uppercase tracking-[0.18em] text-muted">{t({ id: 'Biaya untuk pembaca', en: 'Cost for readers' })}</dt>
                  <dd className="mt-1 font-serif text-4xl text-charcoal">{t({ id: 'Gratis', en: 'Free' })}</dd>
                </div>
              </dl>
            )}
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:px-8 lg:py-20">
          <div>
            <h2 className="font-serif text-3xl tracking-tight text-charcoal">{t({ id: 'Masalah yang kami selesaikan', en: 'The problem' })}</h2>
            <p className="mt-4 text-[15px] leading-relaxed text-ink/80">
              {t({
                id: 'Buku berkualitas sering mahal atau sulit dijangkau, terutama di luar kota besar. Padahal ribuan buku domain publik dan berlisensi terbuka sudah tersedia, hanya saja tersebar di banyak situs, sebagian besar berbahasa asing, dan tidak nyaman dibaca di ponsel.',
                en: 'Quality books are often expensive or hard to reach, especially outside big cities. Thousands of public-domain and openly licensed books already exist, but they are scattered across many sites, mostly in foreign languages, and uncomfortable to read on a phone.',
              })}
            </p>
          </div>
          <div>
            <h2 className="font-serif text-3xl tracking-tight text-charcoal">{t({ id: 'Solusi kami', en: 'Our solution' })}</h2>
            <p className="mt-4 text-[15px] leading-relaxed text-ink/80">
              {t({
                id: 'Edulib menyatukan buku-buku itu di satu tempat, dengan kategori per bidang, pencarian yang paham sinonim, dan pembaca yang mengingat posisi terakhirmu. Setiap buku mencantumkan lisensi dan sumbernya, dan pemilik hak bisa meminta buku diturunkan.',
                en: 'Edulib brings those books together in one place, organised by field, with synonym-aware search and a reader that remembers where you stopped. Every book lists its license and source, and rights holders can request a takedown.',
              })}
            </p>
          </div>
        </section>

        <section className="border-y border-sand/70 bg-cream/40">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <h2 className="font-serif text-3xl tracking-tight text-charcoal">{t({ id: 'Yang sudah berjalan', en: 'What is live today' })}</h2>
            <div className="mt-10 grid gap-4 sm:grid-cols-2">
              {BUILT.map(({ icon: Icon, title, body }) => (
                <article key={title.id} className="rounded-2xl border border-sand bg-ivory p-6">
                  <Icon className="h-6 w-6 text-clay" aria-hidden="true" />
                  <h3 className="mt-4 font-serif text-lg text-charcoal">{t(title)}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{t(body)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
            <div>
              <h2 className="font-serif text-3xl tracking-tight text-charcoal">{t({ id: 'Model bisnis', en: 'Business model' })}</h2>
              <p className="mt-4 text-[15px] leading-relaxed text-ink/80">
                {t({
                  id: 'Membaca di Edulib gratis untuk individu, dan akan tetap gratis. Pendapatan datang dari sekolah dan kampus yang memakai Edulib untuk koleksi digital mereka sendiri.',
                  en: 'Reading on Edulib is free for individuals and will stay free. Revenue comes from schools and universities that use Edulib for their own digital collections.',
                })}
              </p>
              <Link to="/institusi" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-clay-deep hover:underline">
                {t({ id: 'Lihat program untuk institusi', en: 'See the institution program' })} <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <dl className="grid gap-x-8 gap-y-5 rounded-2xl border border-sand bg-white/70 p-6 sm:grid-cols-2 sm:p-8">
              {facts.map(({ label, value }) => (
                <div key={label.id}>
                  <dt className="text-xs uppercase tracking-[0.18em] text-muted">{t(label)}</dt>
                  <dd className="mt-1 text-[15px] font-medium text-charcoal">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="border-t border-sand/70 bg-cream/40">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <h2 className="font-serif text-3xl tracking-tight text-charcoal">{t({ id: 'Tim', en: 'Team' })}</h2>
            <div className="mt-8">
              <FounderCard />
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <h2 className="font-serif text-3xl tracking-tight text-charcoal">{t({ id: 'Hubungi kami', en: 'Contact us' })}</h2>
          <address className="mt-6 grid gap-4 text-[15px] not-italic text-ink/80 sm:grid-cols-3">
            <a href={`mailto:${CONTACT.email}`} className="flex items-start gap-3 rounded-2xl border border-sand p-5 hover:border-clay">
              <Mail className="mt-0.5 h-5 w-5 shrink-0 text-clay" aria-hidden="true" /> {CONTACT.email}
            </a>
            <a href={CONTACT.phoneHref} className="flex items-start gap-3 rounded-2xl border border-sand p-5 hover:border-clay">
              <Phone className="mt-0.5 h-5 w-5 shrink-0 text-clay" aria-hidden="true" /> {CONTACT.phone}
            </a>
            <p className="flex items-start gap-3 rounded-2xl border border-sand p-5">
              <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-clay" aria-hidden="true" /> {FULL_ADDRESS}
            </p>
          </address>
          <p className="mt-6 inline-flex items-center gap-2 text-sm text-muted">
            <Building2 className="h-4 w-4" aria-hidden="true" />
            {t({ id: 'Lihat juga', en: 'See also' })}{' '}
            <Link to="/privasi" className="text-clay-deep hover:underline">{t({ id: 'Kebijakan Privasi', en: 'Privacy Policy' })}</Link>
            ·
            <Link to="/ketentuan" className="text-clay-deep hover:underline">{t({ id: 'Syarat & Ketentuan', en: 'Terms of Service' })}</Link>
          </p>
        </section>
      </main>
      <LandingFooter />
    </div>
  )
}
