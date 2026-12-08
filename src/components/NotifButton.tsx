// Tombol notifikasi: aktifkan/matikan push notification untuk info baru
// (pengumuman). Varian 'menu' = tombol lebar berteks di Menu sheet;
// varian 'icon' = tombol lonceng ringkas di header, di sebelah pencarian.
import { useEffect, useState } from 'react'
import { Bell, BellOff, BellRing, Loader2 } from 'lucide-react'
import {
  aktifkanNotifikasi,
  matikanNotifikasi,
  statusNotifikasi,
} from '../lib/push'
import type { StatusNotifikasi } from '../lib/push'

const TEKS: Record<StatusNotifikasi, string> = {
  memuat: 'Memeriksa notifikasi…',
  'tidak-didukung': 'Browser ini tidak mendukung notifikasi',
  'perlu-install-ios':
    'Pasang dulu ke layar utama (Bagikan → Tambah ke Layar Utama), baru aktifkan notifikasi',
  ditolak: 'Notifikasi diblokir di browser — izinkan dari pengaturan browser',
  aktif: 'Notifikasi aktif — ketuk untuk mematikan',
  nonaktif: 'Aktifkan notifikasi info baru',
}

export default function NotifButton({
  variant = 'menu',
}: {
  variant?: 'menu' | 'icon'
}) {
  const [status, setStatus] = useState<StatusNotifikasi>('memuat')
  const [sibuk, setSibuk] = useState(false)
  const [pesan, setPesan] = useState('')

  useEffect(() => {
    let hidup = true
    void statusNotifikasi().then((s) => {
      if (hidup) setStatus(s)
    })
    return () => {
      hidup = false
    }
  }, [])

  const bisaDiklik = !sibuk && (status === 'aktif' || status === 'nonaktif')

  async function klik() {
    if (!bisaDiklik) return
    setSibuk(true)
    setPesan('')
    if (status === 'aktif') {
      const ok = await matikanNotifikasi()
      setStatus(ok ? 'nonaktif' : 'aktif')
      if (!ok) setPesan('Gagal mematikan notifikasi. Coba lagi.')
    } else {
      const hasil = await aktifkanNotifikasi()
      if (hasil === 'ok') {
        setStatus('aktif')
        setPesan('Notifikasi aktif. Kamu akan diberi tahu kalau ada info baru.')
      } else if (hasil === 'ditolak') {
        setStatus('ditolak')
      } else if (hasil === 'subscribe-gagal') {
        setPesan('Browser gagal mendaftarkan notifikasi. Coba tutup lalu buka lagi websitenya.')
      } else {
        setPesan('Gagal menyimpan langganan notifikasi. Coba lagi.')
      }
    }
    setSibuk(false)
  }

  const Icon = sibuk
    ? Loader2
    : status === 'aktif'
      ? BellRing
      : status === 'nonaktif'
        ? Bell
        : BellOff

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={() => void klik()}
        disabled={!bisaDiklik}
        aria-label={TEKS[status]}
        title={TEKS[status]}
        className={`glass relative flex h-11 w-11 items-center justify-center !rounded-full text-[var(--teal)] ${
          bisaDiklik ? '' : 'opacity-80'
        }`}
      >
        <Icon
          className={`h-5 w-5 ${sibuk ? 'animate-spin' : ''}`}
          aria-hidden="true"
        />
        {status === 'aktif' && (
          <span
            className="absolute right-2 top-2 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white"
            aria-hidden="true"
          />
        )}
      </button>
    )
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => void klik()}
        disabled={!bisaDiklik}
        className={`flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold ${
          status === 'aktif'
            ? 'bg-[var(--teal-solid)] text-white'
            : 'bg-white/60 text-[var(--text)] shadow-sm'
        } ${bisaDiklik ? '' : 'opacity-80'}`}
      >
        <Icon
          className={`h-4 w-4 ${sibuk ? 'animate-spin' : ''} ${
            status === 'aktif' ? 'text-white' : 'text-[var(--teal)]'
          }`}
          aria-hidden="true"
        />
        {TEKS[status]}
      </button>
      {pesan && (
        <p className="mt-1.5 text-center text-xs font-semibold text-[var(--teal)]">
          {pesan}
        </p>
      )}
    </div>
  )
}
