// Kartu pengaturan SKB 25 AI di /dashboard/pengaturan (admin saja).
// Menyimpan key site_settings sendiri:
// ai_aktif ('1'/'0' — KILL-SWITCH: mematikan chatbot tanpa deploy),
// ai_rate_limit_harian (siswa, default 30),
// ai_rate_limit_pengurus (pengurus + guru, default 60),
// ai_rate_limit_tamu (tamu per IP, default 10),
// ai_rantai_model (JSON array urutan fallback provider).
// Bagian Statistik membaca RPC ai_statistik_admin: JUMLAH + TOKEN saja
// (admin TIDAK bisa membaca isi chat siswa — keputusan Iksan poin 4).
// Biaya per panggilan belum terhitung (harga per token provider belum
// dikonfigurasi) — kolom biaya menampilkan token saja untuk saat ini.
import { useEffect, useState } from 'react'
import { Bot } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { statistikAi } from '../lib/aiChat'
import type { StatistikAiHarian } from '../lib/types'
import { Button, Card } from './ui'

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]'

function formatTanggal(iso: string): string {
  return new Date(`${iso}T00:00:00+07:00`).toLocaleDateString('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
}

export default function AiSettings() {
  const [aktif, setAktif] = useState(true)
  const [batasSiswa, setBatasSiswa] = useState('30')
  const [batasPengurus, setBatasPengurus] = useState('60')
  const [batasTamu, setBatasTamu] = useState('10')
  const [rantai, setRantai] = useState(
    'groq/openai/gpt-oss-120b, tipsngoding/deepseek-v4.1-flash-1017, Crowllm/nemotron-3-ultra-550b-a55b:free',
  )
  const [statistik, setStatistik] = useState<StatistikAiHarian[]>([])
  const [memuat, setMemuat] = useState(true)
  const [menyimpan, setMenyimpan] = useState(false)
  const [pesan, setPesan] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let hidup = true
    void supabase
      .from('site_settings')
      .select('key, value')
      .like('key', 'ai_%')
      .then(({ data }) => {
        if (!hidup) return
        const nilai: Record<string, string> = {}
        for (const row of (data ?? []) as { key: string; value: string }[]) {
          nilai[row.key] = row.value
        }
        if (nilai['ai_aktif'] !== undefined) setAktif(nilai['ai_aktif'] === '1')
        if (nilai['ai_rate_limit_harian']) setBatasSiswa(nilai['ai_rate_limit_harian'])
        if (nilai['ai_rate_limit_pengurus']) setBatasPengurus(nilai['ai_rate_limit_pengurus'])
        if (nilai['ai_rate_limit_tamu']) setBatasTamu(nilai['ai_rate_limit_tamu'])
        if (nilai['ai_rantai_model']) {
          try {
            const arr = JSON.parse(nilai['ai_rantai_model']) as unknown
            if (Array.isArray(arr)) setRantai(arr.join(', '))
          } catch {
            // Biarkan nilai default.
          }
        }
        setMemuat(false)
      })
    void statistikAi().then((rows) => {
      if (hidup) setStatistik(rows)
    })
    return () => {
      hidup = false
    }
  }, [])

  async function simpan() {
    const daftar = rantai
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.includes('/'))
    if (daftar.length === 0) {
      setError('Rantai model kosong — isi minimal satu model (format: provider/model).')
      setPesan('')
      return
    }
    const angka = (s: string, dflt: number) => {
      const n = parseInt(s, 10)
      return Number.isFinite(n) && n >= 1 ? n : dflt
    }
    setMenyimpan(true)
    setError('')
    setPesan('')
    const baris = [
      { key: 'ai_aktif', value: aktif ? '1' : '0' },
      { key: 'ai_rate_limit_harian', value: String(angka(batasSiswa, 30)) },
      { key: 'ai_rate_limit_pengurus', value: String(angka(batasPengurus, 60)) },
      { key: 'ai_rate_limit_tamu', value: String(angka(batasTamu, 10)) },
      { key: 'ai_rantai_model', value: JSON.stringify(daftar.slice(0, 10)) },
    ].map((b) => ({ ...b, updated_at: new Date().toISOString() }))
    const { error: err } = await supabase.from('site_settings').upsert(baris, { onConflict: 'key' })
    setMenyimpan(false)
    if (err) {
      setError(`Gagal menyimpan: ${err.message}`)
      return
    }
    setPesan('Tersimpan. Pengaturan SKB 25 AI sudah diperbarui.')
  }

  if (memuat) return null

  const totalPesan = statistik.reduce((a, r) => a + r.jumlah_pesan, 0)
  const totalToken = statistik.reduce((a, r) => a + r.total_token_masuk + r.total_token_keluar, 0)

  return (
    <Card>
      <h2 className="mb-1 flex items-center gap-2 text-base font-bold">
        <Bot className="h-5 w-5 text-[var(--teal)]" />
        SKB 25 AI
      </h2>
      <p className="mb-4 text-sm text-[var(--text-muted)]">
        Chatbot kelas (Fase 2: AI Core). Tamu boleh tanya info umum tanpa login dan tanpa riwayat tersimpan; siswa
        dan pengurus chat dengan riwayat 90 hari. AI belum bisa mengambil data kelas terbaru dan belum bisa
        mengubah data apa pun.
      </p>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="ai-aktif" className="text-sm font-semibold text-[var(--text)]">
            SKB 25 AI nyala
            <span className="block text-xs font-normal text-[var(--text-muted)]">
              Kill-switch: matikan chatbot tanpa deploy. Kalau mati, halaman /ai menampilkan pesan nonaktif.
            </span>
          </label>
          <button
            id="ai-aktif"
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

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label htmlFor="ai-batas-siswa" className="mb-1.5 block text-sm font-semibold text-[var(--text)]">
              Siswa / hari
            </label>
            <input
              id="ai-batas-siswa"
              className={inputClass}
              inputMode="numeric"
              value={batasSiswa}
              onChange={(e) => setBatasSiswa(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="ai-batas-pengurus" className="mb-1.5 block text-sm font-semibold text-[var(--text)]">
              Pengurus+Guru / hari
            </label>
            <input
              id="ai-batas-pengurus"
              className={inputClass}
              inputMode="numeric"
              value={batasPengurus}
              onChange={(e) => setBatasPengurus(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="ai-batas-tamu" className="mb-1.5 block text-sm font-semibold text-[var(--text)]">
              Tamu / hari / IP
            </label>
            <input
              id="ai-batas-tamu"
              className={inputClass}
              inputMode="numeric"
              value={batasTamu}
              onChange={(e) => setBatasTamu(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label htmlFor="ai-rantai" className="mb-1.5 block text-sm font-semibold text-[var(--text)]">
            Rantai provider (dipisah koma, urutan = prioritas)
          </label>
          <input
            id="ai-rantai"
            className={inputClass}
            value={rantai}
            onChange={(e) => setRantai(e.target.value)}
          />
          <p className="mt-1.5 text-xs text-[var(--text-muted)]">
            Saat ini: Groq (utama) → DeepSeek (cadangan) → Nemotron. Tambah provider baru = tambah ke daftar ini
            (atau fallback sisi 9Router), tanpa ubah kode. Urutan dievaluasi ulang setelah seminggu pemakaian.
            Groq free tier: 1.000 req/hari, 30 req/menit. Saldo TipsNgoding ~$0.23 — pertimbangkan top-up.
          </p>
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold text-[var(--text)]">Statistik pemakaian (30 hari terakhir)</h3>
          {statistik.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">Belum ada chat tercatat.</p>
          ) : (
            <>
              <div className="overflow-x-auto rounded-xl border border-white/60">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-white/60 text-left text-xs text-[var(--text-muted)]">
                      <th className="px-3 py-2 font-semibold">Tanggal</th>
                      <th className="px-3 py-2 text-right font-semibold">Pesan</th>
                      <th className="px-3 py-2 text-right font-semibold">Percakapan</th>
                      <th className="px-3 py-2 text-right font-semibold">Token</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statistik.slice(0, 7).map((r) => (
                      <tr key={r.tanggal} className="border-t border-white/60">
                        <td className="px-3 py-2">{formatTanggal(r.tanggal)}</td>
                        <td className="px-3 py-2 text-right">{r.jumlah_pesan}</td>
                        <td className="px-3 py-2 text-right">{r.jumlah_percakapan}</td>
                        <td className="px-3 py-2 text-right">
                          {(r.total_token_masuk + r.total_token_keluar).toLocaleString('id-ID')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-[var(--text-muted)]">
                Total 30 hari: {totalPesan} pesan, {totalToken.toLocaleString('id-ID')} token. Hanya jumlah dan
                token — isi chat siswa tidak bisa dibaca admin.
              </p>
            </>
          )}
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
          {menyimpan ? 'Menyimpan...' : 'Simpan pengaturan AI'}
        </Button>
      </div>
    </Card>
  )
}
