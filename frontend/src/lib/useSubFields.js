import { useEffect, useState } from 'react'
import { apiFetch } from './api'

// Daftar sub-bidang untuk dropdown (publik, tanpa token).
export function useSubFields(onError) {
  const [subFields, setSubFields] = useState([])
  useEffect(() => {
    const controller = new AbortController()
    apiFetch('/api/subfields', { signal: controller.signal })
      .then(json => setSubFields(json.data || []))
      .catch(err => { if (err.name !== 'AbortError') onError?.(err) })
    return () => controller.abort()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return subFields
}
