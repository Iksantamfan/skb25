import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

/**
 * Satu-satunya tempat halaman publik memuat site_settings.
 *
 * Hasil fetch disimpan di cache level modul (sekali per muat halaman) dan
 * janji fetch-nya dipakai bersama, jadi berapa pun komponen yang memakai
 * hook ini, termasuk efek ganda StrictMode, hanya ada satu request ke
 * Supabase. Sebelum data termuat, teks() mengembalikan fallback, jadi
 * tampilan tidak pernah kosong dan tidak berubah dari yang lama bila
 * database kosong atau gagal dimuat.
 */
let cache: Map<string, string> | null = null
let janji: Promise<Map<string, string>> | null = null

function muatSettings(): Promise<Map<string, string>> {
  if (cache) return Promise.resolve(cache)
  const sudahAda = janji
  if (sudahAda) return sudahAda
  const dibuat: Promise<Map<string, string>> = Promise.resolve(
    supabase
      .from('site_settings')
      .select('key, value')
      .then(({ data, error }) => {
        const hasil = new Map<string, string>()
        if (!error) {
          for (const row of (data ?? []) as { key: string; value: string }[]) {
            hasil.set(row.key, row.value)
          }
        }
        cache = hasil
        return hasil
      }),
  )
  janji = dibuat
  return dibuat
}

export function useSiteSettings() {
  const [nilai, setNilai] = useState<Map<string, string>>(() => cache ?? new Map())

  useEffect(() => {
    let aktif = true
    void muatSettings().then((hasil) => {
      if (aktif) setNilai(new Map(hasil))
    })
    return () => {
      aktif = false
    }
  }, [])

  const teks = useCallback(
    (key: string, fallback: string, vars?: Record<string, string | number>) => {
      const mentah = nilai.get(key)
      let hasil =
        mentah !== undefined && mentah.trim() !== '' ? mentah : fallback
      if (vars) {
        for (const [nama, v] of Object.entries(vars)) {
          hasil = hasil.split(`{${nama}}`).join(String(v))
        }
      }
      return hasil
    },
    [nilai],
  )

  return { teks }
}
