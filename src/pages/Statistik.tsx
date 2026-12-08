import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BarChart3, ClipboardList } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import {
  Badge,
  Card,
  EmptyState,
  LoadingSpinner,
  NotConfigured,
  PageHeader,
} from '../components/ui'
import { BilahPersen } from '../components/GrafikStatistik'
import { muatStatistik, type DataStatistik } from '../lib/statistik'

export default function StatistikPage() {
  const { notConfigured } = useAuth()
  const [data, setData] = useState<DataStatistik | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [gagal, setGagal] = useState(false)

  useEffect(() => {
    if (notConfigured) return
    let alive = true
    void muatStatistik().then((d) => {
      if (!alive) return
      if (!d) {
        setGagal(true)
      } else {
        setData(d)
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
        description="Ringkasan angka sekolah: penyelesaian tugas dan hasil polling. Data yang sama dengan yang sudah bisa dilihat pengelola di dashboard masing-masing."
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
