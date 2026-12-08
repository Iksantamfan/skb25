import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Archive, CalendarClock, CalendarDays, MapPin, Pencil, Plus } from 'lucide-react'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { selisihHariWIB } from '../lib/waktu'
import { can, useRoles } from '../lib/roles'
import { kirimNotifPaksa } from '../lib/push'
import { pesanSimpanRamah } from '../lib/pesanSimpan'
import { gulirKeItem } from '../lib/scroll'
import type { Acara } from '../lib/types'
import { Badge, Button, Card, EmptyState, LoadingSpinner, Modal, NotConfigured, PageHeader } from '../components/ui'

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]'
const labelClass = 'mb-1.5 block text-sm font-semibold text-[var(--text)] '

function formatTanggalPanjang(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function formatJam(iso: string): string {
  return new Date(iso).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' })
}

function toLocalInput(iso: string): string {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

function rentangWaktu(a: Acara): string {
  const mulai = `${formatTanggalPanjang(a.tanggal_mulai)} pukul ${formatJam(a.tanggal_mulai)}`
  if (!a.tanggal_selesai) return mulai
  if (a.tanggal_selesai.slice(0, 10) === a.tanggal_mulai.slice(0, 10)) {
    return `${mulai} – ${formatJam(a.tanggal_selesai)}`
  }
  return `${mulai} s.d. ${formatTanggalPanjang(a.tanggal_selesai)} pukul ${formatJam(a.tanggal_selesai)}`
}

export default function AcaraPage() {
  const roles = useRoles()
  const { user } = useAuth()
  const canDo = useCallback((action: string): boolean => can(roles, action), [roles])
  const bolehUbah = canDo('acara')

  const [items, setItems] = useState<Acara[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  // Muat pertama saja yang menampilkan spinner penuh (pola v10.21).
  const sudahMuat = useRef(false)
  useEffect(() => {
    if (status !== 'loading' && status !== 'error') sudahMuat.current = true
  }, [status])
  const [errorMsg, setErrorMsg] = useState('')
  const [peringatanNotif, setPeringatanNotif] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Acara | null>(null)
  const [judul, setJudul] = useState('')
  const [deskripsi, setDeskripsi] = useState('')
  const [tanggalMulai, setTanggalMulai] = useState('')
  const [tanggalSelesai, setTanggalSelesai] = useState('')
  const [lokasi, setLokasi] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [arsipTarget, setArsipTarget] = useState<Acara | null>(null)
  const [mengarsipkan, setMengarsipkan] = useState(false)

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current
    if (pertama) setStatus('loading')
    setErrorMsg('')
    const { data, error } = await supabase
      .from('acara')
      .select('id, judul, deskripsi, tanggal_mulai, tanggal_selesai, lokasi, dibuat_oleh, created_at, diarsipkan, diarsipkan_pada')
      .eq('diarsipkan', false)
      .order('tanggal_mulai', { ascending: true })
    if (error) {
      setErrorMsg('Daftar acara tidak bisa dimuat. Periksa koneksi lalu coba lagi.')
      setStatus('error')
      return
    }
    setItems((data ?? []) as Acara[])
    setStatus('ready')
  }, [])

  useEffect(() => {
    if (isSupabaseConfigured) void muat()
  }, [muat])

  function bukaTambah() {
    setEditing(null)
    setJudul('')
    setDeskripsi('')
    setTanggalMulai('')
    setTanggalSelesai('')
    setLokasi('')
    setFormError('')
    setFormOpen(true)
  }

  function bukaUbah(item: Acara) {
    setEditing(item)
    setJudul(item.judul)
    setDeskripsi(item.deskripsi ?? '')
    setTanggalMulai(toLocalInput(item.tanggal_mulai))
    setTanggalSelesai(item.tanggal_selesai ? toLocalInput(item.tanggal_selesai) : '')
    setLokasi(item.lokasi ?? '')
    setFormError('')
    setFormOpen(true)
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    if (!judul.trim() || !tanggalMulai) {
      setFormError('Judul dan tanggal mulai acara wajib diisi.')
      return
    }
    const mulai = new Date(tanggalMulai)
    if (Number.isNaN(mulai.getTime())) {
      setFormError('Tanggal mulai tidak valid.')
      return
    }
    let selesaiIso: string | null = null
    if (tanggalSelesai) {
      const selesai = new Date(tanggalSelesai)
      if (Number.isNaN(selesai.getTime())) {
        setFormError('Tanggal selesai tidak valid.')
        return
      }
      if (selesai < mulai) {
        setFormError('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.')
        return
      }
      selesaiIso = selesai.toISOString()
    }
    setSaving(true)
    setFormError('')
    try {
      let idBaru: string | null = null
      const payload = {
        judul: judul.trim(),
        deskripsi: deskripsi.trim() || null,
        tanggal_mulai: mulai.toISOString(),
        tanggal_selesai: selesaiIso,
        lokasi: lokasi.trim() || null,
      }
      if (editing) {
        const { error } = await supabase.from('acara').update(payload).eq('id', editing.id)
        if (error) throw error
        idBaru = editing.id
      } else {
        const { data: baru, error } = await supabase
          .from('acara')
          .insert({ ...payload, dibuat_oleh: user?.id ?? null })
          .select('id')
          .single()
        if (error) throw error
        idBaru = (baru as { id: string } | null)?.id ?? null
      }
      // Notifikasi paksa (v10.20): simpan dulu, lalu kirim push. Gagal
      // kirim tidak boleh menggagalkan simpan — tampilkan peringatan saja.
      setPeringatanNotif(null)
      const hasilNotif = await kirimNotifPaksa({
        title: editing
          ? `Acara diubah: ${judul.trim()}`
          : `Acara baru: ${judul.trim()}`,
        body: `Acara kelas ${formatTanggalPanjang(mulai.toISOString())}. Lihat halaman Acara.`,
        url: '/acara',
      })
      if (hasilNotif === 'gagal') {
        setPeringatanNotif('Acara tersimpan, tapi notifikasi gagal terkirim ke HP siswa.')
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

  // "Arsipkan" memindahkan ke Arsip (pola materi/tugas) — bukan hapus
  // permanen. Pulihkan/hapus permanen dari /dashboard/arsip.
  async function arsipkan() {
    if (!arsipTarget) return
    setMengarsipkan(true)
    try {
      const { error } = await supabase
        .from('acara')
        .update({ diarsipkan: true, diarsipkan_pada: new Date().toISOString() })
        .eq('id', arsipTarget.id)
      if (error) throw error
      const target = arsipTarget
      setPeringatanNotif(null)
      const hasilNotif = await kirimNotifPaksa({
        title: `Acara diarsipkan: ${target.judul}`,
        body: 'Acara tidak tampil lagi di halaman publik.',
        url: '/acara',
      })
      if (hasilNotif === 'gagal') {
        setPeringatanNotif('Acara terarsip, tapi notifikasi gagal terkirim ke HP siswa.')
      }
      setArsipTarget(null)
      await muat()
    } catch (err) {
      setErrorMsg(`Gagal mengarsipkan acara: ${pesanError(err)}`)
      setStatus('error')
      setArsipTarget(null)
    } finally {
      setMengarsipkan(false)
    }
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
        <NotConfigured />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
      <PageHeader
        title="Acara Sekolah"
        description="Kegiatan sekolah di luar jadwal pelajaran — rapat, lomba, kunjungan, dan lainnya."
        action={
          bolehUbah ? (
            <Button variant="primary" onClick={bukaTambah}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah acara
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
          <LoadingSpinner label="Memuat acara..." />
        </div>
      ) : status === 'error' ? (
        <div className="mt-10">
          <EmptyState
            icon={<CalendarClock className="h-8 w-8 text-red-500" aria-hidden="true" />}
            title="Acara gagal dimuat"
            description={errorMsg}
            action={<Button onClick={() => void muat()}>Coba lagi</Button>}
          />
        </div>
      ) : items.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon={<CalendarClock className="h-8 w-8 text-[var(--teal)]" aria-hidden="true" />}
            title="Belum ada acara"
            description="Acara sekolah akan muncul di sini setelah pengurus menambahkannya."
            action={bolehUbah ? <Button onClick={bukaTambah}>Tambah acara pertama</Button> : undefined}
          />
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {items.map((item, idx) => {
            const hari = selisihHariWIB(item.tanggal_mulai)
            const sudahLewat = hari < 0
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
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0d9488] to-sky-600 text-white">
                      <CalendarClock className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-base font-bold text-[var(--text)]">{item.judul}</p>
                        {sudahLewat ? (
                          <Badge tone="slate">Sudah lewat</Badge>
                        ) : hari === 0 ? (
                          <Badge tone="amber">Hari ini</Badge>
                        ) : hari === 1 ? (
                          <Badge tone="amber">Besok</Badge>
                        ) : (
                          <Badge tone="blue">{hari} hari lagi</Badge>
                        )}
                      </div>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-[var(--text-muted)]">
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                          {rentangWaktu(item)}
                        </span>
                        {item.lokasi ? (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                            {item.lokasi}
                          </span>
                        ) : null}
                      </p>
                      {item.deskripsi ? (
                        <p className="mt-1 text-sm text-[var(--text-muted)]">{item.deskripsi}</p>
                      ) : null}
                    </div>
                    {bolehUbah ? (
                      <div className="flex shrink-0 gap-1">
                        <Button variant="ghost" onClick={() => bukaUbah(item)} aria-label={`Ubah ${item.judul}`}>
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button variant="ghost" onClick={() => setArsipTarget(item)} aria-label={`Arsipkan ${item.judul}`}>
                          <Archive className="h-4 w-4" aria-hidden="true" />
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

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Ubah acara' : 'Tambah acara'}>
        <form onSubmit={simpan} className="space-y-4">
          <div>
            <label htmlFor="acara-judul" className={labelClass}>Judul acara</label>
            <input id="acara-judul" className={inputClass} value={judul} onChange={(e) => setJudul(e.target.value)} placeholder="Contoh: Lomba Futsal Antar Kelas" maxLength={200} />
          </div>
          <div>
            <label htmlFor="acara-mulai" className={labelClass}>Tanggal dan jam mulai</label>
            <input id="acara-mulai" type="datetime-local" className={inputClass} value={tanggalMulai} onChange={(e) => setTanggalMulai(e.target.value)} />
          </div>
          <div>
            <label htmlFor="acara-selesai" className={labelClass}>Tanggal dan jam selesai (opsional)</label>
            <input id="acara-selesai" type="datetime-local" className={inputClass} value={tanggalSelesai} onChange={(e) => setTanggalSelesai(e.target.value)} />
          </div>
          <div>
            <label htmlFor="acara-lokasi" className={labelClass}>Lokasi (opsional)</label>
            <input id="acara-lokasi" className={inputClass} value={lokasi} onChange={(e) => setLokasi(e.target.value)} placeholder="Contoh: Lapangan sekolah" maxLength={200} />
          </div>
          <div>
            <label htmlFor="acara-deskripsi" className={labelClass}>Deskripsi (opsional)</label>
            <textarea id="acara-deskripsi" className={`${inputClass} min-h-20 resize-y`} value={deskripsi} onChange={(e) => setDeskripsi(e.target.value)} placeholder="Contoh: Bawa baju olahraga dan air minum" />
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

      <Modal open={arsipTarget !== null} onClose={() => setArsipTarget(null)} title="Arsipkan acara?">
        <p className="text-sm text-[var(--text-muted)]">
          Acara "{arsipTarget?.judul}" akan dipindah ke Arsip dan tidak tampil lagi di halaman publik. Acara bisa dipulihkan dari Arsip.
        </p>
        <div className="mt-5 flex gap-2">
          <Button variant="secondary" onClick={() => void arsipkan()} disabled={mengarsipkan} className="flex-1">
            <Archive className="h-4 w-4" aria-hidden="true" />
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
