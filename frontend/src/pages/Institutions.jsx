import { Link } from 'react-router-dom'
import { ArrowRight, Check, Clock, Mail } from 'lucide-react'
import LandingNavbar from '../components/ui/LandingNavbar'
import LandingFooter from '../components/ui/LandingFooter'
import { CONTACT } from '../lib/contact'
import { useLang, usePageMeta } from '../lib/i18n'

// Hanya fitur yang benar-benar ada yang ditandai "ready". Sisanya "planned"
// dan tampil sebagai "dalam pengembangan" supaya tidak ada klaim berlebihan.
const READER_PLAN = [
  { id: 'Seluruh koleksi publik, tanpa iklan', en: 'The full public collection, no ads' },
  { id: 'Pembaca PDF & EPUB di browser', en: 'PDF & EPUB reader in the browser' },
  { id: 'Progres, catatan, dan favorit tersimpan', en: 'Saved progress, notes and favorites' },
  { id: 'Masuk dengan Google atau email', en: 'Sign in with Google or email' },
]

const INSTITUTION_PLAN = [
  { ready: true, text: { id: 'Semua fitur untuk pembaca', en: 'Everything readers get' } },
  { ready: true, text: { id: 'Akun kontributor untuk mengirim buku institusi', en: 'Contributor accounts to submit your own books' } },
  { ready: true, text: { id: 'Pendampingan langsung dari tim Edulib selama pilot', en: 'Hands-on support from the Edulib team during the pilot' } },
  { ready: false, text: { id: 'Koleksi khusus untuk siswa institusi', en: 'A private collection for your students' } },
  { ready: false, text: { id: 'Laporan progres baca per kelas', en: 'Reading progress reports per class' } },
  { ready: false, text: { id: 'Login terbatas untuk domain email sekolah', en: 'Sign-in restricted to your school email domain' } },
]

const STEPS = [
  {
    title: { id: 'Hubungi kami', en: 'Get in touch' },
    body: { id: 'Ceritakan jumlah siswa dan jenis bacaan yang dibutuhkan.', en: 'Tell us how many students you have and what they need to read.' },
  },
  {
    title: { id: 'Kami siapkan koleksi', en: 'We set up the collection' },
    body: { id: 'Kami kumpulkan buku legal yang relevan dan siapkan akun kontributor.', en: 'We gather relevant legal books and create contributor accounts.' },
  },
  {
    title: { id: 'Evaluasi bersama', en: 'Review together' },
    body: { id: 'Setelah masa pilot, kita tinjau pemakaiannya dan sepakati paket berlangganan.', en: 'After the pilot we review usage together and agree on a subscription.' },
  },
]

export default function Institutions() {
  const { t } = useLang()
  usePageMeta(
    t({ id: 'Untuk Institusi', en: 'For Institutions' }),
    t({
      id: 'Program pilot Edulib untuk sekolah dan kampus: koleksi digital, akun kontributor, dan pendampingan.',
      en: 'Edulib pilot program for schools and universities: digital collections, contributor accounts and hands-on support.',
    }),
  )
  const subject = encodeURIComponent(t({ id: 'Program pilot Edulib untuk institusi', en: 'Edulib institution pilot' }))
  const mailto = `mailto:${CONTACT.email}?subject=${subject}`

  return (
    <div className="min-h-screen bg-ivory">
      <LandingNavbar active={false} />
      <main>
        <section className="border-b border-sand/70 bg-cream/40">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-clay-deep">
              {t({ id: 'Untuk sekolah & kampus', en: 'For schools & universities' })}
            </p>
            <h1 className="mt-4 max-w-3xl font-serif text-4xl leading-tight tracking-tight text-charcoal sm:text-5xl">
              {t({ id: 'Gratis untuk pembaca. Berlangganan untuk institusi.', en: 'Free for readers. A subscription for institutions.' })}
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted">
              {t({
                id: 'Sekolah dan kampus bisa memakai Edulib sebagai perpustakaan digital untuk siswanya. Saat ini kami membuka program pilot untuk institusi pertama.',
                en: 'Schools and universities can use Edulib as the digital library for their students. We are now opening a pilot program for our first institutions.',
              })}
            </p>
            <a
              href={mailto}
              className="mt-8 inline-flex items-center gap-2 rounded-full bg-charcoal px-6 py-3 text-sm font-semibold text-ivory transition hover:bg-clay-deep"
            >
              <Mail className="h-4 w-4" aria-hidden="true" /> {t({ id: 'Daftar program pilot', en: 'Join the pilot' })}
            </a>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-6 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:px-8 lg:py-20">
          <article className="flex flex-col rounded-2xl border border-sand bg-white/70 p-8">
            <h2 className="font-serif text-2xl text-charcoal">{t({ id: 'Pembaca', en: 'Readers' })}</h2>
            <p className="mt-2 font-serif text-4xl text-charcoal">{t({ id: 'Gratis', en: 'Free' })}</p>
            <p className="mt-2 text-sm text-muted">{t({ id: 'Untuk siapa saja, selamanya.', en: 'For anyone, forever.' })}</p>
            <ul className="mt-6 space-y-3 text-[15px] text-ink/80">
              {READER_PLAN.map(item => (
                <li key={item.id} className="flex gap-3">
                  <Check className="mt-0.5 h-5 w-5 shrink-0 text-clay" aria-hidden="true" /> {t(item)}
                </li>
              ))}
            </ul>
            <Link
              to="/library"
              className="mt-8 inline-flex items-center justify-center gap-2 rounded-full border border-charcoal/20 px-5 py-2.5 text-sm font-semibold text-charcoal transition hover:border-clay hover:text-clay-deep"
            >
              {t({ id: 'Mulai membaca', en: 'Start reading' })} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </article>

          <article className="flex flex-col rounded-2xl border-2 border-clay bg-white p-8">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-serif text-2xl text-charcoal">{t({ id: 'Institusi', en: 'Institutions' })}</h2>
              <span className="rounded-full bg-cream px-3 py-1 text-xs font-semibold text-clay-deep">
                {t({ id: 'Program pilot', en: 'Pilot program' })}
              </span>
            </div>
            <p className="mt-2 font-serif text-4xl text-charcoal">{t({ id: 'Hubungi kami', en: 'Contact us' })}</p>
            <p className="mt-2 text-sm text-muted">
              {t({ id: 'Harga per institusi, sesuai jumlah siswa.', en: 'Priced per institution, based on student count.' })}
            </p>
            <ul className="mt-6 space-y-3 text-[15px] text-ink/80">
              {INSTITUTION_PLAN.map(({ ready, text }) => (
                <li key={text.id} className="flex gap-3">
                  {ready ? (
                    <Check className="mt-0.5 h-5 w-5 shrink-0 text-clay" aria-hidden="true" />
                  ) : (
                    <Clock className="mt-0.5 h-5 w-5 shrink-0 text-muted" aria-hidden="true" />
                  )}
                  <span>
                    {t(text)}
                    {!ready && (
                      <span className="ml-2 text-xs font-medium text-muted">
                        {t({ id: '(dalam pengembangan)', en: '(in development)' })}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            <a
              href={mailto}
              className="mt-8 inline-flex items-center justify-center gap-2 rounded-full bg-charcoal px-5 py-2.5 text-sm font-semibold text-ivory transition hover:bg-clay-deep"
            >
              <Mail className="h-4 w-4" aria-hidden="true" /> {t({ id: 'Daftar program pilot', en: 'Join the pilot' })}
            </a>
          </article>
        </section>

        <section className="border-t border-sand/70 bg-cream/40">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <h2 className="font-serif text-3xl tracking-tight text-charcoal">{t({ id: 'Cara kerja pilot', en: 'How the pilot works' })}</h2>
            <ol className="mt-10 grid gap-6 sm:grid-cols-3">
              {STEPS.map(({ title, body }, index) => (
                <li key={title.id} className="rounded-2xl border border-sand bg-ivory p-6">
                  <span className="font-serif text-3xl text-clay/70">{String(index + 1).padStart(2, '0')}</span>
                  <h3 className="mt-3 font-serif text-lg text-charcoal">{t(title)}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{t(body)}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>
      <LandingFooter />
    </div>
  )
}
