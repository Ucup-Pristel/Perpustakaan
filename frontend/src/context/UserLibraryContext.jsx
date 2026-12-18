/**
 * UserLibraryContext — data baca milik user yang login: progress per buku
 * (untuk "Baru saja dibaca" dan "Lanjutkan dari hal. X") dan favorit.
 *
 * Satu sumber untuk semua halaman, supaya kartu buku tidak masing-masing
 * meminta progress (dulu N+1 request per daftar). Tamu: semua kosong, tanpa
 * request.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from './AuthContext'
import { apiFetch } from '../lib/api'

const EMPTY = { progress: [], favorites: [] }

const UserLibraryContext = createContext(null)

export function UserLibraryProvider({ children }) {
  const { token } = useAuth()
  const [data, setData] = useState(EMPTY)
  const request = useRef(0)

  const refresh = useCallback(async () => {
    const id = ++request.current
    if (!token) {
      setData(EMPTY)
      return
    }
    // Gagal di sini tidak boleh merusak halaman: tampil seperti tanpa data.
    const [progress, favorites] = await Promise.all([
      apiFetch('/api/activity/reading-progress', { token }).then(json => json.data || []).catch(() => null),
      apiFetch('/api/activity/favorites', { token }).then(json => json.data || []).catch(() => null),
    ])
    if (id !== request.current) return
    setData(previous => ({
      progress: progress ?? previous.progress,
      favorites: favorites ?? previous.favorites,
    }))
  }, [token])

  useEffect(() => { refresh() }, [refresh])

  const setFavorite = useCallback(async (content, favorite) => {
    if (!token || !content?.id) return
    const id = Number(content.id)
    const apply = on => setData(previous => {
      const rest = previous.favorites.filter(item => Number(item.id) !== id)
      return { ...previous, favorites: on ? [content, ...rest] : rest }
    })
    apply(favorite)
    try {
      await apiFetch(`/api/activity/favorites/${id}`, { method: favorite ? 'PUT' : 'DELETE', token })
    } catch (err) {
      apply(!favorite)
      throw err
    }
  }, [token])

  const value = useMemo(() => {
    const progressById = new Map(data.progress.map(item => [Number(item.id), Number(item.last_page) || 1]))
    const favoriteIds = new Set(data.favorites.map(item => Number(item.id)))
    return {
      enabled: Boolean(token),
      progress: data.progress,
      favorites: data.favorites,
      lastPage: id => progressById.get(Number(id)) || 0,
      isFavorite: id => favoriteIds.has(Number(id)),
      setFavorite,
      refresh,
    }
  }, [data, refresh, setFavorite, token])

  return <UserLibraryContext.Provider value={value}>{children}</UserLibraryContext.Provider>
}

const FALLBACK = {
  enabled: false,
  progress: [],
  favorites: [],
  lastPage: () => 0,
  isFavorite: () => false,
  setFavorite: async () => {},
  refresh: async () => {},
}

// eslint-disable-next-line react-refresh/only-export-components
export function useUserLibrary() {
  return useContext(UserLibraryContext) || FALLBACK
}
