import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, ClipboardList } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { JadwalPelajaran, Tugas } from '../../lib/types'
import { useSiteSettings } from '../../lib/useSiteSettings'
import {
  NAMA_HARI,
  awalHariWIBISO,
  hariMingguWIB,
  jamKeMenit,
  jamMenitWIB,
  tanggalHariIniWIB,
} from '../../lib/waktu'
import { EmptyState, LoadingSpinner } from '../ui'
import { SectionHeading } from './shared'
import PerubahanJadwalBanner from '../PerubahanJadwalBanner'
import { labelPaketKelas, usePaketKelas } from '../../lib/paket'
import PemilihPaketKelas from '../PemilihPaketKelas'

type Status = 'loading' | 'ok' | 'error'

/** Blok "Hari ini" di Beranda: jadwal hari ini + tugas terdekat. */
export default function HariIniSection() {
  const { teks } = useSiteSettings()
  const { paket, kelas, aturPaket, aturKelas } = usePaketKelas()
  const labelKelas = labelPaketKelas(paket, kelas)
  const [jadwal, setJadwal] = useState<JadwalPelajaran[]>([])
  const [tugas, setTugas] = useState<Tugas[]>([])
  const [status, setStatus] = useState<Status>('loading')

  const hariIni = hariMingguWIB()
  const libur = hariIni === 0 || hariIni === 6
  // Hari sekolah berikutnya kalau hari ini libur (Sabtu/Minggu -> Senin).
  const hariTampil = libur ? 1 : hariIni
  const tanggalTampil = libur
    ? (() => {
        const [y, m, d] = tanggalHariIniWIB().split('-').map(Number)
        const t = new Date(y, m - 1, d + (hariIni === 6 ? 2 : 1))
        return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
      })()
    : tanggalHariIniWIB()

  useEffect(() => {
    let aktif = true
    async function muat() {
      setStatus('loading')
      const [jadwalRes, tugasRes] = await Promise.all([
        supabase
          .from('jadwal_pelajaran')
          .select('*')
          .eq('paket', paket)
          .eq('kelas', kelas)
          .eq('hari', hariTampil)
          .order('jam_mulai', { ascending: true }),
        supabase
          .from('tugas')
          .select('*')
          .eq('diarsipkan', false)
          .gte('deadline', awalHariWIBISO(tanggalHariIniWIB()))
          .order('deadline', { ascending: true })
          .limit(3),
      ])
      if (!aktif) return
      if (jadwalRes.error) {
        setStatus('error')
        return
      }
      setJadwal((jadwalRes.data ?? []) as JadwalPelajaran[])
      if (!tugasRes.error) setTugas((tugasRes.data ?? []) as Tugas[])
      setStatus('ok')
    }
    void muat()
    return () => {
      aktif = false
    }
  }, [hariTampil, paket, kelas])

  const sekarang = jamMenitWIB()
  const menitSekarang = sekarang.jam * 60 + sekarang.menit
  const tanggalPanjang = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date())

  return (
    <section aria-label="Hari ini">
      <SectionHeading
        eyebrow={teks('hariini_eyebrow', 'Hari Ini')}
        title={teks('hariini_title', 'Hari Ini di Sekolah')}
        description={teks('hariini_desc', 'Jadwal dan tugas hari ini, sekilas.')}
      />
      <div className="space-y-4">
        <PerubahanJadwalBanner paket={paket} kelas={kelas} />

        <PemilihPaketKelas paket={paket} kelas={kelas} onPaket={aturPaket} onKelas={aturKelas} />

        {status === 'loading' && <LoadingSpinner label="Memuat jadwal hari ini..." />}
        {status === 'error' && (
          <EmptyState
            title="Gagal memuat jadwal hari ini"
            description="Coba muat ulang halaman. Kalau masih gagal, periksa koneksi internet kamu."
          />
        )}
        {status === 'ok' && (
          <>
            <div className="rounded-3xl border border-white/60 bg-white/60 p-5 shadow-sm backdrop-blur">
              <p className="flex items-center gap-2 text-sm font-semibold text-[var(--text-muted)]">
                <CalendarDays className="h-5 w-5" aria-hidden />
                {tanggalPanjang}
              </p>
              {libur ? (
                <p className="mt-3 text-base font-bold">
                  Libur — jadwal {NAMA_HARI[hariTampil]} ({tanggalTampil.slice(8, 10)}/
                  {tanggalTampil.slice(5, 7)})
                </p>
              ) : null}
              {jadwal.length === 0 ? (
                <p className="mt-3 text-sm text-[var(--text-muted)]">
                  Tidak ada jadwal {NAMA_HARI[hariTampil]} · {labelKelas}.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {jadwal.map((j) => {
                    const berjalan =
                      !libur &&
                      jamKeMenit(j.jam_mulai) <= menitSekarang &&
                      menitSekarang < jamKeMenit(j.jam_selesai)
                    return (
                      <li
                        key={j.id}
                        className={`flex items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-sm ${
                          berjalan
                            ? 'bg-teal-600 font-bold text-white'
                            : 'bg-white/70'
                        }`}
                      >
                        <span>
                          {j.mapel}
                          {j.guru ? (
                            <span
                              className={`ml-2 text-sm ${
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
            </div>

            <div className="rounded-3xl border border-white/60 bg-white/60 p-5 shadow-sm backdrop-blur">
              <p className="flex items-center gap-2 text-sm font-semibold text-[var(--text-muted)]">
                <ClipboardList className="h-5 w-5" aria-hidden />
                Tugas terdekat
              </p>
              {tugas.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--text-muted)]">
                  Tidak ada tugas dengan deadline dekat.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {tugas.map((t) => (
                    <li key={t.id}>
                      <Link
                        to="/tugas"
                        className="flex items-center justify-between gap-3 rounded-2xl bg-white/70 px-3 py-2.5 text-sm hover:bg-white"
                      >
                        <span className="font-semibold">{t.judul}</span>
                        <span className="shrink-0 text-[var(--text-muted)]">
                          {new Intl.DateTimeFormat('id-ID', {
                            timeZone: 'Asia/Jakarta',
                            day: 'numeric',
                            month: 'short',
                          }).format(new Date(t.deadline))}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
