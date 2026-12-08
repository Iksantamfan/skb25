import { supabase } from './supabase'
import type { KuisSoalPublik } from './types'

/**
 * Kuis online (v10.37, migrasi 045).
 *
 * KEAMANAN — kunci jawaban tidak pernah sampai ke klien siswa:
 * - Soal diambil HANYA lewat RPC ambil_soal_kuis (tanpa jawaban_benar);
 *   REST ke kuis_soal mengembalikan 0 baris untuk siswa/anon (RLS).
 * - Nilai dihitung HANYA di server lewat RPC kirim_jawaban_kuis;
 *   klien tidak pernah menghitung skor sendiri.
 * - Hasil setelah submit dibaca lewat RPC hasil_kuis_saya (rincian
 *   benar/salah + kunci jawaban, hanya untuk percobaan milik sendiri).
 * - Daftar nilai per kuis hanya untuk pengelola (RPC daftar_nilai_kuis).
 */

/** Satu baris daftar kuis publik (RPC daftar_kuis). */
export interface DaftarKuis {
  id: string
  judul: string
  mapel: string
  deskripsi: string | null
  jumlah_soal: number
  sudah_dikerjakan: boolean
  skor_saya: number | null
  total_poin: number
}

/** Rincian per soal dari hasil submit (kunci jawaban terungkap SETELAH submit).
    Berisi teks pertanyaan + pilihan supaya layar hasil bisa menampilkan
    pembahasan tanpa memanggil RPC soal lagi. */
export interface RincianSoal {
  soal_id: string
  pertanyaan: string
  pilihan: string[]
  pilihan_saya: number | null
  jawaban_benar: number
  benar: boolean
  poin: number
}

export interface HasilKuis {
  skor: number
  total_poin: number
  benar: number
  total_soal: number
  rincian: RincianSoal[]
  selesai_at?: string
}

/** Satu baris daftar nilai pengelola (RPC daftar_nilai_kuis). */
export interface NilaiKuis {
  member_id: string
  nama: string
  skor: number
  total_soal: number
  total_poin: number
  selesai_at: string
}

/** Daftar kuis aktif — boleh dipanggil tanpa login. */
export async function muatDaftarKuis(): Promise<DaftarKuis[]> {
  const { data, error } = await supabase.rpc('daftar_kuis')
  if (error || !data) return []
  return data as DaftarKuis[]
}

/** Soal kuis tanpa kunci jawaban (siswa login + terikat saja). */
export async function ambilSoalKuis(
  kuisId: string,
): Promise<{ soal: KuisSoalPublik[]; error: string | null }> {
  const { data, error } = await supabase.rpc('ambil_soal_kuis', {
    p_kuis_id: kuisId,
  })
  if (error) return { soal: [], error: error.message }
  return { soal: (data ?? []) as KuisSoalPublik[], error: null }
}

/** Kirim jawaban — nilai dihitung server, satu percobaan per siswa. */
export async function kirimJawabanKuis(
  kuisId: string,
  jawaban: Record<string, number>,
): Promise<{ hasil: HasilKuis | null; error: string | null }> {
  const { data, error } = await supabase.rpc('kirim_jawaban_kuis', {
    p_kuis_id: kuisId,
    p_jawaban: jawaban,
  })
  if (error) return { hasil: null, error: error.message }
  const baris = (Array.isArray(data) ? data[0] : data) as {
    skor: number
    total_poin: number
    benar: number
    total_soal: number
    rincian: RincianSoal[]
  } | null
  if (!baris) return { hasil: null, error: 'Tidak ada hasil dari server.' }
  return {
    hasil: {
      skor: baris.skor,
      total_poin: baris.total_poin,
      benar: baris.benar,
      total_soal: baris.total_soal,
      rincian: baris.rincian ?? [],
    },
    error: null,
  }
}

/** Hasil kuis yang sudah dikerjakan (milik sendiri, setelah submit). */
export async function muatHasilKuisSaya(
  kuisId: string,
): Promise<{ hasil: HasilKuis | null; error: string | null }> {
  const { data, error } = await supabase.rpc('hasil_kuis_saya', {
    p_kuis_id: kuisId,
  })
  if (error) return { hasil: null, error: error.message }
  const baris = (Array.isArray(data) ? data[0] : data) as {
    skor: number
    total_poin: number
    benar: number
    total_soal: number
    selesai_at: string
    rincian: RincianSoal[]
  } | null
  if (!baris) return { hasil: null, error: 'Belum ada hasil.' }
  return {
    hasil: {
      skor: baris.skor,
      total_poin: baris.total_poin,
      benar: baris.benar,
      total_soal: baris.total_soal,
      selesai_at: baris.selesai_at,
      rincian: baris.rincian ?? [],
    },
    error: null,
  }
}

/** Daftar nilai per kuis (pengelola saja; siswa -> error). */
export async function daftarNilaiKuis(kuisId: string): Promise<NilaiKuis[]> {
  const { data, error } = await supabase.rpc('daftar_nilai_kuis', {
    p_kuis_id: kuisId,
  })
  if (error || !data) return []
  return data as NilaiKuis[]
}
