import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Folder,
  Presentation,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { gabungDaftarMapel } from '../../lib/mapel'
import type { KelompokPresentasi, KelompokStatus } from '../../lib/types'
import { gulirKeItem } from '../../lib/scroll'
import { Badge, EmptyState, LoadingSpinner } from '../ui'
import { SectionHeading } from './shared'

const STATUS_LABEL: Record<KelompokStatus, string> = {
  belum: 'Belum tampil',
  sudah: 'Sudah tampil',
}

const STATUS_OPSI: KelompokStatus[] = ['belum', 'sudah']

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

function formatTanggal(iso: string | null): string {
  if (!iso) return ''
  return new Date(`${iso}T00:00:00+07:00`).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function KartuKelompok({
  k,
  nomor,
  menyimpan,
  onUbahStatus,
}: {
  k: KelompokPresentasi
  nomor: number
  menyimpan: boolean
  onUbahStatus: (baru: KelompokStatus) => void
}) {
  const sudah = k.status === 'sudah'
  return (
    <li data-item-id={k.id}>
      <div className="glass p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-base font-bold text-[var(--text)]">
              <span className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-teal-700/10 text-sm font-bold text-teal-700">
                {nomor}
              </span>
              {k.nama}
            </p>
            {k.judul ? (
              <p className="mt-1 text-sm font-semibold text-[var(--text)]">{k.judul}</p>
            ) : null}
            {k.tanggal ? (
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Tampil: {formatTanggal(k.tanggal)}
              </p>
            ) : null}
            {k.anggota ? (
              <p className="mt-1 text-sm text-[var(--text-muted)]">{k.anggota}</p>
            ) : null}
            <p className="mt-2">
              <Badge tone={sudah ? 'green' : 'slate'}>
                {sudah ? 'Sudah tampil' : 'Belum tampil'}
              </Badge>
            </p>
          </div>
          {sudah ? (
            <CheckCircle2
              className="mt-1 h-6 w-6 shrink-0 text-green-600"
              aria-hidden
            />
          ) : (
            <Circle
              className="mt-1 h-6 w-6 shrink-0 text-[var(--text-muted)]"
              aria-hidden
            />
          )}
        </div>
        {/* Aturan guru: kelompok yang tampil menandai sendiri statusnya di
            sini, tanpa login — lewat RPC yang hanya boleh mengubah status. */}
        <div
          className="mt-3 flex flex-wrap gap-2"
          role="group"
          aria-label={`Ubah status ${k.nama}`}
        >
          {STATUS_OPSI.map((s) => (
            <button
              key={s}
              type="button"
              disabled={menyimpan}
              onClick={() => onUbahStatus(s)}
              aria-pressed={k.status === s}
              className={`min-h-[44px] rounded-full px-4 text-sm font-semibold disabled:opacity-60 ${
                k.status === s
                  ? 'bg-teal-700 text-white'
                  : 'border border-white/70 bg-white/70 text-[var(--text)] hover:bg-white'
              }`}
            >
              {STATUS_LABEL[s]}
            </button>
          ))}
          {menyimpan && (
            <span className="self-center text-sm text-[var(--text-muted)]">
              Menyimpan...
            </span>
          )}
        </div>
      </div>
    </li>
  )
}

/**
 * Halaman publik Presentasi: folder per mapel. Klik sebuah mapel untuk
 * melihat presentasinya, dibagi "Sudah tampil" dan "Belum tampil".
 */
export default function PresentasiSection() {
  const [rows, setRows] = useState<KelompokPresentasi[]>([])
  const [memuat, setMemuat] = useState(true)
  const [gagal, setGagal] = useState<string | null>(null)
  // Muat pertama saja yang menampilkan spinner penuh. Muat ulang
  // (habis submit) tidak menyembunyikan daftar, supaya halaman
  // tidak melompat ke atas.
  const sudahMuat = useRef(false)
  useEffect(() => {
    if (!memuat && !gagal) sudahMuat.current = true
  }, [memuat, gagal])
  const [mapelTerpilih, setMapelTerpilih] = useState('')
  const [errorUbah, setErrorUbah] = useState<string | null>(null)
  const [menyimpanId, setMenyimpanId] = useState<string | null>(null)

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current
    if (pertama) setMemuat(true)
    setGagal(null)
    const [kelompokRes] = await Promise.all([
      supabase
        .from('kelompok_presentasi')
        .select('id, nama, anggota, mapel, judul, tanggal, status, urutan, diarsipkan, diarsipkan_pada, created_at, created_by')
        .eq('diarsipkan', false)
        .order('urutan', { ascending: true })
        .order('created_at', { ascending: true }),
    ])
    if (kelompokRes.error) {
      setGagal(`Presentasi belum bisa dimuat: ${pesanError(kelompokRes.error)}`)
      setRows([])
    } else {
      setRows((kelompokRes.data ?? []) as KelompokPresentasi[])
    }
    setMemuat(false)
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  // Ubah status dari halaman publik (aturan guru): tanpa login, lewat RPC
  // set_status_kelompok_presentasi yang hanya boleh mengubah kolom status.
  async function ubahStatusPublik(k: KelompokPresentasi, baru: KelompokStatus) {
    if (k.status === baru || menyimpanId !== null) return
    setMenyimpanId(k.id)
    setErrorUbah(null)
    try {
      const { data, error } = await supabase.rpc(
        'set_status_kelompok_presentasi',
        { p_id: k.id, p_status: baru },
      )
      if (error) throw new Error(error.message)
      if (data !== true) {
        throw new Error('Kelompok tidak ditemukan atau sudah diarsipkan.')
      }
      await muat()
      // v10.21: kartu pindah seksi (Belum/Sudah tampil) — gulir ke kartunya.
      gulirKeItem(k.id)
    } catch (err) {
      setErrorUbah(
        `Gagal mengubah status ${k.nama}: ${err instanceof Error ? err.message : 'Terjadi kesalahan.'} Coba lagi.`,
      )
    } finally {
      setMenyimpanId(null)
    }
  }

  // Folder mapel: hanya mapel yang punya kelompok presentasi.
  const folderMapel = useMemo(
    () =>
      gabungDaftarMapel(
        rows.map((r) => r.mapel),
      ),
    [rows],
  )

  const kelompokMapel = useMemo(
    () =>
      mapelTerpilih
        ? rows.filter((r) => r.mapel === mapelTerpilih)
        : [],
    [rows, mapelTerpilih],
  )
  const sudahTampil = useMemo(
    () => kelompokMapel.filter((r) => r.status === 'sudah'),
    [kelompokMapel],
  )
  const belumTampil = useMemo(
    () => kelompokMapel.filter((r) => r.status !== 'sudah'),
    [kelompokMapel],
  )

  return (
    <section aria-label="Presentasi" className="pt-4 sm:pt-6">
      <SectionHeading
        eyebrow="SKB 25"
        title="Presentasi"
        description="Jadwal tampil kelompok per mata pelajaran — siapa yang sudah tampil dan siapa yang belum."
      />
      <p className="mt-2 text-sm text-[var(--text-muted)]">
        Kelompok yang tampil bisa menandai sendiri statusnya di sini — ketuk
        &ldquo;Sudah tampil&rdquo; pada kartumu setelah tampil.
      </p>

      {memuat && <LoadingSpinner label="Memuat presentasi..." />}

      {!memuat && gagal && (
        <EmptyState
          title="Gagal memuat presentasi"
          description={gagal}
          action={
            <button
              type="button"
              onClick={() => void muat()}
              className="min-h-[44px] rounded-full bg-teal-700 px-5 text-sm font-semibold text-white"
            >
              Coba lagi
            </button>
          }
        />
      )}

      {!memuat && !gagal && rows.length === 0 && (
        <EmptyState
          icon={<Presentation className="h-8 w-8" aria-hidden />}
          title="Belum ada presentasi"
          description="Jadwal presentasi per mapel akan tampil di sini setelah admin menambahkannya."
        />
      )}

      {!memuat && !gagal && rows.length > 0 && !mapelTerpilih && (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {folderMapel.map((mapel) => {
            const isi = rows.filter((r) => r.mapel === mapel)
            const sudah = isi.filter((r) => r.status === 'sudah').length
            const belum = isi.length - sudah
            return (
              <li key={mapel}>
                <button
                  type="button"
                  onClick={() => setMapelTerpilih(mapel)}
                  aria-label={`Buka folder presentasi ${mapel}`}
                  className="glass flex min-h-[88px] w-full items-center gap-3 p-4 text-left transition hover:bg-white/80"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-700/10 text-teal-700">
                    <Folder className="h-6 w-6" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-base font-bold text-[var(--text)]">
                      {mapel}
                    </span>
                    <span className="mt-0.5 block text-sm text-[var(--text-muted)]">
                      {isi.length} kelompok · {sudah} sudah tampil · {belum} belum
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {!memuat && !gagal && mapelTerpilih && (
        <div>
          <button
            type="button"
            onClick={() => setMapelTerpilih('')}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-white/70 px-4 text-sm font-semibold text-[var(--teal)] shadow-sm"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Semua mapel
          </button>

          <h3 className="mt-5 text-xl font-bold text-[var(--text)]">{mapelTerpilih}</h3>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {kelompokMapel.length} kelompok · {sudahTampil.length} sudah tampil ·{' '}
            {belumTampil.length} belum tampil
          </p>

          {errorUbah && (
            <p
              role="alert"
              className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {errorUbah}
            </p>
          )}

          <h4 className="mt-6 flex items-center gap-2 text-base font-bold text-[var(--text)]">
            <CheckCircle2 className="h-5 w-5 text-green-600" aria-hidden />
            Sudah tampil ({sudahTampil.length})
          </h4>
          {sudahTampil.length === 0 ? (
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              Belum ada kelompok yang tampil di mapel ini.
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {sudahTampil.map((k, i) => (
                <KartuKelompok
                  key={k.id}
                  k={k}
                  nomor={i + 1}
                  menyimpan={menyimpanId === k.id}
                  onUbahStatus={(baru) => void ubahStatusPublik(k, baru)}
                />
              ))}
            </ul>
          )}

          <h4 className="mt-8 flex items-center gap-2 text-base font-bold text-[var(--text)]">
            <Circle className="h-5 w-5 text-[var(--text-muted)]" aria-hidden />
            Belum tampil ({belumTampil.length})
          </h4>
          {belumTampil.length === 0 ? (
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              Semua kelompok di mapel ini sudah tampil.
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {belumTampil.map((k, i) => (
                <KartuKelompok
                  key={k.id}
                  k={k}
                  nomor={i + 1}
                  menyimpan={menyimpanId === k.id}
                  onUbahStatus={(baru) => void ubahStatusPublik(k, baru)}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
