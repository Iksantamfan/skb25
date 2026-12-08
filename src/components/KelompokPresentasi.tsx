import { useCallback, useEffect, useRef, useState } from 'react'
import { Pencil, Trash2, Users } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { gabungDaftarMapel } from '../lib/mapel'
import type { KelompokPresentasi, KelompokStatus } from '../lib/types'
import { gulirKeItem } from '../lib/scroll'
import { Badge, Button, EmptyState, LoadingSpinner, Modal } from './ui'

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]'
const labelClass = 'mb-1.5 block text-sm font-semibold text-[var(--text)]'

const STATUS_LABEL: Record<KelompokStatus, string> = {
  belum: 'Belum tampil',
  sudah: 'Sudah tampil',
}

const STATUS_TONE: Record<KelompokStatus, 'slate' | 'green'> = {
  belum: 'slate',
  sudah: 'green',
}

const STATUS_OPSI: KelompokStatus[] = ['belum', 'sudah']

/**
 * Daftar kelompok presentasi dengan badge status. Admin/sekretaris bisa
 * mengubah status satu ketukan; di halaman admin juga bisa ubah dan hapus.
 */
export default function KelompokPresentasiSection({
  bolehKelola,
  bolehHapus,
  refreshKey,
}: {
  bolehKelola: boolean
  bolehHapus: boolean
  refreshKey?: number
}) {
  const [items, setItems] = useState<KelompokPresentasi[]>([])
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading')
  // Muat pertama saja yang menampilkan spinner penuh. Muat ulang
  // (habis submit) tidak menyembunyikan daftar, supaya halaman
  // tidak melompat ke atas.
  const sudahMuat = useRef(false)
  useEffect(() => {
    if (status !== 'loading' && status !== 'error') sudahMuat.current = true
  }, [status])
  const [errorMsg, setErrorMsg] = useState('')
  const [daftarMapel, setDaftarMapel] = useState<string[]>([])
  const [editTarget, setEditTarget] = useState<KelompokPresentasi | null>(null)
  const [editNama, setEditNama] = useState('')
  const [editAnggota, setEditAnggota] = useState('')
  const [editMapel, setEditMapel] = useState('')
  const [editJudul, setEditJudul] = useState('')
  const [editTanggal, setEditTanggal] = useState('')
  const [editUrutan, setEditUrutan] = useState('0')
  const [editStatus, setEditStatus] = useState<KelompokStatus>('belum')
  const [editError, setEditError] = useState('')
  const [menyimpan, setMenyimpan] = useState(false)
  const [hapusTarget, setHapusTarget] = useState<KelompokPresentasi | null>(null)
  const [menghapus, setMenghapus] = useState(false)

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current
    if (pertama) setStatus('loading')
    setErrorMsg('')
    const { data, error } = await supabase
      .from('kelompok_presentasi')
      .select('*')
      .eq('diarsipkan', false)
      .order('urutan', { ascending: true })
      .order('created_at', { ascending: true })
    if (error) {
      setStatus('error')
      setErrorMsg(error.message)
      return
    }
    setItems((data ?? []) as KelompokPresentasi[])
    setStatus('ok')
  }, [])

  // Daftar mapel untuk dropdown di modal ubah (dari jadwal + mapel yang
  // sudah dipakai kelompok).
  useEffect(() => {
    void (async () => {
      const [jadwalRes, kelompokRes] = await Promise.all([
        supabase.from('jadwal_pelajaran').select('mapel'),
        supabase.from('kelompok_presentasi').select('mapel').eq('diarsipkan', false),
      ])
      setDaftarMapel(
        gabungDaftarMapel(
          ((jadwalRes.data ?? []) as { mapel: string }[]).map((j) => j.mapel),
          ((kelompokRes.data ?? []) as { mapel: string }[]).map((k) => k.mapel),
        ),
      )
    })()
  }, [])

  useEffect(() => {
    void muat()
  }, [muat, refreshKey])

  async function ubahStatus(k: KelompokPresentasi, baru: KelompokStatus) {
    if (k.status === baru) return
    const { error } = await supabase
      .from('kelompok_presentasi')
      .update({ status: baru })
      .eq('id', k.id)
    if (error) {
      setErrorMsg(error.message)
      return
    }
    await muat()
    // v10.21: kartu pindah seksi (Belum/Sudah tampil) — gulir ke kartunya.
    gulirKeItem(k.id)
  }

  function bukaEdit(k: KelompokPresentasi) {
    setEditTarget(k)
    setEditNama(k.nama)
    setEditAnggota(k.anggota)
    setEditMapel(k.mapel)
    setEditJudul(k.judul ?? '')
    setEditTanggal(k.tanggal ?? '')
    setEditUrutan(String(k.urutan))
    setEditStatus(k.status)
    setEditError('')
  }

  async function simpanEdit(e: React.FormEvent) {
    e.preventDefault()
    if (!editTarget) return
    if (!editNama.trim()) {
      setEditError('Nama kelompok wajib diisi.')
      return
    }
    if (!editMapel.trim()) {
      setEditError('Mapel wajib dipilih.')
      return
    }
    const urutan = Number(editUrutan)
    if (Number.isNaN(urutan)) {
      setEditError('Urutan harus berupa angka.')
      return
    }
    setMenyimpan(true)
    setEditError('')
    try {
      const { error } = await supabase
        .from('kelompok_presentasi')
        .update({
          nama: editNama.trim(),
          anggota: editAnggota.trim(),
          mapel: editMapel.trim(),
          judul: editJudul.trim() || null,
          tanggal: editTanggal || null,
          urutan,
          status: editStatus,
        })
        .eq('id', editTarget.id)
      if (error) throw new Error(error.message)
      setEditTarget(null)
      await muat()
      // v10.21: gulir kembali ke kelompok yang baru diubah.
      gulirKeItem(editTarget.id)
    } catch (err) {
      setEditError(
        err instanceof Error ? `Gagal menyimpan: ${err.message}` : 'Gagal menyimpan.',
      )
    } finally {
      setMenyimpan(false)
    }
  }

  // Hapus = pindah ke Arsip (pola item 13): tersembunyi dari halaman publik,
  // bisa dipulihkan dari /dashboard/arsip. Bukan hapus permanen.
  async function hapus() {
    if (!hapusTarget) return
    setMenghapus(true)
    const { error } = await supabase
      .from('kelompok_presentasi')
      .update({ diarsipkan: true, diarsipkan_pada: new Date().toISOString() })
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
    <div className="mt-8">
      <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
        <Users className="h-5 w-5 text-[var(--teal)]" aria-hidden />
        Kelompok Presentasi
      </h3>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Urutan tampil kelompok, dari yang pertama sampai terakhir.
      </p>

      {/* Pesan error dari ubah status / hapus yang gagal — sebelumnya
          setErrorMsg dipanggil tapi tidak pernah tampil karena UI hanya
          menampilkannya saat status === 'error' (gagal muat). */}
      {errorMsg && status === 'ok' && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {errorMsg}
        </p>
      )}

      {status === 'loading' && (
        <div className="mt-4">
          <LoadingSpinner label="Memuat kelompok..." />
        </div>
      )}
      {status === 'error' && (
        <div className="mt-4">
          <EmptyState
            title="Gagal memuat kelompok"
            description={errorMsg || 'Coba muat ulang halaman.'}
            action={<Button onClick={() => void muat()}>Coba lagi</Button>}
          />
        </div>
      )}
      {status === 'ok' && items.length === 0 && (
        <div className="mt-4">
          <EmptyState
            title="Belum ada kelompok presentasi"
            description="Kelompok presentasi akan tampil di sini setelah admin menambahkannya."
          />
        </div>
      )}
      {status === 'ok' && items.length > 0 && (
        <ul className="mt-4 space-y-3">
          {items.map((k, i) => (
            <li key={k.id} data-item-id={k.id}>
              <div className="glass p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-base font-bold text-[var(--text)]">
                      <span className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-teal-700/10 text-sm font-bold text-teal-700">
                        {i + 1}
                      </span>
                      {k.nama}
                    </p>
                    {k.judul ? (
                      <p className="mt-1 text-sm font-semibold text-[var(--text)]">
                        {k.judul}
                      </p>
                    ) : null}
                    <p className="mt-1 text-sm text-[var(--text-muted)]">
                      {k.mapel}
                      {k.tanggal
                        ? ` · ${new Date(`${k.tanggal}T00:00:00+07:00`).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric' })}`
                        : ''}
                    </p>
                    {k.anggota ? (
                      <p className="mt-1 text-sm text-[var(--text-muted)]">{k.anggota}</p>
                    ) : null}
                    <p className="mt-2">
                      <Badge tone={STATUS_TONE[k.status]}>{STATUS_LABEL[k.status]}</Badge>
                    </p>
                  </div>
                  {bolehHapus && (
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        onClick={() => bukaEdit(k)}
                        aria-label={`Ubah ${k.nama}`}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/70 bg-white/70 text-[var(--text)] hover:bg-white"
                      >
                        <Pencil className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setHapusTarget(k)}
                        aria-label={`Hapus ${k.nama}`}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="h-5 w-5" />
                      </button>
                    </div>
                  )}
                </div>
                {bolehKelola && (
                  <div
                    className="mt-3 flex flex-wrap gap-2"
                    role="group"
                    aria-label={`Ubah status ${k.nama}`}
                  >
                    {STATUS_OPSI.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => void ubahStatus(k, s)}
                        aria-pressed={k.status === s}
                        className={`min-h-[44px] rounded-full px-4 text-sm font-semibold ${
                          k.status === s
                            ? 'bg-teal-700 text-white'
                            : 'border border-white/70 bg-white/70 text-[var(--text)] hover:bg-white'
                        }`}
                      >
                        {STATUS_LABEL[s]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={editTarget !== null}
        onClose={() => setEditTarget(null)}
        title="Ubah kelompok"
      >
        <form onSubmit={(e) => void simpanEdit(e)} className="space-y-4">
          <div>
            <label htmlFor="kelompok-nama" className={labelClass}>Nama kelompok</label>
            <input
              id="kelompok-nama"
              type="text"
              value={editNama}
              onChange={(e) => setEditNama(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="kelompok-anggota" className={labelClass}>Anggota</label>
            <input
              id="kelompok-anggota"
              type="text"
              value={editAnggota}
              onChange={(e) => setEditAnggota(e.target.value)}
              className={inputClass}
              placeholder="cth. Dafa, Zahro, Putri"
            />
          </div>
          <div>
            <label htmlFor="kelompok-mapel" className={labelClass}>Mapel</label>
            <select
              id="kelompok-mapel"
              value={editMapel}
              onChange={(e) => setEditMapel(e.target.value)}
              className={inputClass}
            >
              <option value="">Pilih mapel</option>
              {daftarMapel.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="kelompok-judul" className={labelClass}>Judul presentasi (opsional)</label>
            <input
              id="kelompok-judul"
              type="text"
              value={editJudul}
              onChange={(e) => setEditJudul(e.target.value)}
              className={inputClass}
              placeholder="cth. Sistem Tata Nama Makhluk Hidup"
            />
          </div>
          <div>
            <label htmlFor="kelompok-tanggal" className={labelClass}>Tanggal tampil (opsional)</label>
            <input
              id="kelompok-tanggal"
              type="date"
              value={editTanggal}
              onChange={(e) => setEditTanggal(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="kelompok-urutan" className={labelClass}>Urutan tampil</label>
            <input
              id="kelompok-urutan"
              type="number"
              value={editUrutan}
              onChange={(e) => setEditUrutan(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="kelompok-status" className={labelClass}>Status</label>
            <select
              id="kelompok-status"
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as KelompokStatus)}
              className={inputClass}
            >
              {STATUS_OPSI.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </div>
          {editError && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
              {editError}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={menyimpan}>
              {menyimpan ? 'Menyimpan...' : 'Simpan'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditTarget(null)}>
              Batal
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={hapusTarget !== null}
        onClose={() => setHapusTarget(null)}
        title="Hapus kelompok?"
      >
        <p className="text-sm leading-relaxed">
          Kelompok <strong>{hapusTarget?.nama}</strong> akan dipindahkan ke Arsip —
          tidak tampil lagi di halaman publik, tapi bisa dipulihkan dari menu
          Arsip di dashboard.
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
