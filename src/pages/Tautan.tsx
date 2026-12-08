import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink, Pencil, Plus, Search, ShieldAlert, Trash2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { kirimNotifPaksa } from '../lib/push'
import type { Tautan } from '../lib/types'
import { can } from '../lib/roles'
import { gulirKeItem } from '../lib/scroll'
import { pesanSimpanRamah } from '../lib/pesanSimpan'
import {
  Button,
  Card,
  EmptyState,
  LoadingSpinner,
  Modal,
  NotConfigured,
  PageHeader,
  Peringatan,
} from '../components/ui'

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]'
const labelClass = 'mb-1.5 block text-sm font-semibold text-[var(--text)]'

type Status = 'loading' | 'ok' | 'error'

const FORM_KOSONG = { judul: '', url: '', kategori: 'Umum', deskripsi: '', urutan: '0' }

/** Admin: kelola tautan penting yang tampil di /tautan. */
export default function TautanPage() {
  const { roles, notConfigured } = useAuth()
  const [items, setItems] = useState<Tautan[]>([])
  const [status, setStatus] = useState<Status>('loading')
  // Muat pertama saja yang menampilkan spinner penuh. Muat ulang
  // (habis submit) tidak menyembunyikan daftar, supaya halaman
  // tidak melompat ke atas.
  const sudahMuat = useRef(false)
  useEffect(() => {
    if (status !== 'loading' && status !== 'error') sudahMuat.current = true
  }, [status])
  const [errorMsg, setErrorMsg] = useState('')
  const [cari, setCari] = useState('')
  const [formBuka, setFormBuka] = useState(false)
  const [form, setForm] = useState(FORM_KOSONG)
  const [editId, setEditId] = useState<string | null>(null)
  const [formError, setFormError] = useState('')
  const [menyimpan, setMenyimpan] = useState(false)
  const [hapusTarget, setHapusTarget] = useState<Tautan | null>(null)
  const [menghapus, setMenghapus] = useState(false)
  // Peringatan bila penyimpanan berhasil tapi push notifikasi gagal.
  const [peringatanNotif, setPeringatanNotif] = useState<string | null>(null)

  const bolehUbah = can(roles, 'tautan')

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current
    if (pertama) setStatus('loading')
    setErrorMsg('')
    const { data, error } = await supabase
      .from('tautan')
      .select('*')
      .order('urutan', { ascending: true })
      .order('created_at', { ascending: true })
    if (error) {
      setStatus('error')
      setErrorMsg(error.message)
      return
    }
    setItems((data ?? []) as Tautan[])
    setStatus('ok')
  }, [])

  useEffect(() => {
    if (notConfigured || !bolehUbah) return
    void muat()
  }, [notConfigured, bolehUbah, muat])

  const tersaring = useMemo(() => {
    const kata = cari.trim().toLowerCase()
    if (!kata) return items
    return items.filter(
      (t) =>
        t.judul.toLowerCase().includes(kata) ||
        t.kategori.toLowerCase().includes(kata) ||
        t.url.toLowerCase().includes(kata),
    )
  }, [items, cari])

  if (notConfigured) return <NotConfigured />

  if (!bolehUbah) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-6 w-6" />}
        title="Tidak ada akses"
        description="Halaman ini hanya untuk admin kelas. Kalau kamu merasa ini keliru, hubungi admin kelas."
      />
    )
  }

  function bukaTambah() {
    setForm(FORM_KOSONG)
    setEditId(null)
    setFormError('')
    setFormBuka(true)
  }

  function bukaEdit(t: Tautan) {
    setForm({
      judul: t.judul,
      url: t.url,
      kategori: t.kategori,
      deskripsi: t.deskripsi ?? '',
      urutan: String(t.urutan),
    })
    setEditId(t.id)
    setFormError('')
    setFormBuka(true)
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    const judul = form.judul.trim()
    const url = form.url.trim()
    const kategori = form.kategori.trim() || 'Umum'
    const urutan = Number(form.urutan)
    if (!judul) {
      setFormError('Judul wajib diisi.')
      return
    }
    if (!url.startsWith('https://')) {
      setFormError('URL harus diawali https://')
      return
    }
    if (Number.isNaN(urutan)) {
      setFormError('Urutan harus berupa angka.')
      return
    }
    setMenyimpan(true)
    setFormError('')
    try {
      const isi = {
        judul,
        url,
        kategori,
        deskripsi: form.deskripsi.trim() || null,
        urutan,
      }
      // v10.21: ingat id item supaya setelah daftar dimuat ulang halaman
      // bisa digulir kembali ke item yang baru ditambah/diubah.
      let idBaru: string | null = editId
      if (editId) {
        const { error } = await supabase.from('tautan').update(isi).eq('id', editId)
        if (error) throw new Error(error.message)
      } else {
        const { data: baru, error } = await supabase.from('tautan').insert(isi).select('id').single()
        if (error) throw new Error(error.message)
        idBaru = (baru as { id: string } | null)?.id ?? null
      }
      // Notifikasi paksa (v10.20): simpan dulu, lalu kirim push. Gagal
      // kirim tidak boleh menggagalkan simpan — tampilkan peringatan saja.
      setPeringatanNotif(null)
      const hasilNotif = await kirimNotifPaksa({
        title: editId ? `Tautan diubah: ${judul}` : `Tautan baru: ${judul}`,
        body: `Kategori ${kategori}. Cek halaman Tautan.`,
        url: '/tautan',
      })
      if (hasilNotif === 'gagal') {
        setPeringatanNotif('Tautan tersimpan, tapi notifikasi gagal terkirim ke HP siswa.')
      }
      setFormBuka(false)
      await muat()
      if (idBaru) gulirKeItem(idBaru)
    } catch (err) {
      setFormError(pesanSimpanRamah(err))
    } finally {
      setMenyimpan(false)
    }
  }

  async function hapus() {
    if (!hapusTarget) return
    setMenghapus(true)
    const { error } = await supabase.from('tautan').delete().eq('id', hapusTarget.id)
    setMenghapus(false)
    if (error) {
      setErrorMsg(error.message)
      return
    }
    const target = hapusTarget
    setPeringatanNotif(null)
    const hasilNotif = await kirimNotifPaksa({
      title: `Tautan dihapus: ${target.judul}`,
      body: 'Tautan tidak tampil lagi di halaman Tautan.',
      url: '/tautan',
    })
    if (hasilNotif === 'gagal') {
      setPeringatanNotif('Tautan terhapus, tapi notifikasi gagal terkirim ke HP siswa.')
    }
    setHapusTarget(null)
    await muat()
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
      <PageHeader
        title="Tautan Penting"
        description="Link penting buat anak kelas yang tampil di halaman Tautan."
        action={
          <Button onClick={bukaTambah}>
            <Plus className="h-5 w-5" /> Tambah tautan
          </Button>
        }
      />

      <div className="relative mb-4">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-[var(--text-muted)]"
          aria-hidden
        />
        <input
          type="search"
          value={cari}
          onChange={(e) => setCari(e.target.value)}
          placeholder="Cari judul, kategori, atau URL..."
          aria-label="Cari tautan"
          className={`${inputClass} pl-10`}
        />
      </div>

      {peringatanNotif && <Peringatan>{peringatanNotif}</Peringatan>}

      {status === 'loading' && <LoadingSpinner label="Memuat tautan..." />}
      {status === 'error' && (
        <EmptyState
          title="Gagal memuat tautan"
          description={errorMsg || 'Coba muat ulang halaman.'}
          action={<Button onClick={() => void muat()}>Coba lagi</Button>}
        />
      )}
      {status === 'ok' && items.length === 0 && (
        <EmptyState
          title="Belum ada tautan"
          description="Tambah tautan pertama lewat tombol di atas."
          action={<Button onClick={bukaTambah}>Tambah tautan</Button>}
        />
      )}
      {status === 'ok' && tersaring.length === 0 && items.length > 0 && (
        <EmptyState
          title="Tidak ada hasil"
          description={`Tidak ada tautan yang cocok dengan "${cari}".`}
        />
      )}
      {status === 'ok' && tersaring.length > 0 && (
        <div className="space-y-3">
          {tersaring.map((t) => (
            <Card key={t.id} data-item-id={t.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-base font-bold">{t.judul}</p>
                  <p className="mt-0.5 truncate text-sm text-[var(--text-muted)]">
                    {t.url}
                  </p>
                  <p className="mt-1 text-sm">
                    <span className="rounded-full bg-teal-100 px-2.5 py-0.5 font-semibold text-teal-800">
                      {t.kategori}
                    </span>{' '}
                    <span className="text-[var(--text-muted)]">
                      · urutan {t.urutan}
                    </span>
                  </p>
                  {t.deskripsi ? (
                    <p className="mt-1 text-sm text-[var(--text-muted)]">{t.deskripsi}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 gap-2">
                  <a
                    href={t.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Buka ${t.judul} di tab baru`}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/70 bg-white/70 text-[var(--text)] hover:bg-white"
                  >
                    <ExternalLink className="h-5 w-5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => bukaEdit(t)}
                    aria-label={`Ubah ${t.judul}`}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/70 bg-white/70 text-[var(--text)] hover:bg-white"
                  >
                    <Pencil className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setHapusTarget(t)}
                    aria-label={`Hapus ${t.judul}`}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="h-5 w-5" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={formBuka}
        onClose={() => setFormBuka(false)}
        title={editId ? 'Ubah tautan' : 'Tambah tautan'}
      >
        <form onSubmit={(e) => void simpan(e)} className="space-y-4">
          <div>
            <label htmlFor="tautan-judul" className={labelClass}>Judul</label>
            <input
              id="tautan-judul"
              type="text"
              value={form.judul}
              onChange={(e) => setForm((f) => ({ ...f, judul: e.target.value }))}
              className={inputClass}
              placeholder="cth. Google Classroom"
            />
          </div>
          <div>
            <label htmlFor="tautan-url" className={labelClass}>URL (https://)</label>
            <input
              id="tautan-url"
              type="url"
              value={form.url}
              onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
              className={inputClass}
              placeholder="https://..."
            />
          </div>
          <div>
            <label htmlFor="tautan-kategori" className={labelClass}>Kategori</label>
            <input
              id="tautan-kategori"
              type="text"
              value={form.kategori}
              onChange={(e) => setForm((f) => ({ ...f, kategori: e.target.value }))}
              className={inputClass}
              placeholder="cth. Belajar"
            />
          </div>
          <div>
            <label htmlFor="tautan-deskripsi" className={labelClass}>Deskripsi (opsional)</label>
            <textarea
              id="tautan-deskripsi"
              value={form.deskripsi}
              onChange={(e) => setForm((f) => ({ ...f, deskripsi: e.target.value }))}
              rows={2}
              className={`${inputClass} min-h-16 resize-y`}
            />
          </div>
          <div>
            <label htmlFor="tautan-urutan" className={labelClass}>Urutan</label>
            <input
              id="tautan-urutan"
              type="number"
              value={form.urutan}
              onChange={(e) => setForm((f) => ({ ...f, urutan: e.target.value }))}
              className={inputClass}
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
        title="Hapus tautan?"
      >
        <p className="text-sm leading-relaxed">
          Tautan <strong>{hapusTarget?.judul}</strong> akan dihapus dari halaman
          Tautan. Tindakan ini tidak bisa dibatalkan.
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
    </div>
  )
}
