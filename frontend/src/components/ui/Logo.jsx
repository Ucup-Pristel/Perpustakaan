/**
 * Logo Edulib (buku terbuka oranye dengan pembatas hitam), digambar ulang
 * sebagai SVG supaya tajam di semua ukuran tanpa request tambahan.
 * Sama dengan public/favicon.svg; ubah keduanya bersamaan.
 */
export function LogoMark({ className = 'h-8 w-auto' }) {
  return (
    <svg viewBox="430 562 1073 808" className={className} aria-hidden="true" focusable="false">
      <g fill="var(--color-clay)">
        <path d="M586 572Q800 598 958 776v546q-163-162-372-206z" />
        <path d="M513 632l50 10v492q247 38 385 202-183-112-435-146z" />
        <path d="M438 700l52 12v490q280 38 462 160-230-72-514-110z" />
        <path d="M1420 632l-50 10v492q-247 38-385 202 183-112 435-146z" />
        <path d="M1495 700l-52 12v490q-280 38-462 160 230-72 514-110z" />
        <path d="M1068 680q132-86 279-108v544q-209 44-371 206v-234l37-32 55 36z" />
      </g>
      <path fill="var(--color-charcoal)" d="M978 745q22-45 77-75l-5 382-37-26-35 39z" />
    </svg>
  )
}

/** Logo + nama, dipakai di navbar dan footer. */
export function Wordmark({ markClassName = 'h-7 w-auto', textClassName = 'text-xl' }) {
  return (
    <span className="flex items-center gap-2">
      <LogoMark className={markClassName} />
      <span className={`font-serif font-semibold tracking-tight text-charcoal ${textClassName}`}>Edulib</span>
    </span>
  )
}
