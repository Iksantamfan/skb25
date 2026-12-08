import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ShieldAlert } from 'lucide-react'
import { AuthProvider, useAuth } from './context/AuthContext'
import Layout from './components/Layout'
import IntroSplash, { INTRO_KUNCI_SESI } from './components/IntroSplash'
import SmoothScroll from './components/SmoothScroll'
import { EmptyState, LoadingSpinner } from './components/ui'
import { can } from './lib/roles'
import LandingPage from './pages/Landing'
import LoginPage from './pages/Login'
import ProfilPage from './pages/Profil'
import DashboardPage from './pages/Dashboard'
import AdminPage from './pages/Admin'
import PengumumanPage from './pages/Pengumuman'
import JadwalPage from './pages/Jadwal'
import MateriPage from './pages/Materi'
import TugasPage from './pages/Tugas'
import ArsipPage from './pages/Arsip'
import AnggotaPage from './pages/Anggota'
import GaleriPage from './pages/Galeri'
import PiketPage from './pages/Piket'
import KasPage from './pages/Kas'
import CountdownPage from './pages/Countdown'
import AcaraPage from './pages/Acara'
import PrestasiPage from './pages/Prestasi'
import StrukturPage from './pages/Struktur'
import PengaturanPage from './pages/Pengaturan'
import PublicPengumumanPage from './pages/public/Pengumuman'
import PublicJadwalPage from './pages/public/Jadwal'
import PublicGaleriPage from './pages/public/Galeri'
import PublicMateriPage from './pages/public/Materi'
import PublicTugasPage from './pages/public/Tugas'
import PublicKritikSaranPage from './pages/public/KritikSaran'
import KritikSaranAdminPage from './pages/KritikSaranAdmin'
import PublicStrukturPage from './pages/public/Struktur'
import PublicAcaraPage from './pages/public/Acara'
import PublicPrestasiPage from './pages/public/Prestasi'
import PublicTentangPage from './pages/public/Tentang'
import PublicLayarPage from './pages/public/Layar'
import PublicAturanPage from './pages/public/Aturan'
import PublicPollingPage from './pages/public/Polling'
import PublicPrivasiPage from './pages/public/Privasi'
import TautanAdminPage from './pages/Tautan'
import AturanAdminPage from './pages/Aturan'
import PollingAdminPage from './pages/Polling'
import KuisPage from './pages/Kuis'
import StatistikPage from './pages/Statistik'

/**
 * Basename router dari base Vite. Normalisasi: './' (dev saat base relatif)
 * dan '/' jadi '/'. Dengan base root '/' (domain kustom skb25.my.id),
 * basename adalah '/'.
 */
function basenameRouter(): string {
  const base = import.meta.env.BASE_URL || '/'
  if (base === './' || base === '/') return '/'
  return base.endsWith('/') ? base.slice(0, -1) : base
}

/**
 * Penjaga semua halaman /dashboard/* (v10.25): hanya pengelola yang
 * boleh masuk — admin (Iksan) atau anggota terikat dengan peran akun
 * ketua/wakil_ketua/sekretaris/bendahara/tim_media (v10.55). Siswa biasa
 * (roles kosong) diarahkan ke Beranda publik. AdminRoute di dalam tetap
 * membatasi /dashboard/admin dan /dashboard/pengaturan khusus untuk admin.
 */
function DashboardRoute({ children }: { children: ReactNode }) {
  const { user, roles, loading } = useAuth()
  // Jeda tenggang (v10.29, T7): peran di klien bisa basi sesaat setelah
  // admin mempromosikan user ini — efek lokasi AuthContext sedang
  // memuat ulang peran dari server saat masuk /dashboard. Tunggu sebentar
  // (spinner, bukan langsung lempar) sebelum memutuskan user ini siswa.
  // Pengelola yang perannya sudah ada tidak kena jeda ini.
  const [tungguPeran, setTungguPeran] = useState(true)
  useEffect(() => {
    const t = window.setTimeout(() => setTungguPeran(false), 1500)
    return () => window.clearTimeout(t)
  }, [])
  if (loading || (roles.length === 0 && tungguPeran)) {
    return <LoadingSpinner label="Memeriksa akses..." />
  }
  if (!user) return <Navigate to="/login" replace />
  if (roles.length === 0) return <Navigate to="/" replace />
  return <>{children}</>
}

function AdminRoute({ children }: { children: ReactNode }) {
  const { roles, loading } = useAuth()
  if (loading) return <LoadingSpinner label="Memeriksa akses..." />
  if (!can(roles, 'admin')) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-6 w-6" />}
        title="Tidak ada akses"
        description="Halaman ini hanya untuk admin kelas. Kalau kamu merasa ini keliru, hubungi admin kelas."
      />
    )
  }
  return <>{children}</>
}

function AnimatedRoutes() {
  const location = useLocation()

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -12 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
      >
        <Routes location={location}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/pengumuman" element={<PublicPengumumanPage />} />
          <Route path="/jadwal" element={<PublicJadwalPage />} />
          <Route path="/galeri" element={<PublicGaleriPage />} />
          <Route path="/materi" element={<PublicMateriPage />} />
          <Route path="/tugas" element={<PublicTugasPage />} />
          <Route path="/kritik-saran" element={<PublicKritikSaranPage />} />
          <Route path="/struktur" element={<PublicStrukturPage />} />
          <Route path="/acara" element={<PublicAcaraPage />} />
          <Route path="/prestasi" element={<PublicPrestasiPage />} />
          <Route path="/tentang" element={<PublicTentangPage />} />
          <Route path="/layar" element={<PublicLayarPage />} />
          <Route path="/aturan" element={<PublicAturanPage />} />
          <Route path="/polling" element={<PublicPollingPage />} />
          <Route path="/privasi" element={<PublicPrivasiPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/profil" element={<ProfilPage />} />
          <Route
            path="/dashboard"
            element={
              <DashboardRoute>
                <Layout>
                  <DashboardPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/pengumuman"
            element={
              <DashboardRoute>
                <Layout>
                  <PengumumanPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/jadwal"
            element={
              <DashboardRoute>
                <Layout>
                  <JadwalPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/materi"
            element={
              <DashboardRoute>
                <Layout>
                  <MateriPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/tugas"
            element={
              <DashboardRoute>
                <Layout>
                  <TugasPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/arsip"
            element={
              <DashboardRoute>
                <Layout>
                  <ArsipPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/anggota"
            element={
              <DashboardRoute>
                <Layout>
                  <AnggotaPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/galeri"
            element={
              <DashboardRoute>
                <Layout>
                  <GaleriPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/piket"
            element={
              <DashboardRoute>
                <Layout>
                  <PiketPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/kas"
            element={
              <DashboardRoute>
                <Layout>
                  <KasPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/ulangan"
            element={
              <DashboardRoute>
                <Layout>
                  <CountdownPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/acara"
            element={
              <DashboardRoute>
                <Layout>
                  <AcaraPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/prestasi"
            element={
              <DashboardRoute>
                <Layout>
                  <PrestasiPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/kuis"
            element={
              <DashboardRoute>
                <Layout>
                  <KuisPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/statistik"
            element={
              <DashboardRoute>
                <Layout>
                  <StatistikPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/struktur"
            element={
              <DashboardRoute>
                <Layout>
                  <StrukturPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/tautan"
            element={
              <DashboardRoute>
                <Layout>
                  <TautanAdminPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/aturan"
            element={
              <DashboardRoute>
                <Layout>
                  <AturanAdminPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/polling"
            element={
              <DashboardRoute>
                <Layout>
                  <PollingAdminPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/kritik-saran"
            element={
              <DashboardRoute>
                <Layout>
                  <KritikSaranAdminPage />
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/admin"
            element={
              <DashboardRoute>
                <Layout>
                  <AdminRoute>
                    <AdminPage />
                  </AdminRoute>
                </Layout>
              </DashboardRoute>
            }
          />
          <Route
            path="/dashboard/pengaturan"
            element={
              <DashboardRoute>
                <Layout>
                  <AdminRoute>
                    <PengaturanPage />
                  </AdminRoute>
                </Layout>
              </DashboardRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </motion.div>
    </AnimatePresence>
  )
}

export default function App() {
  return (
    <BrowserRouter basename={basenameRouter()}>
      <SmoothScroll />
      <AuthProvider>
        <Shell />
      </AuthProvider>
    </BrowserRouter>
  )
}

// Pembungkus di dalam router: menampilkan intro splash v10.44 hanya saat
// situs pertama dibuka di rute Beranda ('/'), sekali per sesi, dan
// dilewati bila pengguna memilih prefers-reduced-motion.
function Shell() {
  const { pathname } = useLocation()
  const [tampilIntro, setTampilIntro] = useState(() => {
    if (pathname !== '/') return false
    try {
      if (window.sessionStorage.getItem(INTRO_KUNCI_SESI)) return false
    } catch {
      /* sessionStorage tidak tersedia — tampilkan intro seperti biasa */
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return false
    }
    return true
  })
  return (
    <>
      {tampilIntro && <IntroSplash onSelesai={() => setTampilIntro(false)} />}
      <AnimatedRoutes />
    </>
  )
}
