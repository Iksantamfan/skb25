import { tanggalHariIniWIB } from './waktu'

/** Nominal iuran bawaan (Rp) kalau key site_settings belum diisi atau
 * tidak valid. Sama dengan nilai migrasi 021 (dulu 10000, naik 20000). */
export const NOMINAL_IURAN_FALLBACK = 20000

/** Baca nilai site_settings 'kas_nominal_default' jadi angka rupiah.
 * Nilai yang bukan angka bulat positif kembali ke 20000. */
export function parseNominalIuran(nilai: string | undefined): number {
  const n = Number((nilai ?? '').trim())
  return Number.isFinite(n) && n > 0 ? Math.round(n) : NOMINAL_IURAN_FALLBACK
}

/** Status iuran turunan dari total pembayaran vs nominal.
 * 'belum' = total 0, 'cicil' = 0 < total < nominal, 'lunas' = total >= nominal.
 * Nilai ini TIDAK disimpan di kolom kas_iuran.status (CHECK di 001 hanya
 * mengizinkan 'lunas'/'belum') — semua tampilan memakai fungsi ini. */
export type StatusIuran = 'belum' | 'cicil' | 'lunas'

export function statusIuran(total: number, nominal: number): StatusIuran {
  if (total <= 0) return 'belum'
  if (total >= nominal) return 'lunas'
  return 'cicil'
}

/** Sisa yang masih kurang dibayar (0 kalau sudah lunas/lebih). */
export function kurangIuran(total: number, nominal: number): number {
  return Math.max(0, nominal - total)
}

export const LABEL_STATUS_IURAN: Record<StatusIuran, string> = {
  belum: 'Belum Bayar',
  cicil: 'Cicil',
  lunas: 'Lunas',
}

/** Bulan berjalan zona WIB, format 'YYYY-MM'. */
export function bulanSekarang(): string {
  return tanggalHariIniWIB().slice(0, 7)
}

/** Label bulan "November 2026" dari 'YYYY-MM'. */
export function labelBulan(bulan: string): string {
  const [tahun, bln] = bulan.split('-').map(Number)
  return new Date(tahun, bln - 1, 1).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  })
}

/** Nama bulan saja ("November"), sesuai format keterangan transaksi iuran
 * yang sudah ada: "Iuran kas November, Nur Siti". */
export function namaBulanSaja(bulan: string): string {
  const [tahun, bln] = bulan.split('-').map(Number)
  return new Date(tahun, bln - 1, 1).toLocaleDateString('id-ID', { month: 'long' })
}

/** Keterangan baku transaksi iuran: "Iuran kas November, Nur Siti". */
export function keteranganIuran(bulan: string, nama: string): string {
  return `Iuran kas ${namaBulanSaja(bulan)}, ${nama}`
}

/** Format tanggal "Senin, 23 November 2026" (zona WIB). */
export function formatTanggalPanjang(iso: string): string {
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00+07:00` : iso)
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d)
}

/** Satu pembayaran iuran dari kas_transaksi. */
export interface PembayaranIuran {
  id: string
  jumlah: number
  tanggal: string
}

/** Transaksi kas seperlunya untuk hitungan iuran (anggota + bulan). */
export interface TransaksiIuran {
  id: string
  jenis: string
  jumlah: number
  tanggal: string
  keterangan: string | null
  anggota_id: string | null
  bulan: string | null
}

/** Total yang sudah dibayar satu anggota pada satu bulan (jenis 'masuk',
 * bertaut anggota_id + bulan). Transaksi iuran lama tanpa anggota_id
 * tidak dihitung — semuanya tercatat setelah migrasi 021. */
export function totalBayarIuran(
  anggotaId: string,
  bulan: string,
  transaksi: TransaksiIuran[],
): number {
  let total = 0
  for (const t of transaksi) {
    if (t.jenis === 'masuk' && t.anggota_id === anggotaId && t.bulan === bulan) {
      total += t.jumlah
    }
  }
  return total
}

/** Tanggal pembayaran terakhir satu anggota pada satu bulan (ISO 'YYYY-MM-DD'), null bila belum ada. */
export function tglBayarTerakhirIuran(
  anggotaId: string,
  bulan: string,
  transaksi: TransaksiIuran[],
): string | null {
  let terakhir: string | null = null
  for (const t of transaksi) {
    if (t.jenis === 'masuk' && t.anggota_id === anggotaId && t.bulan === bulan) {
      if (!terakhir || t.tanggal > terakhir) terakhir = t.tanggal
    }
  }
  return terakhir
}

/** Satu blok riwayat per bulan untuk modal detail (terbaru dulu). */
export interface RiwayatBulan {
  bulan: string
  total: number
  nominal: number
  status: StatusIuran
  tglTerakhir: string | null
  pembayaran: PembayaranIuran[]
}

/** Riwayat pembayaran satu anggota, dikelompokkan per bulan (terbaru dulu).
 * nominalPerBulan: nominal dari baris kas_iuran anggota itu (fallback ke
 * nominalDefault bila belum tercatat). */
export function riwayatIuran(
  anggotaId: string,
  transaksi: TransaksiIuran[],
  nominalPerBulan: Map<string, number>,
  nominalDefault: number,
): RiwayatBulan[] {
  const perBulan = new Map<string, PembayaranIuran[]>()
  for (const t of transaksi) {
    if (t.jenis !== 'masuk' || t.anggota_id !== anggotaId || !t.bulan) continue
    const daftar = perBulan.get(t.bulan) ?? []
    daftar.push({ id: t.id, jumlah: t.jumlah, tanggal: t.tanggal })
    perBulan.set(t.bulan, daftar)
  }
  const hasil: RiwayatBulan[] = []
  for (const [bulan, daftar] of perBulan) {
    daftar.sort((a, b) => a.tanggal.localeCompare(b.tanggal))
    const total = daftar.reduce((s, p) => s + p.jumlah, 0)
    const nominal = nominalPerBulan.get(bulan) ?? nominalDefault
    hasil.push({
      bulan,
      total,
      nominal,
      status: statusIuran(total, nominal),
      tglTerakhir: daftar.length > 0 ? daftar[daftar.length - 1].tanggal : null,
      pembayaran: daftar,
    })
  }
  hasil.sort((a, b) => b.bulan.localeCompare(a.bulan))
  return hasil
}
