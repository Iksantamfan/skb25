import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'

/**
 * Pratinjau foto fullscreen / lightbox (v10.42, multi-foto).
 * Dipakai galeri publik tugas/materi (GaleriFoto) DAN pratinjau
 * picker dashboard (GambarGaleriPicker).
 *
 * - Foto tampil UTUH tanpa crop (object-contain, latar gelap).
 * - Geser ke foto sebelum/sesudah: tombol prev/next (putar dari ujung
 *   ke ujung), swipe kiri/kanan (sentuh), panah keyboard.
 * - Tutup: tombol X yang jelas, klik latar, atau tombol Escape.
 * - Portal ke document.body (lepas dari stacking context induk,
 *   seperti Modal) + kunci scroll body selama terbuka.
 */
export default function PratinjauFoto({
  foto,
  indeksAwal,
  judul,
  onTutup,
}: {
  foto: string[]
  indeksAwal: number
  judul?: string
  onTutup: () => void
}) {
  const [indeks, setIndeks] = useState(() =>
    foto.length === 0 ? 0 : Math.min(Math.max(0, indeksAwal), foto.length - 1),
  )
  const sentuhX = useRef<number | null>(null)

  const keBerikutnya = useCallback(() => {
    setIndeks((lama) => (foto.length === 0 ? 0 : (lama + 1) % foto.length))
  }, [foto.length])
  const keSebelumnya = useCallback(() => {
    setIndeks((lama) =>
      foto.length === 0 ? 0 : (lama - 1 + foto.length) % foto.length,
    )
  }, [foto.length])

  // Keyboard: Escape tutup, panah kiri/kanan geser.
  useEffect(() => {
    const tangani = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onTutup()
      else if (e.key === 'ArrowRight') keBerikutnya()
      else if (e.key === 'ArrowLeft') keSebelumnya()
    }
    window.addEventListener('keydown', tangani)
    return () => window.removeEventListener('keydown', tangani)
  }, [onTutup, keBerikutnya, keSebelumnya])

  // Kunci scroll body selama lightbox terbuka.
  useEffect(() => {
    const lama = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = lama
    }
  }, [])

  if (foto.length === 0) return null
  const aktif = foto[indeks]
  const alt = `Foto ${indeks + 1} dari ${foto.length}${judul ? ` — ${judul}` : ''}`

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pratinjau foto"
      className="fixed inset-0 z-[100] flex flex-col bg-black/90 backdrop-blur-sm"
      onClick={onTutup}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <p className="rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold text-white">
          {indeks + 1} / {foto.length}
        </p>
        <button
          type="button"
          onClick={onTutup}
          aria-label="Tutup pratinjau"
          autoFocus
          className="flex min-h-11 min-w-11 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/25"
        >
          <X className="h-6 w-6" aria-hidden />
        </button>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-2 sm:px-16"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          sentuhX.current = e.touches[0]?.clientX ?? null
        }}
        onTouchEnd={(e) => {
          const awal = sentuhX.current
          sentuhX.current = null
          if (awal === null) return
          const akhir = e.changedTouches[0]?.clientX
          if (akhir === undefined) return
          const selisih = akhir - awal
          if (selisih < -50) keBerikutnya()
          else if (selisih > 50) keSebelumnya()
        }}
      >
        {/* Tanpa crop: foto utuh, tinggi mengikuti rasio asli. */}
        <img
          key={aktif}
          src={aktif}
          alt={alt}
          className="max-h-[75dvh] w-full rounded-xl object-contain"
        />
        {foto.length > 1 && (
          <>
            <button
              type="button"
              onClick={keSebelumnya}
              aria-label="Foto sebelumnya"
              className="absolute left-2 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/30 sm:left-4"
            >
              <ChevronLeft className="h-6 w-6" aria-hidden />
            </button>
            <button
              type="button"
              onClick={keBerikutnya}
              aria-label="Foto berikutnya"
              className="absolute right-2 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/30 sm:right-4"
            >
              <ChevronRight className="h-6 w-6" aria-hidden />
            </button>
          </>
        )}
      </div>

      {judul && (
        <p className="px-4 pb-4 text-center text-sm font-medium text-white/80">
          {judul}
        </p>
      )}
    </div>,
    document.body,
  )
}
