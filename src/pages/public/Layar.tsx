import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import type { JadwalPelajaran, Pengumuman, Piket, Profile } from '../../lib/types'
import {
  NAMA_HARI,
  hariMingguWIB,
  jamKeMenit,
  jamMenitWIB,
} from '../../lib/waktu'
import { LoadingSpinner } from '../../components/ui'
import PerubahanJadwalBanner from '../../components/PerubahanJadwalBanner'
import { labelPaketKelas, usePaketKelas } from '../../lib/paket'
import PemilihPaketKelas from '../../components/PemilihPaketKelas'

/**
 * Mode layar kelas (mis. proyektor/TV): tanpa navigasi, tanpa data pribadi
 * (tanpa nomor HP, tanpa kas), muat ulang tiap 60 detik, layar tetap menyala.
 */
export default function LayarPage() {
  const [sekarang, setSekarang] = useState(() => new Date())
  const [jadwal, setJadwal] = useState<JadwalPelajaran[]>([])
  const [piket, setPiket] = useState<string[]>([])
  const [pengumuman, setPengumuman] = useState<Pengumuman[]>([])
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading')

  const { paket, kelas, aturPaket, aturKelas } = usePaketKelas()
  const labelKelas = labelPaketKelas(paket, kelas)

  const hariIni = hariMingguWIB()
  const libur = hariIni === 0 || hariIni === 6
  const hariTampil = libur ? 1 : hariIni

  useEffect(() => {
    const timerJam = window.setInterval(() => setSekarang(new Date()), 1000)
    return () => window.clearInterval(timerJam)
  }, [])

  useEffect(() => {
    let aktif = true
    async function muat() {
      const [jadwalRes, piketRes, profilRes, pengumumanRes] =
        await Promise.all([
          supabase
            .from('jadwal_pelajaran')
            .select('*')
            .eq('paket', paket)
            .eq('kelas', kelas)
            .eq('hari', hariTampil)
            .order('jam_mulai', { ascending: true }),
          supabase.from('piket').select('*').eq('hari', hariTampil),
          supabase.from('profiles').select('id, nama'),
          supabase
            .from('pengumuman')
            .select('id, judul, created_at')
            .order('created_at', { ascending: false })
            .limit(2),
        ])
      if (!aktif) return
      if (jadwalRes.error) {
        setStatus('error')
        return
      }
      setJadwal((jadwalRes.data ?? []) as JadwalPelajaran[])
      if (!piketRes.error && !profilRes.error) {
        const nama = new Map(
          ((profilRes.data ?? []) as Pick<Profile, 'id' | 'nama'>[]).map(
            (p) => [p.id, p.nama],
          ),
        )
        setPiket(
          ((piketRes.data ?? []) as Piket[])
            .map((p) => nama.get(p.anggota_id) ?? '')
            .filter(Boolean),
        )
      }
      if (!pengumumanRes.error)
        setPengumuman((pengumumanRes.data ?? []) as Pengumuman[])
      setStatus('ok')
    }
    void muat()
    const timer = window.setInterval(() => void muat(), 60_000)
    return () => {
      aktif = false
      window.clearInterval(timer)
    }
  }, [hariTampil, paket, kelas])

  // Layar tetap menyala selama halaman ini dibuka (minta ulang tiap kembali tampil).
  useEffect(() => {
    let kunci: WakeLockSentinel | null = null
    const minta = async () => {
      try {
        if ('wakeLock' in navigator) {
          kunci = await navigator.wakeLock.request('screen')
        }
      } catch {
        // Perangkat tidak mendukung atau ditolak — layar tetap bisa dipakai.
      }
    }
    void minta()
    const saatTerlihat = () => {
      if (document.visibilityState === 'visible') void minta()
    }
    document.addEventListener('visibilitychange', saatTerlihat)
    return () => {
      document.removeEventListener('visibilitychange', saatTerlihat)
      void kunci?.release().catch(() => undefined)
    }
  }, [])

  const jam = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(sekarang)
  const tanggalPanjang = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(sekarang)
  const { jam: jamWIB, menit: menitWIB } = jamMenitWIB()
  const menitSekarang = jamWIB * 60 + menitWIB

  return (
    <div className="min-h-screen bg-[var(--bg)] px-4 py-6 text-[var(--text)] sm:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold sm:text-4xl">
              SKB 25
            </h1>
            <p className="mt-1 text-base text-[var(--text-muted)]">
              {tanggalPanjang}
            </p>
          </div>
          <p className="font-display text-4xl font-bold tabular-nums sm:text-5xl">
            {jam}
          </p>
        </header>

        <div className="mt-6">
          <PemilihPaketKelas paket={paket} kelas={kelas} onPaket={aturPaket} onKelas={aturKelas} />
        </div>

        <div className="mt-6">
          <PerubahanJadwalBanner paket={paket} kelas={kelas} />
        </div>

        {status === 'loading' && (
          <div className="mt-8">
            <LoadingSpinner label="Memuat jadwal..." />
          </div>
        )}
        {status === 'error' && (
          <p className="mt-8 rounded-2xl bg-white/70 p-5 text-base">
            Gagal memuat jadwal. Halaman ini mencoba lagi otomatis tiap 60 detik.
          </p>
        )}
        {status === 'ok' && (
          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <section className="rounded-3xl border border-white/60 bg-white/60 p-6 shadow-sm backdrop-blur">
              <h2 className="font-display text-2xl font-bold">
                Jadwal {libur ? 'Senin' : NAMA_HARI[hariIni]} · {labelKelas}
              </h2>
              {libur && (
                <p className="mt-1 text-base text-[var(--text-muted)]">
                  Hari ini libur — ini jadwal hari sekolah berikutnya.
                </p>
              )}
              {jadwal.length === 0 ? (
                <p className="mt-4 text-base text-[var(--text-muted)]">
                  Tidak ada jadwal.
                </p>
              ) : (
                <ul className="mt-4 space-y-2">
                  {jadwal.map((j) => {
                    const berjalan =
                      !libur &&
                      jamKeMenit(j.jam_mulai) <= menitSekarang &&
                      menitSekarang < jamKeMenit(j.jam_selesai)
                    return (
                      <li
                        key={j.id}
                        className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-base ${
                          berjalan
                            ? 'bg-teal-600 font-bold text-white'
                            : 'bg-white/70'
                        }`}
                      >
                        <span>
                          {j.mapel}
                          {j.guru ? (
                            <span
                              className={`ml-2 text-base ${
                                berjalan ? 'text-teal-100' : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {j.guru}
                            </span>
                          ) : null}
                        </span>
                        <span className="shrink-0 tabular-nums">
                          {j.jam_mulai.slice(0, 5)}–{j.jam_selesai.slice(0, 5)}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
              <p className="mt-5 text-base">
                <span className="font-bold">Piket hari ini:</span>{' '}
                {hariTampil === 5
                  ? 'Semua Murid'
                  : piket.length > 0
                    ? piket.join(', ')
                    : 'belum diatur'}
              </p>
            </section>

            <div className="space-y-5">
              <section className="rounded-3xl border border-white/60 bg-white/60 p-6 shadow-sm backdrop-blur">
                <h2 className="font-display text-2xl font-bold">Pengumuman</h2>
                {pengumuman.length === 0 ? (
                  <p className="mt-3 text-base text-[var(--text-muted)]">
                    Belum ada pengumuman.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {pengumuman.map((p) => (
                      <li
                        key={p.id}
                        className="rounded-2xl bg-white/70 px-4 py-3 text-base font-semibold"
                      >
                        {p.judul}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
