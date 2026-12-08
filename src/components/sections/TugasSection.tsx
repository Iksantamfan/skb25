import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle, CalendarDays, Check, ClipboardCheck } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { useSiteSettings } from '../../lib/useSiteSettings'
import { selisihHariWIB } from '../../lib/waktu'
import { getDeviceId } from '../../lib/device'
import { gabungDaftarMapel } from '../../lib/mapel'
import { pesanTugas } from '../../lib/bagikanWA'
import {
  batalkanSelesai,
  modeCentang,
  muatRingkasanSelesai,
  muatSelesaiSaya,
  tandaiSelesai,
} from '../../lib/tugasSelesai'
import type { RingkasanSelesai } from '../../lib/tugasSelesai'
import type { Tugas } from '../../lib/types'
import { Badge, EmptyState, LoadingSpinner } from '../ui'
import { TombolBagikanWA } from '../TombolBagikanWA'
import GaleriFoto from '../GaleriFoto'
import { daftarGambarItem } from '../../lib/gambar'
import { SectionHeading } from './shared'
import AttachmentsList from '../AttachmentsList'

function formatTanggal(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function formatJam(iso: string): string {
  return new Date(iso).toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
  })
}

type StatusTugas = 'terlewat' | 'hari-ini' | 'dekat' | 'lama'

function statusTugas(deadline: string): { status: StatusTugas; label: string } {
  // Terlewat tetap dari jam: deadline yang jamnya sudah lewat.
  if (new Date(deadline).getTime() < Date.now()) {
    return { status: 'terlewat', label: 'Terlewat' }
  }
  // Sisanya selisih tanggal kalender WIB: deadline besok 23:59 tidak
  // boleh tampil "2 hari lagi" (bug Math.ceil lama).
  const hari = selisihHariWIB(deadline)
  if (hari <= 0) return { status: 'hari-ini', label: 'Hari ini' }
  if (hari === 1) return { status: 'dekat', label: 'Besok' }
  return { status: hari <= 3 ? 'dekat' : 'lama', label: `${hari} hari lagi` }
}

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

export default function TugasSection() {
  const { teks } = useSiteSettings()
  const { user, memberLogin, roles } = useAuth()
  // v10.35: mode centang — 'db' kalau login + terikat (tercatat atas
  // nama), 'perangkat' kalau tamu/admin (hanya di HP ini), 'butuh-nama'
  // kalau sudah login tapi belum memilih nama.
  const mode = modeCentang(user?.id ?? null, memberLogin, (roles ?? []).includes('admin'))
  const [rows, setRows] = useState<Tugas[]>([])
  const [selesaiSet, setSelesaiSet] = useState<Set<string>>(new Set())
  const [ringkasan, setRingkasan] = useState<Map<string, RingkasanSelesai>>(new Map())
  const [memuat, setMemuat] = useState(true)
  const [gagal, setGagal] = useState<string | null>(null)
  const [pesanCentang, setPesanCentang] = useState<string | null>(null)
  const [mapelTerpilih, setMapelTerpilih] = useState('')
  const [daftarMapel, setDaftarMapel] = useState<string[]>([])
  const deviceId = useMemo(() => getDeviceId(), [])

  const muat = useCallback(async () => {
    setMemuat(true)
    setGagal(null)
    const [tugasRes, jadwalRes, ringkasanBaru] = await Promise.all([
      supabase
        .from('tugas')
        .select('id, judul, mapel, deskripsi, deadline, gambar_url, gambar_urls, created_at, created_by')
        .eq('diarsipkan', false)
        .order('deadline', { ascending: true }),
      supabase.from('jadwal_pelajaran').select('mapel'),
      // Hitungan "x/23 sudah mengerjakan" — boleh dibaca tanpa login.
      muatRingkasanSelesai(),
    ])
    if (tugasRes.error) {
      setGagal(`Tugas belum bisa dimuat: ${pesanError(tugasRes.error)}`)
      setRows([])
    } else {
      setRows((tugasRes.data ?? []) as Tugas[])
      setDaftarMapel(
        gabungDaftarMapel(
          ((jadwalRes.data ?? []) as { mapel: string }[]).map((j) => j.mapel),
          ((tugasRes.data ?? []) as Tugas[]).map((t) => t.mapel),
        ),
      )
    }
    setRingkasan(ringkasanBaru)
    // Status selesai milik sendiri: dari DB kalau login + terikat,
    // kalau tidak tetap per perangkat (tamu/admin) seperti dulu.
    if (mode === 'db') {
      setSelesaiSet(await muatSelesaiSaya())
    } else {
      const { data: selesai, error: errSelesai } = await supabase
        .from('tugas_selesai_perangkat')
        .select('tugas_id')
        .eq('device_id', deviceId)
      if (!errSelesai && selesai) {
        setSelesaiSet(
          new Set(
            (selesai as { tugas_id: string }[]).map((s) => s.tugas_id),
          ),
        )
      }
    }
    setMemuat(false)
  }, [deviceId, mode])

  useEffect(() => {
    void muat()
  }, [muat])

  // Tugas yang sudah dicentang turun ke bawah dan tampil redup, tidak dihapus.
  const terurut = useMemo(() => {
    const disaring = mapelTerpilih
      ? rows.filter((t) => t.mapel === mapelTerpilih)
      : rows
    return [...disaring].sort((a, b) => {
      const sa = selesaiSet.has(a.id) ? 1 : 0
      const sb = selesaiSet.has(b.id) ? 1 : 0
      if (sa !== sb) return sa - sb
      return new Date(a.deadline).getTime() - new Date(b.deadline).getTime()
    })
  }, [rows, selesaiSet, mapelTerpilih])

  async function toggleSelesai(tugas: Tugas) {
    const sudah = selesaiSet.has(tugas.id)
    setPesanCentang(null)
    // Sudah login tapi belum terikat ke siswa (mis. akun guru/tendik):
    // centang tidak tercatat atas nama — beri tahu, jangan gagal diam-diam.
    if (mode === 'butuh-nama') {
      setPesanCentang('Centang tugas hanya tercatat untuk siswa yang terdaftar.')
      return
    }
    // Login + terikat: centang tercatat atas nama di DB (RPC).
    if (mode === 'db') {
      const { error } = sudah
        ? await batalkanSelesai(tugas.id)
        : await tandaiSelesai(tugas.id)
      if (error) {
        setPesanCentang(`Gagal menyimpan: ${pesanError(error)}`)
        return
      }
      setSelesaiSet((lama) => {
        const baru = new Set(lama)
        if (sudah) baru.delete(tugas.id)
        else baru.add(tugas.id)
        return baru
      })
      // Hitungan x/23 ikut bergerak tanpa muat ulang.
      setRingkasan((lama) => {
        const baru = new Map(lama)
        const r = baru.get(tugas.id)
        if (r) {
          baru.set(tugas.id, {
            ...r,
            jumlah: Math.max(0, r.jumlah + (sudah ? -1 : 1)),
          })
        }
        return baru
      })
      return
    }
    // Tamu / admin: centang per perangkat seperti dulu.
    if (sudah) {
      const { error } = await supabase
        .from('tugas_selesai_perangkat')
        .delete()
        .eq('tugas_id', tugas.id)
        .eq('device_id', deviceId)
      if (error) {
        setPesanCentang(`Gagal membatalkan: ${pesanError(error)}`)
        return
      }
      setSelesaiSet((lama) => {
        const baru = new Set(lama)
        baru.delete(tugas.id)
        return baru
      })
    } else {
      // Upsert (v10.29, T12): PK (tugas_id, device_id) sudah mencegah
      // baris ganda di server; upsert membuat ketuk ganda idempotent.
      const { error } = await supabase
        .from('tugas_selesai_perangkat')
        .upsert(
          { tugas_id: tugas.id, device_id: deviceId },
          { onConflict: 'tugas_id,device_id' },
        )
      if (error) {
        setPesanCentang(`Gagal menyimpan: ${pesanError(error)}`)
        return
      }
      setSelesaiSet((lama) => new Set(lama).add(tugas.id))
    }
  }

  // Seksi selalu dirender (bukan disembunyikan) supaya halaman /tugas tetap
  // menampilkan keadaan memuat/kosong/gagal walau belum ada tugas.

  return (
    <section id="tugas" aria-label="Tugas dan deadline" className="scroll-mt-20 py-6 sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.4 }}
        >
          <SectionHeading
            eyebrow={teks('tugas_eyebrow', 'Daftar Tugas')}
            title={teks('tugas_title', 'Tugas dan Deadline')}
            description={teks('tugas_desc', 'Tugas dari guru, diurutkan dari deadline yang paling dekat.')}
          />

          {memuat ? (
            <div className="mt-6">
              <LoadingSpinner label="Memuat tugas..." />
            </div>
          ) : gagal ? (
            <div className="mt-6">
              <EmptyState
                icon={<ClipboardCheck className="h-8 w-8 text-red-500" aria-hidden />}
                title="Tugas gagal dimuat"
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
          ) : rows.length === 0 ? (
            <div className="mt-6">
              <EmptyState
                icon={<ClipboardCheck className="h-8 w-8 text-teal-700" aria-hidden />}
                title="Belum ada tugas"
                description="Belum ada tugas dari guru. Cek lagi nanti."
              />
            </div>
          ) : (
            <>
              {pesanCentang && (
                <p role="alert" className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  {pesanCentang}
                </p>
              )}
              {daftarMapel.length > 0 && (
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <label htmlFor="tugas-mapel" className="text-sm font-semibold text-[var(--text)]">
                    Mata pelajaran
                  </label>
                  <select
                    id="tugas-mapel"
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
              {terurut.length === 0 ? (
                <div className="mt-6">
                  <EmptyState
                    icon={<ClipboardCheck className="h-8 w-8 text-teal-700" aria-hidden />}
                    title={`Belum ada tugas ${mapelTerpilih}`}
                    description={`Belum ada tugas untuk mata pelajaran ${mapelTerpilih}.`}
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
              ) : (
              <ul className="mt-6 space-y-3">
                {terurut.map((tugas) => {
                  const { status, label } = statusTugas(tugas.deadline)
                  const selesai = selesaiSet.has(tugas.id)
                  const ringkasanTugas = ringkasan.get(tugas.id)
                  const nada =
                    status === 'terlewat'
                      ? 'red'
                      : status === 'hari-ini'
                        ? 'red'
                        : status === 'dekat'
                          ? 'amber'
                          : 'blue'
                  return (
                    <li key={tugas.id}>
                      <div className={`glass p-4 sm:p-5 ${selesai ? 'opacity-60' : ''}`}>
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => void toggleSelesai(tugas)}
                            aria-pressed={selesai}
                            aria-label={selesai ? `Batalkan selesai: ${tugas.judul}` : `Tandai selesai: ${tugas.judul}`}
                            className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition ${
                              selesai
                                ? 'border-[var(--teal)] bg-gradient-to-br from-[#0d9488] to-sky-600 text-white'
                                : 'border-white/70 bg-white/60 text-transparent hover:border-[var(--teal)]'
                            }`}
                          >
                            <Check className="h-5 w-5" aria-hidden />
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3
                                className={`text-base font-bold text-[var(--text)] ${
                                  selesai ? 'line-through decoration-[var(--text-muted)]' : ''
                                }`}
                              >
                                {tugas.judul}
                              </h3>
                              <Badge tone={nada}>{label}</Badge>
                              {selesai && <Badge tone="green">Selesai</Badge>}
                            </div>
                            <p className="mt-1 text-sm font-medium text-teal-700">
                              {tugas.mapel}
                            </p>
                            {tugas.deskripsi ? (
                              <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
                                {tugas.deskripsi}
                              </p>
                            ) : null}
                            <GaleriFoto
                              foto={daftarGambarItem(tugas.gambar_url, tugas.gambar_urls)}
                              judul={tugas.judul}
                            />
                            <p
                              className={`mt-2 flex items-center gap-1.5 text-sm ${
                                status === 'terlewat' || status === 'hari-ini'
                                  ? 'font-semibold text-red-600'
                                  : status === 'dekat'
                                    ? 'font-semibold text-amber-600'
                                    : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {status === 'terlewat' || status === 'hari-ini' ? (
                                <AlertTriangle className="h-4 w-4" aria-hidden />
                              ) : (
                                <CalendarDays className="h-4 w-4" aria-hidden />
                              )}
                              Deadline: {formatTanggal(tugas.deadline)}, pukul{' '}
                              {formatJam(tugas.deadline)}
                            </p>
                            {ringkasanTugas && (
                              <p className="mt-1 text-sm text-[var(--text-muted)]">
                                {ringkasanTugas.jumlah} dari{' '}
                                {ringkasanTugas.total_anggota} sudah mengerjakan
                              </p>
                            )}
                            <AttachmentsList parentType="tugas" parentId={tugas.id} />
                            <div className="mt-3">
                              <TombolBagikanWA
                                pesan={pesanTugas(tugas)}
                                ariaLabel={`Bagikan tugas ${tugas.judul} ke WhatsApp`}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
              )}
              <p className="mt-4 text-center text-sm text-[var(--text-muted)]">
                {mode === 'db'
                  ? 'Centang tersimpan di akun kamu — tercatat atas namamu.'
                  : 'Centang tugas yang sudah dikerjakan — tersimpan di HP ini saja.'}
              </p>
            </>
          )}
        </motion.div>
      </div>
    </section>
  )
}
