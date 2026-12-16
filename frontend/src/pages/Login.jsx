import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LogIn, AlertCircle, Loader2 } from 'lucide-react'
import { LogoMark } from '../components/ui/Logo'
import { useAuth } from '../context/AuthContext'
import GoogleSignInButton from '../components/GoogleSignInButton'

export default function Login() {
  const { login } = useAuth()
  const navigate   = useNavigate()

  const [email,    setEmail]    = useState('')
  const [password, setPassword] = useState('')
  const [error,    setError]    = useState('')
  const [loading,  setLoading]  = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await login(email.trim(), password)
      navigate('/library', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-ivory flex flex-col items-center justify-center px-4">
      {/* Card */}
      <div className="w-full max-w-md bg-white rounded-2xl shadow-lg border border-orange-100 overflow-hidden">
        {/* Header strip */}
        <div className="bg-gradient-to-r from-amber-800 to-orange-700 px-6 py-8 text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-white mb-3 shadow-sm">
            <LogoMark className="w-9 h-auto" />
          </div>
          <h1 className="text-white text-2xl font-extrabold tracking-tight">Masuk Akun</h1>
          <p className="text-amber-100 text-sm mt-1">Perpustakaan digital terbuka</p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="px-6 py-7 flex flex-col gap-4">
          <GoogleSignInButton text="signin_with" />

          {error && (
            <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-gray-700" htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="kamu@email.com"
              className="w-full rounded-xl border border-orange-200 bg-orange-50 px-4 py-2.5 text-sm text-gray-800 placeholder-gray-400 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-200 transition"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-gray-700" htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-orange-200 bg-orange-50 px-4 py-2.5 text-sm text-gray-800 placeholder-gray-400 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-200 transition"
            />
          </div>

          <p className="-mt-2 text-right text-xs">
            <Link to="/forgot-password" className="text-amber-700 font-semibold hover:underline">Lupa password?</Link>
          </p>

          <button
            type="submit"
            disabled={loading}
            className="mt-1 w-full flex items-center justify-center gap-2 bg-amber-700 hover:bg-amber-800 disabled:opacity-60 text-white font-semibold rounded-xl py-2.5 text-sm transition"
          >
            {loading
              ? <><Loader2 className="w-4 h-4 animate-spin" /> Memproses…</>
              : <><LogIn className="w-4 h-4" /> Masuk</>
            }
          </button>

          <p className="text-center text-xs text-gray-500 mt-1">
            Belum punya akun?{' '}
            <Link to="/register" className="text-amber-700 font-semibold hover:underline">Daftar di sini</Link>
          </p>
        </form>
      </div>
    </div>
  )
}
