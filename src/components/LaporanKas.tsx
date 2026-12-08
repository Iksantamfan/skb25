import { useCallback, useState } from 'react'
import { Download, FileSpreadsheet } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useSiteSettings } from '../lib/useSiteSettings'
import {
  bulanSekarang,
  kurangIuran,
  labelBulan,
  parseNominalIuran,
  statusIuran,
  totalBayarIuran,
  type TransaksiIuran,
} from '../lib/kas'
import { can, useRoles } from '../lib/roles'
import { Button } from './ui'
import {
  buildLaporanWorkbook,
  namaFileLaporanKas,
  type LaporanKasData,
} from '../lib/laporanKasXlsx'

interface IuranRow {
  anggota_id: string
  jumlah: number
  status: 'lunas' | 'belum'
}

interface ProfileRow {
  id: string
  nama: string
}

/**
 * Unduh laporan kas bulanan (admin/bendahara) sebagai file Excel (.xlsx):
 * ringkasan (saldo awal, total masuk, total keluar, saldo akhir),
 * daftar transaksi, dan status iuran 23 anggota (total dibayar, kurang,
 * status Belum/Cicil/Lunas).
 *
 * SheetJS dimuat malas (dynamic import) di dalam handler klik, supaya
 * library-nya tidak masuk bundle utama — fitur ini hanya dipakai admin.
 * Laporan PDF/print stylesheet lama sudah dihapus.
 */
export default function LaporanKas() {
  const roles = useRoles()
  const bolehUbah = can(roles, 'kas')
  const { teks } = useSiteSettings()
  const nominalDefault = parseNominalIuran(teks('kas_nominal_default', '20000'))
  const [bulan, setBulan] = useState(bulanSekarang())
  const [mengunduh, setMengunduh] = useState(false)
  const [gagal, setGagal] = useState<string | null>(null)
  const [berhasil, setBerhasil] = useState<string | null>(null)

  const muatData = useCallback(async (bulanPilih: string): Promise<LaporanKasData> => {
    const [tRes, iRes, pRes] = await Promise.all([
      supabase
        .from('kas_transaksi')
        .select('id, jenis, jumlah, keterangan, tanggal, anggota_id, bulan')
        .order('tanggal', { ascending: true }),
      supabase
        .from('kas_iuran')
        .select('anggota_id, jumlah, status')
        .eq('bulan', bulanPilih),
      supabase.from('profiles').select('id, nama').order('nama', { ascending: true }),
    ])
    if (tRes.error) throw tRes.error
    if (iRes.error) throw iRes.error
    if (pRes.error) throw pRes.error
    const semua = (tRes.data ?? []) as TransaksiIuran[]
    const awalBulan = `${bulanPilih}-01`
    const akhirBulan = `${bulanPilih}-31`
    const sebelum = semua.filter((t) => t.tanggal < awalBulan)
    const dalamBulan = semua.filter(
      (t) => t.tanggal >= awalBulan && t.tanggal <= akhirBulan,
    )
    const jumlahJenis = (daftar: TransaksiIuran[], jenis: 'masuk' | 'keluar') =>
      daftar
        .filter((t) => t.jenis === jenis)
        .reduce((s, t) => s + t.jumlah, 0)
    const saldoAwal = jumlahJenis(sebelum, 'masuk') - jumlahJenis(sebelum, 'keluar')
    const totalMasuk = jumlahJenis(dalamBulan, 'masuk')
    const totalKeluar = jumlahJenis(dalamBulan, 'keluar')
    const petaIuran = new Map(
      ((iRes.data ?? []) as IuranRow[]).map((r) => [r.anggota_id, r]),
    )
    const iuran = ((pRes.data ?? []) as ProfileRow[]).map((p) => {
      const row = petaIuran.get(p.id)
      const nominal = row?.jumlah ?? nominalDefault
      const totalBayar = totalBayarIuran(p.id, bulanPilih, semua)
      return {
        nama: p.nama,
        nominal,
        totalBayar,
        kurang: kurangIuran(totalBayar, nominal),
        status: statusIuran(totalBayar, nominal),
      }
    })
    return {
      bulan: bulanPilih,
      saldoAwal,
      totalMasuk,
      totalKeluar,
      saldoAkhir: saldoAwal + totalMasuk - totalKeluar,
      transaksi: dalamBulan.map((t) => ({
        tanggal: t.tanggal,
        keterangan: t.keterangan,
        jenis: t.jenis === 'masuk' ? 'masuk' : 'keluar',
        jumlah: t.jumlah,
      })),
      iuran,
      dibuat: new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date()),
    }
  }, [nominalDefault])

  if (!bolehUbah) return null

  async function unduhLaporan() {
    setMengunduh(true)
    setGagal(null)
    setBerhasil(null)
    try {
      const data = await muatData(bulan)
      // Lazy-load SheetJS hanya saat admin mengunduh laporan.
      const XLSX = await import('xlsx')
      const wb = buildLaporanWorkbook(XLSX, data)
      const namaFile = namaFileLaporanKas(bulan)
      XLSX.writeFile(wb, namaFile)
      setBerhasil(`Laporan ${labelBulan(bulan)} berhasil diunduh (${namaFile}).`)
    } catch (err) {
      setGagal(err instanceof Error ? err.message : 'Gagal mengunduh laporan.')
    } finally {
      setMengunduh(false)
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="laporan-bulan" className="text-sm font-semibold">
          Bulan laporan
        </label>
        <input
          id="laporan-bulan"
          type="month"
          value={bulan}
          onChange={(e) => setBulan(e.target.value || bulanSekarang())}
          className="min-h-[44px] rounded-xl border border-white/70 bg-white/70 px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--teal)]"
        />
        <Button onClick={() => void unduhLaporan()} disabled={mengunduh}>
          {mengunduh ? (
            <>
              <Download className="h-5 w-5" /> Menyiapkan Excel...
            </>
          ) : (
            <>
              <FileSpreadsheet className="h-5 w-5" /> Unduh laporan (Excel)
            </>
          )}
        </Button>
      </div>
      {gagal && (
        <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {gagal}
        </p>
      )}
      {berhasil && (
        <p role="status" className="mt-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {berhasil}
        </p>
      )}
    </div>
  )
}
