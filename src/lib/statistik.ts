import { supabase } from './supabase'
import {
  bulanSekarang,
  labelBulan,
  statusIuran,
  totalBayarIuran,
  type StatusIuran,
} from './kas'
import type {
  KasIuran,
  KasTransaksi,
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
 * dashboard masing-masing (kas per anak, penyelesaian tugas, hasil
 * polling) — tidak ada data sensitif baru. Profil hanya dibaca id + nama
 * (TANPA email/no_hp) untuk tabel kas per anak.
 *
 * Kas: status per anggota per bulan diturunkan dari pembayaran di
 * kas_transaksi vs nominal kas_iuran (helper yang sama dengan halaman
 * Kas: totalBayarIuran + statusIuran) — kolom kas_iuran.status sendiri
 * hanya mengenal 'lunas'/'belum' dan tidak mengenal 'cicil'.
 * Tugas: hitungan "x/23" lewat RPC ringkasan_selesai_tugas (sama seperti
 * halaman Tugas publik) — JANGAN query mentah tugas_selesai.
 * Polling: agregat dari view polling_hasil (baca saja, logika voting
 * tidak disentuh).
 */

/** Statistik iuran satu bulan. */
export interface StatKasBulan {
  bulan: string
  lunas: number
  cicil: number
  belum: number
  tagihan: number
  terkumpul: number
  belumDibayar: number
}

/** Satu baris tabel kas per anak untuk satu bulan. */
export interface BarisKasSiswa {
  member_id: string
  nama: string
  total: number
  nominal: number
  status: StatusIuran
  kurang: number
}

export interface RingkasanKas {
  perBulan: StatKasBulan[]
  totalTagihan: number
  totalTerkumpul: number
  totalBelumDibayar: number
  /** Bulan terbaru yang ada di kas_iuran (null bila belum ada iuran). */
  bulanTerbaru: string | null
}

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

/** Anggota secukupnya untuk tabel kas (id + nama SAJA). */
export interface AnggotaStat {
  id: string
  nama: string
}

export interface DataStatistik {
  kas: RingkasanKas
  anggota: AnggotaStat[]
  iuran: KasIuran[]
  transaksi: KasTransaksi[]
  tugas: PenyelesaianTugasStat[]
  /** Rata-rata persen penyelesaian semua tugas aktif (0 bila tak ada). */
  rataTugas: number
  polling: HasilPolling[]
  pollingAktif: number
}

/** Angka kunci untuk kartu ringkasan di halaman utama Dashboard. */
export interface KunciStatistik {
  persenTugas: number
  kasTerkumpulBulanIni: number
  pollingAktif: number
}

/** Agregat kas per bulan dari baris iuran + transaksi pembayaran. */
export function agregatKas(
  iuran: KasIuran[],
  transaksi: KasTransaksi[],
): RingkasanKas {
  const perBulan = new Map<string, StatKasBulan>()
  for (const row of iuran) {
    const total = totalBayarIuran(row.anggota_id, row.bulan, transaksi)
    const status = statusIuran(total, row.jumlah)
    const stat = perBulan.get(row.bulan) ?? {
      bulan: row.bulan,
      lunas: 0,
      cicil: 0,
      belum: 0,
      tagihan: 0,
      terkumpul: 0,
      belumDibayar: 0,
    }
    if (status === 'lunas') stat.lunas += 1
    else if (status === 'cicil') stat.cicil += 1
    else stat.belum += 1
    stat.tagihan += row.jumlah
    stat.terkumpul += total
    stat.belumDibayar += Math.max(0, row.jumlah - total)
    perBulan.set(row.bulan, stat)
  }
  const daftar = [...perBulan.values()].sort((a, b) =>
    a.bulan.localeCompare(b.bulan),
  )
  return {
    perBulan: daftar,
    totalTagihan: daftar.reduce((s, b) => s + b.tagihan, 0),
    totalTerkumpul: daftar.reduce((s, b) => s + b.terkumpul, 0),
    totalBelumDibayar: daftar.reduce((s, b) => s + b.belumDibayar, 0),
    bulanTerbaru: daftar.length > 0 ? daftar[daftar.length - 1].bulan : null,
  }
}

/** Baris kas per anak untuk satu bulan (diurutkan nama). */
export function barisKasPerBulan(
  iuran: KasIuran[],
  transaksi: KasTransaksi[],
  anggota: AnggotaStat[],
  bulan: string,
): BarisKasSiswa[] {
  const nama = new Map(anggota.map((a) => [a.id, a.nama]))
  const hasil: BarisKasSiswa[] = []
  for (const row of iuran) {
    if (row.bulan !== bulan) continue
    const total = totalBayarIuran(row.anggota_id, bulan, transaksi)
    hasil.push({
      member_id: row.anggota_id,
      nama: nama.get(row.anggota_id) ?? 'Anggota',
      total,
      nominal: row.jumlah,
      status: statusIuran(total, row.jumlah),
      kurang: Math.max(0, row.jumlah - total),
    })
  }
  hasil.sort((a, b) => a.nama.localeCompare(b.nama, 'id-ID'))
  return hasil
}

/** Label pendek bulan untuk grafik ("Nov 2026"). */
export function labelBulanSingkat(bulan: string): string {
  const [tahun, bln] = bulan.split('-').map(Number)
  return new Date(tahun, bln - 1, 1).toLocaleDateString('id-ID', {
    month: 'short',
    year: 'numeric',
  })
}

export { labelBulan }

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

/** Tiga angka kunci untuk kartu ringkasan di /dashboard. */
export function ringkasanKunci(data: DataStatistik): KunciStatistik {
  const bulanIni = bulanSekarang()
  const statBulanIni = data.kas.perBulan.find((b) => b.bulan === bulanIni)
  return {
    persenTugas: data.rataTugas,
    kasTerkumpulBulanIni: statBulanIni?.terkumpul ?? 0,
    pollingAktif: data.pollingAktif,
  }
}

/**
 * Muat semua data statistik sekaligus. Mengembalikan null bila kas_iuran
 * (sumber utama) gagal dibaca; bagian lain yang gagal dibaca dianggap
 * kosong supaya satu tabel bermasalah tidak mengosongkan seluruh halaman.
 */
export async function muatStatistik(): Promise<DataStatistik | null> {
  const [resIuran, resTransaksi, resAnggota, resTugas, resPolling, resOpsi, resHasil] =
    await Promise.all([
      supabase
        .from('kas_iuran')
        .select('id, anggota_id, bulan, jumlah, status')
        .order('bulan', { ascending: true }),
      supabase
        .from('kas_transaksi')
        .select('id, jenis, jumlah, tanggal, keterangan, anggota_id, bulan')
        .limit(1000),
      // Sengaja hanya id + nama — email/no_hp tidak pernah dimuat.
      supabase.from('profiles').select('id, nama'),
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
  if (resIuran.error || !resIuran.data) return null
  const iuran = resIuran.data as KasIuran[]
  const transaksi = (resTransaksi.data ?? []) as KasTransaksi[]
  const anggota = (resAnggota.data ?? []) as AnggotaStat[]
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
    kas: agregatKas(iuran, transaksi),
    anggota,
    iuran,
    transaksi,
    tugas: perTugas,
    rataTugas: rataRata,
    polling,
    pollingAktif: polling.filter((p) => !p.ditutup).length,
  }
}
