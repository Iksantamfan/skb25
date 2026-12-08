import type { ReactNode } from 'react'

/**
 * Banner atas kartu profil (v10.58) — dipakai /profil, halaman detail
 * anggota, DAN pratinjau atur cover, supaya yang dilihat saat pratinjau
 * persis seperti yang tampil nanti (komponen yang sama).
 *
 * Tanpa cover: gradasi teal + pola titik + teks "SKB 25 — We Grow Up
 * Together" (tampilan lama, tidak berubah). Dengan cover: gambar tampil
 * penuh (object-cover, posisi dari posX/posY), teks disembunyikan dan
 * ada scrim gelap di bawah supaya tepi avatar tetap kontras.
 * Gambar asli tidak pernah di-crop — yang diatur hanya posisinya.
 */
export default function BannerProfil({
  coverUrl,
  posX = 50,
  posY = 50,
  children,
}: {
  coverUrl?: string | null
  posX?: number
  posY?: number
  /** Konten di atas banner, mis. tombol kamera (hanya /profil). */
  children?: ReactNode
}) {
  return (
    <div
      className="relative h-[170px] overflow-hidden bg-gradient-to-r from-[#0E7C6B] to-[#14A085]"
      style={
        coverUrl
          ? undefined
          : {
              backgroundImage:
                'radial-gradient(rgba(255,255,255,0.28) 1px, transparent 1px)',
              backgroundSize: '18px 18px',
            }
      }
    >
      {coverUrl ? (
        <>
          <img
            src={coverUrl}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="absolute inset-0 h-full w-full object-cover"
            style={{ objectPosition: `${posX}% ${posY}%` }}
          />
          <div
            className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 to-transparent"
            aria-hidden="true"
          />
        </>
      ) : (
        <p className="font-tangan absolute right-4 top-4 -rotate-2 text-xl text-white">
          SKB 25 — We Grow Up Together
        </p>
      )}
      {children}
    </div>
  )
}
