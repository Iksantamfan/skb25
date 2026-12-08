import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  BarChart3,
  Bell,
  Briefcase,
  CalendarClock,
  CalendarDays,
  ChartColumn,
  ClipboardList,
  GraduationCap,
  Megaphone,
  Shield,
  Users,
  Wallet,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useSiteSettings } from '../lib/useSiteSettings'
import { supabase } from '../lib/supabase'
import { hariMingguWIB, jamMenitWIB, selisihHariWIB } from '../lib/waktu'
import type {
  Acara,
  JadwalPelajaran,
  KasTransaksi,
  Pengumuman,
  Tugas,
} from '../lib/types'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingSpinner,
  NotConfigured,
} from '../components/ui'
import TargetKasProgress from '../components/TargetKasProgress'
import { labelPaketKelas, usePaketKelas } from '../lib/paket'
import PemilihPaketKelas from '../components/PemilihPaketKelas'
import { kirimNotifTes } from '../lib/push'
import { can } from '../lib/roles'
import StatistikPopup, { type JenisStatistik } from '../components/StatistikPopup'
import {
  muatStatistik,
  ringkasanKunci,
  type KunciStatistik,
} from '../lib/statistik'

type SectionStatus = 'loading' | 'ok' | 'empty' | 'error'

const HARI_NAMA = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']

function formatRupiah(n: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(n)
}

function formatTanggal(iso: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(iso))
}

function formatTanggalSingkat(iso: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso))
}

// Selisih hari kalender zona Asia/Jakarta (lib/waktu.ts): 0 = hari ini,
// 1 = besok, 2 = lusa. Jangan hitung dari milidetik: ulangan tersimpan
// 'YYYY-MM-DD 00:00:00+00' (= 07:00 WIB) akan kehitung H-1 kalau pakai
// Math.ceil dari tengah malam.
function isMissingTable(error: { code?: string; message?: string }): boolean {
  return (
    error.code === 'PGRST205' ||
    error.message?.includes('does not exist') === true
  )
}

type SectionTone = 'teal' | 'sky' | 'amber' | 'pink' | 'emerald'

const SECTION_TONES: Record<SectionTone, string> = {
  teal: 'bg-teal-100 text-[var(--teal)]',
  sky: 'bg-sky-100 text-[var(--teal)]',
  amber: 'bg-amber-100 text-amber-700',
  pink: 'bg-rose-100 text-rose-700',
  emerald: 'bg-emerald-100 text-emerald-700',
}

function Section({
  title,
  icon,
  to,
  status,
  children,
  emptyTitle,
  emptyDescription,
  tone = 'teal',
}: {
  title: string
  icon: ReactNode
  to: string
  status: SectionStatus
  children: ReactNode
  emptyTitle: string
  emptyDescription: string
  tone?: SectionTone
}) {
  return (
    <Card className="flex flex-col">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <span
            className={`flex h-9 w-9 items-center justify-center rounded-2xl shadow-sm ring-1 ring-white/70 ${SECTION_TONES[tone]}`}
          >
            {icon}
          </span>
          {title}
        </h2>
        <Link
          to={to}
          className="text-sm font-semibold text-[var(--teal)] hover:text-[var(--teal)]"
        >
          Lihat semua
        </Link>
      </div>
      {status === 'loading' && <LoadingSpinner label={`Memuat ${title.toLowerCase()}...`} />}
      {status === 'error' && (
        <EmptyState
          title="Gagal memuat data"
          description="Coba muat ulang halaman. Kalau masih gagal, periksa koneksi internet kamu."
        />
      )}
      {status === 'empty' && (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      )}
      {status === 'ok' && children}
    </Card>
  )
}

// Kartu tes notifikasi (v10.28): kirim satu push tes lewat send-push dan
// tampilkan hasilnya (terkirim/gagal), supaya admin bisa mengetes sendiri
// apakah notifikasi sampai ke perangkat. Tidak mengubah alur notifikasi
// paksa yang sudah ada.
function TesNotifikasiCard() {
  const [sibuk, setSibuk] = useState(false)
  const [hasil, setHasil] = useState<string | null>(null)

  async function kirim() {
    setSibuk(true)
    setHasil(null)
    const r = await kirimNotifTes()
    if (!r) {
      setHasil('Gagal mengirim notifikasi tes. Coba lagi.')
    } else {
      setHasil(
        `Terkirim ke ${r.terkirim} perangkat, gagal ${r.gagal}.` +
          (r.dihapus > 0 ? ` ${r.dihapus} langganan lama dihapus.` : '') +
          ' Cek pop-up di iPhone dan Android.',
      )
    }
    setSibuk(false)
  }

  return (
    <Card className="flex flex-col">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-teal-100 text-[var(--teal)] shadow-sm ring-1 ring-white/70">
            <Bell className="h-4 w-4" />
          </span>
          Tes notifikasi
        </h2>
      </div>
      <p className="text-sm text-[var(--text-muted)]">
        Kirim satu notifikasi tes ke semua HP yang sudah mengaktifkan
        notifikasi. Kalau pop-up muncul di HP, notifikasi jalan.
      </p>
      <div className="mt-3">
        <Button
          variant="primary"
          onClick={() => void kirim()}
          disabled={sibuk}
        >
          {sibuk ? 'Mengirim…' : 'Kirim notifikasi tes'}
        </Button>
      </div>
      {hasil && (
        <p
          className="mt-2 text-sm font-semibold text-[var(--teal)]"
          role="status"
        >
          {hasil}
        </p>
      )}
    </Card>
  )
}

export default function DashboardPage() {
  const { notConfigured, profile, roles } = useAuth()
  const { teks } = useSiteSettings()
  // Popup rincian statistik (permintaan Iksan 8 Des 2026).
  const [popup, setPopup] = useState<JenisStatistik | null>(null)
  // Kartu "Tes notifikasi" hanya untuk admin (v10.29, T2): send-push kini
  // menolak non-admin di server, jadi kartunya disembunyikan dari
  // pengelola lain supaya tidak ada tombol yang pasti gagal.
  const bolehTesNotifikasi = can(roles, 'admin')
  const now = new Date()
  const hariIni = hariMingguWIB()
  const namaHari = HARI_NAMA[hariIni] ?? ''
  const { paket, kelas, aturPaket, aturKelas } = usePaketKelas()
  const labelKelas = labelPaketKelas(paket, kelas)

  const [pengumuman, setPengumuman] = useState<Pengumuman[]>([])
  const [pengumumanStatus, setPengumumanStatus] = useState<SectionStatus>('loading')
  const [jadwal, setJadwal] = useState<JadwalPelajaran[]>([])
  const [jadwalStatus, setJadwalStatus] = useState<SectionStatus>('loading')
  const [acara, setAcara] = useState<Acara | null>(null)
  const [acaraStatus, setAcaraStatus] = useState<SectionStatus>('loading')
  const [tugas, setTugas] = useState<Tugas[]>([])
  const [tugasStatus, setTugasStatus] = useState<SectionStatus>('loading')
  const [kas, setKas] = useState({ saldo: 0, masukBulanIni: 0, keluarBulanIni: 0 })
  const [kasStatus, setKasStatus] = useState<SectionStatus>('loading')
  const [statKunci, setStatKunci] = useState<KunciStatistik | null>(null)
  const [namaSapaan, setNamaSapaan] = useState<string | null>(null)

  useEffect(() => {
    if (notConfigured) return
    let alive = true

    // Nama sapaan dashboard (bisa diubah admin di Pengaturan; fallback ke nama profil).
    supabase
      .from('site_settings')
      .select('value')
      .eq('key', 'dashboard_nama')
      .maybeSingle()
      .then(({ data }) => {
        if (alive && data?.value) setNamaSapaan(data.value)
      })

    // Pengumuman terbaru, yang disematkan dulu.
    supabase
      .from('pengumuman')
      .select('*')
      .order('pinned', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(3)
      .then(({ data, error }) => {
        if (!alive) return
        if (error) {
          setPengumumanStatus(isMissingTable(error) ? 'empty' : 'error')
        } else if (!data || data.length === 0) {
          setPengumumanStatus('empty')
        } else {
          setPengumuman(data as Pengumuman[])
          setPengumumanStatus('ok')
        }
      })

    // (Jadwal hari ini dimuat di effect terpisah di bawah — mengikuti
    // paket/kelas yang dipilih, tanpa memuat ulang seluruh dashboard.)

    // Acara terdekat.
    supabase
      .from('acara')
      .select('*')
      .eq('diarsipkan', false)
      .gte('tanggal_mulai', new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString())
      .order('tanggal_mulai', { ascending: true })
      .limit(1)
      .then(({ data, error }) => {
        if (!alive) return
        if (error) {
          setAcaraStatus(isMissingTable(error) ? 'empty' : 'error')
        } else if (!data || data.length === 0) {
          setAcaraStatus('empty')
        } else {
          setAcara(data[0] as Acara)
          setAcaraStatus('ok')
        }
      })

    // Tugas terdekat, urut deadline.
    supabase
      .from('tugas')
      .select('*')
      .eq('diarsipkan', false)
      .gte('deadline', now.toISOString())
      .order('deadline', { ascending: true })
      .limit(3)
      .then(({ data, error }) => {
        if (!alive) return
        if (error) {
          setTugasStatus(isMissingTable(error) ? 'empty' : 'error')
        } else if (!data || data.length === 0) {
          setTugasStatus('empty')
        } else {
          setTugas(data as Tugas[])
          setTugasStatus('ok')
        }
      })

    // Ringkasan kas: saldo semua waktu, masuk dan keluar bulan ini.
    supabase
      .from('kas_transaksi')
      .select('jenis, jumlah, tanggal')
      .limit(1000)
      .then(({ data, error }) => {
        if (!alive) return
        if (error) {
          setKasStatus(isMissingTable(error) ? 'empty' : 'error')
          return
        }
        const rows = (data ?? []) as KasTransaksi[]
        if (rows.length === 0) {
          setKasStatus('empty')
          return
        }
        const bulanIni = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
        let saldo = 0
        let masukBulanIni = 0
        let keluarBulanIni = 0
        for (const row of rows) {
          const masuk = row.jenis === 'masuk'
          saldo += masuk ? row.jumlah : -row.jumlah
          if (row.tanggal.startsWith(bulanIni)) {
            if (masuk) masukBulanIni += row.jumlah
            else keluarBulanIni += row.jumlah
          }
        }
        setKas({ saldo, masukBulanIni, keluarBulanIni })
        setKasStatus('ok')
      })

    // Ringkasan statistik untuk kartu tautan ke /dashboard/statistik.
    muatStatistik().then((d) => {
      if (alive && d) setStatKunci(ringkasanKunci(d))
    })

    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notConfigured])

  // Jadwal hari ini untuk paket/kelas yang dipilih. Sabtu dan Minggu
  // tidak ada jadwal.
  useEffect(() => {
    if (notConfigured) return
    let alive = true
    if (hariIni === 0 || hariIni === 6) {
      setJadwalStatus('empty')
      return
    }
    setJadwalStatus('loading')
    supabase
      .from('jadwal_pelajaran')
      .select('*')
      .eq('paket', paket)
      .eq('kelas', kelas)
      .eq('hari', hariIni)
      .order('jam_mulai', { ascending: true })
      .then(({ data, error }) => {
        if (!alive) return
        if (error) {
          setJadwalStatus(isMissingTable(error) ? 'empty' : 'error')
        } else if (!data || data.length === 0) {
          setJadwalStatus('empty')
        } else {
          setJadwal(data as JadwalPelajaran[])
          setJadwalStatus('ok')
        }
      })
    return () => {
      alive = false
    }
  }, [notConfigured, hariIni, paket, kelas])

  if (notConfigured) return <NotConfigured />

  const jam = jamMenitWIB().jam
  const sapaan =
    jam < 11 ? 'Selamat pagi' : jam < 15 ? 'Selamat siang' : jam < 19 ? 'Selamat sore' : 'Selamat malam'
  const namaTampil = namaSapaan ?? profile?.nama ?? ''
  const nama = namaTampil ? `, ${namaTampil}` : ''

  const sisaHariAcara = acara ? selisihHariWIB(acara.tanggal_mulai) : null

  const bulanIniNama = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    month: 'long',
    year: 'numeric',
  }).format(now)

  return (
    <div className="flex flex-col gap-5">
      <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#0d9488] via-[#0f766e] to-sky-600 p-6 text-white shadow-xl shadow-teal-900/25 md:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
        >
          <div className="absolute -right-8 -top-10 h-40 w-40 rounded-full bg-white/20 blur-2xl" />
          <div className="absolute -bottom-12 right-24 h-36 w-36 rounded-full bg-sky-300/30 blur-2xl" />
          <div className="absolute -left-6 bottom-2 h-24 w-24 rounded-full bg-teal-200/30 blur-xl" />
        </div>
        <div className="relative">
          <p className="text-sm font-medium text-teal-100">
            {formatTanggal(now.toISOString())}
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-white md:text-3xl">
            {sapaan}
            {nama}, SKB 25
          </h1>
          <p className="mt-1 text-sm text-teal-50">
            Ini ringkasan kelas hari ini. Semua yang penting ada di satu layar.
          </p>
        </div>
      </div>

      {/* Statistik sekolah (permintaan guru, 8 Des 2026): jumlah warga
          SKB 25 tampil di dashboard, angkanya dari site_settings. */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-bold">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-sky-100 text-[var(--teal)] shadow-sm ring-1 ring-white/70">
              <GraduationCap className="h-4 w-4" />
            </span>
            Statistik sekolah
          </h2>
        </div>
        {/* Plt. Kepala di atas (permintaan Iksan 8 Des 2026, 15:11 WIB). */}
        <div className="mx-auto mt-3 w-full max-w-[220px]">
          <button
            type="button"
            onClick={() => setPopup('kepala')}
            aria-label="Lihat rincian Plt. Kepala"
            className="w-full cursor-pointer rounded-xl border border-white/60 bg-[var(--surface-muted)] p-3 text-center transition hover:shadow-md"
          >
            <p className="flex items-center justify-center gap-1 text-xs font-semibold text-[var(--text-muted)]">
              <Shield className="h-3.5 w-3.5" /> Plt. Kepala
            </p>
            <p className="mt-0.5 font-display text-xl font-extrabold text-[var(--teal)] md:text-2xl">
              {teks('stat_kepala', '1')}
            </p>
          </button>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => setPopup('siswa')}
            aria-label="Lihat rincian Siswa"
            className="cursor-pointer rounded-xl border border-white/60 bg-[var(--surface-muted)] p-3 text-left transition hover:shadow-md"
          >
            <p className="flex items-center gap-1 text-xs font-semibold text-[var(--text-muted)]">
              <Users className="h-3.5 w-3.5" /> Siswa
            </p>
            <p className="mt-0.5 font-display text-xl font-extrabold text-[var(--teal)] md:text-2xl">
              {teks('stat_siswa', '187')}
            </p>
            <p className="text-xs text-[var(--text-muted)]">Paket A, B, dan C</p>
          </button>
          <button
            type="button"
            onClick={() => setPopup('pendidik')}
            aria-label="Lihat rincian Pendidik"
            className="cursor-pointer rounded-xl border border-white/60 bg-[var(--surface-muted)] p-3 text-left transition hover:shadow-md"
          >
            <p className="flex items-center gap-1 text-xs font-semibold text-[var(--text-muted)]">
              <GraduationCap className="h-3.5 w-3.5" /> Pendidik
            </p>
            <p className="mt-0.5 font-display text-xl font-extrabold text-[var(--teal)] md:text-2xl">
              {teks('stat_pendidik', '6')}
            </p>
            <p className="text-xs text-[var(--text-muted)]">guru</p>
          </button>
          <button
            type="button"
            onClick={() => setPopup('tendik')}
            aria-label="Lihat rincian Tendik"
            className="cursor-pointer rounded-xl border border-white/60 bg-[var(--surface-muted)] p-3 text-left transition hover:shadow-md"
          >
            <p className="flex items-center gap-1 text-xs font-semibold text-[var(--text-muted)]">
              <Briefcase className="h-3.5 w-3.5" /> Tendik
            </p>
            <p className="mt-0.5 font-display text-xl font-extrabold text-[var(--teal)] md:text-2xl">
              {teks('stat_tendik', '3')}
            </p>
            <p className="text-xs text-[var(--text-muted)]">tenaga kependidikan</p>
          </button>
        </div>
        <p className="mt-2 text-center text-xs text-[var(--text-muted)]">
          Ketuk kartu untuk melihat rincian.
        </p>
        <StatistikPopup jenis={popup} onClose={() => setPopup(null)} />
      </Card>

      <TargetKasProgress />

      {statKunci && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-bold">
              <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-sky-100 text-[var(--teal)] shadow-sm ring-1 ring-white/70">
                <ChartColumn className="h-4 w-4" />
              </span>
              Statistik kelas
            </h2>
            <Link
              to="/dashboard/statistik"
              className="text-sm font-semibold text-[var(--teal)] hover:text-[var(--teal)]"
            >
              Lihat statistik
            </Link>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-white/60 bg-[var(--surface-muted)] p-3">
              <p className="flex items-center gap-1 text-xs font-semibold text-[var(--text-muted)]">
                <ClipboardList className="h-3.5 w-3.5" /> Tugas selesai
              </p>
              <p className="mt-0.5 font-display text-xl font-extrabold text-[var(--teal)] md:text-2xl">
                {statKunci.persenTugas}%
              </p>
              <p className="text-xs text-[var(--text-muted)]">rata-rata</p>
            </div>
            <div className="rounded-xl border border-white/60 bg-[var(--surface-muted)] p-3">
              <p className="flex items-center gap-1 text-xs font-semibold text-[var(--text-muted)]">
                <Wallet className="h-3.5 w-3.5" /> Kas terkumpul
              </p>
              <p className="mt-0.5 font-display text-xl font-extrabold text-[var(--teal)] md:text-2xl">
                {formatRupiah(statKunci.kasTerkumpulBulanIni)}
              </p>
              <p className="text-xs text-[var(--text-muted)]">bulan ini</p>
            </div>
            <div className="rounded-xl border border-white/60 bg-[var(--surface-muted)] p-3">
              <p className="flex items-center gap-1 text-xs font-semibold text-[var(--text-muted)]">
                <BarChart3 className="h-3.5 w-3.5" /> Polling aktif
              </p>
              <p className="mt-0.5 font-display text-xl font-extrabold text-[var(--teal)] md:text-2xl">
                {statKunci.pollingAktif}
              </p>
              <p className="text-xs text-[var(--text-muted)]">polling dibuka</p>
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Section
          title="Pengumuman terbaru"
          icon={<Megaphone className="h-4 w-4" />}
          to="/pengumuman"
          status={pengumumanStatus}
          tone="amber"
          emptyTitle="Belum ada pengumuman"
          emptyDescription="Pengumuman baru dari pengurus kelas akan muncul di sini."
        >
          <ul className="flex flex-col gap-3">
            {pengumuman.map((item) => (
              <li key={item.id} className="rounded-xl border border-white/60 bg-[var(--surface-muted)] p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-bold">{item.judul}</p>
                  {item.pinned && <Badge tone="amber">Disematkan</Badge>}
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-[var(--text-muted)]">
                  {item.isi}
                </p>
                <p className="mt-1 text-sm text-[var(--text-muted)]">
                  {formatTanggalSingkat(item.created_at)}
                </p>
              </li>
            ))}
          </ul>
        </Section>

        <div className="mb-3">
          <PemilihPaketKelas paket={paket} kelas={kelas} onPaket={aturPaket} onKelas={aturKelas} />
        </div>

        <Section
          title={`Jadwal hari ini (${namaHari} · ${labelKelas})`}
          icon={<CalendarDays className="h-4 w-4" />}
          to="/jadwal"
          status={jadwalStatus}
          tone="sky"
          emptyTitle={
            hariIni === 0 || hariIni === 6
              ? 'Tidak ada jadwal hari ini'
              : 'Belum ada jadwal hari ini'
          }
          emptyDescription={
            hariIni === 0 || hariIni === 6
              ? 'Hari ini akhir pekan, nikmati liburnya.'
              : 'Jadwal pelajaran hari ini belum diisi pengurus kelas.'
          }
        >
          <ul className="flex flex-col gap-2">
            {jadwal.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/60 bg-[var(--surface-muted)] px-3 py-2.5"
              >
                <div>
                  <p className="text-sm font-bold">{item.mapel}</p>
                  {item.guru && (
                    <p className="text-sm text-[var(--text-muted)]">{item.guru}</p>
                  )}
                </div>
                <Badge tone="green">
                  {item.jam_mulai.slice(0, 5)} - {item.jam_selesai.slice(0, 5)}
                </Badge>
              </li>
            ))}
          </ul>
        </Section>

        <Section
          title="Acara terdekat"
          icon={<CalendarClock className="h-4 w-4" />}
          to="/acara"
          status={acaraStatus}
          tone="sky"
          emptyTitle="Belum ada acara terjadwal"
          emptyDescription="Acara kelas yang akan datang akan muncul di sini."
        >
          {acara && (
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-bold">{acara.judul}</p>
                <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                  {formatTanggalSingkat(acara.tanggal_mulai)}
                  {acara.lokasi ? ` · ${acara.lokasi}` : ''}
                </p>
                {acara.deskripsi && (
                  <p className="mt-1 text-sm text-[var(--text-muted)]">
                    {acara.deskripsi}
                  </p>
                )}
              </div>
              <div className="shrink-0 text-center">
                <p
                  className={`font-display text-3xl font-extrabold ${
                    sisaHariAcara !== null && sisaHariAcara <= 1
                      ? 'text-amber-600 '
                      : 'text-[var(--teal)] '
                  }`}
                >
                  {sisaHariAcara === 0 ? 'Hari ini' : `H-${sisaHariAcara}`}
                </p>
                <p className="text-sm text-[var(--text-muted)]">
                  {sisaHariAcara === 0 ? 'acara hari ini' : 'hari lagi'}
                </p>
              </div>
            </div>
          )}
        </Section>

        <Section
          title="Tugas terdekat"
          icon={<ClipboardList className="h-4 w-4" />}
          to="/tugas"
          status={tugasStatus}
          tone="teal"
          emptyTitle="Tidak ada tugas mendesak"
          emptyDescription="Tugas dengan deadline terdekat akan muncul di sini."
        >
          <ul className="flex flex-col gap-2">
            {tugas.map((item) => {
              // Sama seperti ulangan: selisih tanggal kalender, bukan
              // Math.ceil dari jam sekarang (tugas deadline hari ini
              // sempat tampil H-1 kalau deadlinenya masih beberapa jam lagi).
              const sisa = selisihHariWIB(item.deadline)
              return (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/60 bg-[var(--surface-muted)] px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{item.judul}</p>
                    <p className="text-sm text-[var(--text-muted)]">
                      {item.mapel} - {formatTanggalSingkat(item.deadline)}
                    </p>
                  </div>
                  <Badge tone={sisa <= 1 ? 'amber' : 'slate'}>
                    {sisa === 0 ? 'Hari ini' : `H-${sisa}`}
                  </Badge>
                </li>
              )
            })}
          </ul>
        </Section>

        <Section
          title="Ringkasan kas"
          icon={<Wallet className="h-4 w-4" />}
          to="/dashboard/kas"
          status={kasStatus}
          tone="emerald"
          emptyTitle="Belum ada transaksi kas"
          emptyDescription="Transaksi kas kelas akan muncul di sini setelah bendahara mencatatnya."
        >
          <div className="flex flex-col gap-3">
            <div>
              <p className="text-xs font-semibold text-[var(--text-muted)]">
                Saldo kas
              </p>
              <p className="font-display text-2xl font-extrabold text-[var(--teal)] ">
                {formatRupiah(kas.saldo)}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-white/60 bg-[var(--surface-muted)] p-3">
                <p className="text-sm text-[var(--text-muted)]">
                  Masuk ({bulanIniNama})
                </p>
                <p className="mt-0.5 text-sm font-bold">
                  {formatRupiah(kas.masukBulanIni)}
                </p>
              </div>
              <div className="rounded-xl border border-white/60 bg-[var(--surface-muted)] p-3">
                <p className="text-sm text-[var(--text-muted)]">
                  Keluar ({bulanIniNama})
                </p>
                <p className="mt-0.5 text-sm font-bold">
                  {formatRupiah(kas.keluarBulanIni)}
                </p>
              </div>
            </div>
          </div>
        </Section>

        {bolehTesNotifikasi && <TesNotifikasiCard />}
      </div>
    </div>
  )
}
