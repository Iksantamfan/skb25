import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pencil, Plus, Search, ShieldAlert, Trash2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import type { Aturan } from '../lib/types'
import { can } from '../lib/roles'
import {
  Button,
  Card,
  EmptyState,
  LoadingSpinner,
  Modal,
  NotConfigured,
  PageHeader,
} from '../components/ui'

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]'
const labelClass = 'mb-1.5 block text-sm font-semibold text-[var(--text)]'

type Status = 'loading' | 'ok' | 'error'

const FORM_KOSONG = { judul: '', isi: '', urutan: '0' }

/** Admin: kelola aturan kelas yang tampil di /aturan. */
export default function AturanPage() {
  const { roles, notConfigured } = useAuth()
  const [items, setItems] = useState<Aturan[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [errorMsg, setErrorMsg] = useState('')
  const [cari, setCari] = useState('')
  const [formBuka, setFormBuka] = useState(false)
  const [form, setForm] = useState(FORM_KOSONG)
  const [editId, setEditId] = useState<string | null>(null)
  const [formError, setFormError] = useState('')
  const [menyimpan, setMenyimpan] = useState(false)
  const [hapusTarget, setHapusTarget] = useState<Aturan | null>(null)
  const [menghapus, setMenghapus] = useState(false)

  const bolehUbah = can(roles, 'aturan')

  const muat = useCallback(async () => {
    setStatus('loading')
    setErrorMsg('')
    const { data, error } = await supabase
      .from('aturan')
      .select('*')
      .order('urutan', { ascending: true })
      .order('created_at', { ascending: true })
    if (error) {
      setStatus('error')
      setErrorMsg(error.message)
      return
    }
    setItems((data ?? []) as Aturan[])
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
      (a) =>
        a.judul.toLowerCase().includes(kata) ||
        a.isi.toLowerCase().includes(kata),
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

  function bukaEdit(a: Aturan) {
    setForm({ judul: a.judul, isi: a.isi, urutan: String(a.urutan) })
    setEditId(a.id)
    setFormError('')
    setFormBuka(true)
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    const judul = form.judul.trim()
    const isi = form.isi.trim()
    const urutan = Number(form.urutan)
    if (!judul) {
      setFormError('Judul wajib diisi.')
      return
    }
    if (!isi) {
      setFormError('Isi aturan wajib diisi.')
      return
    }
    if (Number.isNaN(urutan)) {
      setFormError('Urutan harus berupa angka.')
      return
    }
    setMenyimpan(true)
    setFormError('')
    try {
      const data = { judul, isi, urutan }
      if (editId) {
        const { error } = await supabase.from('aturan').update(data).eq('id', editId)
        if (error) throw new Error(error.message)
      } else {
        const { error } = await supabase.from('aturan').insert(data)
        if (error) throw new Error(error.message)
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
    const { error } = await supabase.from('aturan').delete().eq('id', hapusTarget.id)
    setMenghapus(false)
    if (error) {
      setErrorMsg(error.message)
      return
    }
    setHapusTarget(null)
    await muat()
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
      <PageHeader
        title="Aturan Sekolah"
        description="Aturan yang disepakati bersama, tampil di halaman Aturan."
        action={
          <Button onClick={bukaTambah}>
            <Plus className="h-5 w-5" /> Tambah aturan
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
          placeholder="Cari judul atau isi aturan..."
          aria-label="Cari aturan"
          className={`${inputClass} pl-10`}
        />
      </div>

      {status === 'loading' && <LoadingSpinner label="Memuat aturan..." />}
      {status === 'error' && (
        <EmptyState
          title="Gagal memuat aturan"
          description={errorMsg || 'Coba muat ulang halaman.'}
          action={<Button onClick={() => void muat()}>Coba lagi</Button>}
        />
      )}
      {status === 'ok' && items.length === 0 && (
        <EmptyState
          title="Belum ada aturan"
          description="Tambah aturan pertama lewat tombol di atas."
          action={<Button onClick={bukaTambah}>Tambah aturan</Button>}
        />
      )}
      {status === 'ok' && tersaring.length === 0 && items.length > 0 && (
        <EmptyState
          title="Tidak ada hasil"
          description={`Tidak ada aturan yang cocok dengan "${cari}".`}
        />
      )}
      {status === 'ok' && tersaring.length > 0 && (
        <div className="space-y-3">
          {tersaring.map((a) => (
            <Card key={a.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-base font-bold">{a.judul}</p>
                  <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-sm text-[var(--text-muted)]">
                    {a.isi}
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-muted)]">
                    urutan {a.urutan}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => bukaEdit(a)}
                    aria-label={`Ubah ${a.judul}`}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/70 bg-white/70 text-[var(--text)] hover:bg-white"
                  >
                    <Pencil className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setHapusTarget(a)}
                    aria-label={`Hapus ${a.judul}`}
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
        title={editId ? 'Ubah aturan' : 'Tambah aturan'}
      >
        <form onSubmit={(e) => void simpan(e)} className="space-y-4">
          <div>
            <label htmlFor="aturan-judul" className={labelClass}>Judul</label>
            <input
              id="aturan-judul"
              type="text"
              value={form.judul}
              onChange={(e) => setForm((f) => ({ ...f, judul: e.target.value }))}
              className={inputClass}
              placeholder="cth. Datang tepat waktu"
            />
          </div>
          <div>
            <label htmlFor="aturan-isi" className={labelClass}>Isi aturan</label>
            <textarea
              id="aturan-isi"
              value={form.isi}
              onChange={(e) => setForm((f) => ({ ...f, isi: e.target.value }))}
              rows={4}
              className={`${inputClass} min-h-24 resize-y`}
            />
          </div>
          <div>
            <label htmlFor="aturan-urutan" className={labelClass}>Urutan</label>
            <input
              id="aturan-urutan"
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
        title="Hapus aturan?"
      >
        <p className="text-sm leading-relaxed">
          Aturan <strong>{hapusTarget?.judul}</strong> akan dihapus dari halaman
          Aturan. Tindakan ini tidak bisa dibatalkan.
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
