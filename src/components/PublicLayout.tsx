import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import {
  Home,
  Info,
  CalendarDays,
  Volume2,
  VolumeX,
  LayoutGrid,
  X,
  Megaphone,
  Network,
  Images,
  CalendarClock,
  BookOpen,
  ChevronRight,
  ScrollText,
  BarChart3,
  ListChecks,
  Trophy,
  MessageSquareText,
  Search,
  LogIn,
  LogOut,
  LayoutDashboard,
  ClipboardCheck,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import type { LucideIcon } from 'lucide-react'

// Entri menu: rute dalam (to) ATAU tautan luar (href), tidak dua-duanya.
type EntriMenu =
  | { to: string; href?: undefined; label: string; icon: LucideIcon }
  | { href: string; to?: undefined; label: string; icon: LucideIcon }
import { fotoGoogle, namaTampilGoogle } from '../lib/memberLogin'
import { supabase } from '../lib/supabase'
import { useSiteSettings } from '../lib/useSiteSettings'
import NotifButton from './NotifButton'
import NotifPromptBanner from './NotifPromptBanner'
import PencarianGlobal from './PencarianGlobal'
import TouchEffects from './TouchEffects'

const MUTE_STORAGE_KEY = 'skb25-suara-mute'

const BAR_ITEMS: EntriMenu[] = [
  { to: '/', label: 'Beranda', icon: Home },
  { to: '/tentang', label: 'Info', icon: Info },
  { to: '/jadwal', label: 'Jadwal', icon: CalendarDays },
  { href: 'https://absensiswa25.blogspot.com/', label: 'Presensi', icon: ClipboardCheck },
]

const SHEET_SECTIONS: { judul: string; items: EntriMenu[] }[] = [
  {
    judul: 'Kelas',
    items: [
      { to: '/jadwal', label: 'Jadwal', icon: CalendarDays },
      { href: 'https://absensiswa25.blogspot.com/', label: 'Presensi Siswa', icon: ClipboardCheck },
      { to: '/galeri', label: 'Galeri', icon: Images },
      { to: '/struktur', label: 'Struktur', icon: Network },
      { to: '/acara', label: 'Acara', icon: CalendarClock },
    ],
  },
  {
    judul: 'Belajar',
    items: [
      { to: '/tugas', label: 'Tugas', icon: ListChecks },
      { to: '/prestasi', label: 'Prestasi', icon: Trophy },
      { to: '/materi', label: 'Materi', icon: BookOpen },
      // v10.41: SKB 25 AI TIDAK lagi di sheet (keputusan Iksan
      // 2026-11-23) — diganti tombol chat melayang (FAB) di bawah.
    ],
  },
  {
    judul: 'Lainnya',
    items: [
      { to: '/pengumuman', label: 'Pengumuman', icon: Megaphone },
      { to: '/polling', label: 'Polling', icon: BarChart3 },
      { to: '/aturan', label: 'Aturan', icon: ScrollText },
      { to: '/kritik-saran', label: 'Kritik & Saran', icon: MessageSquareText },
    ],
  },
]

// Tautan nav atas desktop — hanya 4 item penting (item 6: toolbar desktop
// dipangkas; menu lengkap dibuka lewat tombol AssistiveTouch).
const NAV_DESKTOP = [
  { to: '/', label: 'Beranda', icon: Home },
  { to: '/pengumuman', label: 'Pengumuman', icon: Megaphone },
  { to: '/jadwal', label: 'Jadwal', icon: CalendarDays },
]

const FOOTER_LINKS = [
  { to: '/', label: 'Beranda' },
  { to: '/pengumuman', label: 'Pengumuman' },
  { to: '/jadwal', label: 'Jadwal' },
  { to: '/galeri', label: 'Galeri' },
  { to: '/tugas', label: 'Tugas' },
  { to: '/prestasi', label: 'Prestasi' },
  { to: '/acara', label: 'Acara' },
  { to: '/kritik-saran', label: 'Kritik & Saran' },
  { to: '/aturan', label: 'Aturan' },
  { to: '/polling', label: 'Polling' },
]

function Logo() {
  const { teks } = useSiteSettings()
  return (
    <Link
      to="/"
      className="flex items-center gap-2.5"
      aria-label="SKB 25, kembali ke atas"
    >
      <img
        src={`${import.meta.env.BASE_URL}logo-skb25.jpg`}
        alt="Logo SKB 25"
        className="h-12 w-12 shrink-0 rounded-2xl object-contain"
      />
      <span className="leading-tight">
        <span className="block font-display text-base font-extrabold text-[var(--text)]">
          {teks('logo_nama', 'SKB 25')}
        </span>
        <span className="block text-sm text-[var(--text-muted)]">{teks('logo_tagline', 'Sistem Informasi dan Management')}</span>
      </span>
    </Link>
  )
}

function MuteButton({
  muted,
  onToggle,
}: {
  muted: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={muted}
      aria-label={muted ? 'Nyalakan suara sentuhan' : 'Bisukan suara sentuhan'}
      title={muted ? 'Nyalakan suara sentuhan' : 'Bisukan suara sentuhan'}
      className="glass flex h-11 w-11 items-center justify-center !rounded-full text-[var(--teal)]"
    >
      {muted ? (
        <VolumeX className="h-5 w-5" aria-hidden="true" />
      ) : (
        <Volume2 className="h-5 w-5" aria-hidden="true" />
      )}
    </button>
  )
}

export default function PublicLayout({ children }: { children: ReactNode }) {
  const { teks } = useSiteSettings()
  const { user, linkedMemberName, signOut, roles, memberLogin } = useAuth()
  const { pathname } = useLocation()

  const [muted, setMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem(MUTE_STORAGE_KEY) === '1'
    } catch {
      return false
    }
  })

  // Blok profil di atas sheet (v10.27): foto + nama + jabatan anggota
  // yang terikat ke akun ini. AuthContext hanya membawa nama + peran,
  // bukan foto/jabatan — jadi diambil dari profiles (anon-readable).
  // Diambil sekali saat ikatan berubah, bukan tiap sheet dibuka, supaya
  // blok langsung tampil begitu sheet dibuka.
  const [profilTerikat, setProfilTerikat] = useState<{
    nama: string
    jabatan: string | null
    foto_url: string | null
  } | null>(null)
  useEffect(() => {
    if (!memberLogin) {
      setProfilTerikat(null)
      return
    }
    let hidup = true
    supabase
      .from('profiles')
      .select('nama, jabatan, foto_url')
      .eq('id', memberLogin.member_id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!hidup || error || !data) return
        setProfilTerikat(
          data as { nama: string; jabatan: string | null; foto_url: string | null },
        )
      })
    return () => {
      hidup = false
    }
  }, [memberLogin])
  const [hasTugas, setHasTugas] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const [cariBuka, setCariBuka] = useState(false)

  // Halaman aktif ditandai dari route, bukan dari anchor.
  const isActive = (to: string) =>
    to === '/' ? pathname === '/' : pathname === to

  // Judul tab browser + deskripsi situs mengikuti pengaturan admin.
  useEffect(() => {
    document.title = teks(
      'site_title',
      'Sanggar Kegiatan Belajar 25',
    )
    const meta = document.querySelector('meta[name="description"]')
    if (meta) {
      meta.setAttribute(
        'content',
        teks(
          'site_desc',
          'Website resmi Sanggar Kegiatan Belajar 25: pengumuman, jadwal pelajaran, galeri, prestasi, dan informasi sekolah.',
        ),
      )
    }
  }, [teks])

  useEffect(() => {
    let alive = true
    supabase
      .from('tugas')
      .select('id', { count: 'exact', head: true })
      .eq('diarsipkan', false)
      .then(({ count, error }) => {
        if (!alive) return
        if (!error && typeof count === 'number') {
          setHasTugas(count > 0)
        }
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = ''
    }
  }, [menuOpen])

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev
      try {
        localStorage.setItem(MUTE_STORAGE_KEY, next ? '1' : '0')
      } catch {
        // Abaikan kalau penyimpanan tidak tersedia.
      }
      return next
    })
  }

  const menuActive = !BAR_ITEMS.some((item) => item.to !== undefined && isActive(item.to))

  return (
    <div className="cetak-latar relative min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <TouchEffects muted={muted} />

      <div className="relative z-10">
        {/* Header mobile: hanya di bawah lg, desktop pakai nav atas sticky. */}
        <div className="no-print mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 pt-5 md:px-6 lg:hidden">
          <Logo />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCariBuka(true)}
              aria-label="Cari di website kelas"
              title="Cari"
              className="glass flex h-11 w-11 items-center justify-center !rounded-full text-[var(--teal)]"
            >
              <Search className="h-5 w-5" aria-hidden="true" />
            </button>
            <NotifButton variant="icon" />
            <MuteButton muted={muted} onToggle={toggleMute} />
          </div>
        </div>

        {/* Nav atas desktop: sticky, hanya di lg ke atas. */}
        <header className="no-print sticky top-0 z-40 hidden border-b border-white/60 bg-[var(--bg)]/85 backdrop-blur-xl lg:block">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3">
            <Logo />
            <nav aria-label="Menu utama desktop" className="flex items-center gap-1">
              {NAV_DESKTOP.map((item) => {
                const Icon = item.icon
                const active = isActive(item.to)
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    className={
                      'flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold transition ' +
                      (active
                        ? 'bg-white/85 text-[var(--teal)] shadow-sm'
                        : 'text-[var(--text-muted)] hover:bg-white/60 hover:text-[var(--text)]')
                    }
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </Link>
                )
              })}
            </nav>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCariBuka(true)}
                aria-label="Cari di website kelas"
                title="Cari"
                className="glass flex h-11 w-11 items-center justify-center !rounded-full text-[var(--teal)]"
              >
                <Search className="h-5 w-5" aria-hidden="true" />
              </button>
              <NotifButton variant="icon" />
                <MuteButton muted={muted} onToggle={toggleMute} />
            </div>
          </div>
        </header>

        <NotifPromptBanner />

        <main className="pb-32 lg:pb-12">{children}</main>

        <footer className="no-print mx-auto max-w-2xl px-4 pb-28 md:px-6 lg:max-w-7xl lg:pb-10">
          <div className="glass px-5 py-5 text-center">
            <p className="text-sm font-bold text-[var(--text)]">{teks('footer_nama', 'SKB 25 - SANGGAR KEGIATAN BELAJAR 25')}</p>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">
              © {new Date().getFullYear()}{' '}
              {teks('footer_bantuan', 'Sistem Informasi dan Management SKB 25')}
            </p>
            <nav
              aria-label="Tautan cepat footer"
              className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2"
            >
              {FOOTER_LINKS.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="text-[13px] font-semibold text-[var(--teal)] hover:underline"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </footer>
      </div>

      {/* Nav bawah pill: hanya mobile, disembunyikan di desktop. */}
      <nav
        aria-label="Menu utama"
        className="no-print glass fixed bottom-4 left-1/2 z-40 w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 !rounded-full p-[5px] lg:hidden"
      >
        <div className="flex items-stretch">
          {BAR_ITEMS.map((item) => {
            const Icon = item.icon
            const active = item.to !== undefined && isActive(item.to)
            const cls =
              'flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-full px-1 py-1.5 text-[12px] font-semibold ' +
              (active
                ? 'bg-white/85 text-[var(--teal)] shadow-sm'
                : 'text-[var(--text-muted)]')
            const inner = (
              <>
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                {item.label}
              </>
            )
            // Tautan luar (mis. Presensi Siswa) dibuka di tab baru.
            if (item.href !== undefined) {
              return (
                <a
                  key={item.href}
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cls}
                >
                  {inner}
                </a>
              )
            }
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={cls}
              >
                {inner}
              </Link>
            )
          })}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-expanded={menuOpen}
            aria-label="Buka semua menu"
            className={
              menuActive
                ? 'flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-full bg-white/85 px-1 py-1.5 text-[12px] font-semibold text-[var(--teal)] shadow-sm'
                : 'flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1.5 text-[12px] font-semibold text-[var(--text-muted)]'
            }
          >
            <LayoutGrid className="h-[18px] w-[18px]" aria-hidden="true" />
            Menu
          </button>
        </div>
      </nav>

      {/* Tombol AssistiveTouch: hanya desktop (lg+), membuka menu lengkap.
          HP tetap memakai tombol Menu di nav bawah. */}
      <button
        type="button"
        onClick={() => setMenuOpen(true)}
        aria-expanded={menuOpen}
        aria-label="Buka semua menu"
        title="Semua Menu"
        className="no-print glass fixed bottom-6 right-6 z-40 hidden h-14 w-14 items-center justify-center !rounded-full text-[var(--teal)] shadow-lg transition hover:scale-105 lg:flex"
      >
        <LayoutGrid className="h-6 w-6" aria-hidden="true" />
      </button>

      {menuOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-50"
            role="dialog"
            aria-modal="true"
            aria-label="Semua menu"
          >
          <button
            type="button"
            aria-label="Tutup menu"
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 cursor-default bg-[#10262b]/30 backdrop-blur-[2px]"
          />
          <div className="glass sheet-slide-up absolute inset-x-0 bottom-0 mx-auto w-full max-w-2xl !rounded-b-none px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-3 lg:max-w-3xl">
            <div
              className="mx-auto h-1.5 w-12 rounded-full bg-[var(--divider)]"
              aria-hidden="true"
            />
            <div className="mt-3 flex items-center justify-between">
              <p className="text-base font-extrabold text-[var(--text)]">
                Semua Menu
              </p>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Tutup menu"
                className="glass flex h-10 w-10 items-center justify-center !rounded-full text-[var(--teal)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div data-lenis-prevent className="mt-4 max-h-[70dvh] space-y-5 overflow-y-auto pr-0.5">
              {/* Blok profil (v10.27): di ATAS sheet supaya langsung
                  terlihat begitu sheet dibuka, tanpa scroll — keluhan
                  Iksan "profile nya terlalu tertutup". Hanya untuk user
                  yang sudah login DAN terikat ke anggota; seluruh blok
                  membuka /profil. Nama tampil langsung dari AuthContext
                  (linkedMemberName) sementara foto/jabatan menunggu
                  profiles dimuat, supaya blok tidak berkedip. */}
              {user && memberLogin && (
                <Link
                  to="/profil"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Buka profil saya"
                  className="flex items-center gap-3 rounded-3xl bg-gradient-to-br from-[#0d9488] to-sky-600 px-4 py-3.5 text-white shadow-lg shadow-teal-900/25"
                >
                  {profilTerikat?.foto_url ? (
                    <img
                      src={profilTerikat.foto_url}
                      alt=""
                      className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-white/70"
                    />
                  ) : (
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/25 text-lg font-extrabold text-white">
                      {(profilTerikat?.nama ??
                        linkedMemberName ??
                        namaTampilGoogle(user))
                        .trim()
                        .charAt(0)
                        .toUpperCase()}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-extrabold">
                      {profilTerikat?.nama ??
                        linkedMemberName ??
                        namaTampilGoogle(user)}
                    </span>
                    <span className="block truncate text-xs text-white/80">
                      {profilTerikat?.jabatan &&
                      profilTerikat.jabatan.toLowerCase() !== 'anggota'
                        ? profilTerikat.jabatan
                        : 'Anggota SKB 25'}
                    </span>
                    <span className="mt-0.5 block text-xs font-bold">
                      Lihat Profil
                    </span>
                  </span>
                  <ChevronRight
                    className="h-5 w-5 shrink-0 text-white/80"
                    aria-hidden="true"
                  />
                </Link>
              )}
              {SHEET_SECTIONS.map((seksi) => (
                <section key={seksi.judul} aria-label={seksi.judul}>
                  <p className="mb-2 text-sm font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
                    {seksi.judul}
                  </p>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                    {seksi.items.map((item) => {
                      const Icon = item.icon
                      const isTugas = item.to === '/tugas'
                      const inner = (
                        <>
                          <Icon
                            className="h-5 w-5 text-[var(--teal)]"
                            aria-hidden="true"
                          />
                          {item.label}
                          {isTugas && !hasTugas && (
                            <span className="text-[10px] font-normal leading-tight text-[var(--text-muted)]">
                              Belum ada tugas
                            </span>
                          )}
                        </>
                      )
                      const cls =
                        'flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-2xl bg-white/60 px-1 py-3 text-center text-[12px] font-semibold text-[var(--text)] shadow-sm'
                      // Tautan luar (mis. Presensi Siswa) dibuka di tab baru.
                      if (item.href !== undefined) {
                        return (
                          <a
                            key={item.href}
                            href={item.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => {
                              setMenuOpen(false)
                            }}
                            className={cls}
                          >
                            {inner}
                          </a>
                        )
                      }
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          onClick={() => {
                            setMenuOpen(false)
                          }}
                          className={cls}
                        >
                          {inner}
                        </Link>
                      )
                    })}
                  </div>
                </section>
              ))}
              {/* Akun (Login Google v10.24): entri kecil di paling bawah sheet,
                  di bawah seksi Lainnya — selaras dengan item menu lain. */}
              <div>
                <p className="mb-2 text-sm font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
                  Akun
                </p>
                {/* Dashboard pengelola (v10.25; v10.55 tambah wakil_ketua/
                    tim_media): hanya untuk admin + anggota terikat dengan
                    peran ketua/wakil_ketua/sekretaris/bendahara/tim_media.
                    Siswa biasa tidak melihat entri ini. */}
                {user && roles.length > 0 && (
                  <Link
                    to="/dashboard"
                    onClick={() => setMenuOpen(false)}
                    aria-label="Buka dashboard pengelola"
                    className="mb-2 flex items-center gap-3 rounded-2xl bg-white/60 px-3 py-2.5 shadow-sm"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white">
                      <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-[var(--text)]">
                        Dashboard
                      </span>
                      <span className="block truncate text-xs text-[var(--text-muted)]">
                        Kelola website kelas
                      </span>
                    </span>
                  </Link>
                )}
                {/* Profil Saya PINDAH ke atas sheet (v10.27): blok profil
                    di paling atas — entri ini dihapus supaya tidak ada dua
                    jalan masuk yang sama. Bagian Akun di bawah tetap ada
                    (Dashboard pengelola + baris akun/Keluar). */}
                {user ? (
                  <div className="flex items-center gap-3 rounded-2xl bg-white/60 px-3 py-2.5 shadow-sm">
                    {fotoGoogle(user) ? (
                      <img
                        src={fotoGoogle(user) as string}
                        alt=""
                        className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-white/70"
                      />
                    ) : (
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-600 text-sm font-bold text-white">
                        {(linkedMemberName ?? namaTampilGoogle(user))
                          .trim()
                          .charAt(0)
                          .toUpperCase()}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-[var(--text)]">
                        {linkedMemberName ?? namaTampilGoogle(user)}
                      </span>
                      <span className="block truncate text-xs text-[var(--text-muted)]">
                        {user.email}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        void signOut()
                      }}
                      aria-label="Keluar"
                      className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/80 px-3 py-2 text-xs font-bold text-red-600 shadow-sm"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Keluar
                    </button>
                  </div>
                ) : (
                  <Link
                    to="/login"
                    onClick={() => setMenuOpen(false)}
                    aria-label="Masuk"
                    className="flex items-center gap-3 rounded-2xl bg-white/60 px-3 py-2.5 shadow-sm"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white">
                      <LogIn className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-[var(--text)]">
                        Masuk
                      </span>
                      <span className="block truncate text-xs text-[var(--text-muted)]">
                        Masuk dengan email
                      </span>
                    </span>
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>,
          document.body,
        )}

      <PencarianGlobal open={cariBuka} onClose={() => setCariBuka(false)} />
    </div>
  )
}
