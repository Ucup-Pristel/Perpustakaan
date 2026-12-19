import { useEffect } from 'react'
import LandingFooter from '../ui/LandingFooter'

/**
 * Kerangka halaman legal (privasi, ketentuan). Navbar aplikasi dipasang oleh
 * AppShell; halaman ini menambah judul, tanggal berlaku, isi, dan footer.
 * `sections` berisi { id, title, body } supaya daftar isi dan anchor sinkron.
 */
export default function LegalPage({ title, updated, intro, sections }) {
  useEffect(() => {
    const previous = document.title
    document.title = `${title} · Edulib`
    return () => { document.title = previous }
  }, [title])

  return (
    <>
      <main className="bg-ivory">
        <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
          <header className="border-b border-sand pb-8">
            <h1 className="font-serif text-3xl font-semibold tracking-tight text-charcoal sm:text-4xl">{title}</h1>
            <p className="mt-3 text-sm text-gray-500">Berlaku sejak {updated}</p>
            <div className="mt-6 space-y-3 text-[15px] leading-relaxed text-gray-700">{intro}</div>
          </header>

          <nav aria-label="Daftar isi" className="mt-8 rounded-xl border border-sand bg-white/60 p-5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-500">Daftar isi</h2>
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm">
              {sections.map(({ id, title: sectionTitle }) => (
                <li key={id}>
                  <a href={`#${id}`} className="text-clay-deep hover:underline">{sectionTitle}</a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="mt-10 space-y-10">
            {sections.map(({ id, title: sectionTitle, body }, index) => (
              <section key={id} id={id} className="scroll-mt-24">
                <h2 className="font-serif text-xl font-semibold text-charcoal">
                  {index + 1}. {sectionTitle}
                </h2>
                <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-gray-700">{body}</div>
              </section>
            ))}
          </div>
        </article>
      </main>
      <LandingFooter />
    </>
  )
}
