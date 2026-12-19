import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation, matchPath } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { AuthProvider, useAuth } from './context/AuthContext'
import { UserLibraryProvider } from './context/UserLibraryContext'
import { LangProvider } from './lib/i18n'
import Navbar from './components/Navbar'
import Login from './pages/Login'
import Register from './pages/Register'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'

// Reader menarik react-pdf + pdf.worker (bagian terbesar bundle) dan hanya dipakai
// di satu route. Dipisah lewat lazy() supaya halaman awal tidak ikut mengunduhnya.
// Landing memuat framer-motion untuk animasi hero. Halaman aplikasi lain
// memuatnya hanya bila memang memakai animasi.
const Landing = lazy(() => import('./pages/Landing'))
const Library = lazy(() => import('./pages/Library'))
const Reader = lazy(() => import('./pages/Reader'))
const ContentList = lazy(() => import('./pages/ContentList'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const SearchResults = lazy(() => import('./pages/SearchResults'))
const AdminUpload = lazy(() => import('./pages/AdminUpload'))
const AdminReview = lazy(() => import('./pages/AdminReview'))
const Submit = lazy(() => import('./pages/Submit'))
const Privacy = lazy(() => import('./pages/Privacy'))
const Terms = lazy(() => import('./pages/Terms'))
const About = lazy(() => import('./pages/About'))
const Institutions = lazy(() => import('./pages/Institutions'))

function PageLoader() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center" role="status" aria-live="polite">
      <Loader2 className="h-6 w-6 animate-spin text-amber-600" />
      <span className="sr-only">Memuat halaman…</span>
    </div>
  )
}

/**
 * Guard route. `adminOnly` menyembunyikan UI dari non-admin — backend tetap
 * penegak izin sebenarnya (auth + isAdmin), ini hanya supaya pengguna tidak
 * melihat backoffice lalu ditolak setiap aksinya.
 * Lokasi asal disimpan supaya setelah login pengguna kembali ke tujuannya.
 */
function RequireAuth({ children, adminOnly = false, roles = null }) {
  const { isAuthenticated, isAdmin, user } = useAuth()
  const location = useLocation()

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  const allowed = adminOnly ? isAdmin : !roles || roles.includes(user?.role)
  if (!allowed) {
    return (
      <main className="mx-auto max-w-lg px-4 py-20 text-center">
        <h1 className="text-xl font-bold text-amber-900">Akses ditolak</h1>
        <p className="mt-2 text-sm text-gray-600">
          {adminOnly ? 'Halaman ini hanya untuk admin.' : 'Halaman ini untuk akun Community. Minta admin mengaktifkannya, lalu login ulang.'}
        </p>
        <Link to="/" className="mt-4 inline-block text-sm font-semibold text-amber-700 hover:underline">
          Kembali ke beranda
        </Link>
      </main>
    )
  }
  return children
}

function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-4 py-20 text-center">
      <h1 className="text-2xl font-bold text-amber-900">Halaman tidak ditemukan</h1>
      <p className="mt-2 text-sm text-gray-600">Alamat yang kamu buka tidak tersedia.</p>
      <Link to="/" className="mt-4 inline-block text-sm font-semibold text-amber-700 hover:underline">
        Kembali ke beranda
      </Link>
    </main>
  )
}

// Landing (route "/") punya navigasi sendiri; halaman aplikasi memakai Navbar aplikasi.
// Memakai matchPath, bukan cek pathname mentah, supaya `/library` tidak ikut.
// Reader (/read/:contentId) tampil tanpa Navbar: toolbar-nya sendiri, bisa disembunyikan.
const APP_ROUTES = ['/library', '/login', '/register', '/forgot-password', '/reset-password', '/search', '/field/:fieldId', '/dashboard', '/admin', '/admin/review', '/kirim', '/privasi', '/ketentuan']

function AppShell() {
  const { pathname } = useLocation()
  const isAppRoute = APP_ROUTES.some(pattern => matchPath(pattern, pathname))

  return (
    <>
      {isAppRoute && <Navbar />}
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/library" element={<Library />} />
          {/* Halaman Karier sudah dihapus; tautan lama diarahkan ke Perpustakaan. */}
          <Route path="/karier/*" element={<Navigate to="/library" replace />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/search" element={<SearchResults />} />
          <Route path="/read/:contentId" element={<Reader />} />
          <Route path="/field/:fieldId" element={<ContentList />} />
          <Route path="/dashboard" element={<RequireAuth><Dashboard /></RequireAuth>} />
          <Route path="/admin" element={<RequireAuth adminOnly><AdminUpload /></RequireAuth>} />
          <Route path="/admin/review" element={<RequireAuth adminOnly><AdminReview /></RequireAuth>} />
          {/* Halaman legal publik; URL-nya didaftarkan di Google Auth Platform → Branding. */}
          <Route path="/tentang" element={<About />} />
          <Route path="/about" element={<Navigate to="/tentang?lang=en" replace />} />
          <Route path="/institusi" element={<Institutions />} />
          <Route path="/for-institutions" element={<Navigate to="/institusi?lang=en" replace />} />
          <Route path="/privasi" element={<Privacy />} />
          <Route path="/ketentuan" element={<Terms />} />
          <Route path="/kirim" element={<RequireAuth roles={['community', 'admin']}><Submit /></RequireAuth>} />
          {/* Tanpa ini, URL salah hanya menampilkan navbar dan halaman kosong. */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <LangProvider>
        <AuthProvider>
          <UserLibraryProvider>
            <AppShell />
          </UserLibraryProvider>
        </AuthProvider>
      </LangProvider>
    </BrowserRouter>
  )
}
