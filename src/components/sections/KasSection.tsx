import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle, Search, Users, Wallet } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useSiteSettings } from '../../lib/useSiteSettings'
import {
  bulanSekarang,
  formatTanggalPanjang,
  kurangIuran,
  labelBulan,
  parseNominalIuran,
  riwayatIuran,
  statusIuran,
  tglBayarTerakhirIuran,
  totalBayarIuran,
  type TransaksiIuran,
} from '../../lib/kas'
import type { KasIuran } from '../../lib/types'
import { Badge, EmptyState, LoadingSpinner, SearchInput } from '../ui'
import { SectionHeading } from './shared'
import TargetKasProgress from '../TargetKasProgress'
import RiwayatIuranModal from '../RiwayatIuranModal'

function formatRp(nilai: number): string {
  return `Rp${nilai.toLocaleString('id-ID')}`
}

function formatTanggal(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

interface AnggotaRow {
  id: string
  nama: string
}

export default function KasSection() {
  const { teks } = useSiteSettings()
  // Nominal bawaan untuk anggota yang belum tercatat (bisa di-set admin).
  const nominalDefault = parseNominalIuran(teks('kas_nominal_default', '20000'))
  const [bulan, setBulan] = useState(bulanSekarang())
  const [transaksi, setTransaksi] = useState<TransaksiIuran[]>([])
  const [iuran, setIuran] = useState<KasIuran[]>([])
  const [anggota, setAnggota] = useState<AnggotaRow[]>([])
  const [memuat, setMemuat] = useState(true)
  const [gagal, setGagal] = useState<string | null>(null)
  const [cari, setCari] = useState('')
  const [riwayatNama, setRiwayatNama] = useState<AnggotaRow | null>(null)

  const muat = useCallback(async () => {
    setMemuat(true)
    setGagal(null)
    const [resTransaksi, resIuran, resAnggota] = await Promise.all([
      supabase
        .from('kas_transaksi')
        .select('id, jenis, jumlah, keterangan, tanggal, anggota_id, bulan')
        .order('tanggal', { ascending: false }),
      supabase
        .from('kas_iuran')
        .select('id, anggota_id, bulan, jumlah, status'),
      supabase.from('profiles').select('id, nama, jabatan').order('nama', { ascending: true }),
    ])
    if (resTransaksi.error || resIuran.error || resAnggota.error) {
      const pesan = resTransaksi.error ?? resIuran.error ?? resAnggota.error
      setGagal(`Data kas belum bisa dimuat: ${pesanError(pesan)}`)
      setTransaksi([])
      setIuran([])
      setAnggota([])
    } else {
      setTransaksi((resTransaksi.data ?? []) as TransaksiIuran[])
      setIuran((resIuran.data ?? []) as KasIuran[])
      // Wali Kelas BUKAN siswa: jangan masuk daftar iuran (dulu dia ikut
      // terhitung "Belum Bayar" Rp 20.000 dan total jadi Rp 480.000).
      setAnggota(
        ((resAnggota.data ?? []) as { id: string; nama: string; jabatan?: string | null }[])
          .filter((a) => (a.jabatan ?? '').trim().toLowerCase() !== 'wali kelas')
          .map((a) => ({ id: a.id, nama: a.nama })),
      )
    }
    setMemuat(false)
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  // Pilihan bulan: semua bulan yang ada di kas_iuran + bulan berjalan.
  const pilihanBulan = useMemo(() => {
    const set = new Set<string>(iuran.map((r) => r.bulan))
    set.add(bulanSekarang())
    return [...set].sort((a, b) => b.localeCompare(a))
  }, [iuran])

  // Nominal per anggota untuk bulan yang dipilih (dari baris kas_iuran,
  // fallback ke nominal bawaan bila belum tercatat).
  const nominalPerAnggota = useMemo(() => {
    const peta = new Map<string, number>()
    for (const a of anggota) {
      const baris = iuran.find((r) => r.anggota_id === a.id && r.bulan === bulan)
      peta.set(a.id, baris?.jumlah ?? nominalDefault)
    }
    return peta
  }, [anggota, iuran, bulan, nominalDefault])

  // Status turunan per anggota — SATU sumber kebenaran untuk semua tampilan
  // kas (publik + admin): total transaksi iuran bulan itu vs nominal.
  const statusPerAnggota = useMemo(() => {
    const peta = new Map<
      string,
      { total: number; nominal: number; status: ReturnType<typeof statusIuran>; kurang: number; tglTerakhir: string | null }
    >()
    for (const a of anggota) {
      const nominal = nominalPerAnggota.get(a.id) ?? nominalDefault
      const total = totalBayarIuran(a.id, bulan, transaksi)
      peta.set(a.id, {
        total,
        nominal,
        status: statusIuran(total, nominal),
        kurang: kurangIuran(total, nominal),
        tglTerakhir: tglBayarTerakhirIuran(a.id, bulan, transaksi),
      })
    }
    return peta
  }, [anggota, nominalPerAnggota, bulan, transaksi, nominalDefault])

  const jumlahLunas = useMemo(
    () => [...statusPerAnggota.values()].filter((s) => s.status === 'lunas').length,
    [statusPerAnggota],
  )
  const jumlahCicil = useMemo(
    () => [...statusPerAnggota.values()].filter((s) => s.status === 'cicil').length,
    [statusPerAnggota],
  )
  const jumlahBelum = useMemo(
    () => [...statusPerAnggota.values()].filter((s) => s.status === 'belum').length,
    [statusPerAnggota],
  )
  const totalTerkumpul = useMemo(
    () => [...statusPerAnggota.values()].reduce((s, v) => s + v.total, 0),
    [statusPerAnggota],
  )
  const totalBelumDibayar = useMemo(
    () => [...statusPerAnggota.values()].reduce((s, v) => s + v.kurang, 0),
    [statusPerAnggota],
  )

  // Saldo kas keseluruhan (semua transaksi, semua waktu).
  const totalMasuk = useMemo(
    () => transaksi.filter((t) => t.jenis === 'masuk').reduce((s, t) => s + t.jumlah, 0),
    [transaksi],
  )
  const totalKeluar = useMemo(
    () => transaksi.filter((t) => t.jenis === 'keluar').reduce((s, t) => s + t.jumlah, 0),
    [transaksi],
  )

  const transaksiTerbaru = useMemo(() => transaksi.slice(0, 5), [transaksi])

  const anggotaTampil = useMemo(() => {
    const kata = cari.trim().toLowerCase()
    if (!kata) return anggota
    return anggota.filter((a) => a.nama.toLowerCase().includes(kata))
  }, [anggota, cari])

  // Riwayat anggota yang modalnya dibuka (dikelompokkan per bulan).
  const riwayatTerpilih = useMemo(() => {
    if (!riwayatNama) return []
    const nominalPerBulan = new Map<string, number>()
    for (const r of iuran) {
      if (r.anggota_id === riwayatNama.id) nominalPerBulan.set(r.bulan, r.jumlah)
    }
    return riwayatIuran(riwayatNama.id, transaksi, nominalPerBulan, nominalDefault)
  }, [riwayatNama, iuran, transaksi, nominalDefault])

  return (
    <section id="kas" aria-label="Kas kelas" className="scroll-mt-20 py-6 sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.4 }}
        >
          <SectionHeading
            eyebrow={teks('kas_eyebrow', 'Kas Kelas')}
            title={teks('kas_title', 'Kas Kelas')}
            description={teks('kas_desc', 'Iuran bulan {bulan}, dihitung langsung dari catatan bendahara.', { bulan: labelBulan(bulan) })}
          />

          {memuat && (
            <div className="mt-6">
              <LoadingSpinner label="Memuat kas..." />
            </div>
          )}

          {!memuat && gagal && (
            <div className="mt-6">
              <EmptyState
                icon={<Wallet className="h-8 w-8 text-red-500" aria-hidden />}
                title="Kas belum bisa dimuat"
                description={gagal}
                action={
                  <button
                    type="button"
                    onClick={() => void muat()}
                    className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-sky-300"
                  >
                    Coba lagi
                  </button>
                }
              />
            </div>
          )}

          {!memuat && !gagal && (
            <>
              {/* Ringkasan bulan yang dipilih */}
              <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
                <div className="glass p-5">
                  <p className="flex items-center gap-2 text-sm font-medium text-[var(--text-muted)]">
                    <Wallet className="h-4 w-4 text-teal-700" aria-hidden />
                    Terkumpul
                  </p>
                  <p className="mt-2 font-display text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
                    {formatRp(totalTerkumpul)}
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-muted)]">
                    Iuran {labelBulan(bulan)}
                  </p>
                </div>

                <div className="glass p-5">
                  <p className="flex items-center gap-2 text-sm font-medium text-[var(--text-muted)]">
                    <Wallet className="h-4 w-4 text-teal-700" aria-hidden />
                    Saldo Kas
                  </p>
                  <p className="mt-2 font-display text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
                    {formatRp(totalMasuk - totalKeluar)}
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-muted)]">
                    Masuk {formatRp(totalMasuk)} · Keluar {formatRp(totalKeluar)}
                  </p>
                </div>

                <div className="glass p-5">
                  <p className="flex items-center gap-2 text-sm font-medium text-[var(--text-muted)]">
                    <Users className="h-4 w-4 text-teal-700" aria-hidden />
                    Lunas
                  </p>
                  <p className="mt-2 font-display text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
                    {jumlahLunas} / {anggota.length}
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-muted)]">
                    {jumlahCicil} cicil · {jumlahBelum} belum bayar
                  </p>
                </div>

                <div className="glass p-5">
                  <p className="flex items-center gap-2 text-sm font-medium text-[var(--text-muted)]">
                    <Users className="h-4 w-4 text-amber-600" aria-hidden />
                    Cicil
                  </p>
                  <p className="mt-2 font-display text-2xl font-bold tracking-tight text-amber-700 sm:text-3xl">
                    {jumlahCicil} siswa
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-muted)]">
                    Sudah bayar sebagian
                  </p>
                </div>

                <div className="glass p-5">
                  <p className="flex items-center gap-2 text-sm font-medium text-[var(--text-muted)]">
                    <Users className="h-4 w-4 text-red-500" aria-hidden />
                    Belum Bayar
                  </p>
                  <p className="mt-2 font-display text-2xl font-bold tracking-tight text-red-600 sm:text-3xl">
                    {jumlahBelum} siswa
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-muted)]">
                    Belum ada pembayaran
                  </p>
                </div>

                <div className="glass p-5">
                  <p className="flex items-center gap-2 text-sm font-medium text-[var(--text-muted)]">
                    <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden />
                    Total Belum Dibayar
                  </p>
                  <p className="mt-2 font-display text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
                    {formatRp(totalBelumDibayar)}
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-muted)]">
                    Iuran {labelBulan(bulan)} yang belum lunas
                  </p>
                </div>
              </div>

              <div className="mt-6">
                <TargetKasProgress />
              </div>

              {/* Daftar iuran per anggota */}
              <div className="glass mt-6 p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="flex-1 font-display text-base font-bold text-[var(--text)]">
                    Iuran anggota
                  </h3>
                  <label className="sr-only" htmlFor="kas-bulan-publik">
                    Pilih bulan iuran
                  </label>
                  <select
                    id="kas-bulan-publik"
                    value={bulan}
                    onChange={(e) => setBulan(e.target.value)}
                    className="min-h-11 rounded-xl border border-white/70 bg-white/70 px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--teal)]"
                  >
                    {pilihanBulan.map((b) => (
                      <option key={b} value={b}>
                        {labelBulan(b)}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                  Nominal iuran {labelBulan(bulan)}: {formatRp(nominalDefault)} per siswa ·{' '}
                  {jumlahLunas} lunas, {jumlahCicil} cicil, {jumlahBelum} belum bayar.
                </p>
                <div className="mt-4">
                  <SearchInput
                    value={cari}
                    onChange={setCari}
                    placeholder="Cari nama siswa..."
                  />
                </div>

                {anggotaTampil.length === 0 ? (
                  <p className="mt-4 text-center text-sm text-[var(--text-muted)]">
                    Tidak ada siswa yang cocok dengan pencarian.
                  </p>
                ) : (
                  <>
                    {/* Tabel di PC */}
                    <div className="mt-4 hidden overflow-x-auto md:block">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-white/60 text-[var(--text-muted)]">
                            <th scope="col" className="w-12 py-2 pr-3 font-semibold">No</th>
                            <th scope="col" className="py-2 pr-3 font-semibold">Nama Siswa</th>
                            <th scope="col" className="py-2 pr-3 font-semibold">Tgl Bayar</th>
                            <th scope="col" className="py-2 text-right font-semibold">Jumlah</th>
                          </tr>
                        </thead>
                        <tbody>
                          {anggotaTampil.map((a, i) => {
                            const s = statusPerAnggota.get(a.id)
                            if (!s) return null
                            return (
                              <tr key={a.id} className="border-b border-white/50 align-top last:border-0">
                                <td className="py-3 pr-3 text-[var(--text-muted)]">{i + 1}</td>
                                <td className="py-3 pr-3">
                                  <span className="block font-semibold text-[var(--text)]">{a.nama}</span>
                                  {s.status === 'lunas' ? (
                                    <span className="mt-0.5 block text-sm font-semibold text-emerald-600">
                                      ✓ Pembayaran Terpenuhi
                                    </span>
                                  ) : s.status === 'cicil' ? (
                                    <span className="mt-0.5 block text-sm font-semibold text-amber-700">
                                      Cicil {formatRp(s.total)} dari {formatRp(s.nominal)} — Kurang: {formatRp(s.kurang)}
                                    </span>
                                  ) : (
                                    <span className="mt-0.5 block text-sm font-semibold text-red-500">
                                      Kurang: {formatRp(s.kurang)}
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setRiwayatNama(a)}
                                    className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-sky-700 underline-offset-2 hover:underline"
                                  >
                                    <Search className="h-3.5 w-3.5" aria-hidden />
                                    Klik untuk detail riwayat
                                  </button>
                                </td>
                                <td className="py-3 pr-3 whitespace-nowrap text-[var(--text-muted)]">
                                  {s.tglTerakhir ? formatTanggalPanjang(s.tglTerakhir) : '-'}
                                </td>
                                <td className="py-3 text-right font-bold whitespace-nowrap text-[var(--teal)]">
                                  {formatRp(s.total)}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                    {/* Kartu di HP */}
                    <ul className="mt-4 space-y-3 md:hidden">
                      {anggotaTampil.map((a, i) => {
                        const s = statusPerAnggota.get(a.id)
                        if (!s) return null
                        return (
                          <li
                            key={a.id}
                            className="rounded-[28px] border border-white/70 bg-white/50 p-4 backdrop-blur"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-sm text-[var(--text-muted)]">No {i + 1}</p>
                                <p className="font-semibold text-[var(--text)]">{a.nama}</p>
                                {s.status === 'lunas' ? (
                                  <p className="mt-0.5 text-sm font-semibold text-emerald-600">
                                    ✓ Pembayaran Terpenuhi
                                  </p>
                                ) : s.status === 'cicil' ? (
                                  <p className="mt-0.5 text-sm font-semibold text-amber-700">
                                    Cicil {formatRp(s.total)} dari {formatRp(s.nominal)} — Kurang: {formatRp(s.kurang)}
                                  </p>
                                ) : (
                                  <p className="mt-0.5 text-sm font-semibold text-red-500">
                                    Kurang: {formatRp(s.kurang)}
                                  </p>
                                )}
                                <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                                  Tgl Bayar: {s.tglTerakhir ? formatTanggalPanjang(s.tglTerakhir) : '-'}
                                </p>
                                <button
                                  type="button"
                                  onClick={() => setRiwayatNama(a)}
                                  className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-sky-700 underline-offset-2 hover:underline"
                                >
                                  <Search className="h-3.5 w-3.5" aria-hidden />
                                  Klik untuk detail riwayat
                                </button>
                              </div>
                              <p className="shrink-0 text-base font-bold whitespace-nowrap text-[var(--teal)]">
                                {formatRp(s.total)}
                              </p>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </>
                )}
              </div>

              <div className="mt-6">
                {transaksiTerbaru.length === 0 ? (
                  <EmptyState
                    icon={<Wallet className="h-8 w-8" aria-hidden />}
                    title="Belum ada transaksi kas"
                    description="Transaksi pemasukan dan pengeluaran kas akan tercatat di sini."
                  />
                ) : (
                  <div className="glass p-5">
                    <h3 className="text-base font-bold text-[var(--text)]">Transaksi terakhir</h3>
                    <ul className="mt-3">
                      {transaksiTerbaru.map((t, i) => (
                        <li
                          key={t.id}
                          className={`flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0 ${
                            i > 0 ? 'glass-divider' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[var(--text)]">
                              {t.keterangan ?? 'Tanpa keterangan'}
                            </p>
                            <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                              {formatTanggal(t.tanggal)}
                            </p>
                          </div>
                          <span className="flex shrink-0 flex-col items-end gap-1">
                            <span
                              className={`text-sm font-bold whitespace-nowrap ${
                                t.jenis === 'masuk' ? 'text-emerald-600' : 'text-red-500'
                              }`}
                            >
                              {t.jenis === 'masuk' ? '+' : '-'}
                              {formatRp(t.jumlah)}
                            </span>
                            <Badge tone={t.jenis === 'masuk' ? 'green' : 'red'}>
                              {t.jenis === 'masuk' ? 'Masuk' : 'Keluar'}
                            </Badge>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="glass-divider pt-3 text-sm text-[var(--text-muted)]">
                      Ringkasan transaksi: masuk {formatRp(totalMasuk)}, keluar{' '}
                      {formatRp(totalKeluar)}, saldo {formatRp(totalMasuk - totalKeluar)}.
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </motion.div>
      </div>

      {riwayatNama && (
        <RiwayatIuranModal
          nama={riwayatNama.nama}
          riwayat={riwayatTerpilih}
          onClose={() => setRiwayatNama(null)}
        />
      )}
    </section>
  )
}
