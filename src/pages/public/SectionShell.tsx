import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import PublicLayout from '../../components/PublicLayout'

/**
 * Kerangka halaman publik per seksi: layout publik + wadah konten +
 * tombol kembali (kecil, hanya mobile, di atas judul seksi). Default
 * kembali ke Beranda; halaman detail anggota (v10.57) mengarahkannya
 * ke /anggota supaya kembali ke daftar anggota.
 */
export default function SectionShell({
  children,
  kembali,
}: {
  children: ReactNode
  /** Tombol kembali kustom — kalau tidak diisi, kembali ke Beranda. */
  kembali?: { ke: string; label: string } | null
}) {
  const tombol =
    kembali === undefined ? { ke: '/', label: 'Beranda' } : kembali
  return (
    <PublicLayout>
      <div className="mx-auto max-w-2xl px-4 md:px-6 lg:max-w-7xl lg:px-8">
        {tombol ? (
          <Link
            to={tombol.ke}
            className="no-print mt-5 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/70 px-3 py-2 text-sm font-semibold text-[var(--teal)] shadow-sm lg:hidden"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {tombol.label}
          </Link>
        ) : null}
        {children}
      </div>
    </PublicLayout>
  )
}
