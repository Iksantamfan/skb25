import { useCallback, useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { CalendarDays, ChevronLeft, ChevronRight, Trophy, User } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useSiteSettings } from '../../lib/useSiteSettings'
import type { Prestasi } from '../../lib/types'
import { Badge, EmptyState, LoadingSpinner } from '../ui'
import { SectionHeading } from './shared'

const BASE = import.meta.env.BASE_URL

/** Foto bisa path lokal (/prestasi/...) atau URL penuh (Storage/http). */
export function urlFotoPrestasi(fotoUrl: string | null): string | null {
  if (!fotoUrl || !fotoUrl.trim()) return null
  const u = fotoUrl.trim()
  if (/^https?:\/\//i.test(u) || u.startsWith('data:')) return u
  return `${BASE}${u.replace(/^\//, '')}`
}

function formatTanggal(iso: string | null): string | null {
  if (!iso) return null
  return new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

export function usePrestasi() {
  const [items, setItems] = useState<Prestasi[]>([])
  const [memuat, setMemuat] = useState(true)
  const [gagal, setGagal] = useState<string | null>(null)

  const muat = useCallback(async () => {
    setMemuat(true)
    setGagal(null)
    const { data, error } = await supabase
      .from('prestasi')
      .select('id, judul, nama, tingkat, tanggal, keterangan, foto_url, created_at')
      .order('tanggal', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
    if (error) {
      setGagal(`Daftar prestasi belum bisa dimuat: ${pesanError(error)}`)
      setItems([])
    } else {
      setItems((data ?? []) as Prestasi[])
    }
    setMemuat(false)
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  return { items, memuat, gagal, muat }
}

function FotoPrestasi({ item, kelas }: { item: Prestasi; kelas: string }) {
  const src = urlFotoPrestasi(item.foto_url)
  if (!src) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-amber-100 to-orange-100 ${kelas}`}
        aria-hidden
      >
        <Trophy className="h-12 w-12 text-amber-500" />
      </div>
    )
  }
  return <img src={src} alt={item.judul} className={`object-cover ${kelas}`} loading="lazy" />
}

function MetaPrestasi({ item }: { item: Prestasi }) {
  const tanggal = formatTanggal(item.tanggal)
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-[var(--text-muted)]">
      {item.tingkat ? <Badge tone="amber">{item.tingkat}</Badge> : null}
      {item.nama ? (
        <span className="inline-flex items-center gap-1">
          <User className="h-4 w-4" aria-hidden />
          {item.nama}
        </span>
      ) : null}
      {tanggal ? (
        <span className="inline-flex items-center gap-1">
          <CalendarDays className="h-4 w-4" aria-hidden />
          {tanggal}
        </span>
      ) : null}
    </p>
  )
}

/**
 * Slider prestasi di Beranda — tepat setelah Pengumuman. Satu slide:
 * foto (portrait 3:4, tinggi tetap h-80, object-cover) + judul + badge
 * tingkat + nama + keterangan. Panah kiri/kanan + dot; auto-advance
 * 6 detik yang berhenti saat disentuh / di-hover. Kalau belum ada
 * prestasi, section tidak tampil sama sekali.
 */
export default function PrestasiSection() {
  const { teks } = useSiteSettings()
  const { items, memuat, gagal } = usePrestasi()
  const [indeks, setIndeks] = useState(0)
  const [jeda, setJeda] = useState(false)
  const jumlah = items.length

  useEffect(() => {
    setIndeks(0)
  }, [jumlah])

  useEffect(() => {
    if (jeda || jumlah <= 1) return
    const t = window.setInterval(() => {
      setIndeks((i) => (i + 1) % jumlah)
    }, 6000)
    return () => window.clearInterval(t)
  }, [jeda, jumlah])

  if (memuat || gagal || jumlah === 0) return null
  const aktif = items[indeks]

  return (
    <section id="prestasi" aria-label="Prestasi" className="scroll-mt-20 py-6 sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.4 }}
        >
          <SectionHeading
            eyebrow={teks('prestasi_eyebrow', 'Prestasi')}
            title={teks('prestasi_title', 'Prestasi Siswa')}
            description={teks('prestasi_desc', 'Prestasi yang diraih siswa SKB 25 — lomba, penghargaan, dan pencapaian lainnya.')}
          />

          <div
            className="relative mt-6"
            onMouseEnter={() => setJeda(true)}
            onMouseLeave={() => setJeda(false)}
            onTouchStart={() => setJeda(true)}
            onTouchEnd={() => setJeda(false)}
          >
            <div className="glass overflow-hidden">
              <div key={aktif.id} className="flex flex-col sm:flex-row">
                <FotoPrestasi item={aktif} kelas="h-80 w-full shrink-0 sm:w-60" />
                <div className="flex min-w-0 flex-1 flex-col justify-center p-5 sm:p-6">
                  <p className="text-lg font-bold text-[var(--text)] sm:text-xl">{aktif.judul}</p>
                  <div className="mt-2">
                    <MetaPrestasi item={aktif} />
                  </div>
                  {aktif.keterangan ? (
                    <p className="mt-3 text-sm leading-relaxed text-[var(--text-muted)]">
                      {aktif.keterangan}
                    </p>
                  ) : null}
                </div>
              </div>
            </div>

            {jumlah > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setIndeks((indeks - 1 + jumlah) % jumlah)}
                  aria-label="Prestasi sebelumnya"
                  className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/90 text-slate-700 shadow transition hover:bg-white"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => setIndeks((indeks + 1) % jumlah)}
                  aria-label="Prestasi berikutnya"
                  className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/90 text-slate-700 shadow transition hover:bg-white"
                >
                  <ChevronRight className="h-5 w-5" aria-hidden />
                </button>
                <div className="mt-4 flex justify-center gap-2">
                  {items.map((item, i) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setIndeks(i)}
                      aria-label={`Prestasi ke-${i + 1}: ${item.judul}`}
                      className={`h-2.5 rounded-full transition-all ${
                        i === indeks ? 'w-7 bg-[var(--teal)]' : 'w-2.5 bg-slate-300 hover:bg-slate-400'
                      }`}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        </motion.div>
      </div>
    </section>
  )
}

/** Grid kartu prestasi untuk halaman /prestasi (foto di atas). */
export function PrestasiGrid() {
  const { teks } = useSiteSettings()
  const { items, memuat, gagal, muat } = usePrestasi()

  return (
    <section id="prestasi" aria-label="Prestasi" className="scroll-mt-20 py-6 sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.4 }}
        >
          <SectionHeading
            eyebrow={teks('prestasi_eyebrow', 'Prestasi')}
            title={teks('prestasi_title', 'Prestasi Siswa')}
            description={teks('prestasi_desc', 'Prestasi yang diraih siswa SKB 25 — lomba, penghargaan, dan pencapaian lainnya.')}
          />

          {memuat && (
            <div className="mt-6">
              <LoadingSpinner label="Memuat prestasi..." />
            </div>
          )}

          {!memuat && gagal && (
            <div className="mt-6">
              <EmptyState
                icon={<Trophy className="h-8 w-8 text-red-500" aria-hidden />}
                title="Prestasi gagal dimuat"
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
                icon={<Trophy className="h-8 w-8 text-[var(--teal)]" aria-hidden />}
                title="Belum ada prestasi"
                description="Prestasi siswa SKB 25 akan muncul di sini."
              />
            </div>
          )}

          {!memuat && !gagal && items.length > 0 && (
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <li key={item.id} className="glass overflow-hidden">
                  <FotoPrestasi item={item} kelas="h-80 w-full" />
                  <div className="p-4">
                    <p className="text-base font-bold text-[var(--text)]">{item.judul}</p>
                    <div className="mt-2">
                      <MetaPrestasi item={item} />
                    </div>
                    {item.keterangan ? (
                      <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                        {item.keterangan}
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </motion.div>
      </div>
    </section>
  )
}
