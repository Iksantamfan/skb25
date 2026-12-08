import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { MemberLogin } from './types'

/**
 * Kaitan akun login (Google) ke anggota kelas (profiles) — fondasi Login
 * Google v10.23. Satu akun hanya terikat ke satu anggota, dan sebaliknya
 * (unique di member_logins, migrasi 028).
 */

/**
 * Penanda "baru saja login dengan Google" (sessionStorage, sekali pakai).
 * LEGASI v10.24: dulu dipasang sebelum signInWithOAuth dan dibaca oleh
 * PublicLayout untuk mengarahkan sekali saja ke /pilih-nama. Sejak v10.25
 * TIDAK LAGI dipakai sebagai syarat pengalihan — penanda ini hilang saat
 * login Google memantul lewat Safari/PWA di iPhone (konteks tab berbeda),
 * sehingga /pilih-nama tidak pernah muncul di HP. Pengalihan sekarang
 * memakai status ikatan (memberLogin) langsung, bukan penanda ini.
 * Fungsi + kunci dipertahankan supaya pemanggil lama (Login.tsx) tidak
 * perlu diubah; tidak ada logika yang membacanya lagi.
 */
export const BARU_LOGIN_KEY = 'skb25-baru-login'

export function tandaiBaruLogin() {
  try {
    sessionStorage.setItem(BARU_LOGIN_KEY, '1')
  } catch {
    // Abaikan kalau penyimpanan tidak tersedia.
  }
}

/**
 * Penanda "lewati pilih nama di sesi ini" (sessionStorage, v10.25).
 * Dipasang saat user menekan "Nanti dulu" di /pilih-nama; PublicLayout
 * tidak mengarahkan lagi selama sesi browser ini. Nilainya adalah id user
 * yang menekan — jadi hanya berlaku untuk user itu: user LAIN yang login
 * di tab/sesi yang sama tetap diarahkan ke /pilih-nama. Sesi baru (tab
 * baru / buka ulang PWA) tetap diarahkan sampai user terikat.
 */
export const LEWATI_PILIH_NAMA_KEY = 'skb25-lewati-pilih-nama'

export function tandaiLewatiPilihNama(userId: string) {
  try {
    sessionStorage.setItem(LEWATI_PILIH_NAMA_KEY, userId)
  } catch {
    // Abaikan kalau penyimpanan tidak tersedia.
  }
}

/** Baris member_logins milik user ini, atau null kalau belum terikat. */
export async function ambilMemberLogin(
  userId: string,
): Promise<MemberLogin | null> {
  const { data, error } = await supabase
    .from('member_logins')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle()
  if (error || !data) return null
  return data as MemberLogin
}

/** Klaim nama lewat RPC klaim_nama: pengecekan allowlist email_google
    (tabel member_email_allowlist, migrasi 034) dilakukan di server.
    Gagal (email tidak terdaftar / nama baru diambil) dikembalikan
    sebagai error. */
export async function klaimNama(memberId: string) {
  return supabase.rpc('klaim_nama', { p_member_id: memberId })
}

/** Lepas ikatan akun dari anggota (admin, dari /dashboard/anggota). */
export async function lepasIkatan(memberId: string) {
  return supabase.from('member_logins').delete().eq('member_id', memberId)
}

/** Nama tampil dari akun Google: full_name, lalu name, lalu email. */
export function namaTampilGoogle(user: User): string {
  const m = (user.user_metadata ?? {}) as Record<string, unknown>
  const nama =
    (typeof m.full_name === 'string' && m.full_name) ||
    (typeof m.name === 'string' && m.name) ||
    ''
  return nama || user.email || 'Siswa'
}

/** Foto profil dari akun Google (avatar_url / picture), atau null. */
export function fotoGoogle(user: User): string | null {
  const m = (user.user_metadata ?? {}) as Record<string, unknown>
  const foto =
    (typeof m.avatar_url === 'string' && m.avatar_url) ||
    (typeof m.picture === 'string' && m.picture) ||
    ''
  return foto || null
}
