// Kartu pengaturan pengingat ulangan otomatis (PWA) di /dashboard/pengaturan.
// Menyimpan key site_settings sendiri (di luar form teks umum):
// pengingat_ulangan_aktif ('1'/'0'),
// pengingat_ulangan_jam_h1 ('19:00' — jendela H-1, sehari sebelum ulangan),
// pengingat_ulangan_jam_h0 ('07:00' — jendela H-0, pagi hari H).
// Jadwal dibaca Edge Function ulangan-reminder yang jalan tiap 15 menit
// via pg_cron (job 'ulangan-reminder'). Satu push per ulangan per jendela,
// dedupe via tabel pengingat_ulangan_log (migrasi 044).
import { useEffect, useState } from 'react'
import { AlarmClock } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button, Card } from './ui'

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]'

export default function UlanganReminderSettings() {
  const [aktif, setAktif] = useState(false)
  const [jamH1, setJamH1] = useState('19:00')
  const [jamH0, setJamH0] = useState('07:00')
  const [memuat, setMemuat] = useState(true)
  const [menyimpan, setMenyimpan] = useState(false)
  const [pesan, setPesan] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let hidup = true
    void supabase
      .from('site_settings')
      .select('key, value')
      .like('key', 'pengingat_ulangan_%')
      .then(({ data }) => {
        if (!hidup) return
        const nilai: Record<string, string> = {}
        for (const row of (data ?? []) as { key: string; value: string }[]) {
          nilai[row.key] = row.value
        }
        if (nilai['pengingat_ulangan_aktif'] !== undefined) {
          setAktif(nilai['pengingat_ulangan_aktif'] === '1')
        }
        if (nilai['pengingat_ulangan_jam_h1']) setJamH1(nilai['pengingat_ulangan_jam_h1'])
        if (nilai['pengingat_ulangan_jam_h0']) setJamH0(nilai['pengingat_ulangan_jam_h0'])
        setMemuat(false)
      })
    return () => {
      hidup = false
    }
  }, [])

  async function simpan() {
    setMenyimpan(true)
    setError('')
    setPesan('')
    const baris = [
      { key: 'pengingat_ulangan_aktif', value: aktif ? '1' : '0' },
      { key: 'pengingat_ulangan_jam_h1', value: jamH1 },
      { key: 'pengingat_ulangan_jam_h0', value: jamH0 },
    ].map((b) => ({ ...b, updated_at: new Date().toISOString() }))
    const { error: err } = await supabase
      .from('site_settings')
      .upsert(baris, { onConflict: 'key' })
    setMenyimpan(false)
    if (err) {
      setError(`Gagal menyimpan: ${err.message}`)
      return
    }
    setPesan('Tersimpan. Pengingat ulangan otomatis sudah diatur.')
  }

  if (memuat) return null

  return (
    <Card>
      <h2 className="mb-1 flex items-center gap-2 text-base font-bold">
        <AlarmClock className="h-5 w-5 text-[var(--teal)]" />
        Pengingat Ulangan Otomatis
      </h2>
      <p className="mb-4 text-sm text-[var(--text-muted)]">
        Notifikasi otomatis ke semua perangkat yang sudah mengaktifkan notifikasi,
        untuk ulangan yang tanggalnya besok dan hari ini. Dikirim sekali per
        ulangan per jendela — H-1 (sehari sebelum, sore) dan H-0 (pagi hari H).
        Dicek tiap 15 menit.
      </p>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="pengingat-ulangan-aktif" className="text-sm font-semibold text-[var(--text)]">
            Pengingat nyala
          </label>
          <button
            id="pengingat-ulangan-aktif"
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
          <label htmlFor="pengingat-ulangan-jam-h1" className="mb-1.5 block text-sm font-semibold text-[var(--text)]">
            Jam kirim H-1 — sehari sebelum ulangan (WIB)
          </label>
          <input
            id="pengingat-ulangan-jam-h1"
            type="time"
            value={jamH1}
            onChange={(e) => setJamH1(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="pengingat-ulangan-jam-h0" className="mb-1.5 block text-sm font-semibold text-[var(--text)]">
            Jam kirim H-0 — pagi di hari ulangan (WIB)
          </label>
          <input
            id="pengingat-ulangan-jam-h0"
            type="time"
            value={jamH0}
            onChange={(e) => setJamH0(e.target.value)}
            className={inputClass}
          />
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
        <Button type="button" onClick={() => void simpan()} disabled={menyimpan} id="pengingat-ulangan-simpan">
          {menyimpan ? 'Menyimpan...' : 'Simpan pengingat'}
        </Button>
      </div>
    </Card>
  )
}
