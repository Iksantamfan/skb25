import { useCallback, useEffect, useRef, useState } from 'react'
import { Pencil, Plus, Target, Trash2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import type { KasTarget } from '../lib/types'
import { can } from '../lib/roles'
import {
  Button,
  Card,
  EmptyState,
  LoadingSpinner,
  Modal,
  NotConfigured,
} from './ui'

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]'
const labelClass = 'mb-1.5 block text-sm font-semibold text-[var(--text)]'

type Status = 'loading' | 'ok' | 'error'

function formatRp(nilai: number): string {
  return `Rp${nilai.toLocaleString('id-ID')}`
}

function formatTanggal(iso: string): string {
  return new Date(`${iso}T00:00:00+07:00`).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

const FORM_KOSONG = {
  nama: '',
  nominal: '',
  tanggal_mulai: '',
  tenggat: '',
  aktif: false,
}

/** Kelola target tabungan kas (admin/bendahara). Satu target aktif sekali waktu. */
export default function KasTargetAdmin() {
  const { roles, notConfigured } = useAuth()
  const [items, setItems] = useState<KasTarget[]>([])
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
  const [hapusTarget, setHapusTarget] = useState<KasTarget | null>(null)
  const [menghapus, setMenghapus] = useState(false)

  const bolehUbah = can(roles, 'kas')

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current
    if (pertama) setStatus('loading')
    setErrorMsg('')
    const { data, error } = await supabase
      .from('kas_targets')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) {
      setStatus('error')
      setErrorMsg(error.message)
      return
    }
    setItems((data ?? []) as KasTarget[])
    setStatus('ok')
  }, [])

  useEffect(() => {
    if (notConfigured || !bolehUbah) return
    void muat()
  }, [notConfigured, bolehUbah, muat])

  if (notConfigured) return <NotConfigured />
  if (!bolehUbah) return null

  function bukaTambah() {
    setForm({
      ...FORM_KOSONG,
      tanggal_mulai: new Date().toISOString().slice(0, 10),
      aktif: items.length === 0,
    })
    setEditId(null)
    setFormError('')
    setFormBuka(true)
  }

  function bukaEdit(t: KasTarget) {
    setForm({
      nama: t.nama,
      nominal: String(t.nominal),
      tanggal_mulai: t.tanggal_mulai,
      tenggat: t.tenggat ?? '',
      aktif: t.aktif,
    })
    setEditId(t.id)
    setFormError('')
    setFormBuka(true)
  }

  // Nonaktifkan semua target lain dulu (unique index hanya boleh 1 aktif),
  // baru simpan target ini sebagai aktif.
  async function nonaktifkanLain(kecualiId?: string) {
    const query = supabase
      .from('kas_targets')
      .update({ aktif: false })
      .eq('aktif', true)
    if (kecualiId) query.neq('id', kecualiId)
    const { error } = await query
    if (error) throw new Error(error.message)
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    const nominal = Number(form.nominal)
    if (!form.nama.trim()) {
      setFormError('Nama target wajib diisi.')
      return
    }
    if (!Number.isFinite(nominal) || nominal <= 0) {
      setFormError('Nominal harus berupa angka lebih dari 0.')
      return
    }
    if (!form.tanggal_mulai) {
      setFormError('Tanggal mulai wajib diisi.')
      return
    }
    setMenyimpan(true)
    setFormError('')
    try {
      if (form.aktif) await nonaktifkanLain(editId ?? undefined)
      const isi = {
        nama: form.nama.trim(),
        nominal: Math.round(nominal),
        tanggal_mulai: form.tanggal_mulai,
        tenggat: form.tenggat || null,
        aktif: form.aktif,
      }
      if (editId) {
        const { error } = await supabase
          .from('kas_targets')
          .update(isi)
          .eq('id', editId)
        if (error) throw new Error(error.message)
      } else {
        const { error } = await supabase.from('kas_targets').insert(isi)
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

  async function toggleAktif(t: KasTarget) {
    try {
      if (!t.aktif) await nonaktifkanLain(t.id)
      const { error } = await supabase
        .from('kas_targets')
        .update({ aktif: !t.aktif })
        .eq('id', t.id)
      if (error) throw new Error(error.message)
      await muat()
    } catch (err) {
      setErrorMsg(pesanError(err))
    }
  }

  async function hapus() {
    if (!hapusTarget) return
    setMenghapus(true)
    const { error } = await supabase
      .from('kas_targets')
      .delete()
      .eq('id', hapusTarget.id)
    setMenghapus(false)
    if (error) {
      setErrorMsg(error.message)
      return
    }
    setHapusTarget(null)
    await muat()
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
            <Target className="h-5 w-5 text-[var(--teal)]" aria-hidden />
            Target Tabungan Kas
          </h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Satu target aktif sekali waktu. Progress dihitung dari saldo kas saat
            ini, bukan per transaksi.
          </p>
        </div>
        <Button onClick={bukaTambah}>
          <Plus className="h-5 w-5" /> Buat target
        </Button>
      </div>

      {status === 'loading' && (
        <div className="mt-4">
          <LoadingSpinner label="Memuat target..." />
        </div>
      )}
      {status === 'error' && (
        <div className="mt-4">
          <EmptyState
            title="Gagal memuat target"
            description={errorMsg || 'Coba muat ulang halaman.'}
            action={<Button onClick={() => void muat()}>Coba lagi</Button>}
          />
        </div>
      )}
      {status === 'ok' && items.length === 0 && (
        <p className="mt-4 text-sm text-[var(--text-muted)]">
          Belum ada target tabungan. Buat target pertama, misal dana study tour
          atau beli alat kelas.
        </p>
      )}
      {status === 'ok' && items.length > 0 && (
        <ul className="mt-4 space-y-3">
          {items.map((t) => (
            <li
              key={t.id}
              className="flex items-start justify-between gap-3 rounded-2xl bg-white/70 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-base font-bold">
                  {t.nama}{' '}
                  {t.aktif ? (
                    <span className="ml-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                      Aktif
                    </span>
                  ) : null}
                </p>
                <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                  {formatRp(t.nominal)} · mulai {formatTanggal(t.tanggal_mulai)}
                  {t.tenggat ? ` · tenggat ${formatTanggal(t.tenggat)}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={() => void toggleAktif(t)}
                  aria-label={t.aktif ? `Nonaktifkan ${t.nama}` : `Aktifkan ${t.nama}`}
                  className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold ${
                    t.aktif
                      ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                      : 'border-white/70 bg-white/70 text-[var(--text)] hover:bg-white'
                  }`}
                >
                  {t.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                </button>
                <button
                  type="button"
                  onClick={() => bukaEdit(t)}
                  aria-label={`Ubah ${t.nama}`}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/70 bg-white/70 text-[var(--text)] hover:bg-white"
                >
                  <Pencil className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setHapusTarget(t)}
                  aria-label={`Hapus ${t.nama}`}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={formBuka}
        onClose={() => setFormBuka(false)}
        title={editId ? 'Ubah target' : 'Buat target'}
      >
        <form onSubmit={(e) => void simpan(e)} className="space-y-4">
          <div>
            <label htmlFor="target-nama" className={labelClass}>Nama target</label>
            <input
              id="target-nama"
              type="text"
              value={form.nama}
              onChange={(e) => setForm((f) => ({ ...f, nama: e.target.value }))}
              className={inputClass}
              placeholder="cth. Dana study tour"
            />
          </div>
          <div>
            <label htmlFor="target-nominal" className={labelClass}>Nominal (Rp)</label>
            <input
              id="target-nominal"
              type="number"
              min={1}
              value={form.nominal}
              onChange={(e) => setForm((f) => ({ ...f, nominal: e.target.value }))}
              className={inputClass}
              placeholder="cth. 500000"
            />
          </div>
          <div>
            <label htmlFor="target-mulai" className={labelClass}>Tanggal mulai</label>
            <input
              id="target-mulai"
              type="date"
              value={form.tanggal_mulai}
              onChange={(e) => setForm((f) => ({ ...f, tanggal_mulai: e.target.value }))}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="target-tenggat" className={labelClass}>Tenggat (opsional)</label>
            <input
              id="target-tenggat"
              type="date"
              value={form.tenggat}
              onChange={(e) => setForm((f) => ({ ...f, tenggat: e.target.value }))}
              className={inputClass}
            />
          </div>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={form.aktif}
              onChange={(e) => setForm((f) => ({ ...f, aktif: e.target.checked }))}
              className="h-5 w-5 accent-teal-700"
            />
            Jadikan target aktif (target aktif lain otomatis nonaktif)
          </label>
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
        title="Hapus target?"
      >
        <p className="text-sm leading-relaxed">
          Target <strong>{hapusTarget?.nama}</strong> akan dihapus. Tindakan ini
          tidak bisa dibatalkan.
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
    </Card>
  )
}
