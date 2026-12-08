import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { CalendarDays, Printer } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useSiteSettings } from '../../lib/useSiteSettings'
import { hariMingguWIB, jamMenitWIB } from '../../lib/waktu'
import type { JadwalPelajaran } from '../../lib/types'
import { KELAS_PER_PAKET, labelPaketKelas, usePaketKelas, type Paket } from '../../lib/paket'
import PemilihPaketKelas from '../PemilihPaketKelas'
import { Badge, EmptyState, LoadingSpinner } from '../ui'
import { SectionHeading } from './shared'
import PerubahanJadwalBanner from '../PerubahanJadwalBanner'

const HARI_NAMA = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat']
const GESER_MIN = 60 // px: jarak geser minimal untuk pindah hari
const GESER_MAKS = 80 // px: batas offset visual saat drag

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

function formatJam(jam: string): string {
  return jam.slice(0, 5).replace(':', '.')
}

function menitDariJam(jam: string): number {
  const [j, m] = jam.slice(0, 5).split(':').map(Number)
  return j * 60 + m
}

function isIstirahat(mapel: string): boolean {
  const m = mapel.toLowerCase()
  return m.includes('istirahat') || m.includes('makan')
}

interface SlotGabung {
  id: string
  jamMulai: string
  jamSelesai: string
  mapel: string
  guru: string | null
  istirahat: boolean
}

/**
 * Gabung slot berurutan dengan mapel yang sama menjadi satu baris.
 * Contoh: IPA 11.00-11.40 + IPA 11.40-12.20 menjadi IPA 11.00-12.20.
 * Baris sudah diurutkan per jam_mulai sebelum digabung.
 */
function gabungSlot(rows: JadwalPelajaran[]): SlotGabung[] {
  const hasil: SlotGabung[] = []
  for (const row of rows) {
    const istirahat = isIstirahat(row.mapel)
    const terakhir = hasil[hasil.length - 1]
    if (
      terakhir &&
      terakhir.mapel.toLowerCase() === row.mapel.toLowerCase() &&
      terakhir.istirahat === istirahat &&
      menitDariJam(terakhir.jamSelesai) === menitDariJam(row.jam_mulai)
    ) {
      terakhir.jamSelesai = row.jam_selesai
    } else {
      hasil.push({
        id: row.id,
        jamMulai: row.jam_mulai,
        jamSelesai: row.jam_selesai,
        mapel: row.mapel,
        guru: row.guru,
        istirahat,
      })
    }
  }
  return hasil
}

export default function JadwalSection() {
  const { teks } = useSiteSettings()
  const { paket, kelas, aturPaket, aturKelas } = usePaketKelas()
  const labelKelas = labelPaketKelas(paket, kelas)
  const [rows, setRows] = useState<JadwalPelajaran[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [tab, setTab] = useState<number>(() => hariIni() ?? 1)
  const [arah, setArah] = useState<1 | -1>(1)
  const [geserX, setGeserX] = useState(0)
  const reduceMotion = useReducedMotion()
  const tabListRef = useRef<HTMLDivElement>(null)
  const geserRef = useRef({ aktif: false, x0: 0, y0: 0, horizontal: false, x: 0 })

  // Saat halaman /jadwal aktif, tandai body supaya print hanya mencetak
  // tabel jadwal (lihat @media print di index.css).
  useEffect(() => {
    document.body.classList.add('cetak-jadwal')
    return () => {
      document.body.classList.remove('cetak-jadwal')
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

  // ?paket=B&kelas=8 (mis. dari tautan cetak/notifikasi) mengalahkan
  // pilihan tersimpan. Dideklarasikan sebelum muat supaya pilihan dari
  // URL sudah dipakai saat fetch pertama selesai.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const p = params.get('paket')
    const k = params.get('kelas')
    if (p && (p === 'A' || p === 'B' || p === 'C')) {
      aturPaket(p as Paket)
      if (k && KELAS_PER_PAKET[p as Paket].includes(k)) aturKelas(k)
    } else if (k) {
      for (const pp of ['A', 'B', 'C'] as const) {
        if (KELAS_PER_PAKET[pp].includes(k)) {
          aturPaket(pp)
          aturKelas(k)
          break
        }
      }
    }
    // Sekali saat mount saja.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const muat = useCallback(async () => {
    setStatus('loading')
    const { data, error } = await supabase
      .from('jadwal_pelajaran')
      .select('*')
      .eq('paket', paket)
      .eq('kelas', kelas)
      .order('hari', { ascending: true })
      .order('jam_mulai', { ascending: true })
    if (error) {
      setRows([])
      setStatus('error')
      return
    }
    setRows((data ?? []) as JadwalPelajaran[])
    setStatus('ready')
  }, [paket, kelas])

  useEffect(() => {
    void muat()
  }, [muat])

  // Mode cetak (?cetak=1): dibuka dari PWA lewat tab Safari baru — panggil
  // window.print() sekali setelah data selesai dimuat. Jangan cetak
  // sebelum pilihan paket/kelas cocok dengan parameter URL (kalau ada),
  // supaya yang tercetak bukan jadwal kelas lain.
  const sudahCetakRef = useRef(false)
  useEffect(() => {
    if (sudahCetakRef.current) return
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    if (params.get('cetak') !== '1') return
    const p = params.get('paket')
    const k = params.get('kelas')
    if (p && p !== paket) return
    if (k && k !== kelas) return
    if (status !== 'ready') return
    sudahCetakRef.current = true
    const t = window.setTimeout(() => window.print(), 600)
    return () => window.clearTimeout(t)
  }, [status, paket, kelas])

  // Tombol Print: di browser biasa langsung window.print(); di PWA
  // (standalone) buka tampilan cetak di tab baru (Safari) yang auto-print.
  const cetak = useCallback(() => {
    if (isStandalone()) {
      window.open(`/jadwal?cetak=1&paket=${paket}&kelas=${kelas}`, '_blank', 'noopener')
    } else {
      window.print()
    }
  }, [paket, kelas])

  const perHari = useMemo(() => {
    const map = new Map<number, SlotGabung[]>()
    for (let h = 1; h <= 5; h++) {
      const list = rows.filter((row) => row.hari === h)
      map.set(h, gabungSlot(list))
    }
    return map
  }, [rows])

  // Grid mingguan untuk cetak: kolom = Jam + Senin–Jumat, baris = slot jam
  // unik (raw, tanpa gabung) supaya slot yang sama sejajar di semua hari.
  const gridSlot = useMemo(() => {
    const map = new Map<string, { mulai: string; selesai: string }>()
    for (const row of rows) {
      const k = `${row.jam_mulai}|${row.jam_selesai}`
      if (!map.has(k)) map.set(k, { mulai: row.jam_mulai, selesai: row.jam_selesai })
    }
    return [...map.values()].sort(
      (a, b) =>
        menitDariJam(a.mulai) - menitDariJam(b.mulai) ||
        menitDariJam(a.selesai) - menitDariJam(b.selesai),
    )
  }, [rows])

  const gridSel = useMemo(() => {
    const map = new Map<string, JadwalPelajaran>()
    for (const row of rows) {
      map.set(`${row.hari}|${row.jam_mulai}|${row.jam_selesai}`, row)
    }
    return map
  }, [rows])

  const hariIniNum = hariIni()
  const tampil = perHari.get(tab) ?? []
  // Jam pulang diambil dari jam selesai terakhir hari itu, bukan dari data.
  const jamPulang = tampil.length > 0 ? tampil[tampil.length - 1].jamSelesai : null

  const sekarang = useMemo(() => {
    if (hariIniNum !== tab) return null
    const { jam, menit: mnt } = jamMenitWIB()
    const menit = jam * 60 + mnt
    const slot = tampil.find(
      (s) => menitDariJam(s.jamMulai) <= menit && menit < menitDariJam(s.jamSelesai),
    )
    return slot ? slot.id : null
  }, [hariIniNum, tab, tampil])

  // Pindah hari, dijepit di Senin (1) .. Jumat (5), tanpa looping.
  const keHari = useCallback(
    (baru: number) => {
      const tujuan = Math.min(5, Math.max(1, baru))
      if (tujuan === tab) return
      setArah(tujuan > tab ? 1 : -1)
      setTab(tujuan)
    },
    [tab],
  )

  // Tab yang aktif selalu terlihat (berguna setelah swipe ke Jumat).
  useEffect(() => {
    const btn = tabListRef.current?.querySelector<HTMLButtonElement>(`[data-hari="${tab}"]`)
    btn?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [tab])

  // --- Swipe / drag untuk pindah hari (geser kiri = hari berikut,
  // geser kanan = hari sebelum). Scroll vertikal tetap jalan normal. ---
  const mulaiGeser = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    geserRef.current = { aktif: true, x0: e.clientX, y0: e.clientY, horizontal: false, x: 0 }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // abaikan: pointer capture tidak selalu tersedia
    }
  }

  const gerakGeser = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = geserRef.current
    if (!g.aktif) return
    const dx = e.clientX - g.x0
    const dy = e.clientY - g.y0
    if (!g.horizontal) {
      if (Math.abs(dx) < 8) return
      // Geseran lebih vertikal = scroll halaman, bukan swipe hari.
      if (Math.abs(dx) <= Math.abs(dy) * 1.2) {
        g.aktif = false
        return
      }
      g.horizontal = true
    }
    g.x = Math.max(-GESER_MAKS, Math.min(GESER_MAKS, dx))
    setGeserX(g.x)
  }

  const selesaiGeser = () => {
    const g = geserRef.current
    if (!g.aktif) return
    g.aktif = false
    const x = g.x
    g.x = 0
    setGeserX(0)
    if (x <= -GESER_MIN) keHari(tab + 1)
    else if (x >= GESER_MIN) keHari(tab - 1)
  }

  const batalGeser = () => {
    geserRef.current.aktif = false
    geserRef.current.x = 0
    setGeserX(0)
  }

  const animasi = reduceMotion
    ? {}
    : { initial: { opacity: 0, y: 12 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true } }

  return (
    <section id="jadwal" className="py-6 text-[var(--text)] sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="jadwal-layar">
          <SectionHeading
            eyebrow={teks('jadwal_eyebrow', 'Jadwal Pelajaran')}
            title={teks('jadwal_title', 'Jadwal Pelajaran')}
            description={teks('jadwal_desc', 'Jadwal kegiatan belajar mingguan')}
          />
          <div className="mt-4">
            <PerubahanJadwalBanner paket={paket} kelas={kelas} />
          </div>

          <div className="mt-5">
            <PemilihPaketKelas paket={paket} kelas={kelas} onPaket={aturPaket} onKelas={aturKelas} />
          </div>

          {status === 'loading' ? (
            <LoadingSpinner label="Memuat jadwal..." />
          ) : status === 'error' ? (
            <div className="mt-6">
              <EmptyState
                icon={<CalendarDays className="h-8 w-8 text-sky-600" aria-hidden="true" />}
                title="Jadwal belum bisa ditampilkan"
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
                icon={<CalendarDays className="h-8 w-8 text-sky-600" aria-hidden="true" />}
                title={`Belum ada jadwal ${labelKelas}`}
                description="Jadwal pelajaran akan muncul di sini setelah ditambahkan."
              />
            </div>
          ) : (
            <motion.div {...animasi} transition={{ duration: 0.35 }}>
              <div
                ref={tabListRef}
                className="mt-6 flex gap-2 overflow-x-auto pb-1"
                role="tablist"
                aria-label="Pilih hari"
              >
                {HARI_NAMA.map((nama, i) => {
                  const h = i + 1
                  const aktif = tab === h
                  const isToday = hariIniNum === h
                  return (
                    <button
                      key={nama}
                      type="button"
                      role="tab"
                      data-hari={h}
                      aria-selected={aktif}
                      onClick={() => keHari(h)}
                      className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors ${
                        aktif
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-white/75 bg-white/40 text-[var(--text-muted)] hover:border-teal-700/50'
                      }`}
                    >
                      {nama}
                      {isToday ? (
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs ${
                            aktif ? 'bg-white/25 text-white' : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          Hari ini
                        </span>
                      ) : null}
                    </button>
                  )
                })}
              </div>

              {tampil.length === 0 ? (
                <p className="mt-5 text-sm text-[var(--text-muted)]">
                  Tidak ada jadwal pelajaran untuk hari ini · {labelKelas}.
                </p>
              ) : (
                <motion.div
                  key={tab}
                  initial={reduceMotion ? false : { opacity: 0, x: 24 * arah }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  <div
                    className="glass mt-5 select-none p-5 [touch-action:pan-y]"
                    style={{
                      transform: geserX !== 0 ? `translateX(${geserX}px)` : undefined,
                      transition: geserX === 0 ? 'transform 0.2s ease' : undefined,
                    }}
                    onPointerDown={mulaiGeser}
                    onPointerMove={gerakGeser}
                    onPointerUp={selesaiGeser}
                    onPointerCancel={batalGeser}
                  >
                    {tampil.map((slot, i) => (
                      <div
                        key={slot.id}
                        className={`flex flex-col gap-1 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:gap-4 ${
                          i > 0 ? 'glass-divider' : ''
                        } ${slot.istirahat ? 'opacity-70' : ''}`}
                      >
                        <span
                          className={`w-32 shrink-0 text-sm font-semibold tabular-nums ${
                            slot.istirahat ? 'text-[var(--text-muted)]' : 'text-teal-700'
                          }`}
                        >
                          {formatJam(slot.jamMulai)} - {formatJam(slot.jamSelesai)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className={`flex flex-wrap items-center gap-2 text-base font-bold ${
                              slot.istirahat ? 'text-[var(--text-muted)]' : 'text-[var(--text)]'
                            }`}
                          >
                            {slot.mapel}
                            {slot.istirahat ? <Badge tone="slate">Istirahat</Badge> : null}
                            {sekarang === slot.id ? <Badge tone="amber">Sekarang</Badge> : null}
                          </span>
                          <span className="mt-0.5 block text-sm text-[var(--text-muted)]">
                            Guru: {slot.guru?.trim() ? slot.guru : '-'}
                          </span>
                        </span>
                      </div>
                    ))}
                    {jamPulang ? (
                      <p className="glass-divider pt-3 text-center text-sm text-[var(--text-muted)]">
                        Pulang {formatJam(jamPulang)}
                      </p>
                    ) : null}
                  </div>
                </motion.div>
              )}

              {/* Tombol Print di bawah daftar jadwal. */}
              <div className="no-print mt-6">
                <button
                  type="button"
                  onClick={cetak}
                  aria-label="Print jadwal pelajaran seminggu"
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-white/70 bg-white/60 px-4 text-sm font-semibold text-[var(--text)] shadow-sm transition hover:bg-white/85"
                >
                  <Printer className="h-4 w-4 text-[var(--teal)]" aria-hidden="true" />
                  Print Jadwal
                </button>
              </div>
            </motion.div>
          )}
        </div>

        {/* Tabel jadwal seminggu (grid) — hanya tampil saat print (lihat @media print di index.css). */}
        <div className="jadwal-print" aria-hidden="true">
          <h1>Jadwal Pelajaran — SKB 25 · {labelKelas}</h1>
          <p>Dicetak pada {tanggalCetak} · skb25.my.id</p>
          <table>
            <thead>
              <tr>
                <th>Jam</th>
                {HARI_NAMA.map((nama) => (
                  <th key={nama}>{nama}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {gridSlot.map((slot) => (
                <tr key={`${slot.mulai}-${slot.selesai}`}>
                  <td className="jadwal-print-jam">
                    {formatJam(slot.mulai)} - {formatJam(slot.selesai)}
                  </td>
                  {[1, 2, 3, 4, 5].map((h) => {
                    const sel = gridSel.get(`${h}|${slot.mulai}|${slot.selesai}`)
                    return (
                      <td key={h}>
                        {sel ? (
                          <>
                            <strong>{sel.mapel}</strong>
                            <span>{sel.guru?.trim() ? sel.guru : '-'}</span>
                          </>
                        ) : (
                          ''
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}
