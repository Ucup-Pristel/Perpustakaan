import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'

// Bahasa halaman publik (Landing, Tentang, Institusi). Halaman aplikasi tetap
// berbahasa Indonesia. Pilihan diambil dari ?lang=, lalu localStorage.
// LangProvider harus berada di dalam BrowserRouter.
const STORAGE_KEY = 'edulib.lang'
const SUPPORTED = ['id', 'en']

function initialLang() {
  if (typeof window === 'undefined') return 'id'
  const fromQuery = new URLSearchParams(window.location.search).get('lang')
  if (SUPPORTED.includes(fromQuery)) return fromQuery
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (SUPPORTED.includes(stored)) return stored
  } catch {
    // localStorage bisa diblokir (mode privat); pakai bawaan.
  }
  return 'id'
}

const LangContext = createContext({ lang: 'id', setLang: () => {}, t: copy => copy?.id ?? copy })

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(initialLang)

  const setLang = useCallback(next => {
    if (!SUPPORTED.includes(next)) return
    setLangState(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // abaikan
    }
  }, [])

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  // ?lang= di URL (mis. dari redirect /about) selalu menang atas pilihan tersimpan.
  const { search } = useLocation()
  useEffect(() => {
    const fromQuery = new URLSearchParams(search).get('lang')
    if (SUPPORTED.includes(fromQuery)) setLang(fromQuery)
  }, [search, setLang])

  // `t({ id, en })` memilih teks sesuai bahasa; string biasa dikembalikan apa adanya.
  const value = useMemo(() => ({
    lang,
    setLang,
    t: copy => (copy && typeof copy === 'object' && 'id' in copy ? copy[lang] ?? copy.id : copy),
  }), [lang, setLang])

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>
}

export function useLang() {
  return useContext(LangContext)
}

/** Judul tab dan meta description per halaman publik. */
export function usePageMeta(title, description) {
  useEffect(() => {
    const previousTitle = document.title
    const meta = document.querySelector('meta[name="description"]')
    const previousDescription = meta?.getAttribute('content')
    document.title = title ? `${title} · Edulib` : 'Edulib'
    if (meta && description) meta.setAttribute('content', description)
    return () => {
      document.title = previousTitle
      if (meta && previousDescription) meta.setAttribute('content', previousDescription)
    }
  }, [title, description])
}
