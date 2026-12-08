import type * as XLSX from 'xlsx'
import { labelBulan, type StatusIuran } from './kas'

/** Data laporan kas bulanan, dirakit LaporanKas dari Supabase. */
export interface LaporanKasData {
  bulan: string // 'YYYY-MM'
  dibuat: string // tanggal dibuat, sudah diformat id-ID
  saldoAwal: number
  totalMasuk: number
  totalKeluar: number
  saldoAkhir: number
  transaksi: {
    tanggal: string
    keterangan: string | null
    jenis: 'masuk' | 'keluar'
    jumlah: number
  }[]
  iuran: {
    nama: string
    nominal: number
    totalBayar: number
    kurang: number
    status: StatusIuran
  }[]
}

const LABEL_STATUS: Record<StatusIuran, string> = {
  belum: 'Belum',
  cicil: 'Cicil',
  lunas: 'Lunas',
}

function formatTanggal(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

/** Nama file: "Laporan-Kas-November-2026.xlsx". */
export function namaFileLaporanKas(bulan: string): string {
  return `Laporan-Kas-${labelBulan(bulan).replace(' ', '-')}.xlsx`
}

/**
 * Bangun workbook .xlsx dari data laporan. Modul SheetJS disuntikkan
 * pemanggil (dynamic import di handler klik) supaya tidak masuk bundle
 * utama — fungsi ini sendiri murni dan bisa diuji di Node.
 */
export function buildLaporanWorkbook(
  xlsx: typeof XLSX,
  data: LaporanKasData,
): XLSX.WorkBook {
  const wb = xlsx.utils.book_new()

  // Sheet 1 — Ringkasan.
  const ringkasan = xlsx.utils.aoa_to_sheet([
    ['Laporan Kas SKB 25'],
    [`Bulan ${labelBulan(data.bulan)}`],
    [`Dibuat ${data.dibuat}`],
    [],
    ['Saldo awal bulan', data.saldoAwal],
    ['Total masuk', data.totalMasuk],
    ['Total keluar', data.totalKeluar],
    ['Saldo akhir bulan', data.saldoAkhir],
  ])
  ringkasan['!cols'] = [{ wch: 22 }, { wch: 20 }]
  xlsx.utils.book_append_sheet(wb, ringkasan, 'Ringkasan')

  // Sheet 2 — Transaksi bulan berjalan.
  const transaksi = xlsx.utils.aoa_to_sheet([
    ['Tanggal', 'Keterangan', 'Jenis', 'Jumlah (Rp)'],
    ...data.transaksi.map((t) => [
      formatTanggal(t.tanggal),
      t.keterangan ?? 'Tanpa keterangan',
      t.jenis === 'masuk' ? 'Masuk' : 'Keluar',
      t.jumlah,
    ]),
  ])
  transaksi['!cols'] = [{ wch: 18 }, { wch: 42 }, { wch: 10 }, { wch: 16 }]
  xlsx.utils.book_append_sheet(wb, transaksi, 'Transaksi')

  // Sheet 3 — Iuran anggota (status turunan dari total bayar).
  const iuran = xlsx.utils.aoa_to_sheet([
    ['Nama', 'Nominal (Rp)', 'Total dibayar (Rp)', 'Kurang (Rp)', 'Status'],
    ...data.iuran.map((i) => [
      i.nama,
      i.nominal,
      i.totalBayar,
      i.kurang,
      LABEL_STATUS[i.status],
    ]),
  ])
  iuran['!cols'] = [{ wch: 28 }, { wch: 14 }, { wch: 18 }, { wch: 14 }, { wch: 10 }]
  xlsx.utils.book_append_sheet(wb, iuran, 'Iuran')

  return wb
}
