// Kartu pengaturan pengingat tugas otomatis (PWA) di /dashboard/pengaturan.
// Menyimpan key site_settings sendiri (di luar form teks umum):
// reminder_tugas_aktif ('1'/'0'), reminder_tugas_hari ('1,2,3,4,5'),
// reminder_tugas_jam ('07:00'), reminder_tugas_mapel ('TIK,IPS' atau ''
// untuk semua mapel). Kunci lama reminder_tugas_h_min tidak dipakai lagi
// (revisi 2026-11-20: pengingat tidak lagi berbasis deadline).
// Jadwal dibaca Edge Function tugas-reminder yang jalan tiap 15 menit via pg_cron.
import { useEffect, useState } from 'react'
import { BellRing } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button, Card } from './ui'

const HARI = [
  { angka: 1, label: 'Senin', pendek: 'Sen' },
  { angka: 2, label: 'Selasa', pendek: 'Sel' },
  { angka: 3, label: 'Rabu', pendek: 'Rab' },
  { angka: 4, label: 'Kamis', pendek: 'Kam' },
  { angka: 5, label: 'Jumat', pendek: 'Jum' },
  { angka: 6, label: 'Sabtu', pendek: 'Sab' },
  { angka: 7, label: 'Minggu', pendek: 'Min' },
]

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]'

export default function ReminderSettings() {
  const [aktif, setAktif] = useState(false)
  const [hari, setHari] = useState<number[]>([1, 2, 3, 4, 5])
  const [jam, setJam] = useState('07:00')
  const [semuaMapel, setSemuaMapel] = useState(true)
  const [mapelDipilih, setMapelDipilih] = useState<string[]>([])
  const [daftarMapel, setDaftarMapel] = useState<string[]>([])
  const [memuat, setMemuat] = useState(true)
  const [menyimpan, setMenyimpan] = useState(false)
  const [pesan, setPesan] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let hidup = true
    void supabase
      .from('site_settings')
      .select('key, value')
      .like('key', 'reminder_%')
      .then(({ data }) => {
        if (!hidup) return
        const nilai: Record<string, string> = {}
        for (const row of (data ?? []) as { key: string; value: string }[]) {
          nilai[row.key] = row.value
        }
        if (nilai['reminder_tugas_aktif'] !== undefined) {
          setAktif(nilai['reminder_tugas_aktif'] === '1')
        }
        if (nilai['reminder_tugas_hari']) {
          const daftar = nilai['reminder_tugas_hari']
            .split(',')
            .map((s) => parseInt(s.trim(), 10))
            .filter((n) => n >= 1 && n <= 7)
          if (daftar.length > 0) setHari(daftar)
        }
        if (nilai['reminder_tugas_jam']) setJam(nilai['reminder_tugas_jam'])
        const mapelRaw = (nilai['reminder_tugas_mapel'] ?? '').trim()
        if (mapelRaw.length > 0) {
          setSemuaMapel(false)
          setMapelDipilih(
            mapelRaw.split(',').map((s) => s.trim()).filter((s) => s.length > 0),
          )
        }
        setMemuat(false)
      })
    void supabase
      .from('tugas')
      .select('mapel')
      .eq('diarsipkan', false)
      .then(({ data }) => {
        if (!hidup) return
        const unik = Array.from(
          new Set(
            ((data ?? []) as { mapel: string | null }[])
              .map((r) => (r.mapel ?? '').trim())
              .filter((m) => m.length > 0),
          ),
        ).sort((a, b) => a.localeCompare(b, 'id'))
        setDaftarMapel(unik)
      })
    return () => {
      hidup = false
    }
  }, [])

  function toggleHari(angka: number) {
    setHari((sebelum) =>
      sebelum.includes(angka)
        ? sebelum.filter((h) => h !== angka)
        : [...sebelum, angka].sort((a, b) => a - b),
    )
  }

  function toggleMapel(nama: string) {
    setMapelDipilih((sebelum) =>
      sebelum.includes(nama)
        ? sebelum.filter((m) => m !== nama)
        : [...sebelum, nama],
    )
  }

  async function simpan() {
    if (hari.length === 0) {
      setError('Pilih minimal satu hari pengiriman.')
      setPesan('')
      return
    }
    if (!semuaMapel && mapelDipilih.length === 0) {
      setError('Pilih minimal satu mapel, atau pilih "Semua mapel".')
      setPesan('')
      return
    }
    setMenyimpan(true)
    setError('')
    setPesan('')
    const baris = [
      { key: 'reminder_tugas_aktif', value: aktif ? '1' : '0' },
      { key: 'reminder_tugas_hari', value: hari.join(',') },
      { key: 'reminder_tugas_jam', value: jam },
      {
        key: 'reminder_tugas_mapel',
        value: semuaMapel ? '' : mapelDipilih.join(','),
      },
    ].map((b) => ({ ...b, updated_at: new Date().toISOString() }))
    const { error: err } = await supabase
      .from('site_settings')
      .upsert(baris, { onConflict: 'key' })
    setMenyimpan(false)
    if (err) {
      setError(`Gagal menyimpan: ${err.message}`)
      return
    }
    setPesan('Tersimpan. Pengingat tugas otomatis sudah diatur.')
  }

  if (memuat) return null

  return (
    <Card>
      <h2 className="mb-1 flex items-center gap-2 text-base font-bold">
        <BellRing className="h-5 w-5 text-[var(--teal)]" />
        Pengingat Tugas Otomatis
      </h2>
      <p className="mb-4 text-sm text-[var(--text-muted)]">
        Notifikasi otomatis ke semua perangkat yang sudah mengaktifkan notifikasi,
        berisi tugas yang masih terbuka (deadline belum lewat). Selama pengingat
        nyala, dikirim tiap jadwal yang diatur di bawah — maksimal sekali sehari.
        Dicek tiap 15 menit.
      </p>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="reminder-aktif" className="text-sm font-semibold text-[var(--text)]">
            Pengingat nyala
          </label>
          <button
            id="reminder-aktif"
            type="button"
            role="switch"
            aria-checked={aktif}
            onClick={() => setAktif((a) => !a)}
            className={`flex h-8 w-14 shrink-0 items-center rounded-full px-1 transition-colors ${
              aktif ? 'justify-end bg-[var(--teal-solid)]' : 'justify-start bg-white/60'
            }`}
          >
            <span className="h-6 w-6 rounded-full bg-white shadow" />
          </button>
        </div>
        <div>
          <p className="mb-1.5 block text-sm font-semibold text-[var(--text)]">
            Kirim tiap hari apa
          </p>
          <div className="flex flex-wrap gap-2">
            {HARI.map((h) => {
              const dipilih = hari.includes(h.angka)
              return (
                <button
                  key={h.angka}
                  type="button"
                  aria-pressed={dipilih}
                  onClick={() => toggleHari(h.angka)}
                  className={`min-h-[44px] rounded-full px-3 py-2 text-sm font-semibold ${
                    dipilih
                      ? 'bg-[var(--teal-solid)] text-white'
                      : 'bg-white/60 text-[var(--text)] shadow-sm'
                  }`}
                >
                  {h.pendek}
                </button>
              )
            })}
          </div>
        </div>
        <div>
          <label htmlFor="reminder-jam" className="mb-1.5 block text-sm font-semibold text-[var(--text)]">
            Jam kirim (WIB)
          </label>
          <input
            id="reminder-jam"
            type="time"
            value={jam}
            onChange={(e) => setJam(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <p className="mb-1.5 block text-sm font-semibold text-[var(--text)]">
            Mapel yang diingatkan
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={semuaMapel}
              onClick={() => setSemuaMapel(true)}
              className={`min-h-[44px] rounded-full px-3 py-2 text-sm font-semibold ${
                semuaMapel
                  ? 'bg-[var(--teal-solid)] text-white'
                  : 'bg-white/60 text-[var(--text)] shadow-sm'
              }`}
            >
              Semua mapel
            </button>
            {daftarMapel.map((m) => {
              const dipilih = !semuaMapel && mapelDipilih.includes(m)
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={dipilih}
                  onClick={() => {
                    if (semuaMapel) setSemuaMapel(false)
                    toggleMapel(m)
                  }}
                  className={`min-h-[44px] rounded-full px-3 py-2 text-sm font-semibold ${
                    dipilih
                      ? 'bg-[var(--teal-solid)] text-white'
                      : 'bg-white/60 text-[var(--text)] shadow-sm'
                  }`}
                >
                  {m}
                </button>
              )
            })}
          </div>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {daftarMapel.length === 0
              ? 'Belum ada tugas di web, jadi belum ada pilihan mapel.'
              : 'Ketuk mapel untuk memilih; "Semua mapel" mengingatkan semua tugas yang masih terbuka.'}
          </p>
        </div>
        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {error}
          </p>
        )}
        {pesan && (
          <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
            {pesan}
          </p>
        )}
        <Button type="button" onClick={() => void simpan()} disabled={menyimpan}>
          {menyimpan ? 'Menyimpan...' : 'Simpan pengingat'}
        </Button>
      </div>
    </Card>
  )
}
