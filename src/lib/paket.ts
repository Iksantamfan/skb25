import { useCallback, useState } from 'react'

// Struktur jadwal SKB 25 (dari JADWAL KBM GURU SEMESTER GANJIL, SKB 25,
// TA 2026/2027 — lihat jadwal-kbm-skb25.md di root repo).
//
// - Paket A (kesetaraan SD): kelas GABUNG — 1 gabung 2, 3 gabung 4, 5 gabung 6.
// - Paket B (kesetaraan SMP): tiap kelas PISAH — 7, 8, 9.
// - Paket C (kesetaraan SMA): tiap kelas PISAH — 10, 11, 12.
// Jadi ada 9 kelompok jadwal: 1-2, 3-4, 5-6, 7, 8, 9, 10, 11, 12.

export type Paket = 'A' | 'B' | 'C'

export const PAKET_LIST: Paket[] = ['A', 'B', 'C']

export const PAKET_LABEL: Record<Paket, string> = {
  A: 'Paket A · SD',
  B: 'Paket B · SMP',
  C: 'Paket C · SMA',
}

export const KELAS_PER_PAKET: Record<Paket, string[]> = {
  A: ['1-2', '3-4', '5-6'],
  B: ['7', '8', '9'],
  C: ['10', '11', '12'],
}

export const KELAS_LABEL: Record<string, string> = {
  '1-2': 'Kelas 1–2',
  '3-4': 'Kelas 3–4',
  '5-6': 'Kelas 5–6',
  '7': 'Kelas 7',
  '8': 'Kelas 8',
  '9': 'Kelas 9',
  '10': 'Kelas 10',
  '11': 'Kelas 11',
  '12': 'Kelas 12',
}

/** Semua kelompok kelas (9): dipakai untuk validasi. */
export const SEMUA_KELAS: string[] = PAKET_LIST.flatMap((p) => KELAS_PER_PAKET[p])

export function paketDariKelas(kelas: string): Paket | null {
  for (const p of PAKET_LIST) {
    if (KELAS_PER_PAKET[p].includes(kelas)) return p
  }
  return null
}

export function labelPaketKelas(paket: Paket, kelas: string): string {
  return `${PAKET_LABEL[paket]} · ${KELAS_LABEL[kelas] ?? `Kelas ${kelas}`}`
}

// Pilihan paket/kelas terakhir, disimpan per perangkat supaya halaman
// Jadwal, Beranda, Dashboard, dan Layar menampilkan kelas yang sama.
const KUNCI_PILIHAN = 'skb25-jadwal-paket'

export interface PilihanPaketKelas {
  paket: Paket
  kelas: string
}

export function bacaPilihan(): PilihanPaketKelas {
  const bawaan: PilihanPaketKelas = { paket: 'A', kelas: '1-2' }
  if (typeof window === 'undefined') return bawaan
  try {
    const mentah = window.localStorage.getItem(KUNCI_PILIHAN)
    if (!mentah) return bawaan
    const parsed = JSON.parse(mentah) as Partial<PilihanPaketKelas>
    const paket = parsed.paket
    const kelas = parsed.kelas
    if (
      paket &&
      PAKET_LIST.includes(paket) &&
      kelas &&
      KELAS_PER_PAKET[paket].includes(kelas)
    ) {
      return { paket, kelas }
    }
    // Kelas dikenal tapi paketnya salah: perbaiki paketnya.
    if (kelas) {
      const p = paketDariKelas(kelas)
      if (p) return { paket: p, kelas }
    }
    return bawaan
  } catch {
    return bawaan
  }
}

/** Pilihan paket/kelas yang tersimpan; ganti paket otomatis memilih kelas pertama paket itu. */
export function usePaketKelas() {
  const [pilihan, setPilihan] = useState<PilihanPaketKelas>(bacaPilihan)

  const aturPaket = useCallback((paket: Paket) => {
    setPilihan((lama) => {
      if (lama.paket === paket) return lama
      const baru: PilihanPaketKelas = { paket, kelas: KELAS_PER_PAKET[paket][0] }
      try {
        window.localStorage.setItem(KUNCI_PILIHAN, JSON.stringify(baru))
      } catch {
        // abaikan: penyimpanan lokal tidak tersedia
      }
      return baru
    })
  }, [])

  const aturKelas = useCallback((kelas: string) => {
    setPilihan((lama) => {
      if (!KELAS_PER_PAKET[lama.paket].includes(kelas)) return lama
      const baru: PilihanPaketKelas = { paket: lama.paket, kelas }
      try {
        window.localStorage.setItem(KUNCI_PILIHAN, JSON.stringify(baru))
      } catch {
        // abaikan: penyimpanan lokal tidak tersedia
      }
      return baru
    })
  }, [])

  return { paket: pilihan.paket, kelas: pilihan.kelas, aturPaket, aturKelas }
}
