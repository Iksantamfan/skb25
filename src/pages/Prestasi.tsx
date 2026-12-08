import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { motion } from 'framer-motion'
import { CalendarDays, Pencil, Plus, Trash2, Trophy, Upload, User } from 'lucide-react'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { can, useRoles } from '../lib/roles'
import { buatIdUnik, kecilkanGambar } from '../lib/gambar'
import { pesanSimpanRamah } from '../lib/pesanSimpan'
import { gulirKeItem } from '../lib/scroll'
import { urlFotoPrestasi } from '../components/sections/PrestasiSection'
import type { Prestasi } from '../lib/types'
import { Badge, Button, Card, EmptyState, LoadingSpinner, Modal, NotConfigured, PageHeader } from '../components/ui'

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]'
const labelClass = 'mb-1.5 block text-sm font-semibold text-[var(--text)] '

const TINGKAT_SARAN = ['Sekolah', 'Kecamatan', 'Kota', 'Provinsi', 'Nasional']

function formatTanggal(iso: string | null): string | null {
  if (!iso) return null
  return new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export default function PrestasiPage() {
  const roles = useRoles()
  const bolehUbah = can(roles, 'prestasi')

  const [items, setItems] = useState<Prestasi[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const sudahMuat = useRef(false)
  useEffect(() => {
    if (status !== 'loading' && status !== 'error') sudahMuat.current = true
  }, [status])
  const [errorMsg, setErrorMsg] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Prestasi | null>(null)
  const [judul, setJudul] = useState('')
  const [nama, setNama] = useState('')
  const [tingkat, setTingkat] = useState('')
  const [tanggal, setTanggal] = useState('')
  const [keterangan, setKeterangan] = useState('')
  const [fotoUrl, setFotoUrl] = useState('')
  const [mengunggahFoto, setMengunggahFoto] = useState(false)
  const [fotoError, setFotoError] = useState<string | null>(null)
  const [pratinjauLokal, setPratinjauLokal] = useState<string | null>(null)
  const inputFileFotoRef = useRef<HTMLInputElement | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [hapusTarget, setHapusTarget] = useState<Prestasi | null>(null)
  const [menghapus, setMenghapus] = useState(false)

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current
    if (pertama) setStatus('loading')
    setErrorMsg('')
    const { data, error } = await supabase
      .from('prestasi')
      .select('id, judul, nama, tingkat, tanggal, keterangan, foto_url, created_at')
      .order('tanggal', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
    if (error) {
      setErrorMsg('Daftar prestasi tidak bisa dimuat. Periksa koneksi lalu coba lagi.')
      setStatus('error')
      return
    }
    setItems((data ?? []) as Prestasi[])
    setStatus('ready')
  }, [])

  useEffect(() => {
    if (isSupabaseConfigured) void muat()
  }, [muat])

  function bukaTambah() {
    setEditing(null)
    setJudul('')
    setNama('')
    setTingkat('')
    setTanggal('')
    setKeterangan('')
    setFotoUrl('')
    setFotoError(null)
    setPratinjauLokal(null)
    setFormError('')
    setFormOpen(true)
  }

  function bukaUbah(item: Prestasi) {
    setEditing(item)
    setJudul(item.judul)
    setNama(item.nama ?? '')
    setTingkat(item.tingkat ?? '')
    setTanggal(item.tanggal ?? '')
    setKeterangan(item.keterangan ?? '')
    setFotoUrl(item.foto_url ?? '')
    setFotoError(null)
    setPratinjauLokal(null)
    setFormError('')
    setFormOpen(true)
  }

  // Foto dipilih dari galeri HP (input file native), pola halaman Galeri:
  // dikecilkan di sisi klien lalu diunggah ke bucket galeri; URL publik
  // hasil upload mengisi kolom foto di bawah (bisa diubah manual).
  async function pilihFotoDariHp(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setFotoError('Pilih file gambar (JPG/PNG).')
      return
    }
    setFotoError(null)
    setMengunggahFoto(true)
    try {
      const blob = await kecilkanGambar(file)
      const lokal = URL.createObjectURL(blob)
      setPratinjauLokal((lama) => {
        if (lama) URL.revokeObjectURL(lama)
        return lokal
      })
      const namaFile = `${buatIdUnik()}.jpg`
      const { error: upErr } = await supabase.storage
        .from('galeri')
        .upload(namaFile, blob, { contentType: 'image/jpeg', upsert: false })
      if (upErr) throw upErr
      const { data: pub } = supabase.storage.from('galeri').getPublicUrl(namaFile)
      setFotoUrl(pub.publicUrl)
    } catch (err) {
      setFotoError(`Gagal mengunggah foto: ${pesanError(err)}`)
    } finally {
      setMengunggahFoto(false)
    }
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    if (!judul.trim()) {
      setFormError('Judul prestasi wajib diisi.')
      return
    }
    setSaving(true)
    setFormError('')
    try {
      let idBaru: string | null = null
      const payload = {
        judul: judul.trim(),
        nama: nama.trim() || null,
        tingkat: tingkat.trim() || null,
        tanggal: tanggal || null,
        keterangan: keterangan.trim() || null,
        foto_url: fotoUrl.trim() || null,
      }
      if (editing) {
        const { error } = await supabase.from('prestasi').update(payload).eq('id', editing.id)
        if (error) throw error
        idBaru = editing.id
      } else {
        const { data: baru, error } = await supabase
          .from('prestasi')
          .insert(payload)
          .select('id')
          .single()
        if (error) throw error
        idBaru = (baru as { id: string } | null)?.id ?? null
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

  async function hapus() {
    if (!hapusTarget) return
    setMenghapus(true)
    try {
      const { error } = await supabase.from('prestasi').delete().eq('id', hapusTarget.id)
      if (error) throw error
      // Foto yang diunggah ke bucket galeri ikut dihapus dari Storage.
      // Foto dari path lokal (/prestasi/...) atau URL luar tidak disentuh.
      const cocok = hapusTarget.foto_url?.match(/\/storage\/v1\/object\/public\/galeri\/(.+)$/)
      if (cocok) {
        const { error: stErr } = await supabase.storage
          .from('galeri')
          .remove([decodeURIComponent(cocok[1])])
        if (stErr) {
          console.warn('File prestasi di Storage gagal dihapus:', stErr.message)
        }
      }
      setHapusTarget(null)
      await muat()
    } catch (err) {
      setErrorMsg(`Gagal menghapus prestasi: ${pesanError(err)}`)
      setStatus('error')
      setHapusTarget(null)
    } finally {
      setMenghapus(false)
    }
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
        <NotConfigured />
      </div>
    )
  }

  const fotoTampil = pratinjauLokal ?? urlFotoPrestasi(fotoUrl)

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
      <PageHeader
        title="Prestasi"
        description="Prestasi siswa SKB 25 — tampil di Beranda (slider) dan halaman Prestasi."
        action={
          bolehUbah ? (
            <Button variant="primary" onClick={bukaTambah}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah prestasi
            </Button>
          ) : undefined
        }
      />

      {status === 'loading' ? (
        <div className="mt-10">
          <LoadingSpinner label="Memuat prestasi..." />
        </div>
      ) : status === 'error' ? (
        <div className="mt-10">
          <EmptyState
            icon={<Trophy className="h-8 w-8 text-red-500" aria-hidden="true" />}
            title="Prestasi gagal dimuat"
            description={errorMsg}
            action={<Button onClick={() => void muat()}>Coba lagi</Button>}
          />
        </div>
      ) : items.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon={<Trophy className="h-8 w-8 text-[var(--teal)]" aria-hidden="true" />}
            title="Belum ada prestasi"
            description="Prestasi siswa akan muncul di sini setelah ditambahkan."
            action={bolehUbah ? <Button onClick={bukaTambah}>Tambah prestasi pertama</Button> : undefined}
          />
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {items.map((item, idx) => {
            const foto = urlFotoPrestasi(item.foto_url)
            const tanggalTxt = formatTanggal(item.tanggal)
            return (
              <motion.div
                key={item.id}
                data-item-id={item.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: idx * 0.04 }}
              >
                <Card>
                  <div className="flex items-center gap-3">
                    {foto ? (
                      <img
                        src={foto}
                        alt={item.judul}
                        className="h-20 w-16 shrink-0 rounded-xl object-cover"
                      />
                    ) : (
                      <span className="flex h-20 w-16 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-100 to-orange-100">
                        <Trophy className="h-6 w-6 text-amber-500" aria-hidden="true" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-base font-bold text-[var(--text)]">{item.judul}</p>
                        {item.tingkat ? <Badge tone="amber">{item.tingkat}</Badge> : null}
                      </div>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-[var(--text-muted)]">
                        {item.nama ? (
                          <span className="inline-flex items-center gap-1">
                            <User className="h-3.5 w-3.5" aria-hidden="true" />
                            {item.nama}
                          </span>
                        ) : null}
                        {tanggalTxt ? (
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                            {tanggalTxt}
                          </span>
                        ) : null}
                      </p>
                      {item.keterangan ? (
                        <p className="mt-1 text-sm text-[var(--text-muted)]">{item.keterangan}</p>
                      ) : null}
                    </div>
                    {bolehUbah ? (
                      <div className="flex shrink-0 gap-1">
                        <Button variant="ghost" onClick={() => bukaUbah(item)} aria-label={`Ubah ${item.judul}`}>
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button variant="ghost" onClick={() => setHapusTarget(item)} aria-label={`Hapus ${item.judul}`}>
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </Card>
              </motion.div>
            )
          })}
        </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Ubah prestasi' : 'Tambah prestasi'}>
        <form onSubmit={simpan} className="space-y-4">
          <div>
            <label htmlFor="prestasi-judul" className={labelClass}>Judul prestasi</label>
            <input id="prestasi-judul" className={inputClass} value={judul} onChange={(e) => setJudul(e.target.value)} placeholder="Contoh: Juara 1 Lomba Cerdas Cermat Tingkat Sudin" maxLength={200} />
          </div>
          <div>
            <label htmlFor="prestasi-nama" className={labelClass}>Nama siswa / tim (opsional)</label>
            <input id="prestasi-nama" className={inputClass} value={nama} onChange={(e) => setNama(e.target.value)} placeholder="Contoh: Tim Cerdas Cermat SKB 25" maxLength={200} />
          </div>
          <div>
            <label htmlFor="prestasi-tingkat" className={labelClass}>Tingkat (opsional)</label>
            <input id="prestasi-tingkat" className={inputClass} value={tingkat} onChange={(e) => setTingkat(e.target.value)} placeholder="Contoh: Sudin" maxLength={100} list="prestasi-tingkat-saran" />
            <datalist id="prestasi-tingkat-saran">
              {TINGKAT_SARAN.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
          <div>
            <label htmlFor="prestasi-tanggal" className={labelClass}>Tanggal (opsional)</label>
            <input id="prestasi-tanggal" type="date" className={inputClass} value={tanggal} onChange={(e) => setTanggal(e.target.value)} />
          </div>
          <div>
            <label htmlFor="prestasi-keterangan" className={labelClass}>Keterangan (opsional)</label>
            <textarea id="prestasi-keterangan" className={`${inputClass} min-h-20 resize-y`} value={keterangan} onChange={(e) => setKeterangan(e.target.value)} placeholder="Contoh: Lomba antar SKB se-Jakarta Timur" />
          </div>
          <div>
            <span className={labelClass}>Foto (opsional)</span>
            <div className="flex items-start gap-3">
              {fotoTampil ? (
                <img src={fotoTampil} alt="Pratinjau foto prestasi" className="h-24 w-[4.5rem] shrink-0 rounded-xl object-cover" />
              ) : (
                <span className="flex h-24 w-[4.5rem] shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-100 to-orange-100">
                  <Trophy className="h-6 w-6 text-amber-500" aria-hidden="true" />
                </span>
              )}
              <div className="min-w-0 flex-1 space-y-2">
                <input
                  ref={inputFileFotoRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void pilihFotoDariHp(e)}
                />
                <Button type="button" variant="secondary" disabled={mengunggahFoto} onClick={() => inputFileFotoRef.current?.click()}>
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  {mengunggahFoto ? 'Mengunggah...' : 'Pilih foto dari HP'}
                </Button>
                <input
                  id="prestasi-foto"
                  className={inputClass}
                  value={fotoUrl}
                  onChange={(e) => setFotoUrl(e.target.value)}
                  placeholder="atau tempel URL / path foto, contoh: /prestasi/nama-foto.jpg"
                />
                {fotoError ? <p className="text-sm text-red-600">{fotoError}</p> : null}
              </div>
            </div>
          </div>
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

      <Modal open={hapusTarget !== null} onClose={() => setHapusTarget(null)} title="Hapus prestasi?">
        <p className="text-sm text-[var(--text-muted)]">
          Prestasi "{hapusTarget?.judul}" akan dihapus permanen dan tidak tampil lagi di Beranda maupun halaman Prestasi.
        </p>
        <div className="mt-5 flex gap-2">
          <Button variant="secondary" onClick={() => void hapus()} disabled={menghapus} className="flex-1">
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {menghapus ? 'Menghapus...' : 'Ya, hapus'}
          </Button>
          <Button type="button" variant="secondary" onClick={() => setHapusTarget(null)}>
            Batal
          </Button>
        </div>
      </Modal>
    </div>
  )
}
