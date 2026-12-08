import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BarChart3,
  Lock,
  LockOpen,
  Plus,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { kirimNotifPaksa } from '../lib/push'
import type { Polling, PollingHasil, PollingJenis, PollingOpsi, PollingPemilih } from '../lib/types'
import { can } from '../lib/roles'
import { gulirKeItem } from '../lib/scroll'
import {
  Badge,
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

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

function formatTanggal(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

/** Admin/sekretaris: buat polling, tutup/buka lagi, hapus, lihat jumlah pemilih. */
export default function PollingPage() {
  const { roles, notConfigured } = useAuth()
  const [polling, setPolling] = useState<Polling[]>([])
  const [opsi, setOpsi] = useState<PollingOpsi[]>([])
  // Hasil dibaca dari view agregat (v10.29, T4) — bukan dari tabel
  // polling_suara mentah, supaya device_id tidak pernah sampai ke klien.
  const [hasil, setHasil] = useState<PollingHasil[]>([])
  const [pemilih, setPemilih] = useState<PollingPemilih[]>([])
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
  const [judul, setJudul] = useState('')
  const [deskripsi, setDeskripsi] = useState('')
  const [jenis, setJenis] = useState<PollingJenis>('tunggal')
  const [tenggat, setTenggat] = useState('')
  const [opsiForm, setOpsiForm] = useState<string[]>(['', ''])
  const [formError, setFormError] = useState('')
  const [menyimpan, setMenyimpan] = useState(false)
  const [hapusTarget, setHapusTarget] = useState<Polling | null>(null)
  const [menghapus, setMenghapus] = useState(false)
  // Peringatan bila penyimpanan berhasil tapi push notifikasi gagal.
  const [peringatanNotif, setPeringatanNotif] = useState<string | null>(null)

  const bolehUbah = can(roles, 'polling')

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current
    if (pertama) setStatus('loading')
    setErrorMsg('')
    const [pRes, oRes, hRes, pmRes] = await Promise.all([
      supabase
        .from('polling')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase
        .from('polling_opsi')
        .select('*')
        .order('urutan', { ascending: true })
        .order('created_at', { ascending: true }),
      supabase.from('polling_hasil').select('polling_id, opsi_id, jumlah'),
      supabase.from('polling_pemilih').select('polling_id, jumlah'),
    ])
    if (pRes.error || oRes.error || hRes.error || pmRes.error) {
      setStatus('error')
      setErrorMsg(pesanError(pRes.error ?? oRes.error ?? hRes.error ?? pmRes.error))
      return
    }
    setPolling((pRes.data ?? []) as Polling[])
    setOpsi((oRes.data ?? []) as PollingOpsi[])
    setHasil((hRes.data ?? []) as PollingHasil[])
    setPemilih((pmRes.data ?? []) as PollingPemilih[])
    setStatus('ok')
  }, [])

  useEffect(() => {
    if (notConfigured || !bolehUbah) return
    void muat()
  }, [notConfigured, bolehUbah, muat])

  const opsiPerPolling = useMemo(() => {
    const peta = new Map<string, PollingOpsi[]>()
    for (const o of opsi) {
      const daftar = peta.get(o.polling_id) ?? []
      daftar.push(o)
      peta.set(o.polling_id, daftar)
    }
    return peta
  }, [opsi])

  const pemilihPerPolling = useMemo(() => {
    const peta = new Map<string, number>()
    for (const p of pemilih) peta.set(p.polling_id, p.jumlah)
    return peta
  }, [pemilih])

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
    setJudul('')
    setDeskripsi('')
    setJenis('tunggal')
    setTenggat('')
    setOpsiForm(['', ''])
    setFormError('')
    setFormBuka(true)
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    const daftarOpsi = opsiForm.map((o) => o.trim()).filter(Boolean)
    if (!judul.trim()) {
      setFormError('Judul polling wajib diisi.')
      return
    }
    if (daftarOpsi.length < 2) {
      setFormError('Isi minimal 2 pilihan jawaban.')
      return
    }
    if (new Set(daftarOpsi).size !== daftarOpsi.length) {
      setFormError('Pilihan jawaban tidak boleh ada yang sama.')
      return
    }
    setMenyimpan(true)
    setFormError('')
    try {
      const { data, error } = await supabase
        .from('polling')
        .insert({
          judul: judul.trim(),
          deskripsi: deskripsi.trim() || null,
          jenis,
          tenggat: tenggat ? new Date(tenggat).toISOString() : null,
          ditutup: false,
        })
        .select('id')
        .single()
      if (error) throw error
      const pollingId = (data as { id: string }).id
      const { error: opsiErr } = await supabase.from('polling_opsi').insert(
        daftarOpsi.map((teks, i) => ({
          polling_id: pollingId,
          teks,
          urutan: i,
        })),
      )
      if (opsiErr) throw opsiErr
      // Notifikasi paksa (v10.20): simpan dulu, lalu kirim push otomatis.
      // Gagal kirim tidak boleh menggagalkan simpan — tampilkan peringatan.
      setPeringatanNotif(null)
      const hasilNotif = await kirimNotifPaksa({
        title: `Polling baru: ${judul.trim()}`,
        body: 'Ikut jajak pendapat siswa sekarang.',
        url: '/polling',
      })
      if (hasilNotif === 'gagal') {
        setPeringatanNotif('Polling tersimpan, tapi notifikasi gagal terkirim ke HP siswa.')
      }
      setFormBuka(false)
      await muat()
      // v10.21: gulir kembali ke polling yang baru dibuat.
      gulirKeItem(pollingId)
    } catch (err) {
      setFormError(
        err instanceof Error ? `Gagal menyimpan: ${err.message}` : 'Gagal menyimpan.',
      )
    } finally {
      setMenyimpan(false)
    }
  }

  async function toggleTutup(p: Polling) {
    const { error } = await supabase
      .from('polling')
      .update({ ditutup: !p.ditutup })
      .eq('id', p.id)
    if (error) {
      setErrorMsg(error.message)
      return
    }
    // Notifikasi paksa (v10.20): buka/tutup polling juga perubahan konten.
    setPeringatanNotif(null)
    const hasilNotif = await kirimNotifPaksa({
      title: !p.ditutup ? `Polling ditutup: ${p.judul}` : `Polling dibuka lagi: ${p.judul}`,
      body: !p.ditutup
        ? 'Hasil akhir bisa dilihat di halaman Polling.'
        : 'Ikut jajak pendapat siswa sekarang.',
      url: '/polling',
    })
    if (hasilNotif === 'gagal') {
      setPeringatanNotif('Polling tersimpan, tapi notifikasi gagal terkirim ke HP siswa.')
    }
    await muat()
    // v10.21: kartu polling tetap terlihat setelah buka/tutup.
    gulirKeItem(p.id)
  }

  async function hapus() {
    if (!hapusTarget) return
    setMenghapus(true)
    const { error } = await supabase.from('polling').delete().eq('id', hapusTarget.id)
    setMenghapus(false)
    if (error) {
      setErrorMsg(error.message)
      return
    }
    const target = hapusTarget
    setPeringatanNotif(null)
    const hasilNotif = await kirimNotifPaksa({
      title: `Polling dihapus: ${target.judul}`,
      body: 'Polling tidak tampil lagi di halaman Polling.',
      url: '/polling',
    })
    if (hasilNotif === 'gagal') {
      setPeringatanNotif('Polling terhapus, tapi notifikasi gagal terkirim ke HP siswa.')
    }
    setHapusTarget(null)
    await muat()
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
      <PageHeader
        title="Polling Sekolah"
        description="Jajak pendapat per perangkat, tanpa login. Siswa melihat hasil setelah memilih atau setelah polling ditutup."
        action={
          <Button onClick={bukaTambah}>
            <Plus className="h-5 w-5" /> Buat polling
          </Button>
        }
      />

      {peringatanNotif && <Peringatan>{peringatanNotif}</Peringatan>}

      {status === 'loading' && <LoadingSpinner label="Memuat polling..." />}
      {status === 'error' && (
        <EmptyState
          title="Gagal memuat polling"
          description={errorMsg || 'Coba muat ulang halaman.'}
          action={<Button onClick={() => void muat()}>Coba lagi</Button>}
        />
      )}
      {status === 'ok' && polling.length === 0 && (
        <EmptyState
          title="Belum ada polling"
          description="Buat polling pertama lewat tombol di atas."
          action={<Button onClick={bukaTambah}>Buat polling</Button>}
        />
      )}
      {status === 'ok' && polling.length > 0 && (
        <div className="space-y-4">
          {polling.map((p) => {
            const daftarOpsi = opsiPerPolling.get(p.id) ?? []
            const pemilih = pemilihPerPolling.get(p.id) ?? 0
            const belum = Math.max(0, 23 - pemilih)
            const hitung = new Map<string, number>()
            for (const h of hasil.filter((x) => x.polling_id === p.id)) {
              hitung.set(h.opsi_id, h.jumlah)
            }
            return (
              <Card key={p.id} data-item-id={p.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold">{p.judul}</h2>
                      <Badge tone={p.jenis === 'ganda' ? 'blue' : 'slate'}>
                        {p.jenis === 'ganda' ? 'Pilih banyak' : 'Pilih satu'}
                      </Badge>
                      {p.ditutup ? (
                        <Badge tone="slate">Ditutup</Badge>
                      ) : (
                        <Badge tone="green">Terbuka</Badge>
                      )}
                    </div>
                    {p.deskripsi ? (
                      <p className="mt-1 text-sm text-[var(--text-muted)]">{p.deskripsi}</p>
                    ) : null}
                    <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-[var(--text-muted)]">
                      <BarChart3 className="h-4 w-4" aria-hidden />
                      {pemilih} dari 23 HP sudah memilih · {belum} HP belum memilih
                    </p>
                    {p.tenggat ? (
                      <p className="mt-1 text-sm text-[var(--text-muted)]">
                        Tenggat: {formatTanggal(p.tenggat)}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => void toggleTutup(p)}
                      aria-label={p.ditutup ? `Buka lagi ${p.judul}` : `Tutup ${p.judul}`}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/70 bg-white/70 text-[var(--text)] hover:bg-white"
                    >
                      {p.ditutup ? (
                        <LockOpen className="h-5 w-5" />
                      ) : (
                        <Lock className="h-5 w-5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setHapusTarget(p)}
                      aria-label={`Hapus ${p.judul}`}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                    >
                      <Trash2 className="h-5 w-5" />
                    </button>
                  </div>
                </div>
                <ul className="mt-3 space-y-2">
                  {daftarOpsi.map((o) => {
                    const jumlah = hitung.get(o.id) ?? 0
                    const persen =
                      pemilih > 0 ? Math.round((jumlah / pemilih) * 100) : 0
                    return (
                      <li key={o.id} className="text-sm">
                        <span className="flex justify-between gap-2">
                          <span className="font-semibold">{o.teks}</span>
                          <span className="shrink-0 text-[var(--text-muted)]">
                            {jumlah} suara · {persen}%
                          </span>
                        </span>
                        <span className="mt-1 block h-2 overflow-hidden rounded-full bg-white/70">
                          <span
                            className="block h-full rounded-full bg-gradient-to-r from-[#0d9488] to-sky-600"
                            style={{ width: `${persen}%` }}
                          />
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </Card>
            )
          })}
        </div>
      )}

      <Modal open={formBuka} onClose={() => setFormBuka(false)} title="Buat polling">
        <form onSubmit={(e) => void simpan(e)} className="space-y-4">
          <div>
            <label htmlFor="polling-judul" className={labelClass}>Judul polling</label>
            <input
              id="polling-judul"
              type="text"
              value={judul}
              onChange={(e) => setJudul(e.target.value)}
              className={inputClass}
              placeholder="cth. Mau study tour ke mana?"
            />
          </div>
          <div>
            <label htmlFor="polling-deskripsi" className={labelClass}>Deskripsi (opsional)</label>
            <textarea
              id="polling-deskripsi"
              value={deskripsi}
              onChange={(e) => setDeskripsi(e.target.value)}
              rows={2}
              className={`${inputClass} min-h-16 resize-y`}
            />
          </div>
          <div>
            <label htmlFor="polling-jenis" className={labelClass}>Jenis pilihan</label>
            <select
              id="polling-jenis"
              value={jenis}
              onChange={(e) => setJenis(e.target.value as PollingJenis)}
              className={inputClass}
            >
              <option value="tunggal">Pilih satu jawaban</option>
              <option value="ganda">Boleh pilih banyak jawaban</option>
            </select>
          </div>
          <div>
            <label htmlFor="polling-tenggat" className={labelClass}>Tenggat (opsional)</label>
            <input
              id="polling-tenggat"
              type="datetime-local"
              value={tenggat}
              onChange={(e) => setTenggat(e.target.value)}
              className={inputClass}
            />
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Setelah tenggat lewat, polling otomatis tertutup dan hasil terlihat semua orang.
            </p>
          </div>
          <div>
            <span className={labelClass}>Pilihan jawaban (minimal 2)</span>
            <div className="space-y-2">
              {opsiForm.map((nilai, i) => (
                <div key={i} className="flex gap-2">
                  <input
                    type="text"
                    value={nilai}
                    onChange={(e) =>
                      setOpsiForm((lama) =>
                        lama.map((x, j) => (j === i ? e.target.value : x)),
                      )
                    }
                    className={inputClass}
                    placeholder={`Pilihan ${i + 1}`}
                    aria-label={`Pilihan ${i + 1}`}
                  />
                  {opsiForm.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        setOpsiForm((lama) => lama.filter((_, j) => j !== i))
                      }
                      aria-label={`Hapus pilihan ${i + 1}`}
                      className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpsiForm((lama) => [...lama, ''])}
              className="mt-2"
            >
              <Plus className="h-5 w-5" /> Tambah pilihan
            </Button>
          </div>
          {formError && (
            <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
              {formError}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={menyimpan}>
              {menyimpan ? 'Menyimpan...' : 'Buat polling'}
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
        title="Hapus polling?"
      >
        <p className="text-sm leading-relaxed">
          Polling <strong>{hapusTarget?.judul}</strong> beserta semua pilihan dan
          suaranya akan dihapus. Tindakan ini tidak bisa dibatalkan.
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
