// Notifikasi push (PWA): langganan perangkat ke tabel push_subscriptions.
//
// Kunci publik VAPID boleh ada di kode (memang publik); kunci privatnya
// hanya ada sebagai secret Edge Function send-push, tidak pernah di sini.
// iOS: push baru jalan kalau PWA sudah dipasang ke layar utama
// (standalone) dan iOS 16.4+ — kalau belum, statusnya 'perlu-install-ios'.
import { supabase } from './supabase'

export const VAPID_PUBLIC_KEY =
  'BFlJwi4y6nbqMI0Rx0rcqZ7vj-8ZN9RzVa804-7_1sHwrS-QbumqtzmhORKy1M_z8fwCWScA6LT3yOoF5rIvvQw'

export type StatusNotifikasi =
  | 'memuat'
  | 'tidak-didukung'
  | 'perlu-install-ios'
  | 'ditolak'
  | 'aktif'
  | 'nonaktif'

function base64KeUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const mentah = window.atob(b64)
  const out = new Uint8Array(mentah.length)
  for (let i = 0; i < mentah.length; i += 1) out[i] = mentah.charCodeAt(i)
  return out
}

// v10.33: hasil HARUS base64url (RFC 4648 §5) — kunci push (p256dh/auth)
// divalidasi server dengan charset base64url. window.btoa saja
// menghasilkan base64 standar yang bisa mengandung '+' dan '/', dan
// itu DITOLAK server sejak migrasi 037 (v10.31) — semua langganan baru
// gagal dengan 'kunci tidak valid'. Jadi ganti '+' -> '-', '/' -> '_'
// dan hapus padding '=' di akhir.
function arrayBufferKeBase64(buf: ArrayBuffer | null): string {
  if (!buf) return ''
  const bytes = new Uint8Array(buf)
  let biner = ''
  for (let i = 0; i < bytes.length; i += 1) biner += String.fromCharCode(bytes[i])
  return window
    .btoa(biner)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function iniIos(): boolean {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !(window as unknown as { MSStream?: unknown }).MSStream
  )
}

function iniStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  )
}

export function dukunganPush(): boolean {
  return (
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  )
}

export async function statusNotifikasi(): Promise<StatusNotifikasi> {
  if (!dukunganPush()) return 'tidak-didukung'
  if (iniIos() && !iniStandalone()) return 'perlu-install-ios'
  if (Notification.permission === 'denied') return 'ditolak'
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    return sub ? 'aktif' : 'nonaktif'
  } catch {
    return 'tidak-didukung'
  }
}

export type HasilAktifkan = 'ok' | 'ditolak' | 'subscribe-gagal' | 'simpan-gagal'

export async function aktifkanNotifikasi(): Promise<HasilAktifkan> {
  try {
    const izin = await Notification.requestPermission()
    if (izin !== 'granted') return 'ditolak'
    const reg = await navigator.serviceWorker.ready
    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      try {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64KeUint8Array(VAPID_PUBLIC_KEY),
        })
      } catch {
        return 'subscribe-gagal'
      }
    }
    const baris = {
      endpoint: sub.endpoint,
      p256dh: arrayBufferKeBase64(sub.getKey('p256dh')),
      auth: arrayBufferKeBase64(sub.getKey('auth')),
    }
    // Simpan lewat RPC upsert_push_subscription (v10.29, T5): tulis
    // langsung ke tabel push_subscriptions sudah dicabut untuk
    // anon/authenticated (policy UPDATE terbuka memungkinkan siapa pun
    // membajak endpoint orang lain). RPC SECURITY DEFINER hanya menyentuh
    // baris dengan endpoint itu — dan endpoint tidak bisa dienumerasi
    // karena SELECT tabel tertutup untuk non-admin.
    const { error } = await supabase.rpc('upsert_push_subscription', {
      p_endpoint: baris.endpoint,
      p_p256dh: baris.p256dh,
      p_auth: baris.auth,
    })
    if (error) return 'simpan-gagal'
    return 'ok'
  } catch {
    return 'simpan-gagal'
  }
}

export async function matikanNotifikasi(): Promise<boolean> {
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    if (!sub) return true
    const endpoint = sub.endpoint
    await sub.unsubscribe()
    // Hapus lewat RPC (v10.29, T5): DELETE langsung ke tabel sudah
    // dicabut untuk non-admin, jadi pemanggilan ini dulu gagal diam-diam
    // dan barisnya baru hilang saat send-push membersihkan endpoint 410.
    await supabase.rpc('hapus_push_subscription', { p_endpoint: endpoint })
    return true
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------
// Notifikasi paksa (v10.20): setiap kali admin mengubah konten (jadwal,
// piket, materi, tugas, tautan, polling), kirim push ke semua perangkat
// subscriber — otomatis, tanpa perlu admin menekan tombol kirim lagi.
// Memakai Edge Function send-push yang sama dengan pengumuman
// (verify_jwt true, urgency high di sisi fungsi).
// Mengembalikan 'ok' bila pemanggilan berhasil (atau tidak ada subscriber),
// 'gagal' bila pemanggilan gagal / tidak satu pun terkirim.
// PENTING: panggil fungsi ini SETELAH penyimpanan berhasil — kegagalan
// kirim tidak boleh menggagalkan simpan; tampilkan peringatan saja.
// ---------------------------------------------------------------------------
export type HasilKirimNotif = 'ok' | 'gagal'

export async function kirimNotifPaksa(pesan: {
  title: string
  body: string
  url: string
}): Promise<HasilKirimNotif> {
  try {
    const { data, error } = await supabase.functions.invoke('send-push', {
      body: pesan,
    })
    if (error) return 'gagal'
    const hasil = data as { terkirim?: number; gagal?: number } | null
    if (
      hasil &&
      typeof hasil.gagal === 'number' &&
      hasil.gagal > 0 &&
      (hasil.terkirim ?? 0) === 0
    ) {
      return 'gagal'
    }
    return 'ok'
  } catch {
    return 'gagal'
  }
}

// ---------------------------------------------------------------------------
// Tes notifikasi (v10.28): tombol "Tes notifikasi" di dashboard memanggil
// send-push dengan pesan tes dan mengembalikan hasilnya (terkirim/gagal/
// dihapus), supaya admin bisa mengetes sendiri apakah push sampai ke
// perangkat. Mengembalikan null bila pemanggilan gagal.
// ---------------------------------------------------------------------------
export type HasilNotifTes = {
  terkirim: number
  gagal: number
  dihapus: number
} | null

export async function kirimNotifTes(): Promise<HasilNotifTes> {
  try {
    const { data, error } = await supabase.functions.invoke('send-push', {
      body: {
        title: 'Tes notifikasi SKB 25',
        body: 'Tes notifikasi SKB 25 — abaikan. Kalau muncul pop-up, notifikasi jalan.',
        url: '/pengumuman',
      },
    })
    if (error) return null
    const hasil = data as
      | { terkirim?: number; gagal?: number; dihapus?: number }
      | null
    if (!hasil || typeof hasil.terkirim !== 'number') return null
    return {
      terkirim: hasil.terkirim,
      gagal: hasil.gagal ?? 0,
      dihapus: hasil.dihapus ?? 0,
    }
  } catch {
    return null
  }
}
