/**
 * Tombol "Masuk dengan Google" (Google Identity Services).
 *
 * Google mengirim ID token ke callback; token itu diteruskan ke backend
 * (POST /api/auth/google) yang memverifikasinya. Tanpa VITE_GOOGLE_CLIENT_ID
 * tombol tidak dirender sama sekali, jadi build lokal tetap jalan.
 */
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertCircle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
const GSI_SRC = 'https://accounts.google.com/gsi/client'

let gsiPromise = null
function loadGsi() {
  if (window.google?.accounts?.id) return Promise.resolve()
  if (!gsiPromise) {
    gsiPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = GSI_SRC
      script.async = true
      script.onload = resolve
      script.onerror = () => { gsiPromise = null; reject(new Error('Gagal memuat Google')) }
      document.head.appendChild(script)
    })
  }
  return gsiPromise
}

export default function GoogleSignInButton({ text = 'signin_with', redirectTo = '/library' }) {
  const { loginWithGoogle } = useAuth()
  const navigate = useNavigate()
  const container = useRef(null)
  const [error, setError] = useState('')

  // Callback dipegang lewat ref supaya inisialisasi GSI cukup sekali.
  const onCredential = useRef(null)
  useEffect(() => {
    onCredential.current = async ({ credential }) => {
      setError('')
      try {
        await loginWithGoogle(credential)
        navigate(redirectTo, { replace: true })
      } catch (err) {
        setError(err.message)
      }
    }
  }, [loginWithGoogle, navigate, redirectTo])

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return
    let cancelled = false
    loadGsi().then(() => {
      if (cancelled || !container.current) return
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: response => onCredential.current(response),
        ux_mode: 'popup',
      })
      window.google.accounts.id.renderButton(container.current, {
        type: 'standard', theme: 'outline', size: 'large', shape: 'pill',
        text, locale: 'id', width: Math.min(container.current.offsetWidth || 320, 400),
      })
    }).catch(err => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [text])

  if (!GOOGLE_CLIENT_ID) return null

  return (
    <div className="flex flex-col gap-3">
      <div ref={container} className="flex w-full justify-center min-h-[44px]" data-testid="google-signin" />
      {error && (
        <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      <div className="flex items-center gap-3 text-xs text-gray-400">
        <span className="h-px flex-1 bg-orange-100" />
        atau dengan email
        <span className="h-px flex-1 bg-orange-100" />
      </div>
    </div>
  )
}
