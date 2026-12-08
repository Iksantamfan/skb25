import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BarChart3, ClipboardList, Wallet } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import {
  Badge,
  Card,
  EmptyState,
  LoadingSpinner,
  NotConfigured,
  PageHeader,
} from '../components/ui'
import {
  BilahPersen,
  Donat,
  GrafikBatangKelompok,
} from '../components/GrafikStatistik'
import {
  barisKasPerBulan,
  labelBulan,
  labelBulanSingkat,
  muatStatistik,
  type DataStatistik,
} from '../lib/statistik'
import { LABEL_STATUS_IURAN, type StatusIuran } from '../lib/kas'

function formatRupiah(n: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(n)
}

const TONE_STATUS: Record<StatusIuran, 'green' | 'amber' | 'red'> = {
  lunas: 'green',
  cicil: 'amber',
  belum: 'red',
}

const WARNA_LUNAS = '#0d9488'
const WARNA_CICIL = '#f59e0b'
const WARNA_BELUM = '#f43f5e'

export default function StatistikPage() {
  const { notConfigured } = useAuth()
  const [data, setData] = useState<DataStatistik | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [gagal, setGagal] = useState(false)
  const [bulanKas, setBulanKas] = useState<string | null>(null)

  useEffect(() => {
    if (notConfigured) return
    let alive = true
    void muatStatistik().then((d) => {
      if (!alive) return
      if (!d) {
        setGagal(true)
      } else {
        setData(d)
        setBulanKas(d.kas.bulanTerbaru)
      }
      setMemuat(false)
    })
    return () => {
      alive = false
    }
  }, [notConfigured])

  if (notConfigured) return <NotConfigured />

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Statistik"
        description="Ringkasan angka kelas: kas, penyelesaian tugas, dan hasil polling. Data yang sama dengan yang sudah bisa dilihat pengelola di dashboard masing-masing."
      />

      {memuat && <LoadingSpinner label="Memuat statistik..." />}
      {gagal && (
        <EmptyState
          title="Gagal memuat statistik"
          description="Coba muat ulang halaman. Kalau masih gagal, periksa koneksi internet kamu."
        />
      )}

      {!memuat && !gagal && data && (
        <>
          {/* ---------- KAS ---------- */}
          <Card>
            <div className="mb-4 flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 shadow-sm ring-1 ring-white/70">
                <Wallet className="h-4 w-4" />
              </span>
              <h2 className="text-base font-bold">Kas</h2>
            </div>

            {data.kas.perBulan.length === 0 ? (
              <EmptyState
                title="Belum ada data iuran"
                description="Data iuran akan muncul di sini setelah bendahara mencatat iuran bulanan."
              />
            ) : (
              <div className="flex flex-col gap-5">
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-2xl border border-white/60 bg-[var(--surface-muted)] p-3">
                    <p className="text-xs font-semibold text-[var(--text-muted)]">
                      Terkumpul
                    </p>
                    <p className="mt-0.5 font-display text-lg font-extrabold text-[var(--teal)] md:text-xl">
                      {formatRupiah(data.kas.totalTerkumpul)}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/60 bg-[var(--surface-muted)] p-3">
                    <p className="text-xs font-semibold text-[var(--text-muted)]">
                      Belum Dibayar
                    </p>
                    <p className="mt-0.5 font-display text-lg font-extrabold text-rose-600 md:text-xl">
                      {formatRupiah(data.kas.totalBelumDibayar)}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/60 bg-[var(--surface-muted)] p-3">
                    <p className="text-xs font-semibold text-[var(--text-muted)]">
                      Total Tagihan
                    </p>
                    <p className="mt-0.5 font-display text-lg font-extrabold md:text-xl">
                      {formatRupiah(data.kas.totalTagihan)}
                    </p>
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 text-sm font-bold">
                    Iuran per bulan (jumlah anak)
                  </h3>
                  <GrafikBatangKelompok
                    label={data.kas.perBulan.map((b) =>
                      labelBulanSingkat(b.bulan),
                    )}
                    seri={[
                      {
                        nama: 'Lunas',
                        warna: WARNA_LUNAS,
                        nilai: data.kas.perBulan.map((b) => b.lunas),
                      },
                      {
                        nama: 'Cicil',
                        warna: WARNA_CICIL,
                        nilai: data.kas.perBulan.map((b) => b.cicil),
                      },
                      {
                        nama: 'Belum',
                        warna: WARNA_BELUM,
                        nilai: data.kas.perBulan.map((b) => b.belum),
                      },
                    ]}
                  />
                </div>

                <div>
                  <h3 className="mb-2 text-sm font-bold">
                    Terkumpul vs Belum Dibayar
                  </h3>
                  <Donat
                    segmen={[
                      {
                        nama: 'Terkumpul',
                        warna: WARNA_LUNAS,
                        nilai: data.kas.totalTerkumpul,
                      },
                      {
                        nama: 'Belum Dibayar',
                        warna: WARNA_BELUM,
                        nilai: data.kas.totalBelumDibayar,
                      },
                    ]}
                    nilaiTengah={
                      data.kas.totalTagihan > 0
                        ? `${Math.round((data.kas.totalTerkumpul / data.kas.totalTagihan) * 100)}%`
                        : '0%'
                    }
                    labelTengah="terkumpul"
                  />
                </div>

                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold">
                      Status per anak
                    </h3>
                    <label className="flex items-center gap-2 text-sm">
                      <span className="text-[var(--text-muted)]">Bulan</span>
                      <select
                        value={bulanKas ?? ''}
                        onChange={(e) => setBulanKas(e.target.value)}
                        className="rounded-full border border-white/70 bg-white/70 px-3 py-1.5 text-sm font-semibold backdrop-blur"
                        aria-label="Pilih bulan iuran"
                      >
                        {data.kas.perBulan.map((b) => (
                          <option key={b.bulan} value={b.bulan}>
                            {labelBulan(b.bulan)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {bulanKas && (
                    <div className="overflow-x-auto rounded-2xl border border-white/60">
                      <table className="w-full min-w-80 text-sm">
                        <thead>
                          <tr className="bg-[var(--surface-muted)] text-left text-[var(--text-muted)]">
                            <th className="px-3 py-2 font-semibold">Nama</th>
                            <th className="px-3 py-2 font-semibold">Status</th>
                            <th className="px-3 py-2 text-right font-semibold">
                              Dibayar
                            </th>
                            <th className="px-3 py-2 text-right font-semibold">
                              Kurang
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {barisKasPerBulan(
                            data.iuran,
                            data.transaksi,
                            data.anggota,
                            bulanKas,
                          ).map((row) => (
                            <tr
                              key={row.member_id}
                              className="border-t border-white/60"
                            >
                              <td className="px-3 py-2 font-semibold">
                                {row.nama}
                              </td>
                              <td className="px-3 py-2">
                                <Badge tone={TONE_STATUS[row.status]}>
                                  {LABEL_STATUS_IURAN[row.status]}
                                </Badge>
                              </td>
                              <td className="px-3 py-2 text-right">
                                {formatRupiah(row.total)}
                              </td>
                              <td className="px-3 py-2 text-right">
                                {formatRupiah(row.kurang)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <p className="mt-2 text-sm text-[var(--text-muted)]">
                    Sama seperti halaman Kas: status dihitung dari pembayaran
                    yang tercatat bendahara.
                  </p>
                </div>
              </div>
            )}
          </Card>

          {/* ---------- TUGAS ---------- */}
          <Card>
            <div className="mb-4 flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-teal-100 text-[var(--teal)] shadow-sm ring-1 ring-white/70">
                <ClipboardList className="h-4 w-4" />
              </span>
              <h2 className="text-base font-bold">Tugas</h2>
              <span className="ml-auto font-display text-2xl font-extrabold text-[var(--teal)]">
                {data.rataTugas}%
              </span>
              <span className="text-sm text-[var(--text-muted)]">
                rata-rata selesai
              </span>
            </div>

            {data.tugas.length === 0 ? (
              <EmptyState
                title="Belum ada tugas aktif"
                description="Tugas yang dibuat pengurus akan muncul di sini beserta penyelesaiannya."
              />
            ) : (
              <ul className="flex flex-col gap-4">
                {data.tugas.map((t) => (
                  <li key={t.tugas_id}>
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="min-w-0 text-sm font-bold">
                        {t.judul}
                        <span className="ml-2 font-normal text-[var(--text-muted)]">
                          {t.mapel}
                        </span>
                      </p>
                      <p className="shrink-0 text-sm font-semibold">
                        {t.jumlah}/{t.total} · {t.persen}%
                      </p>
                    </div>
                    <div className="mt-1.5">
                      <BilahPersen
                        persen={t.persen}
                        label={`${t.judul}: ${t.jumlah} dari ${t.total} sudah mengerjakan (${t.persen}%)`}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-4 text-sm text-[var(--text-muted)]">
              Lihat siapa yang sudah mengerjakan di{' '}
              <Link
                to="/dashboard/tugas"
                className="font-semibold text-[var(--teal)]"
              >
                halaman Tugas
              </Link>
              .
            </p>
          </Card>

          {/* ---------- POLLING ---------- */}
          <Card>
            <div className="mb-4 flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-sky-100 text-[var(--teal)] shadow-sm ring-1 ring-white/70">
                <BarChart3 className="h-4 w-4" />
              </span>
              <h2 className="text-base font-bold">Polling</h2>
              <span className="ml-auto text-sm text-[var(--text-muted)]">
                {data.pollingAktif} polling aktif
              </span>
            </div>

            {data.polling.length === 0 ? (
              <EmptyState
                title="Belum ada polling"
                description="Hasil polling akan muncul di sini setelah pengurus membuat polling."
              />
            ) : (
              <ul className="flex flex-col gap-5">
                {data.polling.map((p) => (
                  <li
                    key={p.id}
                    className="rounded-2xl border border-white/60 bg-[var(--surface-muted)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold">{p.judul}</p>
                      <Badge tone={p.ditutup ? 'slate' : 'green'}>
                        {p.ditutup ? 'Ditutup' : 'Aktif'}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                      {p.totalSuara} suara
                    </p>
                    <ul className="mt-3 flex flex-col gap-3">
                      {p.opsi.map((o) => (
                        <li key={o.id}>
                          <div className="flex items-baseline justify-between gap-3 text-sm">
                            <span className="min-w-0 font-semibold">
                              {o.teks}
                            </span>
                            <span className="shrink-0 text-[var(--text-muted)]">
                              {o.jumlah} suara · {o.persen}%
                            </span>
                          </div>
                          <div className="mt-1">
                            <BilahPersen
                              persen={o.persen}
                              warna="#0284c7"
                              label={`${o.teks}: ${o.jumlah} suara (${o.persen}%)`}
                            />
                          </div>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  )
}
