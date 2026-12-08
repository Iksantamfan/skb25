import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { CalendarDays, ChevronDown, Printer, Users } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useSiteSettings } from '../../lib/useSiteSettings'
import { hariMingguWIB } from '../../lib/waktu'
import type { Piket, Profile } from '../../lib/types'
import { Badge, EmptyState, LoadingSpinner } from '../ui'
import { SectionHeading } from './shared'

// Pemetaan hari mengikuti data: 1 Senin, 2 Selasa, 3 Rabu, 4 Kamis, 5 Jumat.
const HARI_NAMA = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat']

// Daftar panjang diringkas; baru dibuka penuh bila diminta.
const BATAS_RINGKAS = 10

function isStandalone(): boolean {
  // PWA iPhone (mode standalone iOS) memblokir window.print() — tidak
  // memunculkan apa pun. Dari PWA, cetak lewat tab Safari baru.
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  )
}

function hariIni(): number | null {
  const hari = hariMingguWIB()
  return hari >= 1 && hari <= 5 ? hari : null
}

export default function PiketSection() {
  const { teks } = useSiteSettings()
  const [rows, setRows] = useState<Piket[]>([])
  const [profil, setProfil] = useState<Pick<Profile, 'id' | 'nama'>[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [buka, setBuka] = useState<Set<number>>(new Set())
  const reduceMotion = useReducedMotion()

  // Saat halaman /piket aktif, tandai body supaya print hanya mencetak
  // tabel piket (lihat @media print di index.css).
  useEffect(() => {
    document.body.classList.add('cetak-piket')
    return () => {
      document.body.classList.remove('cetak-piket')
    }
  }, [])

  const tanggalCetak = useMemo(
    () =>
      new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date()),
    [],
  )

  const muat = useCallback(async () => {
    setStatus('loading')
    const [piketRes, profilRes] = await Promise.all([
      supabase.from('piket').select('*').order('hari', { ascending: true }),
      supabase.from('profiles').select('id, nama').order('nama', { ascending: true }),
    ])
    if (piketRes.error || profilRes.error) {
      setRows([])
      setProfil([])
      setStatus('error')
      return
    }
    setRows((piketRes.data ?? []) as Piket[])
    setProfil((profilRes.data ?? []) as Pick<Profile, 'id' | 'nama'>[])
    setStatus('ready')
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  // Mode cetak (?cetak=1): dibuka dari PWA lewat tab Safari baru — panggil
  // window.print() sekali setelah data selesai dimuat.
  const sudahCetakRef = useRef(false)
  useEffect(() => {
    if (sudahCetakRef.current) return
    if (typeof window === 'undefined') return
    if (new URLSearchParams(window.location.search).get('cetak') !== '1') return
    if (status !== 'ready') return
    sudahCetakRef.current = true
    const t = window.setTimeout(() => window.print(), 600)
    return () => window.clearTimeout(t)
  }, [status])

  // Tombol Print: di browser biasa langsung window.print(); di PWA
  // (standalone) buka tampilan cetak di tab baru (Safari) yang auto-print.
  const cetak = useCallback(() => {
    if (isStandalone()) {
      window.open('/piket?cetak=1', '_blank', 'noopener')
    } else {
      window.print()
    }
  }, [])

  const namaById = useMemo(() => {
    const map = new Map<string, string>()
    for (const p of profil) map.set(p.id, p.nama)
    return map
  }, [profil])

  const perHari = useMemo(() => {
    const map = new Map<number, string[]>()
    for (let h = 1; h <= 5; h++) map.set(h, [])
    for (const row of rows) {
      const list = map.get(row.hari)
      if (list) list.push(namaById.get(row.anggota_id) ?? 'Anggota tidak ditemukan')
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.localeCompare(b, 'id-ID'))
    }
    return map
  }, [rows, namaById])

  const hariIniNum = hariIni()

  // Jumlah baris terbanyak di antara Senin–Kamis (Jumat = "Semua Murid"
  // satu sel yang merentang semua baris di tabel cetak).
  const maksBaris = useMemo(
    () => Math.max(0, ...[1, 2, 3, 4].map((h) => (perHari.get(h) ?? []).length)),
    [perHari],
  )

  const alihBuka = (hari: number) => {
    setBuka((sebelum) => {
      const baru = new Set(sebelum)
      if (baru.has(hari)) baru.delete(hari)
      else baru.add(hari)
      return baru
    })
  }

  const animasi = reduceMotion
    ? {}
    : { initial: { opacity: 0, y: 12 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true } }

  return (
    <section id="piket" className="py-6 text-[var(--text)] sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="piket-layar">
        <SectionHeading
          eyebrow={teks('piket_eyebrow', 'Jadwal Piket')}
          title={teks('piket_title', 'Jadwal Piket Kebersihan')}
          description={teks('piket_desc', 'Petugas kebersihan kelas harian')}
        />

        {status === 'loading' ? (
          <LoadingSpinner label="Memuat jadwal piket..." />
        ) : status === 'error' ? (
          <div className="mt-6">
            <EmptyState
              icon={<Users className="h-8 w-8 text-sky-600" aria-hidden="true" />}
              title="Jadwal piket belum bisa ditampilkan"
              description="Periksa koneksi lalu coba lagi."
              action={
                <button
                  type="button"
                  onClick={() => void muat()}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 transition-colors hover:border-sky-300"
                >
                  Coba lagi
                </button>
              }
            />
          </div>
        ) : rows.length === 0 ? (
          <div className="mt-6">
            <EmptyState
              icon={<Users className="h-8 w-8 text-sky-600" aria-hidden="true" />}
              title="Belum ada jadwal piket"
              description="Jadwal piket akan muncul di sini setelah ditambahkan."
            />
          </div>
        ) : (
          <motion.div {...animasi} transition={{ duration: 0.35 }}>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {HARI_NAMA.map((nama, i) => {
                const h = i + 1
                const isJumat = h === 5
                const isToday = hariIniNum === h
                const daftar = perHari.get(h) ?? []
                const diringkas = daftar.length > BATAS_RINGKAS
                const dibuka = buka.has(h)
                const tampil = diringkas && !dibuka ? daftar.slice(0, BATAS_RINGKAS) : daftar
                return (
                  <div
                    key={nama}
                    className={`glass p-5 ${isToday ? 'ring-2 ring-teal-700' : ''}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
                        <CalendarDays className="h-4 w-4 text-teal-700" aria-hidden="true" />
                        {nama}
                      </h3>
                      <span className="flex items-center gap-2">
                        {isJumat ? (
                          <Badge tone="blue">Semua murid</Badge>
                        ) : (
                          <Badge tone="blue">{daftar.length} orang</Badge>
                        )}
                        {isToday ? <Badge tone="amber">Hari ini</Badge> : null}
                      </span>
                    </div>
                    {isJumat ? (
                      <div className="mt-3">
                        <p className="flex items-center gap-2 rounded-xl bg-white/50 px-3 py-2.5 text-sm font-medium text-[var(--text)]">
                          <Users
                            className="h-4 w-4 shrink-0 text-teal-700"
                            aria-hidden="true"
                          />
                          Semua Murid
                        </p>
                        <p className="mt-2 text-sm text-[var(--text-muted)]">
                          Seluruh siswa bertugas piket hari ini.
                        </p>
                      </div>
                    ) : daftar.length === 0 ? (
                      <p className="mt-3 text-sm text-[var(--text-muted)]">Belum ada petugas.</p>
                    ) : diringkas && !dibuka ? (
                      <div className="mt-3">
                        <p className="rounded-xl bg-white/50 px-3 py-2.5 text-sm font-medium text-[var(--text)]">
                          Semua anggota ({daftar.length} orang)
                        </p>
                        <button
                          type="button"
                          onClick={() => alihBuka(h)}
                          aria-expanded={dibuka}
                          className="mt-2 inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-teal-700 hover:bg-white/50"
                        >
                          <ChevronDown className="h-4 w-4" aria-hidden="true" />
                          Lihat daftar nama
                        </button>
                      </div>
                    ) : (
                      <>
                        <ol className="mt-3 space-y-2">
                          {tampil.map((namaAnggota, idx) => (
                            <li
                              key={`${namaAnggota}-${idx}`}
                              className="flex items-center gap-2 rounded-xl bg-white/50 px-3 py-2.5 text-sm font-medium text-[var(--text)]"
                            >
                              <span className="w-6 shrink-0 text-right font-bold tabular-nums text-teal-700">
                                {idx + 1}.
                              </span>
                              <span className="min-w-0 flex-1 truncate">{namaAnggota}</span>
                            </li>
                          ))}
                        </ol>
                        {diringkas && dibuka ? (
                          <button
                            type="button"
                            onClick={() => alihBuka(h)}
                            aria-expanded={dibuka}
                            className="mt-2 inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-teal-700 hover:bg-white/50"
                          >
                            <ChevronDown
                              className="h-4 w-4 rotate-180"
                              aria-hidden="true"
                            />
                            Sembunyikan daftar
                          </button>
                        ) : null}
                      </>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Tombol Print di bawah daftar piket. */}
            <div className="no-print mt-6">
              <button
                type="button"
                onClick={cetak}
                aria-label="Print jadwal piket seminggu"
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-white/70 bg-white/60 px-4 text-sm font-semibold text-[var(--text)] shadow-sm transition hover:bg-white/85"
              >
                <Printer className="h-4 w-4 text-[var(--teal)]" aria-hidden="true" />
                Print Piket
              </button>
            </div>
          </motion.div>
        )}
        </div>

        {/* Tabel piket seminggu — hanya tampil saat print (lihat @media print di index.css). */}
        <div className="piket-print" aria-hidden="true">
          <h1>Jadwal Piket — SKB 25</h1>
          <p>Dicetak pada {tanggalCetak} · skb25.my.id</p>
          <table>
            <thead>
              <tr>
                <th>No.</th>
                {HARI_NAMA.map((nama) => (
                  <th key={nama}>{nama}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: maksBaris }, (_, i) => (
                <tr key={i}>
                  <td className="piket-print-no">{i + 1}</td>
                  {[1, 2, 3, 4].map((h) => {
                    const daftar = perHari.get(h) ?? []
                    return <td key={h}>{daftar[i] ?? ''}</td>
                  })}
                  {i === 0 ? (
                    <td rowSpan={maksBaris} className="piket-print-jumat">
                      <strong>Semua Murid</strong>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}
