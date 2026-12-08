import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileQuestion,
  Trophy,
  XCircle,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import {
  ambilSoalKuis,
  kirimJawabanKuis,
  muatDaftarKuis,
  muatHasilKuisSaya,
} from '../../lib/kuis'
import type { DaftarKuis, HasilKuis } from '../../lib/kuis'
import type { KuisSoalPublik } from '../../lib/types'
import { Badge, EmptyState, LoadingSpinner } from '../ui'
import { SectionHeading } from './shared'

const HURUF = ['A', 'B', 'C', 'D']

type Mode = 'daftar' | 'kerjakan' | 'hasil'

export default function KuisSection() {
  const { user, memberLogin } = useAuth()
  const sudahLogin = !!user
  const terikat = !!memberLogin

  const [mode, setMode] = useState<Mode>('daftar')
  const [daftar, setDaftar] = useState<DaftarKuis[]>([])
  const [memuat, setMemuat] = useState(true)
  const [gagal, setGagal] = useState<string | null>(null)
  const [pesan, setPesan] = useState<string | null>(null)

  const [kuisAktif, setKuisAktif] = useState<DaftarKuis | null>(null)
  const [soal, setSoal] = useState<KuisSoalPublik[]>([])
  const [idx, setIdx] = useState(0)
  const [jawaban, setJawaban] = useState<Record<string, number>>({})
  const [mengirim, setMengirim] = useState(false)
  const [konfirmasiKirim, setKonfirmasiKirim] = useState(false)
  const [hasil, setHasil] = useState<HasilKuis | null>(null)
  const [memuatSoal, setMemuatSoal] = useState(false)

  const muat = useCallback(async () => {
    setMemuat(true)
    setGagal(null)
    const rows = await muatDaftarKuis()
    setDaftar(rows)
    setMemuat(false)
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  function kembaliKeDaftar() {
    setMode('daftar')
    setKuisAktif(null)
    setSoal([])
    setJawaban({})
    setIdx(0)
    setHasil(null)
    setPesan(null)
    setKonfirmasiKirim(false)
    void muat()
  }

  async function mulaiKuis(kuis: DaftarKuis) {
    if (!sudahLogin || !terikat) return
    if (kuis.sudah_dikerjakan) {
      await lihatHasil(kuis)
      return
    }
    setPesan(null)
    setMemuatSoal(true)
    setKuisAktif(kuis)
    const { soal: soalBaru, error } = await ambilSoalKuis(kuis.id)
    setMemuatSoal(false)
    if (error) {
      // Kemungkinan: sudah mengerjakan (percobaan tercatat di tengah jalan).
      if (error.toLowerCase().includes('sudah mengerjakan')) {
        await lihatHasil(kuis)
        return
      }
      setPesan(`Kuis belum bisa dibuka: ${error}`)
      setKuisAktif(null)
      return
    }
    if (soalBaru.length === 0) {
      setPesan('Kuis ini belum punya soal.')
      setKuisAktif(null)
      return
    }
    setSoal(soalBaru)
    setJawaban({})
    setIdx(0)
    setKonfirmasiKirim(false)
    setMode('kerjakan')
  }

  async function lihatHasil(kuis: DaftarKuis) {
    setPesan(null)
    setMemuatSoal(true)
    setKuisAktif(kuis)
    const { hasil: hasilBaru, error } = await muatHasilKuisSaya(kuis.id)
    setMemuatSoal(false)
    if (error || !hasilBaru) {
      setPesan(`Hasil belum bisa dimuat: ${error ?? 'tidak ada hasil.'}`)
      setKuisAktif(null)
      return
    }
    setHasil(hasilBaru)
    setMode('hasil')
  }

  async function kirim() {
    if (!kuisAktif || mengirim) return
    const belumDijawab = soal.filter((s) => jawaban[s.soal_id] === undefined).length
    if (belumDijawab > 0 && !konfirmasiKirim) {
      setKonfirmasiKirim(true)
      return
    }
    setMengirim(true)
    setPesan(null)
    const { hasil: hasilBaru, error } = await kirimJawabanKuis(kuisAktif.id, jawaban)
    setMengirim(false)
    if (error || !hasilBaru) {
      setPesan(`Gagal mengirim jawaban: ${error ?? 'coba lagi.'}`)
      setKonfirmasiKirim(false)
      return
    }
    setHasil(hasilBaru)
    setMode('hasil')
  }

  const soalKini = soal[idx]
  const belumDijawab = soal.filter((s) => jawaban[s.soal_id] === undefined).length

  return (
    <section id="kuis" aria-label="Kuis online" className="scroll-mt-20 py-6 sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.4 }}
        >
          <SectionHeading
            eyebrow="Kuis Online"
            title="Kuis dan Latihan Soal"
            description="Kerjakan kuis dari pengurus kelas — nilai langsung keluar setelah kamu kirim jawaban. Satu kuis hanya bisa dikerjakan sekali."
          />

          {pesan && (
            <p role="alert" className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {pesan}
            </p>
          )}

          {mode === 'daftar' && (
            <>
              {memuat ? (
                <div className="mt-6">
                  <LoadingSpinner label="Memuat kuis..." />
                </div>
              ) : gagal ? (
                <div className="mt-6">
                  <EmptyState
                    icon={<FileQuestion className="h-8 w-8 text-red-500" aria-hidden />}
                    title="Kuis gagal dimuat"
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
              ) : daftar.length === 0 ? (
                <div className="mt-6">
                  <EmptyState
                    icon={<FileQuestion className="h-8 w-8 text-teal-700" aria-hidden />}
                    title="Belum ada kuis"
                    description="Belum ada kuis dari pengurus kelas. Cek lagi nanti."
                  />
                </div>
              ) : (
                <>
                  {!sudahLogin && (
                    <p className="mt-4 rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-800">
                      Masuk dulu supaya bisa mengerjakan kuis dan nilaimu
                      tercatat atas namamu.{' '}
                      <Link to="/login" className="font-semibold underline">
                        Masuk
                      </Link>
                    </p>
                  )}
                  {sudahLogin && !terikat && (
                    <p className="mt-4 rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-800">
                      Kuis hanya bisa dikerjakan oleh siswa yang terdaftar.
                    </p>
                  )}
                  <ul className="mt-6 space-y-3">
                    {daftar.map((kuis) => (
                      <li key={kuis.id}>
                        <div className="glass p-4 sm:p-5">
                          <div className="flex items-start gap-3">
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0d9488] to-sky-600 text-white">
                              <FileQuestion className="h-5 w-5" aria-hidden />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-base font-bold text-[var(--text)]">
                                  {kuis.judul}
                                </h3>
                                {kuis.sudah_dikerjakan && <Badge tone="green">Sudah dikerjakan</Badge>}
                              </div>
                              <p className="mt-1 text-sm font-medium text-teal-700">
                                {kuis.mapel} · {kuis.jumlah_soal} soal
                              </p>
                              {kuis.deskripsi ? (
                                <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
                                  {kuis.deskripsi}
                                </p>
                              ) : null}
                              {kuis.sudah_dikerjakan && kuis.skor_saya !== null && (
                                <p className="mt-1.5 text-sm font-semibold text-[var(--text)]">
                                  Nilaimu: {kuis.skor_saya}/{kuis.total_poin}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={!sudahLogin || !terikat || memuatSoal}
                              onClick={() => void mulaiKuis(kuis)}
                              className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-[#10262b] px-4 py-2 text-sm font-bold text-white shadow-sm transition disabled:opacity-40"
                            >
                              {kuis.sudah_dikerjakan ? 'Lihat Hasil' : 'Mulai Kuis'}
                            </button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-4 text-center text-sm text-[var(--text-muted)]">
                    Satu kuis hanya bisa dikerjakan sekali — nilai langsung
                    keluar setelah jawaban dikirim.
                  </p>
                </>
              )}
            </>
          )}

          {mode === 'kerjakan' && kuisAktif && soalKini && (
            <div className="mt-6">
              <button
                type="button"
                onClick={kembaliKeDaftar}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/70 bg-white/60 px-4 py-2 text-sm font-semibold text-[var(--text)]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Kembali ke daftar
              </button>
              <div className="glass mt-4 p-4 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-extrabold text-[var(--text)]">
                    {kuisAktif.judul}
                  </h3>
                  <span className="text-sm font-semibold text-[var(--text-muted)]">
                    Soal {idx + 1} dari {soal.length}
                  </span>
                </div>
                <div
                  className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200"
                  role="progressbar"
                  aria-valuenow={idx + 1}
                  aria-valuemin={1}
                  aria-valuemax={soal.length}
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#0d9488] to-sky-600 transition-all"
                    style={{ width: `${((idx + 1) / soal.length) * 100}%` }}
                  />
                </div>
                <p className="mt-5 text-base font-bold leading-relaxed text-[var(--text)]">
                  {soalKini.pertanyaan}
                </p>
                <p className="mt-1 text-sm text-[var(--text-muted)]">
                  {soalKini.poin} poin
                </p>
                <div className="mt-4 space-y-2.5" role="radiogroup" aria-label={`Soal ${idx + 1}`}>
                  {soalKini.pilihan.map((teks, i) => {
                    const dipilih = jawaban[soalKini.soal_id] === i
                    return (
                      <button
                        key={i}
                        type="button"
                        role="radio"
                        aria-checked={dipilih}
                        onClick={() =>
                          setJawaban((lama) => ({ ...lama, [soalKini.soal_id]: i }))
                        }
                        className={`flex min-h-12 w-full items-center gap-3 rounded-xl border-2 px-4 py-3 text-left text-sm font-semibold transition ${
                          dipilih
                            ? 'border-[var(--teal)] bg-teal-50 text-[var(--text)]'
                            : 'border-white/70 bg-white/60 text-[var(--text)] hover:border-[var(--teal)]'
                        }`}
                      >
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                            dipilih ? 'bg-[#0d9488] text-white' : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {HURUF[i]}
                        </span>
                        {teks}
                      </button>
                    )
                  })}
                </div>
                <div className="mt-6 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => setIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/70 bg-white/60 px-4 py-2 text-sm font-semibold text-[var(--text)] disabled:opacity-40"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden />
                    Sebelumnya
                  </button>
                  {idx < soal.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setIdx((i) => Math.min(soal.length - 1, i + 1))}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#10262b] px-4 py-2 text-sm font-bold text-white shadow-sm"
                    >
                      Berikutnya
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={mengirim}
                      onClick={() => void kirim()}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-gradient-to-br from-[#0d9488] to-sky-600 px-5 py-2 text-sm font-bold text-white shadow-sm disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" aria-hidden />
                      {mengirim
                        ? 'Mengirim...'
                        : konfirmasiKirim
                          ? `Yakin kirim? ${belumDijawab} soal kosong`
                          : 'Kirim Jawaban'}
                    </button>
                  )}
                </div>
                {belumDijawab > 0 && idx === soal.length - 1 && !konfirmasiKirim && (
                  <p className="mt-3 text-center text-sm text-amber-700">
                    Masih ada {belumDijawab} soal belum dijawab — soal kosong
                    dihitung salah.
                  </p>
                )}
                <p className="mt-4 text-center text-sm text-[var(--text-muted)]">
                  Jawaban dinilai otomatis di server setelah dikirim.
                </p>
              </div>
            </div>
          )}

          {mode === 'hasil' && kuisAktif && hasil && (
            <div className="mt-6">
              <button
                type="button"
                onClick={kembaliKeDaftar}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/70 bg-white/60 px-4 py-2 text-sm font-semibold text-[var(--text)]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Kembali ke daftar kuis
              </button>
              <div className="glass mt-4 p-5 text-center sm:p-6">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#0d9488] to-sky-600 text-white">
                  <Trophy className="h-7 w-7" aria-hidden />
                </span>
                <h3 className="mt-3 text-lg font-extrabold text-[var(--text)]">
                  {kuisAktif.judul}
                </h3>
                <p className="mt-1 font-display text-4xl font-extrabold text-[var(--teal)]">
                  {hasil.skor}
                  <span className="text-2xl text-[var(--text-muted)]">
                    /{hasil.total_poin}
                  </span>
                </p>
                <p className="mt-1 text-sm font-semibold text-[var(--text-muted)]">
                  {hasil.benar} benar dari {hasil.total_soal} soal
                  {hasil.selesai_at
                    ? ` · ${new Date(hasil.selesai_at).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric' })}`
                    : ''}
                </p>
              </div>
              <div className="mt-4 space-y-3">
                {hasil.rincian.map((r, i) => (
                  <div key={r.soal_id} className="glass p-4 sm:p-5">
                    <div className="flex items-start gap-2.5">
                      {r.benar ? (
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden />
                      ) : (
                        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" aria-hidden />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-[var(--text)]">
                          {i + 1}. {r.pertanyaan}
                        </p>
                        <ul className="mt-2 space-y-1.5">
                          {r.pilihan.map((teks, pi) => {
                            const iniBenar = pi === r.jawaban_benar
                            const iniSaya = pi === r.pilihan_saya
                            return (
                              <li
                                key={pi}
                                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${
                                  iniBenar
                                    ? 'bg-emerald-100 font-semibold text-emerald-800'
                                    : iniSaya
                                      ? 'bg-red-100 font-semibold text-red-700'
                                      : 'bg-white/50 text-[var(--text-muted)]'
                                }`}
                              >
                                <span className="font-extrabold">{HURUF[pi]}.</span>
                                <span className="flex-1">{teks}</span>
                                {iniBenar && <span>✓ Jawaban benar</span>}
                                {iniSaya && !iniBenar && <span>✗ Jawabanmu</span>}
                              </li>
                            )
                          })}
                        </ul>
                        {r.pilihan_saya === null && (
                          <p className="mt-1.5 text-sm text-amber-700">
                            Soal ini tidak kamu jawab.
                          </p>
                        )}
                        <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                          {r.poin} poin · {r.benar ? 'Benar' : 'Salah'}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {memuatSoal && mode !== 'hasil' && (
            <div className="mt-6">
              <LoadingSpinner label="Memuat kuis..." />
            </div>
          )}
        </motion.div>
      </div>
    </section>
  )
}
