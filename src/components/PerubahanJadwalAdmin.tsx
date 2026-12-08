import { useCallback, useEffect, useRef, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { kirimNotifPaksa } from '../lib/push'
import type { JadwalPerubahan, JadwalPerubahanJenis } from '../lib/types'
import { KELAS_PER_PAKET, labelPaketKelas, type Paket } from '../lib/paket'
import { can } from '../lib/roles'
import { JENIS_PERUBAHAN_LABEL } from '../lib/perubahanJadwal'
import { tanggalHariIniWIB } from '../lib/waktu'
import {
  Button,
  Card,
  EmptyState,
  LoadingSpinner,
  Modal,
  Peringatan,
} from './ui'

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]'
const labelClass = 'mb-1.5 block text-sm font-semibold text-[var(--text)]'

type Status = 'loading' | 'ok' | 'error'

const JENIS_OPSI: JadwalPerubahanJenis[] = [
  'kosong',
  'libur',
  'ganti_jam',
  'ganti_guru',
  'lainnya',
]

const FORM_KOSONG = {
  tanggal: '',
  jenis: 'kosong' as JadwalPerubahanJenis,
  // '' = semua paket / semua kelas (NULL di database).
  paket: '' as '' | Paket,
  kelas: '',
  mapel: '',
  jam_mulai: '',
  jam_selesai: '',
  guru: '',
  catatan: '',
}

/** Kelola perubahan jadwal sementara (kosong/libur/ganti jam/guru). */
export default function PerubahanJadwalAdmin() {
  const { roles } = useAuth()
  const [items, setItems] = useState<JadwalPerubahan[]>([])
  const [status, setStatus] = useState<Status>('loading')
  // Muat pertama saja yang menampilkan spinner penuh. Muat ulang
  // (habis submit) tidak menyembunyikan daftar, supaya halaman
  // tidak melompat ke atas.
  const sudahMuat = useRef(false)
  useEffect(() => {
    if (status !== 'loading' && status !== 'error') sudahMuat.current = true
  }, [status])
  const [errorMsg, setErrorMsg] = useState('')
  const [formBuka, setFormBuka] = useState(false)
  const [form, setForm] = useState(FORM_KOSONG)
  const [editId, setEditId] = useState<string | null>(null)
  const [formError, setFormError] = useState('')
  const [menyimpan, setMenyimpan] = useState(false)
  const [hapusTarget, setHapusTarget] = useState<JadwalPerubahan | null>(null)
  const [menghapus, setMenghapus] = useState(false)
  // Peringatan bila penyimpanan berhasil tapi push notifikasi gagal.
  const [peringatanNotif, setPeringatanNotif] = useState<string | null>(null)

  const bolehUbah = can(roles, 'jadwal')

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current
    if (pertama) setStatus('loading')
    setErrorMsg('')
    const { data, error } = await supabase
      .from('jadwal_perubahan')
      .select('*')
      .order('tanggal', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(50)
    if (error) {
      setStatus('error')
      setErrorMsg(error.message)
      return
    }
    setItems((data ?? []) as JadwalPerubahan[])
    setStatus('ok')
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  if (!bolehUbah) return null

  function bukaTambah() {
    setForm({ ...FORM_KOSONG, tanggal: tanggalHariIniWIB() })
    setEditId(null)
    setFormError('')
    setFormBuka(true)
  }

  function bukaEdit(p: JadwalPerubahan) {
    setForm({
      tanggal: p.tanggal,
      jenis: p.jenis,
      paket: p.paket ?? '',
      kelas: p.kelas ?? '',
      mapel: p.mapel ?? '',
      jam_mulai: p.jam_mulai ? p.jam_mulai.slice(0, 5) : '',
      jam_selesai: p.jam_selesai ? p.jam_selesai.slice(0, 5) : '',
      guru: p.guru ?? '',
      catatan: p.catatan ?? '',
    })
    setEditId(p.id)
    setFormError('')
    setFormBuka(true)
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    if (!form.tanggal) {
      setFormError('Tanggal wajib diisi.')
      return
    }
    if (
      (form.jam_mulai && !form.jam_selesai) ||
      (!form.jam_mulai && form.jam_selesai)
    ) {
      setFormError('Jam mulai dan jam selesai harus diisi berdua atau dikosongkan berdua.')
      return
    }
    setMenyimpan(true)
    setFormError('')
    try {
      const isi = {
        tanggal: form.tanggal,
        jenis: form.jenis,
        paket: form.paket || null,
        kelas: form.kelas || null,
        mapel: form.mapel.trim() || null,
        jam_mulai: form.jam_mulai ? `${form.jam_mulai}:00` : null,
        jam_selesai: form.jam_selesai ? `${form.jam_selesai}:00` : null,
        guru: form.guru.trim() || null,
        catatan: form.catatan.trim() || null,
      }
      if (editId) {
        const { error } = await supabase
          .from('jadwal_perubahan')
          .update(isi)
          .eq('id', editId)
        if (error) throw new Error(error.message)
      } else {
        const { error } = await supabase.from('jadwal_perubahan').insert(isi)
        if (error) throw new Error(error.message)
      }
      // Notifikasi paksa (v10.20): simpan dulu, lalu kirim push — untuk
      // perubahan BARU maupun UBAH. Gagal kirim tidak menggagalkan simpan.
      setPeringatanNotif(null)
      const jam =
        form.jam_mulai && form.jam_selesai
          ? ` (${form.jam_mulai}–${form.jam_selesai})`
          : ''
      const hasilNotif = await kirimNotifPaksa({
        title: editId
          ? `Perubahan jadwal diubah: ${JENIS_PERUBAHAN_LABEL[form.jenis]}${form.mapel ? ` — ${form.mapel.trim()}` : ''}${jam}`
          : `Perubahan jadwal: ${JENIS_PERUBAHAN_LABEL[form.jenis]}${form.mapel ? ` — ${form.mapel.trim()}` : ''}${jam}`,
        body: form.catatan.trim() || 'Ada perubahan jadwal hari ini.',
        url: form.paket && form.kelas ? `/jadwal?paket=${form.paket}&kelas=${form.kelas}` : '/jadwal',
      })
      if (hasilNotif === 'gagal') {
        setPeringatanNotif(
          editId
            ? 'Perubahan tersimpan, tapi notifikasi gagal terkirim ke HP siswa.'
            : 'Perubahan tersimpan, tapi notifikasi gagal terkirim ke HP siswa.',
        )
      }
      setFormBuka(false)
      await muat()
    } catch (err) {
      setFormError(
        err instanceof Error ? `Gagal menyimpan: ${err.message}` : 'Gagal menyimpan.',
      )
    } finally {
      setMenyimpan(false)
    }
  }

  async function hapus() {
    if (!hapusTarget) return
    setMenghapus(true)
    const { error } = await supabase
      .from('jadwal_perubahan')
      .delete()
      .eq('id', hapusTarget.id)
    setMenghapus(false)
    if (error) {
      setErrorMsg(error.message)
      return
    }
    const target = hapusTarget
    setPeringatanNotif(null)
    const hasilNotif = await kirimNotifPaksa({
      title: `Perubahan jadwal dihapus: ${JENIS_PERUBAHAN_LABEL[target.jenis]}${target.mapel ? ` — ${target.mapel}` : ''}`,
      body: `Perubahan jadwal tanggal ${target.tanggal} tidak berlaku lagi.`,
      url: '/jadwal',
    })
    if (hasilNotif === 'gagal') {
      setPeringatanNotif('Perubahan terhapus, tapi notifikasi gagal terkirim ke HP siswa.')
    }
    setHapusTarget(null)
    await muat()
  }

  const tanggalLabel = (iso: string) =>
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(`${iso}T00:00:00+07:00`))

  return (
    <section className="mt-10" aria-label="Perubahan jadwal">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Perubahan Jadwal</h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Perubahan sementara (jam kosong, libur, ganti jam/guru). Hanya tampil
            pada tanggalnya dan hilang otomatis setelah lewat.
          </p>
        </div>
        <Button onClick={bukaTambah}>
          <Plus className="h-5 w-5" /> Tambah perubahan
        </Button>
      </div>

      {peringatanNotif && (
        <div className="mb-3">
          <Peringatan>{peringatanNotif}</Peringatan>
        </div>
      )}

      {status === 'loading' && <LoadingSpinner label="Memuat perubahan jadwal..." />}
      {status === 'error' && (
        <EmptyState
          title="Gagal memuat perubahan jadwal"
          description={errorMsg || 'Coba muat ulang halaman.'}
          action={<Button onClick={() => void muat()}>Coba lagi</Button>}
        />
      )}
      {status === 'ok' && items.length === 0 && (
        <EmptyState
          title="Belum ada perubahan jadwal"
          description="Tambah perubahan kalau ada jam kosong, libur, atau ganti guru."
        />
      )}
      {status === 'ok' && items.length > 0 && (
        <div className="space-y-3">
          {items.map((p) => {
            const jam =
              p.jam_mulai && p.jam_selesai
                ? `${p.jam_mulai.slice(0, 5)}–${p.jam_selesai.slice(0, 5)}`
                : null
            const lewat = p.tanggal < tanggalHariIniWIB()
            return (
              <Card key={p.id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-base font-bold">
                      {JENIS_PERUBAHAN_LABEL[p.jenis]}
                      {p.mapel ? ` — ${p.mapel}` : ''}
                      {jam ? ` (${jam})` : ''}
                    </p>
                    <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                      {tanggalLabel(p.tanggal)}
                      {lewat ? ' · sudah lewat' : ''}
                      {p.paket && p.kelas ? ` · ${labelPaketKelas(p.paket, p.kelas)}` : ' · Semua kelas'}
                      {p.guru ? ` · guru pengganti: ${p.guru}` : ''}
                    </p>
                    {p.catatan ? (
                      <p className="mt-1 text-sm">{p.catatan}</p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => bukaEdit(p)}
                      aria-label={`Ubah perubahan jadwal ${tanggalLabel(p.tanggal)}`}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/70 bg-white/70 text-[var(--text)] hover:bg-white"
                    >
                      <Pencil className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setHapusTarget(p)}
                      aria-label={`Hapus perubahan jadwal ${tanggalLabel(p.tanggal)}`}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                    >
                      <Trash2 className="h-5 w-5" />
                    </button>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <Modal
        open={formBuka}
        onClose={() => setFormBuka(false)}
        title={editId ? 'Ubah perubahan jadwal' : 'Tambah perubahan jadwal'}
      >
        <form onSubmit={(e) => void simpan(e)} className="space-y-4">
          <div>
            <label htmlFor="perubahan-tanggal" className={labelClass}>Tanggal</label>
            <input
              id="perubahan-tanggal"
              type="date"
              value={form.tanggal}
              onChange={(e) => setForm((f) => ({ ...f, tanggal: e.target.value }))}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="perubahan-jenis" className={labelClass}>Jenis</label>
            <select
              id="perubahan-jenis"
              value={form.jenis}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  jenis: e.target.value as JadwalPerubahanJenis,
                }))
              }
              className={inputClass}
            >
              {JENIS_OPSI.map((j) => (
                <option key={j} value={j}>
                  {JENIS_PERUBAHAN_LABEL[j]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="perubahan-paket" className={labelClass}>
                Paket (opsional)
              </label>
              <select
                id="perubahan-paket"
                value={form.paket}
                onChange={(e) => {
                  const v = e.target.value as '' | Paket
                  setForm((f) => ({ ...f, paket: v, kelas: v ? KELAS_PER_PAKET[v][0] : '' }))
                }}
                className={inputClass}
              >
                <option value="">Semua paket</option>
                <option value="A">Paket A · SD</option>
                <option value="B">Paket B · SMP</option>
                <option value="C">Paket C · SMA</option>
              </select>
            </div>
            <div>
              <label htmlFor="perubahan-kelas" className={labelClass}>
                Kelas (opsional)
              </label>
              <select
                id="perubahan-kelas"
                value={form.kelas}
                onChange={(e) => setForm((f) => ({ ...f, kelas: e.target.value }))}
                className={inputClass}
                disabled={!form.paket}
              >
                <option value="">Semua kelas</option>
                {form.paket
                  ? KELAS_PER_PAKET[form.paket].map((k) => (
                      <option key={k} value={k}>
                        Kelas {k}
                      </option>
                    ))
                  : null}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="perubahan-mapel" className={labelClass}>
              Mata pelajaran (opsional)
            </label>
            <input
              id="perubahan-mapel"
              type="text"
              value={form.mapel}
              onChange={(e) => setForm((f) => ({ ...f, mapel: e.target.value }))}
              className={inputClass}
              placeholder="cth. Matematika"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="perubahan-jam-mulai" className={labelClass}>
                Jam mulai (opsional)
              </label>
              <input
                id="perubahan-jam-mulai"
                type="time"
                value={form.jam_mulai}
                onChange={(e) => setForm((f) => ({ ...f, jam_mulai: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="perubahan-jam-selesai" className={labelClass}>
                Jam selesai (opsional)
              </label>
              <input
                id="perubahan-jam-selesai"
                type="time"
                value={form.jam_selesai}
                onChange={(e) => setForm((f) => ({ ...f, jam_selesai: e.target.value }))}
                className={inputClass}
              />
            </div>
          </div>
          <div>
            <label htmlFor="perubahan-guru" className={labelClass}>
              Guru pengganti (opsional)
            </label>
            <input
              id="perubahan-guru"
              type="text"
              value={form.guru}
              onChange={(e) => setForm((f) => ({ ...f, guru: e.target.value }))}
              className={inputClass}
              placeholder="cth. Bu Lia"
            />
          </div>
          <div>
            <label htmlFor="perubahan-catatan" className={labelClass}>
              Catatan (opsional)
            </label>
            <textarea
              id="perubahan-catatan"
              value={form.catatan}
              onChange={(e) => setForm((f) => ({ ...f, catatan: e.target.value }))}
              rows={3}
              className={`${inputClass} min-h-20 resize-y`}
              placeholder="cth. Guru berhalangan, jam diganti istirahat."
            />
          </div>
          {formError && (
            <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
              {formError}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={menyimpan}>
              {menyimpan ? 'Menyimpan...' : 'Simpan'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setFormBuka(false)}>
              Batal
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={hapusTarget !== null}
        onClose={() => setHapusTarget(null)}
        title="Hapus perubahan jadwal?"
      >
        <p className="text-sm leading-relaxed">
          Perubahan jadwal{' '}
          <strong>
            {hapusTarget
              ? `${JENIS_PERUBAHAN_LABEL[hapusTarget.jenis]} — ${tanggalLabel(hapusTarget.tanggal)}`
              : ''}
          </strong>{' '}
          akan dihapus. Tindakan ini tidak bisa dibatalkan.
        </p>
        <div className="mt-4 flex gap-2">
          <Button variant="danger" onClick={() => void hapus()} disabled={menghapus}>
            {menghapus ? 'Menghapus...' : 'Hapus'}
          </Button>
          <Button variant="ghost" onClick={() => setHapusTarget(null)}>
            Batal
          </Button>
        </div>
      </Modal>
    </section>
  )
}
