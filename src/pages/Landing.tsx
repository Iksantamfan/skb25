import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BookOpen,
  Briefcase,
  CalendarDays,
  GraduationCap,
  Images,
  Network,
  Users,
  ListChecks,
  ScrollText,
  BarChart3,
  Trophy,
  ClipboardCheck,
  Shield,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import PublicLayout from '../components/PublicLayout'
import StatistikPopup, { type JenisStatistik } from '../components/StatistikPopup'
import PengumumanSection from '../components/sections/PengumumanSection'
import PrestasiSection from '../components/sections/PrestasiSection'
import HariIniSection from '../components/sections/HariIniSection'
import { SectionHeading } from '../components/sections/shared'
import { useSiteSettings } from '../lib/useSiteSettings'

// Kartu jalan pintas: rute dalam (to) ATAU tautan luar (href).
type EntriPintasan =
  | { to: string; href?: undefined; label: string; descKey: string; descFallback: string; icon: LucideIcon }
  | { href: string; to?: undefined; label: string; descKey: string; descFallback: string; icon: LucideIcon }

const PINTASAN: EntriPintasan[] = [
  { to: '/jadwal', label: 'Jadwal', descKey: 'pintasan_jadwal_desc', descFallback: 'Jadwal pelajaran minggu ini', icon: CalendarDays },
  { href: 'https://absensiswa25.blogspot.com/', label: 'Presensi Siswa', descKey: 'pintasan_presensi_desc', descFallback: 'Absensi siswa harian', icon: ClipboardCheck },
  { to: '/galeri', label: 'Galeri', descKey: 'pintasan_galeri_desc', descFallback: 'Dokumentasi Kegiatan', icon: Images },
  { to: '/materi', label: 'Materi', descKey: 'pintasan_materi_desc', descFallback: 'Materi dan bank soal', icon: BookOpen },
  { to: '/tugas', label: 'Tugas', descKey: 'pintasan_tugas_desc', descFallback: 'Tugas dan deadline', icon: ListChecks },
  { to: '/prestasi', label: 'Prestasi', descKey: 'pintasan_prestasi_desc', descFallback: 'Prestasi siswa SKB 25', icon: Trophy },
  { to: '/struktur', label: 'Struktur', descKey: 'pintasan_struktur_desc', descFallback: 'Struktur organisasi sekolah', icon: Network },
  { to: '/aturan', label: 'Aturan', descKey: 'pintasan_aturan_desc', descFallback: 'Aturan sekolah yang disepakati', icon: ScrollText },
  { to: '/polling', label: 'Polling', descKey: 'pintasan_polling_desc', descFallback: 'Ikut jajak pendapat siswa', icon: BarChart3 },
]

export default function LandingPage() {
  // Semua teks dari site_settings (sekali dimuat, dipakai bersama);
  // fallback = teks lama, jadi tampilan tidak berubah bila DB kosong/error.
  const { teks } = useSiteSettings()
  // Popup rincian statistik (permintaan Iksan 8 Des 2026): kartu Siswa /
  // Pendidik / Tendik bisa diketuk untuk melihat rincian.
  const [popup, setPopup] = useState<JenisStatistik | null>(null)
  const heroTitle = teks('hero_title', 'Sistem Informasi SKB 25')
  const heroDesc = teks(
    'hero_desc',
    'Website Resmi Sanggar Kegiatan Belajar 25',
  )

  return (
    <PublicLayout>
      <div className="mx-auto max-w-2xl px-4 md:px-6 lg:max-w-7xl lg:px-8">
        <section aria-label="Beranda SKB 25" className="pt-6 md:pt-8">
          <h1
            data-parallax
            className="font-display text-[34px] font-bold leading-tight tracking-[-0.02em] text-[var(--text)] lg:text-5xl"
          >
            {heroTitle}
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-[var(--text-muted)]">
            {heroDesc}
          </p>
          <div data-reveal className="glass mt-5 overflow-hidden !rounded-[28px] p-0">
            <img
              src={`${import.meta.env.BASE_URL}foto-kelas.jpg`}
              alt="Guru dan tenaga kependidikan SKB 25"
              className="aspect-video w-full object-cover"
            />
          </div>
          <p className="mt-3 text-center text-[13px] font-semibold text-[var(--text-muted)]">
            {teks('hero_caption', 'Guru dan staf SKB 25')}
          </p>
        </section>

        {/* Statistik sekolah di Beranda (permintaan Iksan 8 Des 2026):
            sebelumnya hanya ada di Tentang + Dashboard (butuh login). */}
        <section data-reveal aria-label="Statistik sekolah" className="py-2 sm:py-4">
          <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
            {/* Plt. Kepala di atas (permintaan Iksan 8 Des 2026, 15:11 WIB):
                1 kartu di atas, 3 kartu warga sekolah di bawahnya. */}
            <div className="mx-auto mb-4 w-full sm:max-w-xs">
              <button
                type="button"
                onClick={() => setPopup('kepala')}
                aria-label="Lihat rincian Plt. Kepala"
                className="glass w-full cursor-pointer p-5 text-center transition hover:shadow-md"
              >
                <Shield className="mx-auto h-6 w-6 text-teal-700" aria-hidden="true" />
                <p className="mt-2 text-3xl font-extrabold text-[var(--text)]">
                  {teks('stat_kepala', '1')}
                </p>
                <p className="mt-1 text-sm font-medium text-[var(--text-muted)]">Plt. Kepala</p>
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setPopup('siswa')}
                aria-label="Lihat rincian Siswa"
                className="glass cursor-pointer p-5 text-center transition hover:shadow-md"
              >
                <Users className="mx-auto h-6 w-6 text-teal-700" aria-hidden="true" />
                <p className="mt-2 text-3xl font-extrabold text-[var(--text)]">
                  {teks('stat_siswa', '187')}
                </p>
                <p className="mt-1 text-sm font-medium text-[var(--text-muted)]">Siswa</p>
              </button>
              <button
                type="button"
                onClick={() => setPopup('pendidik')}
                aria-label="Lihat rincian Pendidik"
                className="glass cursor-pointer p-5 text-center transition hover:shadow-md"
              >
                <GraduationCap
                  className="mx-auto h-6 w-6 text-teal-700"
                  aria-hidden="true"
                />
                <p className="mt-2 text-3xl font-extrabold text-[var(--text)]">
                  {teks('stat_pendidik', '6')}
                </p>
                <p className="mt-1 text-sm font-medium text-[var(--text-muted)]">Pendidik</p>
              </button>
              <button
                type="button"
                onClick={() => setPopup('tendik')}
                aria-label="Lihat rincian Tendik"
                className="glass cursor-pointer p-5 text-center transition hover:shadow-md"
              >
                <Briefcase
                  className="mx-auto h-6 w-6 text-teal-700"
                  aria-hidden="true"
                />
                <p className="mt-2 text-3xl font-extrabold text-[var(--text)]">
                  {teks('stat_tendik', '3')}
                </p>
                <p className="mt-1 text-sm font-medium text-[var(--text-muted)]">Tendik</p>
              </button>
            </div>
            <p className="mt-3 text-center text-xs text-[var(--text-muted)]">
              Ketuk salah satu kartu untuk melihat rincian.
            </p>
          </div>
        </section>
        <StatistikPopup jenis={popup} onClose={() => setPopup(null)} />

        <div data-reveal>
          <PengumumanSection limit={3} />
        </div>
        <div data-reveal>
          <PrestasiSection />
        </div>
        <div data-reveal>
          <HariIniSection />
        </div>

        <section data-reveal aria-label="Jalan pintas" className="py-6 sm:py-8">
          <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
            <SectionHeading
              eyebrow={teks('pintasan_eyebrow', 'Jalan Pintas')}
              title={teks('pintasan_title', 'Cari cepat')}
              description={teks('pintasan_desc', 'Semua info sekolah ada halamannya sendiri, tinggal pencet.')}
            />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {PINTASAN.map((item) => {
                const Icon = item.icon
                const inner = (
                  <>
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--teal-solid)]/10 text-[var(--teal)]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="font-display text-base font-bold text-[var(--text)]">
                      {item.label}
                    </span>
                    <span className="text-[13px] leading-snug text-[var(--text-muted)]">
                      {teks(item.descKey, item.descFallback)}
                    </span>
                  </>
                )
                const cls =
                  'glass card-hover flex flex-col gap-2 p-4 transition hover:bg-white/80'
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
                    className={cls}
                  >
                    {inner}
                  </Link>
                )
              })}
            </div>
          </div>
        </section>
      </div>
    </PublicLayout>
  )
}
