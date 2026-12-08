import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Network } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useSiteSettings } from '../../lib/useSiteSettings'
import type { Struktur } from '../../lib/types'
import { EmptyState, LoadingSpinner } from '../ui'
import { SectionHeading } from './shared'

type Status = 'loading' | 'ready' | 'error'

// Urutan tingkat dari atas ke bawah. Jabatan yang tidak ada di daftar ini
// ditampilkan sesudahnya, diurutkan menurut abjad.
const URUTAN_JABATAN = [
  'Pembina',
  'Plt. Kepala SKB 25',
  'Urusan Tata Usaha',
  'Bidang Kurikulum',
  'Bidang Kesiswaan',
  'Koordinator Humas',
  'Koordinator Paket A',
  'Koordinator Paket B',
  'Koordinator Paket C',
  'Peserta Didik',
]

function kunciJabatan(jabatan: string): string {
  return jabatan.trim().toLowerCase()
}

/**
 * Kapitalisasi jabatan yang konsisten: tiap kata huruf besar di awal,
 * kecuali kata sambung kecil seperti "dan".
 */
function tampilJabatan(jabatan: string): string {
  const kecil = new Set(['dan', 'di', 'ke', 'dari', 'untuk'])
  return jabatan
    .trim()
    .split(/\s+/)
    .map((kata, i) => {
      const rendah = kata.toLowerCase()
      if (i > 0 && kecil.has(rendah)) return rendah
      return rendah.charAt(0).toUpperCase() + rendah.slice(1)
    })
    .join(' ')
}

interface Kelompok {
  jabatan: string
  anggota: Struktur[]
}

function kelompokkan(items: Struktur[]): Kelompok[] {
  const urutan = new Map(URUTAN_JABATAN.map((j, i) => [kunciJabatan(j), i]))
  const peta = new Map<string, Kelompok>()
  for (const item of items) {
    const kunci = kunciJabatan(item.jabatan)
    const kelompok = peta.get(kunci)
    if (kelompok) kelompok.anggota.push(item)
    else peta.set(kunci, { jabatan: tampilJabatan(item.jabatan), anggota: [item] })
  }
  const daftar = [...peta.values()]
  for (const kelompok of daftar) {
    kelompok.anggota.sort((a, b) => a.urutan - b.urutan || a.nama.localeCompare(b.nama, 'id-ID'))
  }
  daftar.sort((a, b) => {
    const ua = urutan.get(kunciJabatan(a.jabatan)) ?? 99
    const ub = urutan.get(kunciJabatan(b.jabatan)) ?? 99
    if (ua !== ub) return ua - ub
    return a.jabatan.localeCompare(b.jabatan, 'id-ID')
  })
  return daftar
}

// --- Bagan organisasi desktop (lg ke atas) -------------------------------
// Garis penghubung vertikal antar tingkat bagan.
function Penghubung() {
  return <div aria-hidden="true" className="mx-auto h-8 w-px bg-teal-600/30" />
}

// Bus horizontal di atas baris multi-kartu: garis mendatar dari pusat
// kolom pertama ke pusat kolom terakhir + garis pendek ke tiap kartu.
function Bus({ kolom }: { kolom: number }) {
  if (kolom < 2) return null
  const pusat = Array.from({ length: kolom }, (_, i) => ((i + 0.5) / kolom) * 100)
  const kiri = pusat[0]
  const kanan = pusat[pusat.length - 1]
  return (
    <div aria-hidden="true" className="relative h-6">
      <div
        className="absolute top-0 h-px bg-teal-600/30"
        style={{ left: `${kiri}%`, right: `${100 - kanan}%` }}
      />
      {pusat.map((p) => (
        <div
          key={p}
          className="absolute top-0 h-6 w-px bg-teal-600/30"
          style={{ left: `${p}%` }}
        />
      ))}
    </div>
  )
}

function LabelTingkat({ children }: { children: string }) {
  return (
    <p className="mb-2 text-center text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
      {children}
    </p>
  )
}

function KartuBagan({
  orang,
  tampilkanJabatan = false,
}: {
  orang: Struktur
  tampilkanJabatan?: boolean
}) {
  return (
    <div className="glass px-4 py-3">
      {tampilkanJabatan ? (
        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
          {tampilJabatan(orang.jabatan)}
        </p>
      ) : null}
      <p className="font-display text-sm font-bold text-[var(--text)]">{orang.nama}</p>
      {orang.deskripsi ? (
        <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
          {orang.deskripsi}
        </p>
      ) : null}
    </div>
  )
}

// Pohon organisasi SKB 25, data-driven dari kelompok yang sama dengan
// daftar mobile. Jabatan yang tidak dikenal masuk tingkat "Lainnya".
function BaganDesktop({ kelompok }: { kelompok: Kelompok[] }) {
  const cari = (jabatan: string) =>
    kelompok.find((g) => kunciJabatan(g.jabatan) === kunciJabatan(jabatan))
  const pembina = cari('Pembina')
  const kepala = cari('Plt. Kepala SKB 25')
  const tataUsaha = cari('Urusan Tata Usaha')
  const fungsionalKeys = [
    'Bidang Kurikulum',
    'Bidang Kesiswaan',
    'Koordinator Humas',
    'Koordinator Paket A',
    'Koordinator Paket B',
    'Koordinator Paket C',
  ]
  const fungsional = fungsionalKeys.flatMap((k) => cari(k)?.anggota ?? [])
  const pesertaDidik = cari('Peserta Didik')
  const dikenal = new Set(
    ['Pembina', 'Plt. Kepala SKB 25', 'Urusan Tata Usaha', 'Peserta Didik', ...fungsionalKeys].map(
      kunciJabatan,
    ),
  )
  const lainnya = kelompok.filter((g) => !dikenal.has(kunciJabatan(g.jabatan)))

  return (
    <div className="mt-8 hidden lg:block">
      {pembina ? (
        <>
          <LabelTingkat>Pembina</LabelTingkat>
          <Bus kolom={pembina.anggota.length} />
          <div className="mx-auto grid max-w-3xl grid-cols-3 gap-4">
            {pembina.anggota.map((o) => (
              <KartuBagan key={o.id} orang={o} />
            ))}
          </div>
          <Penghubung />
        </>
      ) : null}

      {kepala ? (
        <>
          <LabelTingkat>Plt. Kepala SKB 25</LabelTingkat>
          <div className="mx-auto max-w-md">
            {kepala.anggota.map((o) => (
              <KartuBagan key={o.id} orang={o} />
            ))}
          </div>
          <Penghubung />
        </>
      ) : null}

      {tataUsaha || fungsional.length > 0 ? (
        <>
          <Bus kolom={2} />
          <div className="grid grid-cols-2 gap-8">
            <div>
              <LabelTingkat>Urusan Tata Usaha</LabelTingkat>
              {tataUsaha ? (
                <>
                  <Bus kolom={tataUsaha.anggota.length} />
                  <div className="grid grid-cols-2 gap-4">
                    {tataUsaha.anggota.map((o) => (
                      <KartuBagan key={o.id} orang={o} />
                    ))}
                  </div>
                </>
              ) : null}
            </div>
            <div>
              <LabelTingkat>Kelompok Jabatan Fungsional</LabelTingkat>
              {fungsional.length > 0 ? (
                <>
                  <Bus kolom={2} />
                  <div className="grid grid-cols-2 gap-4">
                    {fungsional.map((o) => (
                      <KartuBagan key={o.id} orang={o} tampilkanJabatan />
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          </div>
          <Penghubung />
        </>
      ) : null}

      {pesertaDidik ? (
        <>
          <LabelTingkat>Peserta Didik</LabelTingkat>
          <div className="mx-auto max-w-xl">
            {pesertaDidik.anggota.map((o) => (
              <KartuBagan key={o.id} orang={o} />
            ))}
          </div>
        </>
      ) : null}

      {lainnya.length > 0 ? (
        <>
          <Penghubung />
          <LabelTingkat>Lainnya</LabelTingkat>
          <div className="grid grid-cols-2 gap-4">
            {lainnya.flatMap((g) => g.anggota).map((o) => (
              <KartuBagan key={o.id} orang={o} tampilkanJabatan />
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}

export default function StrukturSection() {
  const { teks } = useSiteSettings()
  const [items, setItems] = useState<Struktur[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [errorMsg, setErrorMsg] = useState('')

  const muat = useCallback(async () => {
    setStatus('loading')
    setErrorMsg('')
    const { data, error } = await supabase
      .from('struktur')
      .select('*')
      .order('urutan', { ascending: true })
    if (error) {
      setErrorMsg('Struktur kelas tidak bisa dimuat. Periksa koneksi lalu coba lagi.')
      setStatus('error')
      return
    }
    setItems((data ?? []) as Struktur[])
    setStatus('ready')
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  const kelompok = useMemo(() => kelompokkan(items), [items])

  return (
    <section id="struktur" className="py-6 text-[var(--text)] sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHeading
          eyebrow={teks('struktur_eyebrow', 'Organisasi')}
          title={teks('struktur_title', 'Struktur Kelas')}
          description={teks('struktur_desc', 'Siapa mengurus apa di kelas ini, dari wali kelas sampai pengurus harian.')}
        />

        {status === 'loading' ? (
          <LoadingSpinner label="Memuat struktur kelas..." />
        ) : status === 'error' ? (
          <EmptyState
            icon={<Network className="h-8 w-8 text-red-500" aria-hidden="true" />}
            title="Struktur gagal dimuat"
            description={errorMsg}
            action={
              <button
                type="button"
                onClick={() => void muat()}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-sky-600 px-5 text-sm font-semibold text-white hover:bg-sky-700"
              >
                Coba lagi
              </button>
            }
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Network className="h-8 w-8 text-sky-600" aria-hidden="true" />}
            title="Belum ada struktur kelas"
            description="Struktur kelas akan muncul di sini setelah ditambahkan."
          />
        ) : (
          <>
            {/* Daftar kartu: mobile + tablet. Desktop memakai bagan pohon. */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-40px' }}
              transition={{ duration: 0.4 }}
              className="mt-6 space-y-5 lg:hidden"
            >
              {kelompok.map((grup) => (
                <div key={grup.jabatan}>
                  <p className="mb-2 text-[13px] font-semibold text-[var(--text-muted)]">
                    {grup.jabatan}
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {grup.anggota.map((orang) => (
                      <div key={orang.id} className="glass px-4 py-3">
                        <p className="font-display text-sm font-bold text-[var(--text)]">{orang.nama}</p>
                        {orang.deskripsi ? (
                          <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                            {orang.deskripsi}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </motion.div>

            <BaganDesktop kelompok={kelompok} />
          </>
        )}
      </div>
    </section>
  )
}
