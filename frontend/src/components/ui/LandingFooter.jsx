import { Link } from 'react-router-dom'
import { BookMarked, GraduationCap, Layers } from 'lucide-react'
import { LogoMark } from './Logo'
import { CONTACT as FOOTER_CONTACT, FOUNDED } from '../../lib/contact'
import { useLang } from '../../lib/i18n'

const PAGE_LINKS = [
  { label: { id: 'Beranda', en: 'Home' }, to: '/' },
  { label: { id: 'Tentang Kami', en: 'About Us' }, to: '/tentang' },
  { label: { id: 'Untuk Institusi', en: 'For Institutions' }, to: '/institusi' },
  { label: { id: 'Fitur', en: 'Features' }, to: '/#fitur' },
]

const PRODUCT_LINKS = [
  { label: { id: 'Perpustakaan Digital', en: 'Digital Library' }, to: '/library', icon: BookMarked },
  { label: { id: 'Cari Materi', en: 'Search' }, to: '/search', icon: Layers },
  { label: { id: 'Masuk', en: 'Sign in' }, to: '/login', icon: GraduationCap },
]

const LEGAL_LINKS = [
  { label: { id: 'Kebijakan Privasi', en: 'Privacy Policy' }, to: '/privasi' },
  { label: { id: 'Syarat & Ketentuan', en: 'Terms of Service' }, to: '/ketentuan' },
]

/**
 * Footer landing. Kontak diambil dari FOOTER_CONTACT supaya hanya ada satu
 * sumber kebenaran — tidak ada klaim bisnis di luar data yang diberikan.
 *
 * Link bagian landing memakai `/#hash`: dari halaman mana pun, klik membuka
 * landing lalu menggulir ke bagiannya.
 */
export default function LandingFooter() {
  const { email, phone, phoneHref, address, locality, region, postalCode, website } = FOOTER_CONTACT
  const { t } = useLang()

  return (
    <footer className="border-t border-sand bg-charcoal text-ivory">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2 lg:col-span-1">
            <Link to="/" className="flex items-center gap-2.5" aria-label="Edulib, beranda">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-ivory">
                <LogoMark className="h-6 w-auto" />
              </span>
              <span className="font-serif text-xl font-semibold tracking-tight">Edulib</span>
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-ivory/60">
              {t({
                id: 'Perpustakaan digital terbuka untuk pelajar, pendidik, dan siapa pun yang ingin terus belajar.',
                en: 'An open digital library for students, educators and anyone who wants to keep learning.',
              })}
            </p>
          </div>

          <nav aria-labelledby="footer-halaman">
            <h2 id="footer-halaman" className="font-sans text-xs font-semibold uppercase tracking-[0.18em] text-ivory/50">
              {t({ id: 'Halaman', en: 'Company' })}
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {PAGE_LINKS.map(({ label, to }) => (
                <li key={to}>
                  <Link to={to} className="text-ivory/75 transition hover:text-ivory">
                    {t(label)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-labelledby="footer-platform">
            <h2 id="footer-platform" className="font-sans text-xs font-semibold uppercase tracking-[0.18em] text-ivory/50">
              Platform
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {PRODUCT_LINKS.map(({ label, to, icon: Icon }) => (
                <li key={to}>
                  <Link to={to} className="inline-flex items-center gap-2 text-ivory/75 transition hover:text-ivory">
                    <Icon className="h-3.5 w-3.5 text-clay" aria-hidden="true" />
                    {t(label)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div>
            <h2
              id="footer-kontak"
              className="font-sans text-xs font-semibold uppercase tracking-[0.18em] text-ivory/50"
            >
              {t({ id: 'Kontak', en: 'Contact' })}
            </h2>
            <address className="mt-4 space-y-2.5 text-sm not-italic text-ivory/75">
              <p>
                {address}
                <br />
                {locality}
                <br />
                {region} {postalCode}
              </p>
              <p>
                <a href={`mailto:${email}`} className="transition hover:text-ivory">
                  {email}
                </a>
              </p>
              <p>
                <a href={phoneHref} className="transition hover:text-ivory">
                  {phone}
                </a>
              </p>
              <p>
                <a href={website} className="transition hover:text-ivory" rel="noreferrer">
                  edulib.id
                </a>
              </p>
            </address>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-2 border-t border-ivory/10 pt-6 text-xs text-ivory/45 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} Edulib. {t({ id: 'Dibangun di Indonesia sejak', en: 'Built in Indonesia since' })} {FOUNDED.year}.
          </p>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-5 gap-y-1">
            {LEGAL_LINKS.map(({ label, to }) => (
              <Link key={to} to={to} className="transition hover:text-ivory">
                {t(label)}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  )
}
