import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Archive,
  ArrowLeft,
  CheckCircle2,
  FileQuestion,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { can, useRoles } from '../lib/roles'
import { kirimNotifPaksa } from '../lib/push'
import { pesanSimpanRamah } from '../lib/pesanSimpan'
import { gulirKeItem } from '../lib/scroll'
import { daftarNilaiKuis } from '../lib/kuis'
import type { NilaiKuis } from '../lib/kuis'
import type { Kuis, KuisSoal } from '../lib/types'
import { Badge, Button, Card, EmptyState, LoadingSpinner, Modal, NotConfigured, PageHeader } from '../components/ui'

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]'
const labelClass = 'mb-1.5 block text-sm font-semibold text-[var(--text)] '

const HURUF = ['A', 'B', 'C', 'D']

function formatTanggal(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export default function KuisPage() {
  const roles = useRoles()
  const { user } = useAuth()
  const canDo = useCallback((action: string): boolean => can(roles, action), [roles])
  const bolehUbah = canDo('kuis')

  const [items, setItems] = useState<Kuis[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const sudahMuat = useRef(false)
  useEffect(() => {
    if (status !== 'loading' && status !== 'error') sudahMuat.current = true
  }, [status])
  const [errorMsg, setErrorMsg] = useState('')
  const [peringatanNotif, setPeringatanNotif] = useState<string | null>(null)

  // Form kuis (tambah/ubah header).
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Kuis | null>(null)
  const [judul, setJudul] = useState('')
  const [mapel, setMapel] = useState('')
  const [deskripsi, setDeskripsi] = useState('')
  const [aktif, setAktif] = useState(true)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const [arsipTarget, setArsipTarget] = useState<Kuis | null>(null)
  const [mengarsipkan, setMengarsipkan] = useState(false)

  // Detail kuis terpilih: soal + nilai.
  const [terpilih, setTerpilih] = useState<Kuis | null>(null)
  const [soalList, setSoalList] = useState<KuisSoal[]>([])
  const [soalStatus, setSoalStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [nilaiList, setNilaiList] = useState<NilaiKuis[]>([])
  const [namaBelum, setNamaBelum] = useState<string[]>([])
  const [totalAnggota, setTotalAnggota] = useState(0)

  // Form soal (tambah/ubah).
  const [soalFormOpen, setSoalFormOpen] = useState(false)
  const [soalEditing, setSoalEditing] = useState<KuisSoal | null>(null)
  const [pertanyaan, setPertanyaan] = useState('')
  const [pilihan, setPilihan] = useState<string[]>(['', '', '', ''])
  const [jawabanBenar, setJawabanBenar] = useState(0)
  const [poin, setPoin] = useState(10)
  const [savingSoal, setSavingSoal] = useState(false)
  const [soalFormError, setSoalFormError] = useState('')
  const [soalHapusTarget, setSoalHapusTarget] = useState<KuisSoal | null>(null)
  const [menghapusSoal, setMenghapusSoal] = useState(false)

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current
    if (pertama) setStatus('loading')
    setErrorMsg('')
    const { data, error } = await supabase
      .from('kuis')
      .select('id, judul, mapel, deskripsi, dibuat_oleh, aktif, created_at, diarsipkan, diarsipkan_pada')
      .eq('diarsipkan', false)
      .order('created_at', { ascending: false })
    if (error) {
      setErrorMsg('Daftar kuis tidak bisa dimuat. Periksa koneksi lalu coba lagi.')
      setStatus('error')
      return
    }
    setItems((data ?? []) as Kuis[])
    setStatus('ready')
  }, [])

  useEffect(() => {
    if (isSupabaseConfigured) void muat()
  }, [muat])

  const muatDetail = useCallback(async (kuis: Kuis) => {
    setSoalStatus('loading')
    const [soalRes, nilai, profilRes] = await Promise.all([
      supabase
        .from('kuis_soal')
        .select('id, kuis_id, pertanyaan, pilihan, jawaban_benar, poin, urutan, created_at')
        .eq('kuis_id', kuis.id)
        .order('urutan', { ascending: true })
        .order('created_at', { ascending: true }),
      daftarNilaiKuis(kuis.id),
      supabase.from('profiles').select('id, nama, jabatan'),
    ])
    if (soalRes.error) {
      setSoalStatus('error')
      setSoalList([])
    } else {
      setSoalList((soalRes.data ?? []) as KuisSoal[])
      setSoalStatus('ready')
    }
    setNilaiList(nilai)
    // Wali Kelas BUKAN siswa: jangan ikut dihitung total / daftar Belum.
    const profil = ((profilRes.data ?? []) as { id: string; nama: string; jabatan?: string | null }[])
      .filter((p) => (p.jabatan ?? '').trim().toLowerCase() !== 'wali kelas')
    setTotalAnggota(profil.length)
    const sudah = new Set(nilai.map((n) => n.member_id))
    setNamaBelum(profil.filter((p) => !sudah.has(p.id)).map((p) => p.nama))
  }, [])

  useEffect(() => {
    if (terpilih) void muatDetail(terpilih)
  }, [terpilih, muatDetail])

  function bukaTambah() {
    setEditing(null)
    setJudul('')
    setMapel('')
    setDeskripsi('')
    setAktif(true)
    setFormError('')
    setFormOpen(true)
  }

  function bukaUbah(item: Kuis) {
    setEditing(item)
    setJudul(item.judul)
    setMapel(item.mapel)
    setDeskripsi(item.deskripsi ?? '')
    setAktif(item.aktif)
    setFormError('')
    setFormOpen(true)
  }

  async function simpanKuis(e: React.FormEvent) {
    e.preventDefault()
    if (!judul.trim() || !mapel.trim()) {
      setFormError('Judul dan mata pelajaran wajib diisi.')
      return
    }
    setSaving(true)
    setFormError('')
    try {
      let idBaru: string | null = null
      const payload = {
        judul: judul.trim(),
        mapel: mapel.trim(),
        deskripsi: deskripsi.trim() || null,
        aktif,
      }
      if (editing) {
        const { error } = await supabase.from('kuis').update(payload).eq('id', editing.id)
        if (error) throw error
        idBaru = editing.id
        if (terpilih?.id === editing.id) {
          setTerpilih({ ...terpilih, ...payload })
        }
      } else {
        const { data: baru, error } = await supabase
          .from('kuis')
          .insert({ ...payload, dibuat_oleh: user?.id ?? null })
          .select('id')
          .single()
        if (error) throw error
        idBaru = (baru as { id: string } | null)?.id ?? null
      }
      // Notifikasi paksa (v10.20): simpan dulu, lalu kirim push. Gagal
      // kirim tidak boleh menggagalkan simpan.
      setPeringatanNotif(null)
      const hasilNotif = await kirimNotifPaksa({
        title: editing ? `Kuis diubah: ${judul.trim()}` : `Kuis baru: ${judul.trim()}`,
        body: `Kuis ${mapel.trim()} — ${editing ? 'diperbarui' : 'baru dibuka'}. Buka halaman Kuis untuk mengerjakan.`,
        url: '/kuis',
      })
      if (hasilNotif === 'gagal') {
        setPeringatanNotif('Kuis tersimpan, tapi notifikasi gagal terkirim ke HP siswa.')
      }
      setFormOpen(false)
      await muat()
      if (idBaru) gulirKeItem(idBaru)
    } catch (err) {
      setFormError(pesanSimpanRamah(err))
    } finally {
      setSaving(false)
    }
  }

  async function arsipkan() {
    if (!arsipTarget) return
    setMengarsipkan(true)
    try {
      const { error } = await supabase
        .from('kuis')
        .update({ diarsipkan: true, diarsipkan_pada: new Date().toISOString() })
        .eq('id', arsipTarget.id)
      if (error) throw error
      const target = arsipTarget
      setPeringatanNotif(null)
      const hasilNotif = await kirimNotifPaksa({
        title: `Kuis diarsipkan: ${target.judul}`,
        body: 'Kuis tidak tampil lagi di halaman publik.',
        url: '/kuis',
      })
      if (hasilNotif === 'gagal') {
        setPeringatanNotif('Kuis terarsip, tapi notifikasi gagal terkirim ke HP siswa.')
      }
      if (terpilih?.id === target.id) setTerpilih(null)
      setArsipTarget(null)
      await muat()
    } catch (err) {
      setErrorMsg(`Gagal mengarsipkan kuis: ${pesanError(err)}`)
      setStatus('error')
      setArsipTarget(null)
    } finally {
      setMengarsipkan(false)
    }
  }

  function bukaTambahSoal() {
    setSoalEditing(null)
    setPertanyaan('')
    setPilihan(['', '', '', ''])
    setJawabanBenar(0)
    setPoin(10)
    setSoalFormError('')
    setSoalFormOpen(true)
  }

  function bukaUbahSoal(soal: KuisSoal) {
    setSoalEditing(soal)
    setPertanyaan(soal.pertanyaan)
    setPilihan([...soal.pilihan])
    setJawabanBenar(soal.jawaban_benar)
    setPoin(soal.poin)
    setSoalFormError('')
    setSoalFormOpen(true)
  }

  async function simpanSoal(e: React.FormEvent) {
    e.preventDefault()
    if (!terpilih) return
    if (!pertanyaan.trim()) {
      setSoalFormError('Pertanyaan wajib diisi.')
      return
    }
    const pilihanBersih = pilihan.map((p) => p.trim())
    if (pilihanBersih.some((p) => p === '')) {
      setSoalFormError('Keempat pilihan jawaban wajib diisi.')
      return
    }
    if (!Number.isInteger(poin) || poin < 1) {
      setSoalFormError('Poin harus bilangan bulat minimal 1.')
      return
    }
    setSavingSoal(true)
    setSoalFormError('')
    try {
      if (soalEditing) {
        const { error } = await supabase
          .from('kuis_soal')
          .update({
            pertanyaan: pertanyaan.trim(),
            pilihan: pilihanBersih,
            jawaban_benar: jawabanBenar,
            poin,
          })
          .eq('id', soalEditing.id)
        if (error) throw error
      } else {
        const urutanBaru = soalList.length === 0 ? 0 : Math.max(...soalList.map((s) => s.urutan)) + 1
        const { error } = await supabase.from('kuis_soal').insert({
          kuis_id: terpilih.id,
          pertanyaan: pertanyaan.trim(),
          pilihan: pilihanBersih,
          jawaban_benar: jawabanBenar,
          poin,
          urutan: urutanBaru,
        })
        if (error) throw error
      }
      setSoalFormOpen(false)
      await muatDetail(terpilih)
    } catch (err) {
      setSoalFormError(pesanSimpanRamah(err))
    } finally {
      setSavingSoal(false)
    }
  }

  async function hapusSoal() {
    if (!soalHapusTarget || !terpilih) return
    setMenghapusSoal(true)
    try {
      const { error } = await supabase.from('kuis_soal').delete().eq('id', soalHapusTarget.id)
      if (error) throw error
      setSoalHapusTarget(null)
      await muatDetail(terpilih)
    } catch (err) {
      setSoalFormError(pesanSimpanRamah(err))
      setSoalHapusTarget(null)
    } finally {
      setMenghapusSoal(false)
    }
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
        <NotConfigured />
      </div>
    )
  }

  // ---- Tampilan detail: soal + nilai satu kuis ----
  if (terpilih) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
        <button
          type="button"
          onClick={() => setTerpilih(null)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/70 bg-white/60 px-4 py-2 text-sm font-semibold text-[var(--text)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Kembali ke daftar kuis
        </button>
        <div className="mt-4">
          <PageHeader
            title={terpilih.judul}
            description={`${terpilih.mapel} · ${soalList.length} soal · ${terpilih.aktif ? 'Aktif' : 'Nonaktif'} · dibuat ${formatTanggal(terpilih.created_at)}`}
            action={
              bolehUbah ? (
                <Button variant="primary" onClick={() => bukaUbah(terpilih)}>
                  <Pencil className="h-4 w-4" aria-hidden />
                  Ubah kuis
                </Button>
              ) : undefined
            }
          />
        </div>

        {soalFormError && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {soalFormError}
          </p>
        )}

        <div className="mt-6 flex items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-[var(--text)]">Soal</h2>
          {bolehUbah && (
            <Button variant="primary" onClick={bukaTambahSoal}>
              <Plus className="h-4 w-4" aria-hidden />
              Tambah soal
            </Button>
          )}
        </div>
        {soalStatus === 'loading' ? (
          <div className="mt-6">
            <LoadingSpinner label="Memuat soal..." />
          </div>
        ) : soalStatus === 'error' ? (
          <div className="mt-6">
            <EmptyState
              icon={<FileQuestion className="h-8 w-8 text-red-500" aria-hidden />}
              title="Soal gagal dimuat"
              description="Coba muat ulang halaman ini."
            />
          </div>
        ) : soalList.length === 0 ? (
          <div className="mt-6">
            <EmptyState
              icon={<FileQuestion className="h-8 w-8 text-[var(--teal)]" aria-hidden />}
              title="Belum ada soal"
              description="Tambahkan soal supaya kuis bisa dikerjakan siswa."
              action={bolehUbah ? <Button onClick={bukaTambahSoal}>Tambah soal pertama</Button> : undefined}
            />
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {soalList.map((soal, i) => (
              <motion.div key={soal.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, delay: i * 0.03 }}>
                <Card>
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-700/10 text-sm font-extrabold text-teal-700">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-bold text-[var(--text)]">{soal.pertanyaan}</p>
                      <ul className="mt-2 space-y-1">
                        {soal.pilihan.map((teks, pi) => (
                          <li
                            key={pi}
                            className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm ${
                              pi === soal.jawaban_benar
                                ? 'bg-emerald-100 font-semibold text-emerald-800'
                                : 'bg-white/50 text-[var(--text-muted)]'
                            }`}
                          >
                            <span className="font-extrabold">{HURUF[pi]}.</span>
                            <span className="flex-1">{teks}</span>
                            {pi === soal.jawaban_benar && <span>✓ Benar</span>}
                          </li>
                        ))}
                      </ul>
                      <p className="mt-1.5 text-xs text-[var(--text-muted)]">{soal.poin} poin</p>
                    </div>
                    {bolehUbah && (
                      <div className="flex shrink-0 gap-1">
                        <Button variant="ghost" onClick={() => bukaUbahSoal(soal)} aria-label={`Ubah soal ${i + 1}`}>
                          <Pencil className="h-4 w-4" aria-hidden />
                        </Button>
                        <Button variant="ghost" onClick={() => setSoalHapusTarget(soal)} aria-label={`Hapus soal ${i + 1}`}>
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </Button>
                      </div>
                    )}
                  </div>
                </Card>
              </motion.div>
            ))}
          </div>
        )}

        <h2 className="mt-8 text-lg font-extrabold text-[var(--text)]">Nilai siswa</h2>
        {nilaiList.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--text-muted)]">
            Belum ada siswa yang mengerjakan kuis ini.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {nilaiList.map((n) => (
              <div key={n.member_id} className="glass flex items-center justify-between gap-3 p-3.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[var(--text)]">{n.nama}</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {formatTanggal(n.selesai_at)}
                  </p>
                </div>
                <Badge tone="blue">
                  {n.skor}/{n.total_poin} · {n.total_soal} soal
                </Badge>
              </div>
            ))}
          </div>
        )}
        {totalAnggota > 0 && (
          <p className="mt-3 text-sm text-[var(--text-muted)]">
            {nilaiList.length} dari {totalAnggota} siswa sudah mengerjakan
            {namaBelum.length > 0 ? ` — belum: ${namaBelum.join(', ')}` : ' — semua sudah mengerjakan.'}
          </p>
        )}

        <Modal open={soalFormOpen} onClose={() => setSoalFormOpen(false)} title={soalEditing ? 'Ubah soal' : 'Tambah soal'}>
          <form onSubmit={simpanSoal} className="space-y-4">
            <div>
              <label htmlFor="kuis-pertanyaan" className={labelClass}>Pertanyaan</label>
              <textarea id="kuis-pertanyaan" className={`${inputClass} min-h-20 resize-y`} value={pertanyaan} onChange={(e) => setPertanyaan(e.target.value)} placeholder="Contoh: Berapa hasil 7 × 8?" />
            </div>
            {pilihan.map((p, i) => (
              <div key={i}>
                <label htmlFor={`kuis-pilihan-${i}`} className={labelClass}>
                  Pilihan {HURUF[i]}
                  {jawabanBenar === i ? ' (jawaban benar)' : ''}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id={`kuis-pilihan-${i}`}
                    className={inputClass}
                    value={p}
                    onChange={(e) =>
                      setPilihan((lama) => lama.map((x, xi) => (xi === i ? e.target.value : x)))
                    }
                    placeholder={`Pilihan ${HURUF[i]}`}
                    maxLength={300}
                  />
                  <button
                    type="button"
                    onClick={() => setJawabanBenar(i)}
                    aria-pressed={jawabanBenar === i}
                    aria-label={`Tandai pilihan ${HURUF[i]} sebagai jawaban benar`}
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition ${
                      jawabanBenar === i
                        ? 'border-[var(--teal)] bg-emerald-100 text-emerald-700'
                        : 'border-white/70 bg-white/60 text-slate-400'
                    }`}
                  >
                    <CheckCircle2 className="h-5 w-5" aria-hidden />
                  </button>
                </div>
              </div>
            ))}
            <p className="text-xs text-[var(--text-muted)]">
              Ketuk tanda centang di samping pilihan untuk menandai jawaban benar.
            </p>
            <div>
              <label htmlFor="kuis-poin" className={labelClass}>Poin soal ini</label>
              <input
                id="kuis-poin"
                type="number"
                min={1}
                className={inputClass}
                value={poin}
                onChange={(e) => setPoin(Number(e.target.value))}
              />
            </div>
            {soalFormError ? <p className="text-sm text-red-600">{soalFormError}</p> : null}
            <div className="flex gap-2">
              <Button type="submit" disabled={savingSoal} className="flex-1">
                {savingSoal ? 'Menyimpan...' : 'Simpan soal'}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setSoalFormOpen(false)}>
                Batal
              </Button>
            </div>
          </form>
        </Modal>

        <Modal open={soalHapusTarget !== null} onClose={() => setSoalHapusTarget(null)} title="Hapus soal?">
          <p className="text-sm text-[var(--text-muted)]">
            Soal "{soalHapusTarget?.pertanyaan}" akan dihapus permanen. Siswa
            yang sudah mengerjakan kuis ini tetap menyimpan nilainya.
          </p>
          <div className="mt-5 flex gap-2">
            <Button variant="secondary" onClick={() => void hapusSoal()} disabled={menghapusSoal} className="flex-1">
              <Trash2 className="h-4 w-4" aria-hidden />
              {menghapusSoal ? 'Menghapus...' : 'Ya, hapus'}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setSoalHapusTarget(null)}>
              Batal
            </Button>
          </div>
        </Modal>

        <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Ubah kuis' : 'Tambah kuis'}>
          <form onSubmit={simpanKuis} className="space-y-4">
            <div>
              <label htmlFor="kuis-judul" className={labelClass}>Judul kuis</label>
              <input id="kuis-judul" className={inputClass} value={judul} onChange={(e) => setJudul(e.target.value)} placeholder="Contoh: Kuis Perkalian" maxLength={200} />
            </div>
            <div>
              <label htmlFor="kuis-mapel" className={labelClass}>Mata pelajaran</label>
              <input id="kuis-mapel" className={inputClass} value={mapel} onChange={(e) => setMapel(e.target.value)} placeholder="Contoh: Matematika" maxLength={100} />
            </div>
            <div>
              <label htmlFor="kuis-deskripsi" className={labelClass}>Deskripsi (opsional)</label>
              <textarea id="kuis-deskripsi" className={`${inputClass} min-h-20 resize-y`} value={deskripsi} onChange={(e) => setDeskripsi(e.target.value)} placeholder="Contoh: Kuis singkat 5 soal, kerjakan dengan jujur" />
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
              <input
                id="kuis-aktif"
                type="checkbox"
                checked={aktif}
                onChange={(e) => setAktif(e.target.checked)}
                className="h-5 w-5 accent-teal-700"
              />
              Kuis aktif (bisa dikerjakan siswa)
            </label>
            {formError ? <p className="text-sm text-red-600">{formError}</p> : null}
            <div className="flex gap-2">
              <Button type="submit" disabled={saving} className="flex-1">
                {saving ? 'Menyimpan...' : 'Simpan'}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>
                Batal
              </Button>
            </div>
          </form>
        </Modal>
      </div>
    )
  }

  // ---- Tampilan daftar kuis ----
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
      <PageHeader
        title="Kuis Online"
        description="Buat kuis pilihan ganda — siswa mengerjakan sekali, nilai langsung keluar otomatis."
        action={
          bolehUbah ? (
            <Button variant="primary" onClick={bukaTambah}>
              <Plus className="h-4 w-4" aria-hidden />
              Tambah kuis
            </Button>
          ) : undefined
        }
      />

      {peringatanNotif ? (
        <p role="status" className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
          {peringatanNotif}
        </p>
      ) : null}

      {status === 'loading' ? (
        <div className="mt-10">
          <LoadingSpinner label="Memuat kuis..." />
        </div>
      ) : status === 'error' ? (
        <div className="mt-10">
          <EmptyState
            icon={<FileQuestion className="h-8 w-8 text-red-500" aria-hidden />}
            title="Kuis gagal dimuat"
            description={errorMsg}
            action={<Button onClick={() => void muat()}>Coba lagi</Button>}
          />
        </div>
      ) : items.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon={<FileQuestion className="h-8 w-8 text-[var(--teal)]" aria-hidden />}
            title="Belum ada kuis"
            description="Kuis akan muncul di sini setelah pengurus kelas menambahkannya."
            action={bolehUbah ? <Button onClick={bukaTambah}>Tambah kuis pertama</Button> : undefined}
          />
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {items.map((item, idx) => (
            <motion.div
              key={item.id}
              data-item-id={item.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: idx * 0.04 }}
            >
              <Card>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setTerpilih(item)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    aria-label={`Kelola kuis ${item.judul}`}
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0d9488] to-sky-600 text-white">
                      <FileQuestion className="h-5 w-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-[var(--text)]">{item.judul}</span>
                        {item.aktif ? <Badge tone="green">Aktif</Badge> : <Badge tone="slate">Nonaktif</Badge>}
                      </span>
                      <span className="mt-0.5 block text-sm text-[var(--text-muted)]">
                        {item.mapel}
                        {item.deskripsi ? ` · ${item.deskripsi}` : ''}
                      </span>
                      <span className="mt-0.5 block text-xs text-[var(--text-muted)]">
                        Dibuat {formatTanggal(item.created_at)}
                      </span>
                    </span>
                  </button>
                  {bolehUbah ? (
                    <div className="flex shrink-0 gap-1">
                      <Button variant="ghost" onClick={() => bukaUbah(item)} aria-label={`Ubah ${item.judul}`}>
                        <Pencil className="h-4 w-4" aria-hidden />
                      </Button>
                      <Button variant="ghost" onClick={() => setArsipTarget(item)} aria-label={`Arsipkan ${item.judul}`}>
                        <Archive className="h-4 w-4" aria-hidden />
                      </Button>
                    </div>
                  ) : null}
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Ubah kuis' : 'Tambah kuis'}>
        <form onSubmit={simpanKuis} className="space-y-4">
          <div>
            <label htmlFor="kuis-judul" className={labelClass}>Judul kuis</label>
            <input id="kuis-judul" className={inputClass} value={judul} onChange={(e) => setJudul(e.target.value)} placeholder="Contoh: Kuis Perkalian" maxLength={200} />
          </div>
          <div>
            <label htmlFor="kuis-mapel" className={labelClass}>Mata pelajaran</label>
            <input id="kuis-mapel" className={inputClass} value={mapel} onChange={(e) => setMapel(e.target.value)} placeholder="Contoh: Matematika" maxLength={100} />
          </div>
          <div>
            <label htmlFor="kuis-deskripsi" className={labelClass}>Deskripsi (opsional)</label>
            <textarea id="kuis-deskripsi" className={`${inputClass} min-h-20 resize-y`} value={deskripsi} onChange={(e) => setDeskripsi(e.target.value)} placeholder="Contoh: Kuis singkat 5 soal, kerjakan dengan jujur" />
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
            <input
              id="kuis-aktif"
              type="checkbox"
              checked={aktif}
              onChange={(e) => setAktif(e.target.checked)}
              className="h-5 w-5 accent-teal-700"
            />
            Kuis aktif (bisa dikerjakan siswa)
          </label>
          {formError ? <p className="text-sm text-red-600">{formError}</p> : null}
          <div className="flex gap-2">
            <Button type="submit" disabled={saving} className="flex-1">
              {saving ? 'Menyimpan...' : 'Simpan'}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={arsipTarget !== null} onClose={() => setArsipTarget(null)} title="Arsipkan kuis?">
        <p className="text-sm text-[var(--text-muted)]">
          Kuis "{arsipTarget?.judul}" akan dipindah ke Arsip dan tidak tampil lagi di halaman publik. Nilai siswa yang sudah mengerjakan tetap tersimpan. Kuis bisa dipulihkan dari Arsip.
        </p>
        <div className="mt-5 flex gap-2">
          <Button variant="secondary" onClick={() => void arsipkan()} disabled={mengarsipkan} className="flex-1">
            <Archive className="h-4 w-4" aria-hidden />
            {mengarsipkan ? 'Mengarsipkan...' : 'Ya, arsipkan'}
          </Button>
          <Button type="button" variant="secondary" onClick={() => setArsipTarget(null)}>
            Batal
          </Button>
        </div>
      </Modal>
    </div>
  )
}
