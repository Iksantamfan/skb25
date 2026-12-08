// Banner permintaan notifikasi: muncul tiap kunjungan selama perangkat
// belum subscribe push. Prompt native TIDAK dipanggil otomatis (browser
// memblokir requestPermission tanpa gestur pengguna) — banner di dalam
// situs inilah yang memicu requestPermission lewat ketukan tombol
// "Aktifkan Notifikasi". Tombol tutup hanya menyembunyikan untuk sesi
// ini saja (sessionStorage); kunjungan berikutnya banner muncul lagi
// selama belum subscribe. Bila permission sudah 'denied', browser tidak
// akan menampilkan prompt native lagi, jadi banner menampilkan cara
// menyalakan manual.
//
// Banner dirender in-flow (bukan overlay fixed) tepat di bawah header,
// supaya tidak menutupi header maupun konten, dengan latar hampir solid
// agar teks tetap terbaca di atas foto/hero.
import { useEffect, useState } from 'react'
import { Bell, BellOff, Loader2, Smartphone, X } from 'lucide-react'
import { aktifkanNotifikasi, statusNotifikasi } from '../lib/push'
import type { StatusNotifikasi } from '../lib/push'

const TUTUP_SESI_KEY = 'skb25-notif-banner-tutup'

type Mode = 'tanya' | 'ditolak' | 'install-ios' | 'sembunyi'

export default function NotifPromptBanner() {
  const [mode, setMode] = useState<Mode>('sembunyi')
  const [sibuk, setSibuk] = useState(false)
  const [pesan, setPesan] = useState('')

  useEffect(() => {
    let hidup = true
    try {
      if (sessionStorage.getItem(TUTUP_SESI_KEY) === '1') return
    } catch {
      // Penyimpanan tidak tersedia — tampilkan seperti biasa.
    }
    void statusNotifikasi().then((s: StatusNotifikasi) => {
      if (!hidup) return
      if (s === 'nonaktif') setMode('tanya')
      else if (s === 'ditolak') setMode('ditolak')
      else if (s === 'perlu-install-ios') setMode('install-ios')
    })
    return () => {
      hidup = false
    }
  }, [])

  const tutupSesiIni = () => {
    try {
      sessionStorage.setItem(TUTUP_SESI_KEY, '1')
    } catch {
      // Abaikan kalau penyimpanan tidak tersedia.
    }
    setMode('sembunyi')
  }

  const aktifkan = async () => {
    setSibuk(true)
    setPesan('')
    const hasil = await aktifkanNotifikasi()
    if (hasil === 'ok') {
      setMode('sembunyi')
    } else if (hasil === 'ditolak') {
      setMode('ditolak')
    } else if (hasil === 'subscribe-gagal') {
      setPesan(
        'Browser gagal mendaftarkan notifikasi. Coba tutup lalu buka lagi websitenya.',
      )
    } else {
      setPesan('Gagal menyimpan langganan notifikasi. Coba lagi.')
    }
    setSibuk(false)
  }

  if (mode === 'sembunyi') return null

  return (
    <div
      role="dialog"
      aria-label="Permintaan notifikasi"
      className="no-print mx-auto w-full max-w-2xl px-4 pt-4 md:px-6 lg:max-w-7xl"
    >
      <div className="flex items-start gap-3 rounded-[28px] border border-white/70 bg-white/90 px-4 py-3 shadow-lg backdrop-blur-xl">
        {mode === 'tanya' && (
          <>
            <Bell
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--teal)]"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold text-[var(--text)]">
                Aktifkan notifikasi?
              </p>
              <p className="mt-0.5 text-[13px] leading-snug text-[var(--text-muted)]">
                Biar HP kamu dapat kabar kalau ada pengumuman baru dari kelas.
              </p>
              {pesan && (
                <p className="mt-1 text-[13px] font-semibold text-[var(--teal)]">
                  {pesan}
                </p>
              )}
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void aktifkan()}
                  disabled={sibuk}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-[var(--teal-solid)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {sibuk ? (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Bell className="h-4 w-4" aria-hidden="true" />
                  )}
                  Aktifkan Notifikasi
                </button>
                <button
                  type="button"
                  onClick={tutupSesiIni}
                  className="inline-flex min-h-11 items-center justify-center rounded-full bg-white/60 px-4 py-2 text-sm font-semibold text-[var(--text)] shadow-sm"
                >
                  Nanti
                </button>
              </div>
            </div>
          </>
        )}
        {mode === 'ditolak' && (
          <>
            <BellOff
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--teal)]"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold text-[var(--text)]">
                Notifikasi diblokir browser
              </p>
              <p className="mt-0.5 text-[13px] leading-snug text-[var(--text-muted)]">
                Notifikasi pernah diblokir, jadi browser tidak menampilkan
                permintaan lagi. Nyalakan manual: Chrome → ikon gembok di
                address bar → Setelan situs → Notifikasi → Izinkan. Di iPhone:
                buka dari aplikasi yang ter-install, lalu Pengaturan → SKB 25
                → Notifikasi.
              </p>
              <div className="mt-2.5">
                <button
                  type="button"
                  onClick={tutupSesiIni}
                  className="inline-flex min-h-11 items-center justify-center rounded-full bg-white/60 px-4 py-2 text-sm font-semibold text-[var(--text)] shadow-sm"
                >
                  Mengerti
                </button>
              </div>
            </div>
          </>
        )}
        {mode === 'install-ios' && (
          <>
            <Smartphone
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--teal)]"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold text-[var(--text)]">
                Pasang dulu ke layar utama
              </p>
              <p className="mt-0.5 text-[13px] leading-snug text-[var(--text-muted)]">
                Di iPhone, notifikasi baru jalan kalau website sudah dipasang
                ke layar utama: Bagikan → Tambah ke Layar Utama. Setelah itu
                buka dari ikonnya dan aktifkan notifikasi dari tombol lonceng
                di atas.
              </p>
              <div className="mt-2.5">
                <button
                  type="button"
                  onClick={tutupSesiIni}
                  className="inline-flex min-h-11 items-center justify-center rounded-full bg-white/60 px-4 py-2 text-sm font-semibold text-[var(--text)] shadow-sm"
                >
                  Mengerti
                </button>
              </div>
            </div>
          </>
        )}
        <button
          type="button"
          onClick={tutupSesiIni}
          aria-label="Tutup permintaan notifikasi"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-white/60"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
