import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import type { JadwalPerubahan, JadwalPerubahanJenis } from './types'
import type { Paket } from './paket'
import { tanggalHariIniWIB } from './waktu'

export const JENIS_PERUBAHAN_LABEL: Record<JadwalPerubahanJenis, string> = {
  kosong: 'Jam kosong',
  libur: 'Libur',
  ganti_jam: 'Ganti jam',
  ganti_guru: 'Ganti guru',
  lainnya: 'Info jadwal',
}

/** Perubahan jadwal yang berlaku hari ini (WIB) saja. */
/**
 * Perubahan jadwal yang berlaku hari ini (WIB) saja.
 * Kalau paket/kelas diberikan, hanya perubahan untuk kelas itu yang
 * dikembalikan — perubahan tanpa paket/kelas (NULL) berlaku untuk
 * semua kelas dan selalu ikut. Tanpa argumen: semua perubahan hari ini.
 */
export function usePerubahanHariIni(paket?: Paket, kelas?: string) {
  const [items, setItems] = useState<JadwalPerubahan[]>([])
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading')

  const muat = useCallback(async () => {
    setStatus('loading')
    const { data, error } = await supabase
      .from('jadwal_perubahan')
      .select('*')
      .eq('tanggal', tanggalHariIniWIB())
      .order('created_at', { ascending: true })
    if (error) {
      setItems([])
      setStatus('error')
      return
    }
    const semua = (data ?? []) as JadwalPerubahan[]
    const cocok =
      paket && kelas
        ? semua.filter(
            (p) =>
              !p.paket ||
              (p.paket === paket && (!p.kelas || p.kelas === kelas)),
          )
        : semua
    setItems(cocok)
    setStatus('ok')
  }, [paket, kelas])

  useEffect(() => {
    void muat()
  }, [muat])

  return { items, status, muat }
}
