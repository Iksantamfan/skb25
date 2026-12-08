// Data asli untuk kartu mini-UI intro splash v10.45.
// Semua query memakai client anon yang sama dengan halaman publik
// (jadwal/tugas/pengumuman/kuis/acara semuanya bisa dibaca publik).
// Setiap query dibungkus aman: kalau satu tabel gagal / lambat, kartu
// yang bersangkutan menampilkan teks generik — intro TIDAK PERNAH
// menunggu data dan TIDAK PERNAH menampilkan data karangan.
import { supabase, isSupabaseConfigured } from './supabase'
import { bacaPilihan } from './paket'
import {
  NAMA_HARI,
  hariMingguWIB,
  selisihHariWIB,
} from './waktu'

export interface BarisJadwalMini {
  jam: string
  mapel: string
  guru: string | null
}

export interface DataIntro {
  /** Jadwal: label hari yang ditampilkan + maks 3 baris. */
  jadwalLabel: string
  jadwalBaris: BarisJadwalMini[]
  /** Mapel besok (untuk balon chat AI), digabung " · ", '' kalau kosong. */
  jadwalBesok: string
  /** null = data belum/tidak didapat (kartu tampil generik). */
  tugasAktif: number | null
  tugasTerdekat: { judul: string; mapel: string; deadline: string } | null
  pengumuman: { judul: string; pinned: boolean } | null
  kuisAktif: number | null
  kuisPertama: string | null
  /** Judul prestasi terbaru (null = belum/tidak didapat). */
  prestasi: string | null
  acara: { judul: string; tanggal: string; lokasi: string | null } | null
}

export const DATA_INTRO_AWAL: DataIntro = {
  jadwalLabel: '',
  jadwalBaris: [],
  jadwalBesok: '',
  tugasAktif: null,
  tugasTerdekat: null,
  pengumuman: null,
  kuisAktif: null,
  kuisPertama: null,
  prestasi: null,
  acara: null,
}

/** "Rp 460.000" */
export function formatRp(n: number): string {
  return `Rp ${n.toLocaleString('id-ID')}`
}

/** "30 Nov" */
export function formatTanggalSingkat(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return iso.slice(0, 10)
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
  })
}

export interface BarisJadwalMentah {
  paket?: 'A' | 'B' | 'C'
  kelas?: string
  hari: number
  jam_mulai: string
  jam_selesai: string
  mapel: string
  guru: string | null
}

/**
 * Dari semua baris jadwal, pilih hari ini; kalau hari ini kosong
 * (mis. Minggu), pakai hari berikutnya yang ada jadwal. Sekaligus
 * hitung mapel hari BERIKUTNYA setelah hari ini (untuk balon AI).
 * Murni — bisa dites tanpa Supabase.
 */
export function pilihJadwal(rows: BarisJadwalMentah[]): {
  label: string
  baris: BarisJadwalMini[]
  besok: string
} {
  const perHari = new Map<number, BarisJadwalMentah[]>()
  for (const r of rows) {
    const daftar = perHari.get(r.hari) ?? []
    daftar.push(r)
    perHari.set(r.hari, daftar)
  }
  const hariIni = hariMingguWIB()
  let label = ''
  let baris: BarisJadwalMini[] = []
  let hariTampil = -1
  for (let i = 0; i < 7; i++) {
    const h = (hariIni + i) % 7
    const daftar = perHari.get(h)
    if (daftar && daftar.length > 0) {
      hariTampil = h
      label = i === 0 ? `Hari ini · ${NAMA_HARI[h]}` : NAMA_HARI[h]
      baris = daftar.slice(0, 3).map((r) => ({
        jam: r.jam_mulai.slice(0, 5),
        mapel: r.mapel,
        guru: r.guru,
      }))
      break
    }
  }
  // Mapel hari berikutnya setelah hari ini (bukan hari yang ditampilkan).
  // Jeda (Makan MBG / Istirahat) dilewati supaya balon AI menjawab
  // mapelnya, bukan jedanya.
  let besok = ''
  for (let i = 1; i <= 7; i++) {
    const h = (hariIni + i) % 7
    const daftar = perHari.get(h)
    if (daftar && daftar.length > 0) {
      const mapelUnik: string[] = []
      for (const r of daftar) {
        if (r.mapel === 'Makan MBG' || r.mapel === 'Istirahat') continue
        if (!mapelUnik.includes(r.mapel)) mapelUnik.push(r.mapel)
      }
      besok = mapelUnik.slice(0, 3).join(' · ')
      break
    }
  }
  void hariTampil
  return { label, baris, besok }
}

async function aman<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T | null> {
  try {
    const { data, error } = await p
    if (error) return null
    return data
  } catch {
    return null
  }
}

/**
 * Muat semua data kartu intro sekaligus. Timeout 2,5 detik — kalau
 * lewat, kembalikan DATA_INTRO_AWAL (kartu tampil generik). Tidak
 * pernah melempar.
 */
export async function muatDataIntro(): Promise<DataIntro> {
  if (!isSupabaseConfigured) return DATA_INTRO_AWAL
  const kerja = (async (): Promise<DataIntro> => {
    const [rJadwal, rTugas, rPengumuman, rKuis, rPrestasi, rAcara] =
      await Promise.all([
        aman<{ hari: number; jam_mulai: string; jam_selesai: string; mapel: string; guru: string | null }[]>(
          supabase
            .from('jadwal_pelajaran')
            .select('hari, jam_mulai, jam_selesai, mapel, guru')
            // Jadwal intro mengikuti paket/kelas yang terakhir dipilih
            // di halaman jadwal (disimpan di localStorage).
            .eq('paket', bacaPilihan().paket)
            .eq('kelas', bacaPilihan().kelas)
            .order('hari', { ascending: true })
            .order('jam_mulai', { ascending: true }),
        ),
        aman<{ judul: string; mapel: string; deadline: string }[]>(
          supabase
            .from('tugas')
            .select('judul, mapel, deadline')
            .eq('diarsipkan', false)
            .order('deadline', { ascending: true }),
        ),
        aman<{ judul: string; pinned: boolean }[]>(
          supabase
            .from('pengumuman')
            .select('judul, pinned')
            .order('pinned', { ascending: false })
            .order('created_at', { ascending: false })
            .limit(1),
        ),
        aman<{ judul: string }[]>(
          supabase
            .from('kuis')
            .select('judul')
            .eq('aktif', true)
            .eq('diarsipkan', false)
            .order('created_at', { ascending: false }),
        ),
        aman<{ judul: string }[]>(
          supabase
            .from('prestasi')
            .select('judul')
            .order('created_at', { ascending: false })
            .limit(1),
        ),
        aman<{ judul: string; tanggal_mulai: string; lokasi: string | null }[]>(
          supabase
            .from('acara')
            .select('judul, tanggal_mulai, lokasi')
            .eq('diarsipkan', false)
            .order('tanggal_mulai', { ascending: true })
            .limit(5),
        ),
      ])

    const hasil: DataIntro = { ...DATA_INTRO_AWAL }

    if (rJadwal) {
      const pilih = pilihJadwal(rJadwal)
      hasil.jadwalLabel = pilih.label
      hasil.jadwalBaris = pilih.baris
      hasil.jadwalBesok = pilih.besok
    }

    if (rTugas) {
      hasil.tugasAktif = rTugas.length
      hasil.tugasTerdekat = rTugas[0]
        ? { judul: rTugas[0].judul, mapel: rTugas[0].mapel, deadline: rTugas[0].deadline }
        : null
    }

    if (rPengumuman && rPengumuman[0]) {
      hasil.pengumuman = { judul: rPengumuman[0].judul, pinned: rPengumuman[0].pinned }
    }

    if (rKuis) {
      hasil.kuisAktif = rKuis.length
      hasil.kuisPertama = rKuis[0]?.judul ?? null
    }

    if (rPrestasi && rPrestasi[0]) {
      hasil.prestasi = rPrestasi[0].judul
    }

    if (rAcara) {
      const depan = rAcara.find((a) => selisihHariWIB(a.tanggal_mulai) >= 0) ?? null
      hasil.acara = depan
        ? { judul: depan.judul, tanggal: depan.tanggal_mulai, lokasi: depan.lokasi }
        : null
    }

    return hasil
  })()
  const timeout = new Promise<DataIntro>((selesai) =>
    window.setTimeout(() => selesai(DATA_INTRO_AWAL), 2500),
  )
  return Promise.race([kerja, timeout])
}
