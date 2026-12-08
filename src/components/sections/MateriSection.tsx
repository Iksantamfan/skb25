import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { BookOpen, Download, ExternalLink, FileText, Link2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useSiteSettings } from '../../lib/useSiteSettings'
import { gabungDaftarMapel } from '../../lib/mapel'
import type { Materi } from '../../lib/types'
import { Badge, EmptyState, LoadingSpinner } from '../ui'
import GaleriFoto from '../GaleriFoto'
import { daftarGambarItem } from '../../lib/gambar'
import { SectionHeading } from './shared'

const BATAS_TAMPIL = 6

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

function jenisNormal(nilai: string | null | undefined): string {
  return (nilai ?? '').trim().toLowerCase()
}

/**
 * Cari tautan yang bisa dibuka untuk satu materi. Utamakan kolom yang cocok
 * dengan jenisnya, tapi bila kolom itu kosong, pakai kolom tautan lain yang
 * terisi. Jadi satu baris tidak pernah hilang hanya karena jenis dan kolom
 * tautannya tidak cocok.
 */
function cariTautan(item: Materi): string | null {
  const jenis = jenisNormal(item.jenis)
  const tautan = (item.link_url ?? '').trim()
  const berkas = (item.file_url ?? '').trim()
  if (jenis === 'link') return tautan || berkas || null
  if (jenis === 'file') return berkas || tautan || null
  return tautan || berkas || null
}

export default function MateriSection() {
  const { teks } = useSiteSettings()
  const [rows, setRows] = useState<Materi[]>([])
  const [memuat, setMemuat] = useState(true)
  const [gagal, setGagal] = useState<string | null>(null)
  const [mapelTerpilih, setMapelTerpilih] = useState('')
  const [daftarMapel, setDaftarMapel] = useState<string[]>([])

  const muat = useCallback(async () => {
    setMemuat(true)
    setGagal(null)
    const [materiRes, jadwalRes] = await Promise.all([
      supabase
        .from('materi')
        .select('*')
        .eq('diarsipkan', false)
        .order('created_at', { ascending: false }),
      supabase.from('jadwal_pelajaran').select('mapel'),
    ])
    const { data, error } = materiRes
    if (error) {
      setGagal(`Materi belum bisa dimuat: ${pesanError(error)}`)
      setRows([])
    } else {
      setRows((data ?? []) as Materi[])
      setDaftarMapel(
        gabungDaftarMapel(
          ((jadwalRes.data ?? []) as { mapel: string }[]).map((j) => j.mapel),
          ((data ?? []) as Materi[]).map((m) => m.mapel),
        ),
      )
    }
    setMemuat(false)
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  const disaring = useMemo(
    () => (mapelTerpilih ? rows.filter((m) => m.mapel === mapelTerpilih) : rows),
    [rows, mapelTerpilih],
  )
  const tampil = disaring.slice(0, BATAS_TAMPIL)
  const sisa = disaring.length - tampil.length

  return (
    <section id="materi" aria-label="Materi dan bank soal" className="scroll-mt-20 py-6 sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.4 }}
        >
          <SectionHeading
            eyebrow={teks('materi_eyebrow', 'Materi dan Bank Soal')}
            title={teks('materi_title', 'Materi dan Bank Soal')}
            description={teks('materi_desc', 'Rangkuman, file, dan tautan belajar dari tiap mata pelajaran.')}
          />

          {memuat && (
            <div className="mt-6">
              <LoadingSpinner label="Memuat materi..." />
            </div>
          )}

          {!memuat && gagal && (
            <div className="mt-6">
              <EmptyState
                icon={<BookOpen className="h-8 w-8 text-red-500" aria-hidden />}
                title="Materi gagal dimuat"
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

          {!memuat && !gagal && rows.length === 0 && (
            <div className="mt-6">
              <EmptyState
                icon={<BookOpen className="h-8 w-8" aria-hidden />}
                title="Belum ada materi"
                description="Materi dan bank soal akan muncul di sini setelah ditambahkan."
              />
            </div>
          )}

          {!memuat && !gagal && rows.length > 0 && daftarMapel.length > 0 && (
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <label htmlFor="materi-mapel" className="text-sm font-semibold text-[var(--text)]">
                Mata pelajaran
              </label>
              <select
                id="materi-mapel"
                value={mapelTerpilih}
                onChange={(e) => setMapelTerpilih(e.target.value)}
                className="min-h-11 rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm font-medium text-[var(--text)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25"
              >
                <option value="">Semua Mapel</option>
                {daftarMapel.map((mapel) => (
                  <option key={mapel} value={mapel}>
                    {mapel}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!memuat && !gagal && rows.length > 0 && disaring.length === 0 && (
            <div className="mt-6">
              <EmptyState
                icon={<BookOpen className="h-8 w-8" aria-hidden />}
                title={`Belum ada materi ${mapelTerpilih}`}
                description={`Belum ada materi untuk mata pelajaran ${mapelTerpilih}.`}
                action={
                  <button
                    type="button"
                    onClick={() => setMapelTerpilih('')}
                    className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-sky-300"
                  >
                    Tampilkan semua mapel
                  </button>
                }
              />
            </div>
          )}

          {!memuat && !gagal && disaring.length > 0 && (
            <>
              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {tampil.map((item) => {
                  const tautan = cariTautan(item)
                  const isTautan = jenisNormal(item.jenis) !== 'file'
                  return (
                    <div key={item.id} className="glass flex flex-col p-5">
                      <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-700/10 text-teal-700">
                          {isTautan ? (
                            <Link2 className="h-5 w-5" aria-hidden />
                          ) : (
                            <FileText className="h-5 w-5" aria-hidden />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <Badge tone="blue">{item.mapel}</Badge>
                          <h3 className="mt-2 text-base font-bold leading-snug text-[var(--text)]">
                            {tautan ? (
                              <a
                                href={tautan}
                                target="_blank"
                                rel="noreferrer"
                                className="hover:text-teal-700 hover:underline"
                              >
                                {item.judul}
                              </a>
                            ) : (
                              item.judul
                            )}
                          </h3>
                        </div>
                      </div>
                      <div className="mt-4 flex items-center justify-between gap-3">
                        <Badge tone={isTautan ? 'amber' : 'slate'}>
                          {isTautan ? 'Tautan' : 'File'}
                        </Badge>
                        {tautan && isTautan ? (
                          <a
                            href={tautan}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800"
                          >
                            <ExternalLink className="h-4 w-4" aria-hidden />
                            Buka tautan
                          </a>
                        ) : tautan ? (
                          <a
                            href={tautan}
                            target="_blank"
                            rel="noreferrer"
                            download
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800"
                          >
                            <Download className="h-4 w-4" aria-hidden />
                            Unduh file
                          </a>
                        ) : null}
                      </div>
                      <GaleriFoto
                        foto={daftarGambarItem(item.gambar_url, item.gambar_urls)}
                        judul={item.judul}
                      />
                    </div>
                  )
                })}
              </div>
              {sisa > 0 && (
                <p className="mt-4 text-center text-sm text-[var(--text-muted)]">
                  Masih ada {sisa} materi lainnya.
                </p>
              )}
            </>
          )}
        </motion.div>
      </div>
    </section>
  )
}
