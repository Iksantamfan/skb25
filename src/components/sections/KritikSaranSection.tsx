import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { CheckCircle2, MessageSquareText, Send } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { KritikSaranKategori } from '../../lib/types'
import { Button } from '../ui'
import { SectionHeading } from './shared'

const PESAN_MAKS = 1000
const NAMA_MAKS = 100
// Jeda anti-spam setelah kirim sukses, supaya satu perangkat tidak bisa
// membanjiri kotak masuk dengan kirim beruntun.
const JEDA_KIRIM_MS = 10_000

const KATEGORI_LABEL: Record<KritikSaranKategori, string> = {
  kritik: 'Kritik',
  saran: 'Saran',
  lainnya: 'Lainnya',
}

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]'
const labelClass = 'mb-1.5 block text-sm font-semibold text-[var(--text)]'

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

/**
 * Halaman publik Kritik & Saran: form tanpa login. Nama boleh kosong
 * (anonim). Pesan hanya bisa dibaca admin — RLS tabel kritik_saran
 * tidak membuka SELECT untuk anon.
 */
export default function KritikSaranSection() {
  const [nama, setNama] = useState('')
  const [kategori, setKategori] = useState<KritikSaranKategori>('saran')
  const [pesan, setPesan] = useState('')
  const [mengirim, setMengirim] = useState(false)
  const [sukses, setSukses] = useState(false)
  const [gagal, setGagal] = useState<string | null>(null)
  const [sisaJeda, setSisaJeda] = useState(0)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(
    () => () => {
      if (timerRef.current) clearInterval(timerRef.current)
    },
    [],
  )

  const mulaiJeda = () => {
    setSisaJeda(JEDA_KIRIM_MS / 1000)
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = setInterval(() => {
      setSisaJeda((s) => {
        if (s <= 1) {
          if (timerRef.current) clearInterval(timerRef.current)
          return 0
        }
        return s - 1
      })
    }, 1000)
  }

  const kirim = async (e: FormEvent) => {
    e.preventDefault()
    const isi = pesan.trim()
    if (!isi) {
      setGagal('Tulis dulu kritik atau saran kamu.')
      return
    }
    if (mengirim || sisaJeda > 0) return
    setMengirim(true)
    setGagal(null)
    setSukses(false)
    const { error } = await supabase.from('kritik_saran').insert({
      nama: nama.trim() || null,
      kategori,
      pesan: isi,
    })
    setMengirim(false)
    if (error) {
      setGagal(`Gagal mengirim: ${pesanError(error)}`)
      return
    }
    setNama('')
    setKategori('saran')
    setPesan('')
    setSukses(true)
    mulaiJeda()
  }

  return (
    <section aria-label="Kritik dan saran" className="pt-4 sm:pt-6">
      <SectionHeading
        eyebrow="Suara Siswa"
        title="Kritik & Saran"
        description="Ada yang kurang di sekolah atau di website ini? Kirim kritik atau saran kamu di sini — boleh pakai nama, boleh juga anonim. Hanya admin yang bisa membacanya."
      />

      {sukses && (
        <p
          role="status"
          className="mb-5 flex items-start gap-2 rounded-2xl bg-emerald-100/80 px-4 py-3 text-sm font-semibold text-emerald-800"
        >
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          Terima kasih, kritik/saran kamu sudah terkirim.
        </p>
      )}

      {gagal && (
        <p role="alert" className="mb-5 rounded-2xl bg-red-100/80 px-4 py-3 text-sm font-semibold text-red-700">
          {gagal}
        </p>
      )}

      <form onSubmit={(e) => void kirim(e)} className="glass max-w-2xl space-y-4 p-5 sm:p-6">
        <div>
          <label htmlFor="ks-nama" className={labelClass}>
            Nama <span className="font-normal text-[var(--text-muted)]">(opsional — kosongkan bila mau anonim)</span>
          </label>
          <input
            id="ks-nama"
            type="text"
            value={nama}
            maxLength={NAMA_MAKS}
            onChange={(e) => setNama(e.target.value)}
            placeholder="Nama kamu"
            autoComplete="off"
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="ks-kategori" className={labelClass}>
            Kategori
          </label>
          <select
            id="ks-kategori"
            value={kategori}
            onChange={(e) => setKategori(e.target.value as KritikSaranKategori)}
            className={inputClass}
          >
            {(Object.keys(KATEGORI_LABEL) as KritikSaranKategori[]).map((k) => (
              <option key={k} value={k}>
                {KATEGORI_LABEL[k]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ks-pesan" className={labelClass}>
            Kritik / saran kamu
          </label>
          <textarea
            id="ks-pesan"
            value={pesan}
            maxLength={PESAN_MAKS}
            onChange={(e) => setPesan(e.target.value)}
            placeholder="Tulis di sini..."
            rows={5}
            className={`${inputClass} min-h-32 resize-y`}
          />
          <p className="mt-1.5 text-right text-xs text-[var(--text-muted)]">
            {pesan.length}/{PESAN_MAKS} karakter
          </p>
        </div>

        <Button
          type="submit"
          disabled={mengirim || sisaJeda > 0}
          className="min-h-[48px] w-full sm:w-auto"
        >
          <Send className="h-4 w-4" aria-hidden />
          {mengirim
            ? 'Mengirim...'
            : sisaJeda > 0
              ? `Kirim lagi dalam ${sisaJeda} detik`
              : 'Kirim kritik / saran'}
        </Button>
        {sisaJeda > 0 && (
          <p className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <MessageSquareText className="h-4 w-4" aria-hidden />
            Jeda sebentar sebelum mengirim lagi, supaya kotak masuk tidak kebanjiran.
          </p>
        )}
      </form>
    </section>
  )
}
