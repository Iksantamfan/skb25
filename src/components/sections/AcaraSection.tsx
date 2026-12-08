import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { CalendarClock, CalendarDays, Clock, MapPin } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useSiteSettings } from '../../lib/useSiteSettings'
import { selisihHariWIB } from '../../lib/waktu'
import type { Acara } from '../../lib/types'
import { Badge, EmptyState, LoadingSpinner } from '../ui'
import { SectionHeading } from './shared'

function formatTanggalPanjang(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function formatJam(iso: string): string {
  return new Date(iso).toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

export default function AcaraSection() {
  const { teks } = useSiteSettings()
  const [items, setItems] = useState<Acara[]>([])
  const [memuat, setMemuat] = useState(true)
  const [gagal, setGagal] = useState<string | null>(null)

  const muat = useCallback(async () => {
    setMemuat(true)
    setGagal(null)
    const { data, error } = await supabase
      .from('acara')
      .select('id, judul, deskripsi, tanggal_mulai, tanggal_selesai, lokasi, dibuat_oleh, created_at, diarsipkan, diarsipkan_pada')
      .eq('diarsipkan', false)
      .order('tanggal_mulai', { ascending: true })
    if (error) {
      setGagal(`Daftar acara belum bisa dimuat: ${pesanError(error)}`)
      setItems([])
    } else {
      setItems((data ?? []) as Acara[])
    }
    setMemuat(false)
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  // Mendatang termasuk yang tanggalnya hari ini (kalender WIB).
  const { mendatang, sudahLewat } = useMemo(() => {
    const depan = items.filter((a) => selisihHariWIB(a.tanggal_mulai) >= 0)
    const lewat = items
      .filter((a) => selisihHariWIB(a.tanggal_mulai) < 0)
      .sort((a, b) => String(b.tanggal_mulai).localeCompare(String(a.tanggal_mulai)))
    return { mendatang: depan, sudahLewat: lewat }
  }, [items])

  function labelSisa(a: Acara): string {
    const hari = selisihHariWIB(a.tanggal_mulai)
    if (hari === 0) return 'Hari ini'
    if (hari === 1) return 'Besok'
    return `${hari} hari lagi`
  }

  function rentangWaktu(a: Acara): string {
    const mulai = `${formatTanggalPanjang(a.tanggal_mulai)} pukul ${formatJam(a.tanggal_mulai)}`
    if (!a.tanggal_selesai) return mulai
    const selesaiTanggal = a.tanggal_selesai.slice(0, 10)
    const mulaiTanggal = a.tanggal_mulai.slice(0, 10)
    if (selesaiTanggal === mulaiTanggal) {
      return `${mulai} – ${formatJam(a.tanggal_selesai)}`
    }
    return `${mulai} s.d. ${formatTanggalPanjang(a.tanggal_selesai)} pukul ${formatJam(a.tanggal_selesai)}`
  }

  return (
    <section id="acara" aria-label="Acara kelas" className="scroll-mt-20 py-6 sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.4 }}
        >
          <SectionHeading
            eyebrow={teks('acara_eyebrow', 'Acara Sekolah')}
            title={teks('acara_title', 'Acara Sekolah')}
            description={teks('acara_desc', 'Kegiatan sekolah di luar jadwal pelajaran — rapat, lomba, kunjungan, dan lainnya.')}
          />

          {memuat && (
            <div className="mt-6">
              <LoadingSpinner label="Memuat acara..." />
            </div>
          )}

          {!memuat && gagal && (
            <div className="mt-6">
              <EmptyState
                icon={<CalendarClock className="h-8 w-8 text-red-500" aria-hidden />}
                title="Acara gagal dimuat"
                description={gagal}
                action={
                  <button
                    type="button"
                    onClick={() => void muat()}
                    className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-sky-300"
                  >
                    Coba lagi
                  </button>
                }
              />
            </div>
          )}

          {!memuat && !gagal && items.length === 0 && (
            <div className="mt-6">
              <EmptyState
                icon={<CalendarClock className="h-8 w-8 text-[var(--teal)]" aria-hidden />}
                title="Belum ada acara"
                description="Acara sekolah akan muncul di sini setelah pengurus menambahkannya."
              />
            </div>
          )}

          {!memuat && !gagal && mendatang.length > 0 && (
            <div className="mt-6">
              <h3 className="text-base font-bold text-[var(--text)]">Acara mendatang</h3>
              <ul className="mt-3 space-y-3">
                {mendatang.map((a) => {
                  const hari = selisihHariWIB(a.tanggal_mulai)
                  return (
                    <li key={a.id}>
                      <div className="glass p-4 sm:p-5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-base font-bold text-[var(--text)]">{a.judul}</p>
                            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-[var(--text-muted)]">
                              <span className="inline-flex items-center gap-1">
                                <CalendarDays className="h-4 w-4" aria-hidden />
                                {rentangWaktu(a)}
                              </span>
                              {a.lokasi ? (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="h-4 w-4" aria-hidden />
                                  {a.lokasi}
                                </span>
                              ) : null}
                            </p>
                            {a.deskripsi ? (
                              <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                                {a.deskripsi}
                              </p>
                            ) : null}
                          </div>
                          <Badge tone={hari <= 1 ? 'amber' : 'blue'}>{labelSisa(a)}</Badge>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {!memuat && !gagal && sudahLewat.length > 0 && (
            <div className="mt-8">
              <h3 className="text-base font-bold text-[var(--text)]">Sudah lewat</h3>
              <ul className="mt-3 space-y-3">
                {sudahLewat.map((a) => (
                  <li key={a.id}>
                    <div className="glass p-4 opacity-80">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-base font-bold text-[var(--text)]">{a.judul}</p>
                          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-[var(--text-muted)]">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-4 w-4" aria-hidden />
                              {rentangWaktu(a)}
                            </span>
                            {a.lokasi ? (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-4 w-4" aria-hidden />
                                {a.lokasi}
                              </span>
                            ) : null}
                          </p>
                          {a.deskripsi ? (
                            <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                              {a.deskripsi}
                            </p>
                          ) : null}
                        </div>
                        <Badge tone="slate">Selesai</Badge>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </motion.div>
      </div>
    </section>
  )
}
