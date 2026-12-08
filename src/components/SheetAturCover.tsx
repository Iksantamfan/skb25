import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import BannerProfil from './BannerProfil'
import { Modal } from './ui'
import { inisial } from '../lib/anggota'

export type PosisiCover = { x: number; y: number }

function batasi(n: number): number {
  return Math.min(100, Math.max(0, Math.round(n)))
}

/**
 * Sheet pratinjau posisi cover (v10.58) — tampil sebelum upload
 * dikonfirmasi, memakai komponen banner yang SAMA dengan tampilan
 * profil (BannerProfil) + avatar yang menimpa banner, supaya yang
 * dilihat user persis seperti nanti di profil.
 *
 * Drag SATU sumbu saja (tanpa pinch-zoom, tanpa preset): sumbu yang
 * bisa digeser adalah sumbu yang berlebih — foto portrait digeser
 * vertikal, foto panorama digeser horizontal. Gambar mengikuti jari;
 * tidak pernah muncul area kosong (posisi dijepit 0-100).
 * touch-action: none di frame supaya drag tidak bentrok dengan
 * scroll halaman (terutama iOS Safari).
 */
export default function SheetAturCover({
  open,
  onClose,
  gambarUrl,
  posAwal,
  fotoUrl,
  nama,
  menyimpan,
  error,
  onSimpan,
}: {
  open: boolean
  onClose: () => void
  /** URL gambar yang dipratinjau: object URL blob baru, atau cover lama. */
  gambarUrl: string
  posAwal: PosisiCover
  /** Foto profil + nama, untuk pratinjau avatar yang menimpa banner. */
  fotoUrl: string | null
  nama: string
  menyimpan: boolean
  error: string | null
  onSimpan: (pos: PosisiCover) => void
}) {
  const [pos, setPos] = useState<PosisiCover>(posAwal)
  const [ukuranGambar, setUkuranGambar] = useState<{
    w: number
    h: number
  } | null>(null)
  const frameRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    posX: number
    posY: number
  } | null>(null)

  // Reset posisi setiap kali sheet dibuka (posAwal dibaca lewat ref
  // supaya identitas objek yang berubah tiap render tidak me-reset
  // posisi di tengah drag).
  const posAwalRef = useRef(posAwal)
  posAwalRef.current = posAwal
  useEffect(() => {
    if (open) setPos(posAwalRef.current)
  }, [open ])

  // Ukuran asli gambar (untuk menghitung sumbu mana yang berlebih).
  useEffect(() => {
    if (!open || !gambarUrl) return
    let hidup = true
    setUkuranGambar(null)
    const img = new Image()
    img.onload = () => {
      if (hidup) setUkuranGambar({ w: img.naturalWidth, h: img.naturalHeight })
    }
    img.onerror = () => {
      if (hidup) setUkuranGambar(null)
    }
    img.src = gambarUrl
    return () => {
      hidup = false
    }
  }, [open, gambarUrl])

  function mulaiDrag(e: ReactPointerEvent<HTMLDivElement>) {
    if (!ukuranGambar || !frameRef.current) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      posX: pos.x,
      posY: pos.y,
    }
  }

  function gerakDrag(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    const frame = frameRef.current
    if (!drag || drag.pointerId !== e.pointerId || !ukuranGambar || !frame)
      return
    const rect = frame.getBoundingClientRect()
    const skala = Math.max(
      rect.width / ukuranGambar.w,
      rect.height / ukuranGambar.h,
    )
    const lebihX = ukuranGambar.w * skala - rect.width
    const lebihY = ukuranGambar.h * skala - rect.height
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    // Gambar mengikuti jari: geser ke kanan = lihat bagian kiri gambar
    // (posisi berkurang), geser ke bawah = lihat bagian atas.
    const xBaru =
      lebihX > 1 ? batasi(drag.posX - (dx / lebihX) * 100) : 50
    const yBaru =
      lebihY > 1 ? batasi(drag.posY - (dy / lebihY) * 100) : 50
    setPos({ x: xBaru, y: yBaru })
  }

  function selesaiDrag(e: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null
  }

  return (
    <Modal open={open} onClose={onClose} title="Atur posisi cover">
      {/* Mini kartu profil: banner + avatar, sama seperti di /profil. */}
      <div className="overflow-hidden rounded-[20px] border border-white/70 bg-white/40 shadow-sm">
        <div
          ref={frameRef}
          role="application"
          aria-label="Pratinjau cover — geser untuk atur posisi"
          className="cursor-grab touch-none select-none active:cursor-grabbing"
          style={{ touchAction: 'none' }}
          onPointerDown={mulaiDrag}
          onPointerMove={gerakDrag}
          onPointerUp={selesaiDrag}
          onPointerCancel={selesaiDrag}
        >
          <BannerProfil coverUrl={gambarUrl} posX={pos.x} posY={pos.y} />
        </div>
        <div className="px-5 pb-3">
          <div className="relative z-10 flex items-end gap-3 -mt-12">
            {fotoUrl ? (
              <img
                src={fotoUrl}
                alt={`Foto ${nama}`}
                draggable={false}
                className="h-24 w-24 shrink-0 rounded-full border-4 border-white object-cover shadow-md"
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full border-4 border-white bg-[var(--teal-solid)] text-3xl font-extrabold text-white shadow-md"
              >
                {inisial(nama)}
              </span>
            )}
          </div>
          <p className="mt-2 text-lg font-extrabold leading-tight text-[var(--text)]">
            {nama}
          </p>
        </div>
      </div>

      <p className="mt-3 text-sm leading-relaxed text-[var(--text-muted)]">
        Geser gambar untuk atur posisi — yang kamu lihat di sini persis
        seperti nanti di profil. Foto landscape paling bagus untuk cover.
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm font-semibold text-red-600">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={menyimpan}
          className="inline-flex min-h-11 items-center rounded-full bg-white/70 px-4 py-2 text-sm font-bold text-[var(--text)] shadow-sm transition hover:bg-white disabled:opacity-50"
        >
          Batal
        </button>
        <button
          type="button"
          onClick={() => setPos({ x: 50, y: 50 })}
          disabled={menyimpan}
          className="inline-flex min-h-11 items-center rounded-full bg-white/70 px-4 py-2 text-sm font-bold text-[var(--text)] shadow-sm transition hover:bg-white disabled:opacity-50"
        >
          Tengahkan
        </button>
        <button
          type="button"
          onClick={() => onSimpan(pos)}
          disabled={menyimpan}
          className="inline-flex min-h-11 items-center rounded-full bg-[#10262b] px-5 py-2 text-sm font-bold text-white shadow-md transition hover:bg-black disabled:opacity-50"
        >
          {menyimpan ? 'Menyimpan…' : 'Simpan cover'}
        </button>
      </div>
    </Modal>
  )
}
