import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BarChart3, Check, Clock, Lock } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useSiteSettings } from '../../lib/useSiteSettings'
import { getDeviceId } from '../../lib/device'
import type { Polling, PollingHasil, PollingOpsi, PollingPemilih } from '../../lib/types'
import { Badge, Button, EmptyState, LoadingSpinner } from '../ui'
import { SectionHeading } from './shared'

type Status = 'loading' | 'ok' | 'error'

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

function formatTenggat(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

/** Satu kartu polling: pilih jawaban, lihat hasil setelah memilih/ditutup. */
function KartuPolling({
  polling,
  opsi,
  suaraSaya,
  hitungOpsi,
  totalPemilih,
  deviceId,
  onSuaraBerubah,
}: {
  polling: Polling
  opsi: PollingOpsi[]
  /** ID opsi yang dipilih pemanggil di polling ini (dari RPC suara_saya). */
  suaraSaya: string[]
  /** Jumlah suara per opsi (dari view polling_hasil, tanpa device_id). */
  hitungOpsi: Map<string, number>
  /** Jumlah pemilih (dari view polling_pemilih). */
  totalPemilih: number
  deviceId: string
  onSuaraBerubah: () => void
}) {
  const sudahMemilih = suaraSaya.length > 0
  const tenggatLewat = polling.tenggat
    ? new Date(polling.tenggat).getTime() < Date.now()
    : false
  const ditutup = polling.ditutup || tenggatLewat
  const lihatHasil = sudahMemilih || ditutup

  const [pilihan, setPilihan] = useState<string[]>([])
  const [modeUbah, setModeUbah] = useState(false)
  const [mengirim, setMengirim] = useState(false)
  const [pesan, setPesan] = useState<string | null>(null)

  async function kirimSuara() {
    if (pilihan.length === 0) {
      setPesan('Pilih dulu minimal satu jawaban.')
      return
    }
    setMengirim(true)
    setPesan(null)
    try {
      if (sudahMemilih) {
        // Ubah pilihan: hapus suara lama + simpan yang baru dalam satu
        // transaksi lewat fungsi security definer (policy DELETE anon
        // sudah dicabut, jadi delete-then-insert via REST tidak bisa).
        const { error } = await supabase.rpc('ubah_suara_polling', {
          p_polling_id: polling.id,
          p_device_id: deviceId,
          p_opsi_baru: pilihan,
        })
        if (error) throw error
      } else {
        // Suara baru (v10.31, S1): HANYA lewat RPC kirim_suara_polling —
        // server memvalidasi polling masih buka, belum lewat tenggat,
        // opsi memang milik polling itu, dan satu suara per akun.
        // Insert langsung ke polling_suara sudah dicabut (policy INSERT
        // dihapus di migrasi 035), jadi REST di sini akan ditolak 403.
        const { error } = await supabase.rpc('kirim_suara_polling', {
          p_polling_id: polling.id,
          p_device_id: deviceId,
          p_opsi_baru: pilihan,
        })
        if (error) throw error
      }
      setModeUbah(false)
      setPilihan([])
      onSuaraBerubah()
    } catch (err) {
      setPesan(`Gagal mengirim suara: ${pesanError(err)}`)
    } finally {
      setMengirim(false)
    }
  }

  function togglePilih(opsiId: string) {
    if (polling.jenis === 'tunggal') {
      setPilihan([opsiId])
    } else {
      setPilihan((lama) =>
        lama.includes(opsiId)
          ? lama.filter((x) => x !== opsiId)
          : [...lama, opsiId],
      )
    }
  }

  const memilih = !ditutup && (!sudahMemilih || modeUbah)

  return (
    <div className="glass p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-bold text-[var(--text)]">{polling.judul}</h3>
        <Badge tone={polling.jenis === 'ganda' ? 'blue' : 'slate'}>
          {polling.jenis === 'ganda' ? 'Boleh pilih banyak' : 'Pilih satu'}
        </Badge>
        {ditutup ? (
          <Badge tone="slate">
            <Lock className="mr-1 h-3 w-3" aria-hidden />
            Ditutup
          </Badge>
        ) : null}
      </div>
      {polling.deskripsi ? (
        <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
          {polling.deskripsi}
        </p>
      ) : null}
      {polling.tenggat ? (
        <p className="mt-2 flex items-center gap-1.5 text-sm text-[var(--text-muted)]">
          <Clock className="h-4 w-4" aria-hidden />
          {ditutup ? 'Ditutup' : 'Tenggat'}: {formatTenggat(polling.tenggat)}
        </p>
      ) : null}

      {memilih ? (
        <div className="mt-4 space-y-2" role="group" aria-label={`Pilihan polling ${polling.judul}`}>
          {opsi.map((o) => {
            const aktif = pilihan.includes(o.id)
            return (
              <button
                key={o.id}
                type="button"
                onClick={() => togglePilih(o.id)}
                aria-pressed={aktif}
                className={`flex min-h-[44px] w-full items-center gap-3 rounded-2xl border px-4 text-left text-sm font-semibold transition ${
                  aktif
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-white/70 bg-white/70 text-[var(--text)] hover:bg-white'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                    aktif ? 'border-white bg-white text-teal-700' : 'border-[var(--text-muted)]'
                  }`}
                >
                  {aktif ? <Check className="h-3.5 w-3.5" aria-hidden /> : null}
                </span>
                {o.teks}
              </button>
            )
          })}
          {pesan && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
              {pesan}
            </p>
          )}
          <div className="flex gap-2 pt-1">
            <Button onClick={() => void kirimSuara()} disabled={mengirim}>
              {mengirim ? 'Mengirim...' : 'Kirim suara'}
            </Button>
            {modeUbah && (
              <Button variant="ghost" onClick={() => { setModeUbah(false); setPilihan([]) }}>
                Batal
              </Button>
            )}
          </div>
        </div>
      ) : null}

      {lihatHasil ? (
        <div className="mt-4 space-y-3">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-muted)]">
            <BarChart3 className="h-4 w-4" aria-hidden />
            Hasil — {totalPemilih} HP sudah memilih
          </p>
          {opsi.map((o) => {
            const jumlah = hitungOpsi.get(o.id) ?? 0
            const persen =
              totalPemilih > 0 ? Math.round((jumlah / totalPemilih) * 100) : 0
            const sayaPilih = suaraSaya.includes(o.id)
            return (
              <div key={o.id}>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className={`font-semibold ${sayaPilih ? 'text-teal-800' : ''}`}>
                    {o.teks}
                    {sayaPilih ? ' ✓' : ''}
                  </span>
                  <span className="shrink-0 text-[var(--text-muted)]">
                    {jumlah} suara · {persen}%
                  </span>
                </div>
                <div
                  className="mt-1 h-2.5 overflow-hidden rounded-full bg-white/70"
                  role="progressbar"
                  aria-valuenow={persen}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${o.teks}: ${persen} persen`}
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#0d9488] to-sky-600 transition-all"
                    style={{ width: `${persen}%` }}
                  />
                </div>
              </div>
            )
          })}
          {!ditutup && sudahMemilih && (
            <Button
              variant="ghost"
              onClick={() => { setModeUbah(true); setPilihan(suaraSaya) }}
            >
              Ubah pilihan
            </Button>
          )}
        </div>
      ) : null}

      {!lihatHasil && !ditutup && (
        <p className="mt-3 text-sm text-[var(--text-muted)]">
          Hasil terlihat setelah kamu memilih.
        </p>
      )}
    </div>
  )
}

/** Halaman/seksi polling: jajak pendapat per perangkat, tanpa login.
 * Suara yang login terikat akun (satu suara per akun, v10.29); suara
 * anon tetap per perangkat. device_id orang lain tidak pernah dikirim
 * ke klien — hasil dibaca dari view agregat, suara sendiri dari RPC. */
export default function PollingSection() {
  const { teks } = useSiteSettings()
  const [polling, setPolling] = useState<Polling[]>([])
  const [opsi, setOpsi] = useState<PollingOpsi[]>([])
  const [hasil, setHasil] = useState<PollingHasil[]>([])
  const [pemilih, setPemilih] = useState<PollingPemilih[]>([])
  const [suaraSaya, setSuaraSaya] = useState<{ polling_id: string; opsi_id: string }[]>([])
  const [status, setStatus] = useState<Status>('loading')
  // Muat pertama saja yang menampilkan spinner penuh. Muat ulang
  // (habis submit) tidak menyembunyikan daftar, supaya halaman
  // tidak melompat ke atas.
  const sudahMuat = useRef(false)
  useEffect(() => {
    if (status !== 'loading' && status !== 'error') sudahMuat.current = true
  }, [status])
  const [errorMsg, setErrorMsg] = useState('')
  const deviceId = useMemo(() => getDeviceId(), [])

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current
    if (pertama) setStatus('loading')
    setErrorMsg('')
    const [pRes, oRes, hRes, pmRes, sRes] = await Promise.all([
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
      supabase.rpc('suara_saya_polling', { p_device_id: deviceId }),
    ])
    if (pRes.error || oRes.error || hRes.error || pmRes.error || sRes.error) {
      setStatus('error')
      setErrorMsg(
        pesanError(pRes.error ?? oRes.error ?? hRes.error ?? pmRes.error ?? sRes.error),
      )
      return
    }
    setPolling((pRes.data ?? []) as Polling[])
    setOpsi((oRes.data ?? []) as PollingOpsi[])
    setHasil((hRes.data ?? []) as PollingHasil[])
    setPemilih((pmRes.data ?? []) as PollingPemilih[])
    setSuaraSaya((sRes.data ?? []) as { polling_id: string; opsi_id: string }[])
    setStatus('ok')
  }, [deviceId])

  useEffect(() => {
    void muat()
  }, [muat])

  const opsiPerPolling = useMemo(() => {
    const peta = new Map<string, PollingOpsi[]>()
    for (const o of opsi) {
      const daftar = peta.get(o.polling_id) ?? []
      daftar.push(o)
      peta.set(o.polling_id, daftar)
    }
    return peta
  }, [opsi])

  const suaraSayaPerPolling = useMemo(() => {
    const peta = new Map<string, string[]>()
    for (const s of suaraSaya) {
      const daftar = peta.get(s.polling_id) ?? []
      daftar.push(s.opsi_id)
      peta.set(s.polling_id, daftar)
    }
    return peta
  }, [suaraSaya])

  const hasilPerPolling = useMemo(() => {
    const peta = new Map<string, Map<string, number>>()
    for (const h of hasil) {
      const m = peta.get(h.polling_id) ?? new Map<string, number>()
      m.set(h.opsi_id, h.jumlah)
      peta.set(h.polling_id, m)
    }
    return peta
  }, [hasil])

  const pemilihPerPolling = useMemo(() => {
    const peta = new Map<string, number>()
    for (const p of pemilih) peta.set(p.polling_id, p.jumlah)
    return peta
  }, [pemilih])

  return (
    <section id="polling" aria-label="Polling kelas" className="scroll-mt-20 py-6 sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHeading
          eyebrow={teks('polling_eyebrow', 'Jajak Pendapat')}
          title={teks('polling_title', 'Polling Sekolah')}
          description={teks(
            'polling_desc',
            'Suara kamu dihitung, tanpa perlu login. Hasil terlihat setelah kamu memilih atau setelah polling ditutup.',
          )}
        />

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
            description="Polling sekolah akan muncul di sini setelah admin membuatnya."
          />
        )}
        {status === 'ok' && polling.length > 0 && (
          <div className="space-y-4">
            {polling.map((p) => (
              <KartuPolling
                key={p.id}
                polling={p}
                opsi={opsiPerPolling.get(p.id) ?? []}
                suaraSaya={suaraSayaPerPolling.get(p.id) ?? []}
                hitungOpsi={hasilPerPolling.get(p.id) ?? new Map()}
                totalPemilih={pemilihPerPolling.get(p.id) ?? 0}
                deviceId={deviceId}
                onSuaraBerubah={() => void muat()}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
