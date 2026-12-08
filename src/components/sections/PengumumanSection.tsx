import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Megaphone, Pin } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { pesanPengumuman } from '../../lib/bagikanWA'
import { useSiteSettings } from '../../lib/useSiteSettings'
import { getDeviceId } from '../../lib/device'
import type { Pengumuman } from '../../lib/types'
import { EmptyState, LoadingSpinner } from '../ui'
import { TombolBagikanWA } from '../TombolBagikanWA'
import { SectionHeading } from './shared'

type Status = 'loading' | 'ready' | 'error'

function waktuRelatif(iso: string): string {
  const dibuat = new Date(iso).getTime()
  if (Number.isNaN(dibuat)) return ''
  const selisihMenit = Math.max(0, Math.floor((Date.now() - dibuat) / 60000))
  if (selisihMenit < 1) return 'baru saja'
  if (selisihMenit < 60) return `${selisihMenit} menit lalu`
  const selisihJam = Math.floor(selisihMenit / 60)
  if (selisihJam < 24) return `${selisihJam} jam lalu`
  const selisihHari = Math.floor(selisihJam / 24)
  if (selisihHari < 7) return `${selisihHari} hari lalu`
  const selisihMinggu = Math.floor(selisihHari / 7)
  if (selisihMinggu < 5) return `${selisihMinggu} minggu lalu`
  const selisihBulan = Math.floor(selisihHari / 30)
  if (selisihBulan < 12) return `${selisihBulan} bulan lalu`
  return `${Math.floor(selisihHari / 365)} tahun lalu`
}

function masihBaru(iso: string): boolean {
  const dibuat = new Date(iso).getTime()
  if (Number.isNaN(dibuat)) return false
  return Date.now() - dibuat < 7 * 24 * 60 * 60 * 1000
}

function BarisPengumuman({ item }: { item: Pengumuman }) {
  return (
    <article data-reveal className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        {item.pinned ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            <Pin className="h-3 w-3" aria-hidden="true" />
            Disematkan
          </span>
        ) : null}
        {masihBaru(item.created_at) ? (
          <span className="badge-baru">Baru</span>
        ) : null}
        <span className="text-sm text-[var(--text-muted)]">{waktuRelatif(item.created_at)}</span>
      </div>
      <h3 className="mt-2 text-base font-bold text-[var(--text)]">{item.judul}</h3>
      <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-[var(--text-muted)]">
        {item.isi}
      </p>
      <div className="mt-3">
        <TombolBagikanWA
          pesan={pesanPengumuman(item)}
          ariaLabel={`Bagikan pengumuman ${item.judul} ke WhatsApp`}
        />
      </div>
    </article>
  )
}

export default function PengumumanSection({ limit }: { limit?: number }) {
  const { teks } = useSiteSettings()
  const [items, setItems] = useState<Pengumuman[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [errorMsg, setErrorMsg] = useState('')
  const deviceId = useMemo(() => getDeviceId(), [])

  const muat = useCallback(async () => {
    setStatus('loading')
    setErrorMsg('')
    const { data, error } = await supabase
      .from('pengumuman')
      .select('*')
      .order('pinned', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) {
      setErrorMsg('Pengumuman tidak bisa dimuat. Periksa koneksi lalu coba lagi.')
      setStatus('error')
      return
    }
    setItems((data ?? []) as Pengumuman[])
    setStatus('ready')
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  // Tandai pengumuman yang tampil sebagai sudah dibaca (per perangkat,
  // tanpa nama). Gagal simpan diabaikan — pengumuman tetap tampil.
  useEffect(() => {
    if (status !== 'ready' || items.length === 0) return
    const batas = limit ?? items.length
    const disematkan = items.filter((i) => i.pinned)
    const tampil = [
      ...disematkan.slice(0, batas),
      ...items
        .filter((i) => !i.pinned)
        .slice(0, Math.max(0, batas - disematkan.length)),
    ]
    if (tampil.length === 0) return
    // Upsert: kunjungan ulang tidak boleh gagal 23505 (PK sudah ada).
    void supabase.from('pengumuman_baca').upsert(
      tampil.map((p) => ({ pengumuman_id: p.id, device_id: deviceId })),
      { onConflict: 'pengumuman_id,device_id', ignoreDuplicates: true },
    )
  }, [status, items, limit, deviceId])

  const disematkan = items.filter((item) => item.pinned)
  const lainnya = items.filter((item) => !item.pinned)

  // Di Beranda hanya tampil beberapa pengumuman terbaru; sisanya ada di
  // halaman /pengumuman. Yang disematkan selalu didahulukan.
  const batas = limit ?? items.length
  const disematkanTampil = disematkan.slice(0, batas)
  const lainnyaTampil = lainnya.slice(0, Math.max(0, batas - disematkan.length))
  const adaLebih = items.length > batas

  return (
    <section id="pengumuman" className="py-6 text-[var(--text)] sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHeading
          eyebrow={teks('pengumuman_eyebrow', 'Pengumuman')}
          title={teks('pengumuman_title', 'Pengumuman')}
          description={teks('pengumuman_desc', 'Info penting dari sekolah, terbaru di atas.')}
        />

        {status === 'loading' ? (
          <LoadingSpinner label="Memuat pengumuman..." />
        ) : status === 'error' ? (
          <EmptyState
            icon={<Megaphone className="h-8 w-8 text-red-500" aria-hidden="true" />}
            title="Pengumuman gagal dimuat"
            description={errorMsg}
            action={
              <button
                type="button"
                onClick={() => void muat()}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-sky-600 px-5 text-sm font-semibold text-white hover:bg-sky-700"
              >
                Coba lagi
              </button>
            }
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Megaphone className="h-8 w-8 text-sky-600" aria-hidden="true" />}
            title="Belum ada pengumuman"
            description="Pengumuman sekolah akan muncul di sini setelah ditambahkan."
          />
        ) : (
          <div className="space-y-4">
            {disematkanTampil.length > 0 ? (
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.4 }}
              >
                <p className="mb-2 text-[13px] font-semibold text-[var(--text-muted)]">Disematkan</p>
                <div className="glass p-5">
                  {disematkanTampil.map((item, i) => (
                    <div key={item.id} className={i > 0 ? 'glass-divider mt-4' : ''}>
                      <BarisPengumuman item={item} />
                    </div>
                  ))}
                </div>
              </motion.div>
            ) : null}
            {lainnyaTampil.length > 0 ? (
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.4 }}
              >
                <p className="mb-2 text-[13px] font-semibold text-[var(--text-muted)]">Lainnya</p>
                <div className="glass p-5">
                  {lainnyaTampil.map((item, i) => (
                    <div key={item.id} className={i > 0 ? 'glass-divider mt-4' : ''}>
                      <BarisPengumuman item={item} />
                    </div>
                  ))}
                </div>
              </motion.div>
            ) : null}
            {adaLebih ? (
              <div className="pt-1 text-center">
                <Link
                  to="/pengumuman"
                  className="inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--teal-solid)] px-5 py-2 text-sm font-semibold text-white"
                >
                  Lihat semua pengumuman
                </Link>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </section>
  )
}
