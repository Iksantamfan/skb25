// Foto galeri kelas: dibaca dari tabel public.galeri, terbaru dulu.
// Dipakai halaman admin Galeri dan pemilih foto di form anggota.
import { supabase } from './supabase'
import type { Galeri } from './types'

export async function muatGaleri(): Promise<Galeri[]> {
  const { data, error } = await supabase
    .from('galeri')
    .select('id, url, judul, created_at')
    .order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []) as Galeri[]
}
