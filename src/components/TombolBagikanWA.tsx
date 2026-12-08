import { Share2 } from 'lucide-react'
import { urlBagikanWA } from '../lib/bagikanWA'

type VarianTombolWA = 'tombol' | 'ikon'

// Tombol "Bagikan ke WhatsApp" (v10.38): sebuah <a> ke wa.me yang dibuka
// di tab/aplikasi baru — user yang memilih sendiri grup WA kelasnya.
// Kelas-kelasnya mengikuti komponen Button di ui.tsx (secondary sm untuk
// varian tombol, ghost md untuk varian ikon) supaya tampil konsisten.

export function TombolBagikanWA({
  pesan,
  ariaLabel,
  varian = 'tombol',
  className = '',
}: {
  pesan: string
  ariaLabel: string
  varian?: VarianTombolWA
  className?: string
}) {
  const href = urlBagikanWA(pesan)
  if (varian === 'ikon') {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={ariaLabel}
        title="Bagikan ke WhatsApp"
        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-transparent px-4 py-2 text-sm font-semibold text-[var(--text)] transition-all duration-150 hover:bg-white/60 active:scale-[0.98] ${className}`}
      >
        <Share2 className="h-4 w-4" aria-hidden="true" />
      </a>
    )
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={ariaLabel}
      className={`inline-flex min-h-9 items-center gap-2 rounded-full border border-white/70 bg-white/60 px-3 py-1.5 text-xs font-semibold text-[var(--text)] shadow-sm backdrop-blur transition hover:bg-white/85 hover:text-[#128C7E] ${className}`}
    >
      <Share2 className="h-4 w-4" aria-hidden="true" />
      Bagikan ke WhatsApp
    </a>
  )
}
