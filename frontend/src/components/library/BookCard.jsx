import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, ExternalLink, Heart } from 'lucide-react'
import { useUserLibrary } from '../../context/UserLibraryContext'

function isUsableImage(url) {
  return typeof url === 'string' && url.trim().length > 0
}

function CoverFallback({ title, author }) {
  return (
    <div className="flex h-full w-full flex-col justify-between bg-[linear-gradient(150deg,var(--color-cream),var(--color-sand))] p-3 sm:p-4" data-cover-fallback="">
      <BookOpen className="h-5 w-5 text-clay-deep/70" aria-hidden="true" />
      <div>
        <p className="line-clamp-4 font-serif text-sm leading-snug text-charcoal sm:text-base">{title}</p>
        {author && <p className="mt-1 line-clamp-1 text-[10px] uppercase tracking-[0.12em] text-muted">{author}</p>}
      </div>
    </div>
  )
}

// Tombol favorit di atas sampul. Saudara (bukan anak) dari tautan kartu:
// tombol di dalam <a> bukan HTML yang valid.
function FavoriteButton({ content, title }) {
  const library = useUserLibrary()
  const [busy, setBusy] = useState(false)
  if (!library.enabled || content.preview) return null
  const favorite = library.isFavorite(content.id)
  const toggle = async () => {
    setBusy(true)
    try { await library.setFavorite(content, !favorite) } catch { /* status dikembalikan oleh context */ } finally { setBusy(false) }
  }
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={favorite}
      aria-label={favorite ? `Hapus ${title} dari favorit` : `Tambah ${title} ke favorit`}
      title={favorite ? 'Hapus dari favorit' : 'Tambah ke favorit'}
      className={`absolute right-2 top-2 z-10 inline-flex h-7 w-7 items-center justify-center rounded-full bg-ivory/90 text-charcoal shadow transition-opacity hover:text-clay focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-clay ${favorite ? 'opacity-100' : 'opacity-100 sm:opacity-0 sm:group-hover/card:opacity-100'}`}
    >
      <Heart className={`h-3.5 w-3.5 ${favorite ? 'fill-current text-clay' : ''}`} aria-hidden="true" />
    </button>
  )
}

export default function BookCard({ content, priority = false }) {
  const { lastPage } = useUserLibrary()
  const cover = isUsableImage(content.cover_url) ? content.cover_url : null
  const [failedCover, setFailedCover] = useState(null)
  const title = content.title || 'Judul tidak tersedia'
  const author = content.author || ''
  const failed = Boolean(cover) && failedCover === cover

  const readable = ['pdf', 'epub'].includes(content.content_type) && Boolean(content.file_url)
  const epub = content.content_type === 'epub'
  const external = !readable && Boolean(content.source_url)
  const unavailable = !content.preview && !readable && !external
  const resumePage = readable ? lastPage(content.id) : 0
  // EPUB tidak berhalaman tetap: progress-nya disimpan dalam persen.
  const resumeLabel = epub ? `Lanjutkan (${resumePage}%)` : `Lanjutkan dari hal. ${resumePage}`

  const card = (
    <>
      <div className="relative aspect-[2/3] overflow-hidden rounded-xl border border-sand/90 bg-cream shadow-[0_14px_30px_-24px_rgba(34,31,27,0.7)] transition-shadow duration-300 group-hover:shadow-[0_20px_38px_-24px_rgba(34,31,27,0.6)] group-focus-visible:shadow-[0_20px_38px_-24px_rgba(34,31,27,0.6)]">
        {cover && !failed ? (
          <img
            src={cover}
            alt={`Sampul ${title}`}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            draggable={false}
            onError={() => setFailedCover(cover)}
            className="h-full w-full select-none object-cover"
          />
        ) : (
          <CoverFallback title={title} author={author} />
        )}
        {(content.kind === 'journal' || epub) && (
          <span className="absolute bottom-2 left-2 flex gap-1">
            {content.kind === 'journal' && <span className="rounded-full bg-charcoal/80 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-ivory">Jurnal</span>}
            {epub && <span className="rounded-full bg-ivory/90 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-charcoal">EPUB</span>}
          </span>
        )}
        {external && (
          <span className="absolute bottom-2 right-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-charcoal/80 text-ivory">
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </span>
        )}
      </div>
      <div className="mt-2 min-h-[2.5rem] px-0.5">
        <p className="line-clamp-2 text-xs font-semibold leading-snug text-charcoal">{title}</p>
        {(author || unavailable || content.preview) && (
          <p className="mt-0.5 line-clamp-1 text-[10px] text-muted">
            {author || (content.preview ? 'Pratinjau pengembangan' : 'Belum tersedia')}
          </p>
        )}
        {resumePage > 0 && (
          <p className="mt-1 text-[10px] font-semibold text-clay-deep" data-resume-page={resumePage}>{resumeLabel}</p>
        )}
      </div>
    </>
  )

  const base = 'group block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-clay'
  const cardProps = { 'data-book-card': content.id }

  return (
    <div className="group/card relative">
      <FavoriteButton content={content} title={title} />
      <CardLink content={content} title={title} author={author} base={base} cardProps={cardProps} readable={readable} external={external} resumePage={resumePage} epub={epub}>{card}</CardLink>
    </div>
  )
}

function CardLink({ content, title, author, base, cardProps, readable, external, resumePage, epub, children: card }) {
  if (content.preview) {
    return <div {...cardProps} className={`${base} cursor-default`} aria-label={`${title} (pratinjau pengembangan)`}>{card}</div>
  }

  if (readable) {
    return (
      <Link {...cardProps} to={`/read/${content.id}`} aria-label={`${resumePage ? `Lanjutkan ${title} ${epub ? `dari ${resumePage}%` : `dari halaman ${resumePage}`}` : `Baca ${title}`}${author ? ` oleh ${author}` : ''}`} className={base}>
        {card}
      </Link>
    )
  }

  if (external) {
    return (
      <a
        {...cardProps}
        href={content.source_url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Buka sumber eksternal ${title}${author ? ` oleh ${author}` : ''}`}
        className={base}
      >
        {card}
      </a>
    )
  }

  return <div {...cardProps} className={`${base} cursor-default`} aria-disabled="true" aria-label={`${title} belum tersedia`}>{card}</div>
}
