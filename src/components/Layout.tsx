import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  BookOpen,
  Brush,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Home,
  Image as ImageIcon,
  LogOut,
  Megaphone,
  Menu,
  Network,
  Settings,
  ShieldCheck,
  Timer,
  Users,
  Wallet,
  Link2,
  ScrollText,
  BarChart3,
  MessageSquareText,
  Archive,
  CalendarClock,
  Trophy,
  ChartColumn,
  FileQuestion,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { can, ROLE_LABELS } from '../lib/roles'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import type { Role } from '../lib/types'
import { Modal } from './ui'

interface NavItem {
  to: string
  label: string
  icon: ReactNode
  adminOnly?: boolean
  /** Izin yang dibutuhkan (v10.25, matriks roles.ts). Kosong = semua pengelola. */
  action?: string
  /**
   * Seksi menu (v10.43): menu dashboard dikelompokkan mengikuti pola
   * sheet publik (Kelas / Belajar / Lainnya). Kosong = item berdiri
   * sendiri di atas semua seksi (hanya Beranda).
   */
  seksi?: 'kelas' | 'belajar' | 'kelola' | 'admin'
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Beranda', icon: <Home className="h-5 w-5" /> },
  { to: '/dashboard/jadwal', label: 'Jadwal', icon: <CalendarDays className="h-5 w-5" />, action: 'jadwal', seksi: 'kelas' },
  { to: '/dashboard/piket', label: 'Piket', icon: <Brush className="h-5 w-5" />, action: 'piket', seksi: 'kelas' },
  { to: '/dashboard/kas', label: 'Kas', icon: <Wallet className="h-5 w-5" />, action: 'kas', seksi: 'kelas' },
  { to: '/dashboard/galeri', label: 'Galeri', icon: <ImageIcon className="h-5 w-5" />, action: 'galeri', seksi: 'kelas' },
  { to: '/dashboard/struktur', label: 'Struktur', icon: <Network className="h-5 w-5" />, action: 'struktur', seksi: 'kelas' },
  { to: '/dashboard/anggota', label: 'Anggota', icon: <Users className="h-5 w-5" />, action: 'anggota', seksi: 'kelas' },
  { to: '/dashboard/acara', label: 'Acara', icon: <CalendarClock className="h-5 w-5" />, action: 'acara', seksi: 'kelas' },
  { to: '/dashboard/prestasi', label: 'Prestasi', icon: <Trophy className="h-5 w-5" />, action: 'prestasi', seksi: 'kelas' },
  { to: '/dashboard/tugas', label: 'Tugas', icon: <ClipboardList className="h-5 w-5" />, action: 'tugas', seksi: 'belajar' },
  { to: '/dashboard/materi', label: 'Materi', icon: <BookOpen className="h-5 w-5" />, action: 'materi', seksi: 'belajar' },
  { to: '/dashboard/ulangan', label: 'Ulangan', icon: <Timer className="h-5 w-5" />, action: 'ulangan', seksi: 'belajar' },
  { to: '/dashboard/kuis', label: 'Kuis', icon: <FileQuestion className="h-5 w-5" />, action: 'kuis', seksi: 'belajar' },
  { to: '/dashboard/pengumuman', label: 'Pengumuman', icon: <Megaphone className="h-5 w-5" />, action: 'pengumuman', seksi: 'kelola' },
  { to: '/dashboard/polling', label: 'Polling', icon: <BarChart3 className="h-5 w-5" />, action: 'polling', seksi: 'kelola' },
  { to: '/dashboard/tautan', label: 'Tautan', icon: <Link2 className="h-5 w-5" />, action: 'tautan', seksi: 'kelola' },
  { to: '/dashboard/aturan', label: 'Aturan', icon: <ScrollText className="h-5 w-5" />, action: 'aturan', seksi: 'kelola' },
  { to: '/dashboard/kritik-saran', label: 'Kritik & Saran', icon: <MessageSquareText className="h-5 w-5" />, action: 'kritik_saran', seksi: 'kelola' },
  { to: '/dashboard/arsip', label: 'Arsip', icon: <Archive className="h-5 w-5" />, action: 'arsip', seksi: 'kelola' },
  { to: '/dashboard/statistik', label: 'Statistik', icon: <ChartColumn className="h-5 w-5" />, seksi: 'kelola' },
  { to: '/dashboard/admin', label: 'Admin', icon: <ShieldCheck className="h-5 w-5" />, adminOnly: true, seksi: 'admin' },
  { to: '/dashboard/pengaturan', label: 'Pengaturan', icon: <Settings className="h-5 w-5" />, adminOnly: true, seksi: 'admin' },
]

/** Urutan seksi menu dashboard (v10.43), mengikuti pola sheet publik. */
const SEKSI_MENU: { id: NonNullable<NavItem['seksi']>; judul: string }[] = [
  { id: 'kelas', judul: 'Kelas' },
  { id: 'belajar', judul: 'Belajar' },
  { id: 'kelola', judul: 'Kelola' },
  { id: 'admin', judul: 'Admin' },
]

const BOTTOM_NAV: NavItem[] = [
  { to: '/dashboard', label: 'Beranda', icon: <Home className="h-5 w-5" /> },
  { to: '/dashboard/pengumuman', label: 'Pengumuman', icon: <Megaphone className="h-5 w-5" />, action: 'pengumuman' },
  { to: '/dashboard/tugas', label: 'Tugas', icon: <ClipboardList className="h-5 w-5" />, action: 'tugas' },
  { to: '/dashboard/kas', label: 'Kas', icon: <Wallet className="h-5 w-5" />, action: 'kas' },
  { to: '/dashboard/anggota', label: 'Anggota', icon: <Users className="h-5 w-5" />, action: 'anggota' },
]

const PENGUMUMAN_PATH = '/dashboard/pengumuman'
const KRITIK_SARAN_PATH = '/dashboard/kritik-saran'

function navLinkClass(active: boolean, collapsed = false) {
  const base =
    'flex items-center gap-3 rounded-full px-3 py-2.5 text-sm font-semibold transition-all'
  const state = active
    ? 'bg-gradient-to-r from-[#0d9488] to-sky-600 text-white shadow-lg shadow-teal-900/20'
    : 'text-[var(--text-muted)] hover:bg-white/60 hover:text-[var(--text)]'
  return `${base} ${state} ${collapsed ? 'justify-center px-0' : ''}`
}

/** Ikon menu + lencana (titik pengumuman baru / jumlah kritik belum dibaca). */
function LencanaMenu({
  item,
  adaPengumumanBaru,
  kritikBelumDibaca,
  ring = 'ring-[var(--surface)]',
}: {
  item: NavItem
  adaPengumumanBaru: boolean
  kritikBelumDibaca: number
  ring?: string
}) {
  return (
    <span className="relative shrink-0">
      {item.icon}
      {item.to === PENGUMUMAN_PATH && adaPengumumanBaru && (
        <span
          className={`absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ${ring}`}
          aria-label="Ada pengumuman baru"
        />
      )}
      {item.to === KRITIK_SARAN_PATH && kritikBelumDibaca > 0 && (
        <span
          className={`absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white ring-2 ${ring}`}
          aria-label={`${kritikBelumDibaca} kritik/saran belum dibaca`}
        >
          {kritikBelumDibaca > 99 ? '99+' : kritikBelumDibaca}
        </span>
      )}
    </span>
  )
}

/** Judul seksi menu — gaya yang sama dengan sheet publik (v10.22). */
function JudulSeksi({ children }: { children: ReactNode }) {
  return (
    <p className="mb-2 text-sm font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
      {children}
    </p>
  )
}

export default function Layout({ children }: { children: ReactNode }) {
  const { user, profile, roles, linkedMemberName, signOut } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [collapsed, setCollapsed] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [hasNewAnnouncement, setHasNewAnnouncement] = useState(false)
  const [kritikBelumDibaca, setKritikBelumDibaca] = useState(0)

  // Pindah halaman admin selalu mulai dari atas, supaya judul halaman
  // tidak terbuka dalam keadaan sudah ketutup header sticky.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  const isAdmin = can(roles, 'admin')
  // Menu dashboard disaring per peran (v10.25): pengelola hanya melihat
  // bagian yang boleh ia kelola. Siswa biasa tidak sampai ke sini
  // (DashboardRoute mengarahkan ke Beranda).
  const terlihat = (item: NavItem) =>
    (!item.adminOnly || isAdmin) && (!item.action || can(roles, item.action))
  const visibleItems = NAV_ITEMS.filter(terlihat)
  const visibleBottomNav = BOTTOM_NAV.filter(terlihat)
  const roleLabel =
    roles.length > 0
      ? roles.map((r) => ROLE_LABELS[r as Role] ?? r).join(', ')
      : 'Anggota'
  const displayName =
    profile?.nama ?? linkedMemberName ?? user?.email ?? 'Siswa'
  const initial = displayName.trim().charAt(0).toUpperCase() || 'K'

  // Titik badge di menu Pengumuman jika ada pengumuman 48 jam terakhir.
  // Gagal baca berarti tanpa badge.
  useEffect(() => {
    if (!isSupabaseConfigured || !user) return
    let alive = true
    const load = async () => {
      const since = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString()
      try {
        const { count, error } = await supabase
          .from('pengumuman')
          .select('id', { count: 'exact', head: true })
          .gte('created_at', since)
        if (alive && !error) setHasNewAnnouncement((count ?? 0) > 0)
      } catch {
        // Tanpa badge kalau gagal baca.
      }
    }
    void load()
    return () => {
      alive = false
    }
  }, [user])

  // Badge jumlah kritik/saran yang belum dibaca. Diperbarui tiap pindah
  // halaman admin, supaya badge hilang setelah kotak masuk dibuka.
  useEffect(() => {
    if (!isSupabaseConfigured || !user) return
    let alive = true
    const load = async () => {
      try {
        const { count, error } = await supabase
          .from('kritik_saran')
          .select('id', { count: 'exact', head: true })
          .eq('dibaca', false)
        if (alive && !error) setKritikBelumDibaca(count ?? 0)
      } catch {
        // Tanpa badge kalau gagal baca.
      }
    }
    void load()
    // Kotak masuk mengirim event ini setelah tandai dibaca/hapus,
    // supaya badge ikut segar tanpa harus pindah halaman dulu.
    const segarkan = () => void load()
    window.addEventListener('kritik-saran-berubah', segarkan)
    return () => {
      alive = false
      window.removeEventListener('kritik-saran-berubah', segarkan)
    }
  }, [user, pathname])

  const handleSignOut = async () => {
    await signOut()
    navigate('/login')
  }

  // Satu item menu sidebar (pill). Dipakai di daftar datar (sidebar
  // terlipat) maupun di dalam seksi (v10.43).
  const pillMenu = (item: NavItem) => (
    <NavLink
      key={item.to}
      to={item.to}
      end={item.to === '/dashboard'}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) => navLinkClass(isActive, collapsed)}
    >
      <LencanaMenu
        item={item}
        adaPengumumanBaru={hasNewAnnouncement}
        kritikBelumDibaca={kritikBelumDibaca}
      />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </NavLink>
  )

  const sidebarContent = (
    <>
      <div className="flex items-center gap-3 px-2 py-1">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0d9488] to-sky-600 text-lg font-extrabold text-white shadow-lg shadow-teal-900/20">
          K
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="font-display truncate text-base font-extrabold leading-tight">
              SKB 25
            </p>
            <p className="truncate text-sm text-[var(--text-muted)]">
              Website Kelas
            </p>
          </div>
        )}
      </div>

      <nav className="mt-6 flex flex-col gap-1" aria-label="Menu utama">
        {collapsed ? (
          // Sidebar terlipat: hanya ikon, tanpa judul seksi.
          visibleItems.map((item) => pillMenu(item))
        ) : (
          <>
            {visibleItems.filter((i) => !i.seksi).map((item) => pillMenu(item))}
            {SEKSI_MENU.map((seksi) => {
              const items = visibleItems.filter((i) => i.seksi === seksi.id)
              // Seksi kosong untuk peran ini (mis. Admin untuk non-admin)
              // tidak dirender sama sekali.
              if (items.length === 0) return null
              return (
                <div key={seksi.id} className="mt-4">
                  <div className="px-3">
                    <JudulSeksi>{seksi.judul}</JudulSeksi>
                  </div>
                  <div className="flex flex-col gap-1">
                    {items.map((item) => pillMenu(item))}
                  </div>
                </div>
              )
            })}
          </>
        )}
      </nav>

      <div className="mt-auto flex flex-col gap-2 border-t border-white/60 pt-4">
        <div className={`flex items-center gap-3 ${collapsed ? 'justify-center' : ''}`}>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-100 text-base font-bold text-[var(--teal)] ring-2 ring-white/70">
            {initial}
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{displayName}</p>
              <p className="truncate text-sm text-[var(--text-muted)]">
                {roleLabel}
              </p>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Keluar"
            title="Keluar"
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-white/70 bg-white/60 px-4 text-sm font-semibold text-red-600 backdrop-blur hover:bg-white/90"
          >
            <LogOut className="h-4 w-4" />
            {!collapsed && 'Keluar'}
          </button>
        </div>
      </div>
    </>
  )

  return (
    <div className="relative min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Latar putih polos — animasi blob dihapus atas permintaan sekolah (8 Des 2026). */}

      {/* Sidebar PC dan tablet, bisa dilipat */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-white/60 bg-white/45 p-4 backdrop-blur-2xl transition-all duration-200 md:flex ${
          collapsed ? 'w-20' : 'w-64'
        }`}
      >
        {sidebarContent}
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-label={collapsed ? 'Buka sidebar' : 'Lipat sidebar'}
          className="absolute -right-3 top-20 flex h-7 w-7 items-center justify-center rounded-full border border-white/70 bg-white/80 text-[var(--text-muted)] shadow-md backdrop-blur hover:text-[var(--text)]"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </aside>

      {/* Topbar HP: latar solid + blur supaya konten yang di-scroll tidak menembus */}
      <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-white/60 bg-[var(--bg)]/90 px-4 py-3 backdrop-blur-xl md:hidden">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#0d9488] to-sky-600 text-base font-extrabold text-white shadow-md shadow-teal-900/20">
            K
          </div>
          <span className="font-display text-base font-extrabold">SKB 25</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Keluar"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/70 bg-white/70 text-red-600 backdrop-blur hover:bg-white/90"
          >
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Konten utama */}
      <div className={`relative z-10 transition-all duration-200 ${collapsed ? 'md:ml-20' : 'md:ml-64'}`}>
        <main className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 pb-40 pt-5 md:px-6 md:pb-10 md:pt-8">
          {children}
        </main>
      </div>

      {/* Bottom navigation HP: pill kaca mengambang, seperti nav publik */}
      <nav
        className="fixed inset-x-4 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 md:hidden"
        aria-label="Navigasi bawah"
      >
        <div
          className="mx-auto grid max-w-md rounded-full border border-white/75 bg-white/45 px-2 py-1.5 shadow-[0_8px_32px_rgba(31,60,80,0.12),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-[28px] backdrop-saturate-150"
          style={{
            gridTemplateColumns: `repeat(${visibleBottomNav.length + 1}, minmax(0, 1fr))`,
          }}
        >
          {visibleBottomNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/dashboard'}
              className={({ isActive }) =>
                `flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-semibold transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-[#0d9488] to-sky-600 text-white shadow-md shadow-teal-900/25'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`
              }
            >
              <LencanaMenu
                item={item}
                adaPengumumanBaru={hasNewAnnouncement}
                kritikBelumDibaca={kritikBelumDibaca}
                ring="ring-white"
              />
              {item.label}
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text)]"
            aria-label="Menu lainnya"
          >
            <Menu className="h-5 w-5" />
            Lainnya
          </button>
        </div>
      </nav>

      {/* Sheet "Lainnya" — menu dikelompokkan per seksi dengan tile ikon
          (v10.43, mengikuti pola sheet publik v10.22) supaya tidak lagi
          berupa daftar panjang yang datar. */}
      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="Semua menu">
        <div className="flex flex-col gap-5">
          {visibleItems
            .filter((i) => !i.seksi)
            .map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/dashboard'}
                onClick={() => setMoreOpen(false)}
                className={({ isActive }) => navLinkClass(isActive)}
              >
                <LencanaMenu
                  item={item}
                  adaPengumumanBaru={hasNewAnnouncement}
                  kritikBelumDibaca={kritikBelumDibaca}
                />
                {item.label}
              </NavLink>
            ))}
          {SEKSI_MENU.map((seksi) => {
            const items = visibleItems.filter((i) => i.seksi === seksi.id)
            if (items.length === 0) return null
            return (
              <section key={seksi.id} aria-label={seksi.judul}>
                <JudulSeksi>{seksi.judul}</JudulSeksi>
                <div className="grid grid-cols-3 gap-2">
                  {items.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/dashboard'}
                      onClick={() => setMoreOpen(false)}
                      className={({ isActive }) =>
                        `flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-2xl px-1 py-3 text-center text-[12px] font-semibold shadow-sm transition-all ${
                          isActive
                            ? 'bg-gradient-to-br from-[#0d9488] to-sky-600 text-white shadow-lg shadow-teal-900/25'
                            : 'bg-white/60 text-[var(--text)] hover:bg-white/90'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <span className={isActive ? 'text-white' : 'text-[var(--teal)]'}>
                            <LencanaMenu
                              item={item}
                              adaPengumumanBaru={hasNewAnnouncement}
                              kritikBelumDibaca={kritikBelumDibaca}
                              ring="ring-white"
                            />
                          </span>
                          <span className="leading-tight">{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      </Modal>
    </div>
  )
}
