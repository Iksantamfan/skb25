import { supabase } from './supabase'
import type {
  Polling,
  PollingHasil,
  PollingOpsi,
  Tugas,
} from './types'
import { muatRingkasanSelesai, type RingkasanSelesai } from './tugasSelesai'

/**
 * Statistik dashboard (v10.39).
 *
 * Agregasi murni dihitung dari data yang SUDAH bisa dilihat pengelola di
 * dashboard masing-masing (penyelesaian tugas, hasil polling) — tidak ada
 * data sensitif baru.
 * Tugas: hitungan "x/23" lewat RPC ringkasan_selesai_tugas (sama seperti
 * halaman Tugas publik) — JANGAN query mentah tugas_selesai.
 * Polling: agregat dari view polling_hasil (baca saja, logika voting
 * tidak disentuh).
 */

/** Penyelesaian satu tugas aktif. */
export interface PenyelesaianTugasStat {
  tugas_id: string
  judul: string
  mapel: string
  jumlah: number
  total: number
  persen: number
}

/** Hasil satu polling. */
export interface HasilPollingOpsi {
  id: string
  teks: string
  jumlah: number
  persen: number
}

export interface HasilPolling {
  id: string
  judul: string
  ditutup: boolean
  totalSuara: number
  opsi: HasilPollingOpsi[]
}

export interface DataStatistik {
  tugas: PenyelesaianTugasStat[]
  /** Rata-rata persen penyelesaian semua tugas aktif (0 bila tak ada). */
  rataTugas: number
  polling: HasilPolling[]
  pollingAktif: number
}

/** Angka kunci untuk kartu ringkasan di halaman utama Dashboard. */
export interface KunciStatistik {
  persenTugas: number
  pollingAktif: number
}

/** Agregat penyelesaian tugas aktif + rata-rata persen. */
export function agregatTugas(
  tugasAktif: Pick<Tugas, 'id' | 'judul' | 'mapel'>[],
  ringkasan: Map<string, RingkasanSelesai>,
): { perTugas: PenyelesaianTugasStat[]; rataRata: number } {
  const perTugas = tugasAktif.map((t) => {
    const r = ringkasan.get(t.id)
    const jumlah = r?.jumlah ?? 0
    const total = r?.total_anggota ?? 0
    return {
      tugas_id: t.id,
      judul: t.judul,
      mapel: t.mapel,
      jumlah,
      total,
      persen: total > 0 ? Math.round((jumlah / total) * 100) : 0,
    }
  })
  const rataRata =
    perTugas.length > 0
      ? Math.round(
          perTugas.reduce((s, t) => s + t.persen, 0) / perTugas.length,
        )
      : 0
  return { perTugas, rataRata }
}

/** Agregat hasil polling dari daftar polling + opsi + view hasil. */
export function agregatPolling(
  daftar: Polling[],
  opsi: PollingOpsi[],
  hasil: PollingHasil[],
): HasilPolling[] {
  const jumlahPerOpsi = new Map<string, number>()
  for (const h of hasil) jumlahPerOpsi.set(h.opsi_id, h.jumlah)
  return daftar.map((p) => {
    const opsiPolling = opsi
      .filter((o) => o.polling_id === p.id)
      .sort((a, b) => a.urutan - b.urutan)
    const totalSuara = opsiPolling.reduce(
      (s, o) => s + (jumlahPerOpsi.get(o.id) ?? 0),
      0,
    )
    return {
      id: p.id,
      judul: p.judul,
      ditutup: p.ditutup,
      totalSuara,
      opsi: opsiPolling.map((o) => {
        const jumlah = jumlahPerOpsi.get(o.id) ?? 0
        return {
          id: o.id,
          teks: o.teks,
          jumlah,
          persen:
            totalSuara > 0 ? Math.round((jumlah / totalSuara) * 100) : 0,
        }
      }),
    }
  })
}

/** Dua angka kunci untuk kartu ringkasan di /dashboard. */
export function ringkasanKunci(data: DataStatistik): KunciStatistik {
  return {
    persenTugas: data.rataTugas,
    pollingAktif: data.pollingAktif,
  }
}

/**
 * Muat semua data statistik sekaligus. Bagian yang gagal dibaca dianggap
 * kosong supaya satu tabel bermasalah tidak mengosongkan seluruh halaman.
 */
export async function muatStatistik(): Promise<DataStatistik | null> {
  const [resTugas, resPolling, resOpsi, resHasil] = await Promise.all([
    supabase
      .from('tugas')
      .select('id, judul, mapel')
      .eq('diarsipkan', false)
      .order('deadline', { ascending: true }),
    supabase
      .from('polling')
      .select('id, judul, ditutup, created_at')
      .order('created_at', { ascending: false }),
    supabase
      .from('polling_opsi')
      .select('id, polling_id, teks, urutan')
      .order('urutan', { ascending: true }),
    supabase
      .from('polling_hasil')
      .select('polling_id, opsi_id, jumlah'),
  ])
  const tugasAktif = (resTugas.data ?? []) as Pick<
    Tugas,
    'id' | 'judul' | 'mapel'
  >[]
  const ringkasan = await muatRingkasanSelesai()
  const { perTugas, rataRata } = agregatTugas(tugasAktif, ringkasan)
  const polling = agregatPolling(
    (resPolling.data ?? []) as Polling[],
    (resOpsi.data ?? []) as PollingOpsi[],
    (resHasil.data ?? []) as PollingHasil[],
  )
  return {
    tugas: perTugas,
    rataTugas: rataRata,
    polling,
    pollingAktif: polling.filter((p) => !p.ditutup).length,
  }
}
