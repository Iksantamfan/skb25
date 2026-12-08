import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { motion } from 'framer-motion'
import { useSiteSettings } from '../../lib/useSiteSettings'
import { muatGaleri } from '../../lib/galeri'
import type { Galeri } from '../../lib/types'
import { SectionHeading } from './shared'

const INTERVAL_MS = 4500
const JEDA_SETELAH_INTERAKSI_MS = 8000
const AMBANG_GESER_PX = 50

export default function GaleriSection() {
  const { teks } = useSiteSettings()
  const [foto, setFoto] = useState<Galeri[]>([])
  const [memuat, setMemuat] = useState(true)
  const [indeks, setIndeks] = useState(0)
  const jedaSampai = useRef(0)
  const awalGeserX = useRef<number | null>(null)
  const gerakKurangi = useRef(false)

  useEffect(() => {
    let aktif = true
    muatGaleri()
      .then((rows) => {
        if (aktif) setFoto(rows)
      })
      .catch(() => {
        // Galeri tetap tampil dengan foto kelas lama kalau tabel gagal dibaca.
        if (aktif) setFoto([])
      })
      .finally(() => {
        if (aktif) setMemuat(false)
      })
    return () => {
      aktif = false
    }
  }, [])

  useEffect(() => {
    gerakKurangi.current =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }, [])

  const jumlah = foto.length
  const bisaGeser = jumlah > 1

  const jedaOtomatis = useCallback(() => {
    jedaSampai.current = Date.now() + JEDA_SETELAH_INTERAKSI_MS
  }, [])

  const ke = useCallback(
    (i: number) => {
      if (!bisaGeser) return
      jedaOtomatis()
      setIndeks(((i % jumlah) + jumlah) % jumlah)
    },
    [bisaGeser, jumlah, jedaOtomatis],
  )
  const berikutnya = useCallback(() => ke(indeks + 1), [ke, indeks])
  const sebelumnya = useCallback(() => ke(indeks - 1), [ke, indeks])

  // Auto-play: jalan sendiri tiap 4,5 detik, berhenti sementara setelah
  // pengguna berinteraksi, dan mati bila pengguna minta kurangi gerak.
  useEffect(() => {
    if (!bisaGeser || gerakKurangi.current) return
    const timer = window.setInterval(() => {
      if (document.hidden) return
      if (Date.now() < jedaSampai.current) return
      setIndeks((i) => (i + 1) % jumlah)
    }, INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [bisaGeser, jumlah])

  // Jaga indeks tetap valid kalau daftar foto berubah (mis. dihapus).
  useEffect(() => {
    if (indeks >= jumlah) setIndeks(0)
  }, [jumlah, indeks])

  const saatPointerTurun = (e: PointerEvent<HTMLDivElement>) => {
    if (!bisaGeser) return
    awalGeserX.current = e.clientX
    jedaOtomatis()
  }
  const saatPointerNaik = (e: PointerEvent<HTMLDivElement>) => {
    if (!bisaGeser || awalGeserX.current === null) return
    const dx = e.clientX - awalGeserX.current
    awalGeserX.current = null
    if (Math.abs(dx) < AMBANG_GESER_PX) return
    if (dx < 0) setIndeks((i) => (i + 1) % jumlah)
    else setIndeks((i) => (i - 1 + jumlah) % jumlah)
  }
  const saatKeyboard = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!bisaGeser) return
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      berikutnya()
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      sebelumnya()
    }
  }

  const aktif = foto[indeks]

  return (
    <section id="galeri" aria-label="Galeri kenangan" className="scroll-mt-20 py-6 sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.4 }}
        >
          <SectionHeading
            eyebrow={teks('galeri_eyebrow', 'Dokumentasi')}
            title={teks('galeri_title', 'Galeri Kenangan')}
            description={teks('galeri_desc', 'Momen bareng SKB 25, diabadikan apa adanya.')}
          />

          {memuat ? (
            <div className="mt-6 space-y-3" role="status" aria-label="Memuat galeri">
              <div className="skeleton aspect-video w-full" />
              <div className="skeleton h-5 w-2/3" />
              <div className="skeleton h-4 w-1/2" />
            </div>
          ) : foto.length === 0 ? (
            <figure data-reveal className="glass card-hover mt-6 overflow-hidden">
              <img
                src={`${import.meta.env.BASE_URL}foto-kelas.jpg`}
                alt="Foto bersama SKB 25 di lapangan basket"
                loading="lazy"
                className="aspect-video w-full object-cover"
              />
              <figcaption className="px-5 py-4">
                <p className="font-display text-base font-bold text-[var(--text)]">{teks('galeri_caption_judul', 'SKB 25 di lapangan basket')}</p>
                <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                  {teks('galeri_caption_desc', 'Foto kegiatan pertama yang masuk ke galeri.')}
                </p>
              </figcaption>
            </figure>
          ) : (
            <div className="mt-6">
              <div
                className="glass relative overflow-hidden outline-none"
                role="region"
                aria-roledescription="carousel"
                aria-label="Galeri kenangan"
                tabIndex={bisaGeser ? 0 : -1}
                onKeyDown={saatKeyboard}
                onPointerDown={saatPointerTurun}
                onPointerUp={saatPointerNaik}
                onPointerCancel={() => {
                  awalGeserX.current = null
                }}
                style={{ touchAction: 'pan-y' }}
              >
                {/* Latar blur dari foto yang sama, supaya foto tegak maupun
                    miring tetap tampil penuh tanpa crop. */}
                <motion.div
                  key={`latar-${aktif.id}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.4 }}
                  className="absolute inset-0"
                  aria-hidden
                >
                  <img
                    src={aktif.url}
                    alt=""
                    draggable={false}
                    className="h-full w-full scale-110 object-cover blur-2xl brightness-[0.55] saturate-150"
                  />
                </motion.div>
                <motion.img
                  key={`foto-${aktif.id}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.4 }}
                  src={aktif.url}
                  alt={aktif.judul ?? 'Foto kegiatan'}
                  draggable={false}
                  className="relative mx-auto max-h-[68vh] w-full select-none object-contain"
                />
                {bisaGeser && (
                  <>
                    <button
                      type="button"
                      onClick={sebelumnya}
                      aria-label="Foto sebelumnya"
                      className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/60 bg-white/70 text-slate-800 shadow-md backdrop-blur transition hover:bg-white sm:left-3"
                    >
                      <ChevronLeft className="h-6 w-6" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={berikutnya}
                      aria-label="Foto berikutnya"
                      className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/60 bg-white/70 text-slate-800 shadow-md backdrop-blur transition hover:bg-white sm:right-3"
                    >
                      <ChevronRight className="h-6 w-6" aria-hidden />
                    </button>
                  </>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between gap-3 px-1">
                <p className="min-w-0 flex-1 truncate font-display text-base font-bold text-[var(--text)]">
                  {aktif.judul?.trim() ? aktif.judul : 'Foto kegiatan'}
                </p>
                {bisaGeser && (
                  <p className="shrink-0 text-sm font-semibold text-[var(--text-muted)]">
                    {indeks + 1} / {jumlah}
                  </p>
                )}
              </div>

              {bisaGeser && (
                <div className="mt-1 flex items-center justify-center gap-1" role="tablist" aria-label="Pilih foto">
                  {foto.map((item, i) => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={i === indeks}
                      aria-label={`Foto ke-${i + 1}${item.judul ? `: ${item.judul}` : ''}`}
                      onClick={() => ke(i)}
                      className="flex h-11 w-8 items-center justify-center"
                    >
                      <span
                        className={`block h-2 rounded-full transition-all ${
                          i === indeks ? 'w-6 bg-[var(--teal)]' : 'w-2 bg-slate-400/60'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </motion.div>
      </div>
    </section>
  )
}
