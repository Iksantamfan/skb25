import { useCallback, useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { GraduationCap } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useSiteSettings } from '../../lib/useSiteSettings'
import type { Struktur } from '../../lib/types'
import { EmptyState, LoadingSpinner } from '../ui'
import { SectionHeading } from './shared'

type Status = 'loading' | 'ready' | 'error'

function inisial(nama: string): string {
  return nama
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((kata) => kata[0])
    .join('')
    .toUpperCase()
}

export default function WaliKelasSection() {
  const { teks } = useSiteSettings()
  const [waliKelas, setWaliKelas] = useState<Struktur | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [errorMsg, setErrorMsg] = useState('')

  const muat = useCallback(async () => {
    setStatus('loading')
    setErrorMsg('')
    const { data, error } = await supabase
      .from('struktur')
      .select('*')
      .is('parent_id', null)
      .order('urutan', { ascending: true })
      .limit(1)
    if (error) {
      setErrorMsg('Data wali kelas tidak bisa dimuat. Periksa koneksi lalu coba lagi.')
      setStatus('error')
      return
    }
    setWaliKelas(((data ?? []) as Struktur[])[0] ?? null)
    setStatus('ready')
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  return (
    <section id="walikelas" className="py-6 text-[var(--text)] sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHeading
          eyebrow={teks('walikelas_eyebrow', 'Pembimbing Kelas')}
          title={teks('walikelas_title', 'Wali Kelas Kita')}
          description={teks('walikelas_desc', 'Yang mengurus kelas ini dari absen sampai kas.')}
        />

        {status === 'loading' ? (
          <LoadingSpinner label="Memuat wali kelas..." />
        ) : status === 'error' ? (
          <EmptyState
            icon={<GraduationCap className="h-8 w-8 text-red-500" aria-hidden="true" />}
            title="Wali kelas gagal dimuat"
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
        ) : !waliKelas ? (
          <EmptyState
            icon={<GraduationCap className="h-8 w-8 text-sky-600" aria-hidden="true" />}
            title="Belum ada data wali kelas"
            description="Data wali kelas akan muncul di sini setelah ditambahkan."
          />
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-40px' }}
            transition={{ duration: 0.4 }}
            className="mx-auto mt-6 max-w-xl"
          >
            <div className="glass p-6 text-center sm:p-8">
              <span
                className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-teal-700 text-2xl font-extrabold text-white"
                aria-hidden="true"
              >
                {inisial(waliKelas.nama)}
              </span>
              <h3 className="mt-4 text-2xl font-extrabold text-[var(--text)]">
                {waliKelas.nama}
              </h3>
              <p className="mt-1 text-sm font-semibold text-teal-700">
                {waliKelas.jabatan}
              </p>
              {waliKelas.deskripsi ? (
                <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[var(--text-muted)]">
                  {waliKelas.deskripsi}
                </p>
              ) : null}
            </div>
          </motion.div>
        )}
      </div>
    </section>
  )
}
