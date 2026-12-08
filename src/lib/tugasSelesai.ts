import { supabase } from './supabase'
import type { MemberLogin } from './types'

/**
 * Centang tugas per anak (DB, v10.35, migrasi 043).
 *
 * - Siswa yang login + terikat ke anggota: centang tercatat atas nama
 *   sendiri lewat RPC tandai/batalkan_tugas_selesai (server yang
 *   menurunkan member_id dari member_logins — klien tidak bisa mengaku
 *   sebagai anggota lain). Status "sudah selesai" dibaca lewat REST
 *   (RLS hanya mengembalikan baris sendiri).
 * - Tamu (tanpa login): tetap memakai tugas_selesai_perangkat seperti
 *   dulu (centang hanya tersimpan di HP ini).
 * - Hitungan "x/23 sudah mengerjakan" publik lewat RPC
 *   ringkasan_selesai_tugas (hanya angka agregat, tanpa nama).
 * - Daftar nama per tugas hanya untuk pengelola, lewat RPC
 *   daftar_selesai_tugas (peran diperiksa di server).
 */

/** Ringkasan hitungan publik per tugas (RPC ringkasan_selesai_tugas). */
export interface RingkasanSelesai {
  tugas_id: string
  jumlah: number
  total_anggota: number
}

/** Satu baris daftar pengelola (RPC daftar_selesai_tugas). */
export interface PenyelesaianTugas {
  member_id: string
  nama: string
  selesai_at: string
}

/**
 * Mode centang: 'db' = tercatat atas nama (login + terikat);
 * 'perangkat' = hanya di HP ini (tamu, atau admin yang memang tidak
 * terikat ke anggota); 'butuh-nama' = sudah login tapi belum memilih
 * nama — centang harus diarahkan ke /pilih-nama, bukan gagal diam-diam.
 */
export type ModeCentang = 'db' | 'perangkat' | 'butuh-nama'

export function modeCentang(
  userId: string | null,
  memberLogin: MemberLogin | null,
  isAdmin: boolean,
): ModeCentang {
  if (userId && memberLogin) return 'db'
  if (userId && !memberLogin && !isAdmin) return 'butuh-nama'
  return 'perangkat'
}

/** Hitungan "x/23" semua tugas aktif — boleh dipanggil tanpa login. */
export async function muatRingkasanSelesai(): Promise<
  Map<string, RingkasanSelesai>
> {
  const { data, error } = await supabase.rpc('ringkasan_selesai_tugas')
  if (error || !data) return new Map()
  const peta = new Map<string, RingkasanSelesai>()
  for (const r of data as RingkasanSelesai[]) peta.set(r.tugas_id, r)
  return peta
}

/** Tugas yang sudah ditandai selesai oleh akun ini (RLS: baris sendiri). */
export async function muatSelesaiSaya(): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('tugas_selesai')
    .select('tugas_id')
  if (error || !data) return new Set()
  return new Set((data as { tugas_id: string }[]).map((r) => r.tugas_id))
}

/** Tandai selesai atas nama sendiri (idempotent — dua kali tetap 1 baris). */
export async function tandaiSelesai(tugasId: string) {
  return supabase.rpc('tandai_tugas_selesai', { p_tugas_id: tugasId })
}

/** Batalkan tanda selesai sendiri (idempotent). */
export async function batalkanSelesai(tugasId: string) {
  return supabase.rpc('batalkan_tugas_selesai', { p_tugas_id: tugasId })
}

/** Daftar nama yang sudah mengerjakan (pengelola saja; siswa -> error). */
export async function daftarSelesai(
  tugasId: string,
): Promise<PenyelesaianTugas[]> {
  const { data, error } = await supabase.rpc('daftar_selesai_tugas', {
    p_tugas_id: tugasId,
  })
  if (error || !data) return []
  return data as PenyelesaianTugas[]
}
