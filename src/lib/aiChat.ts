// SKB 25 AI — pemanggil RPC + Edge Function (v10.40, Fase 2: AI Core).
//
// Mode chat (keputusan Iksan 2026-11-23 ~01:47 WIB):
// - 'tamu': belum login — BOLEH chat info publik, TANPA riwayat
//   tersimpan (Edge Function skb25-ai-tamu, verify_jwt=false).
// - 'siap': login + (terikat anggota / guru / admin) — chat penuh
//   dengan riwayat tersimpan 90 hari (Edge Function skb25-ai).
// - 'butuh-nama': sudah login tapi belum klaim nama — arahkan ke
//   /pilih-nama dulu (pola yang sama seperti centang tugas v10.35).
// Data pribadi/riwayat/aksi tetap wajib login + nama terverifikasi.
import { supabase } from './supabase'
import type { MemberLogin, PercakapanAI, PesanAI, HasilKirimAI, StatistikAiHarian } from './types'

export type ModeChat = 'tamu' | 'siap' | 'butuh-nama'

export function modeChat(
  userId: string | null,
  memberLogin: MemberLogin | null,
  isAdmin: boolean,
  isGuru: boolean,
): ModeChat {
  if (!userId) return 'tamu'
  if (memberLogin || isAdmin || isGuru) return 'siap'
  return 'butuh-nama'
}

export function labelProvider(provider: string | null): string {
  if (!provider) return ''
  const p = provider.toLowerCase()
  if (p === 'groq') return 'Groq'
  if (p === 'tipsngoding') return 'TipsNgoding'
  if (p === 'crowllm') return 'CrowLLM'
  return provider
}

export const SARAN_PROMPT: string[] = [
  'Apa tugas yang belum selesai?',
  'Jadwal besok apa?',
  'Berapa saldo kas kelas?',
  'Jelaskan fotosintesis dengan sederhana',
]

const BATAS_PESAN = 2000

// Batas file ASLI sebelum dikompres (v10.54, vision): file di atas
// ini ditolak di frontend dengan pesan ramah, sebelum dikompres.
export const BATAS_FOTO_ASLI = 5 * 1024 * 1024

// Pesan error Edge Function -> kalimat Bahasa Indonesia yang ramah.
export function pesanErrorAi(kode: string): string {
  switch (kode) {
    case 'butuh_nama':
      return 'Pilih namamu dulu di halaman Pilih Nama supaya aku bisa menyimpan riwayat chatmu.'
    case 'butuh_login':
      return 'Sesi loginmu habis — masuk lagi, ya.'
    case 'rate_limited':
      return 'Batas pesan hari ini sudah habis. Coba lagi besok, ya.'
    case 'ai_nonaktif':
      return 'SKB 25 AI sedang dimatikan admin. Coba lagi nanti.'
    case 'semua_provider_gagal':
      return 'Semua provider AI sedang bermasalah. Coba lagi sebentar lagi.'
    case 'ai_timeout':
      return 'AI-nya lama merespons (mungkin provider sedang lambat). Coba lagi sebentar lagi, ya.'
    case 'percakapan_tidak_ditemukan':
      return 'Percakapan itu tidak ditemukan — mungkin sudah dihapus.'
    case 'pesan_kosong':
      return 'Tulis dulu pesannya.'
    case 'pesan_terlalu_panjang':
      return `Pesanmu terlalu panjang (maksimal ${BATAS_PESAN} karakter).`
    case 'foto_terlalu_besar':
      return 'Fotonya terlalu besar. Coba foto lain atau kecilkan dulu.'
    case 'foto_tidak_valid':
    case 'foto_bukan_gambar':
      return 'Foto tidak bisa dibaca. Kirim foto JPG, PNG, atau WebP.'
    case 'foto_gagal_dibaca':
      return 'Foto tidak bisa dibaca di perangkat ini. Coba foto lain.'
    default:
      return 'Terjadi kesalahan. Coba lagi sebentar lagi.'
  }
}

function kunciIdempotency(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

// Baca kode error dari FunctionsError supabase-js (context = Response).
async function bacaKodeError(error: unknown): Promise<string> {
  const ctx = (error as { context?: unknown } | null)?.context
  if (ctx && typeof ctx === 'object' && 'json' in ctx && typeof (ctx as { json: unknown }).json === 'function') {
    try {
      const b = (await (ctx as { json: () => Promise<unknown> }).json()) as { error?: unknown }
      if (typeof b?.error === 'string') return b.error
    } catch {
      // Abaikan — jatuh ke pesan umum.
    }
  }
  const msg = (error as { message?: unknown } | null)?.message
  return typeof msg === 'string' && msg.length > 0 ? msg : 'server_error'
}

export async function daftarPercakapan(): Promise<PercakapanAI[]> {
  const { data, error } = await supabase.rpc('ai_daftar_percakapan')
  if (error) throw new Error('gagal_memuat_percakapan')
  return (data ?? []) as PercakapanAI[]
}

export async function ambilPesan(percakapanId: string): Promise<PesanAI[]> {
  const { data, error } = await supabase.rpc('ai_ambil_pesan', {
    p_percakapan_id: percakapanId,
  })
  if (error) throw new Error('gagal_memuat_pesan')
  return (data ?? []) as PesanAI[]
}

export async function hapusPercakapan(percakapanId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('ai_hapus_percakapan', {
    p_percakapan_id: percakapanId,
  })
  if (error) return false
  return data === true
}

export async function sisaKuota(): Promise<{ terpakai: number; batas: number } | null> {
  const { data, error } = await supabase.rpc('ai_sisa_kuota')
  if (error || !Array.isArray(data) || data.length === 0) return null
  const row = data[0] as { terpakai?: number; batas?: number }
  return { terpakai: row.terpakai ?? 0, batas: row.batas ?? 30 }
}

// Kirim pesan. Mode 'tamu' -> skb25-ai-tamu (tanpa percakapan_id,
// tanpa riwayat). Mode 'siap' -> skb25-ai (dengan percakapan_id,
// riwayat tersimpan). `foto` = data URL base64 (sudah dikompres di
// frontend, maks 1 foto/pesan) — Edge Function meneruskannya sebagai
// image_url ke model vision. Mengembalikan hasil + kode error yang ramah.
export async function kirimPesan(
  mode: 'tamu' | 'siap',
  percakapanId: string | null,
  pesan: string,
  foto?: string,
): Promise<{ hasil: HasilKirimAI | null; kodeError: string | null }> {
  const teks = pesan.trim()
  if (teks.length === 0) return { hasil: null, kodeError: 'pesan_kosong' }
  if (teks.length > BATAS_PESAN) return { hasil: null, kodeError: 'pesan_terlalu_panjang' }
  const fungsi = mode === 'tamu' ? 'skb25-ai-tamu' : 'skb25-ai'
  const body: Record<string, unknown> =
    mode === 'tamu'
      ? { pesan: teks, ...(foto ? { foto } : {}) }
      : { pesan: teks, percakapan_id: percakapanId, idempotency_key: kunciIdempotency(), ...(foto ? { foto } : {}) }
  const { data, error } = await supabase.functions.invoke(fungsi, { body })
  if (error) return { hasil: null, kodeError: await bacaKodeError(error) }
  const d = data as {
    jawaban?: unknown
    provider?: unknown
    model?: unknown
    percakapan_id?: unknown
    pesan_id?: unknown
    terpakai?: unknown
    batas?: unknown
    mode?: unknown
    duplikat?: unknown
    error?: unknown
  }
  if (typeof d?.error === 'string') return { hasil: null, kodeError: d.error }
  if (typeof d?.jawaban !== 'string') return { hasil: null, kodeError: 'server_error' }
  return {
    hasil: {
      jawaban: d.jawaban,
      provider: typeof d.provider === 'string' ? d.provider : null,
      model: typeof d.model === 'string' ? d.model : null,
      percakapan_id: typeof d.percakapan_id === 'string' ? d.percakapan_id : null,
      pesan_id: typeof d.pesan_id === 'string' ? d.pesan_id : null,
      terpakai: typeof d.terpakai === 'number' ? d.terpakai : null,
      batas: typeof d.batas === 'number' ? d.batas : null,
      mode: d.mode === 'tamu' ? 'tamu' : 'penuh',
      duplikat: d.duplikat === true,
    },
    kodeError: null,
  }
}

// Statistik pemakaian (admin saja — JUMLAH + TOKEN, tanpa isi pesan).
export async function statistikAi(): Promise<StatistikAiHarian[]> {
  const { data, error } = await supabase.rpc('ai_statistik_admin')
  if (error) return []
  return (data ?? []) as StatistikAiHarian[]
}
