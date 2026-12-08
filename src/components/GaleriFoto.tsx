import { useState } from 'react'
import PratinjauFoto from './PratinjauFoto'

/**
 * Galeri foto tugas/materi di halaman publik (v10.42, multi-foto).
 * - 0 foto: tidak tampil apa-apa.
 * - 1 foto: tampil seperti sampul lama (lebar penuh, aspek natural).
 * - >1 foto: strip horizontal yang bisa digeser/scroll (snap), tiap
 *   foto aspek natural tanpa crop.
 * Ketuk foto mana pun membuka lightbox PratinjauFoto (fullscreen,
 * geser prev/next + swipe, tutup jelas). Alt memakai judul item.
 */
export default function GaleriFoto({
  foto,
  judul,
}: {
  foto: string[]
  judul: string
}) {
  const [pratinjau, setPratinjau] = useState<number | null>(null)

  if (foto.length === 0) return null

  return (
    <div>
      {foto.length === 1 ? (
        <button
          type="button"
          onClick={() => setPratinjau(0)}
          aria-label={`Lihat besar foto ${judul}`}
          className="mt-3 block w-full max-w-lg cursor-zoom-in"
        >
          {/* Tanpa crop: lebar penuh, tinggi mengikuti rasio asli. */}
          <img
            src={foto[0]}
            alt={`Gambar ${judul}`}
            loading="lazy"
            className="w-full rounded-xl"
          />
        </button>
      ) : (
        <div className="mt-3">
          <div className="flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1">
            {foto.map((url, i) => (
              <button
                key={url + i}
                type="button"
                onClick={() => setPratinjau(i)}
                aria-label={`Lihat besar foto ${i + 1} dari ${foto.length} — ${judul}`}
                className="h-36 w-auto max-w-[75%] shrink-0 snap-start cursor-zoom-in"
              >
                {/* Tanpa crop: tinggi tetap, lebar mengikuti rasio asli. */}
                <img
                  src={url}
                  alt={`Gambar ${judul} (${i + 1} dari ${foto.length})`}
                  loading="lazy"
                  className="h-36 w-auto max-w-full rounded-xl bg-white/60 object-contain"
                />
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-sm text-[var(--text-muted)]">
            {foto.length} foto — geser untuk melihat semuanya, ketuk foto
            untuk melihat besar.
          </p>
        </div>
      )}
      {pratinjau !== null && (
        <PratinjauFoto
          foto={foto}
          indeksAwal={pratinjau}
          judul={judul}
          onTutup={() => setPratinjau(null)}
        />
      )}
    </div>
  )
}
