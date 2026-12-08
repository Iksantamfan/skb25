import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Briefcase, GraduationCap, Shield, Users } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useSiteSettings } from '../../lib/useSiteSettings'
import StatistikPopup, { type JenisStatistik } from '../StatistikPopup'
import { Badge } from '../ui'
import { SectionHeading } from './shared'

const fadeUp = {
  initial: { opacity: 0, y: 16 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-40px' },
  transition: { duration: 0.4 },
}

export default function About() {
  const { teks } = useSiteSettings()
  const [namaKepala, setNamaKepala] = useState<string | null>(null)
  // Popup rincian statistik (permintaan Iksan 8 Des 2026).
  const [popup, setPopup] = useState<JenisStatistik | null>(null)

  // Nama Plt. Kepala SKB 25 dari tabel struktur (untuk paragraf kedua).
  useEffect(() => {
    let batal = false
    supabase
      .from('struktur')
      .select('nama')
      .eq('jabatan', 'Plt. Kepala SKB 25')
      .limit(1)
      .then(({ data }) => {
        if (!batal) setNamaKepala(data?.[0]?.nama ?? null)
      })
    return () => {
      batal = true
    }
  }, [])

  // Jumlah warga sekolah: angka resmi sekolah, bisa diubah admin dari
  // Pengaturan (bukan hitungan dari data kelas, karena data siswa di
  // database baru sebagian kecil dari seluruh siswa SKB 25).
  const statSiswa = teks('stat_siswa', '187')
  const statPendidik = teks('stat_pendidik', '6')
  const statTendik = teks('stat_tendik', '3')

  return (
    <section id="tentang" className="py-6 text-[var(--text)] sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHeading
          eyebrow={teks('tentang_eyebrow', 'Tentang Kami')}
          title={teks('tentang_title', 'Tentang SKB 25')}
          description={teks('tentang_desc', 'Kenalan dulu sama SKB 25, kelas yang isinya rame dan nggak pernah sepi.')}
        />

        <motion.div {...fadeUp} className="mt-6 max-w-2xl">
          <p className="text-base leading-relaxed text-[var(--text-muted)] sm:text-lg">
            {teks(
              'tentang_paragraf_1',
              'Kami SKB 25, satu kelas dengan karakter masing-masing. Ada yang rajin, ada yang hobi tidur di kelas, semuanya ada di sini. Website ini arsip kita sendiri, tempat nyimpen pengumuman, jadwal, dan semua momen yang bikin kita ketawa bareng.',
            )}
          </p>
          {namaKepala ? (
            <p className="mt-4 text-base leading-relaxed text-[var(--text-muted)]">
              {teks(
                'tentang_paragraf_2',
                'Dipimpin oleh {nama}, Plt. Kepala SKB 25.',
                { nama: namaKepala },
              )}
            </p>
          ) : null}
          <div className="mt-6 flex flex-wrap gap-2">
            <Badge tone="blue">SKB 25</Badge>
            <Badge tone="amber">SKB</Badge>
          </div>
        </motion.div>

        {/* Plt. Kepala di atas (permintaan Iksan 8 Des 2026, 15:11 WIB). */}
        <motion.div {...fadeUp} className="mx-auto mt-8 w-full max-w-xs">
          <button
            type="button"
            onClick={() => setPopup('kepala')}
            aria-label="Lihat rincian Plt. Kepala"
            className="glass w-full cursor-pointer p-5 text-center transition hover:shadow-md"
          >
            <Shield className="mx-auto h-6 w-6 text-teal-700" aria-hidden="true" />
            <p className="mt-2 text-3xl font-extrabold text-[var(--text)]">
              {teks('stat_kepala', '1')}
            </p>
            <p className="mt-1 text-sm font-medium text-[var(--text-muted)]">Plt. Kepala</p>
          </button>
        </motion.div>

        <motion.div
          {...fadeUp}
          className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3"
        >
          <button
            type="button"
            onClick={() => setPopup('siswa')}
            aria-label="Lihat rincian Siswa"
            className="glass cursor-pointer p-5 text-center transition hover:shadow-md"
          >
            <Users className="mx-auto h-6 w-6 text-teal-700" aria-hidden="true" />
            <p className="mt-2 text-3xl font-extrabold text-[var(--text)]">
              {statSiswa}
            </p>
            <p className="mt-1 text-sm font-medium text-[var(--text-muted)]">Siswa</p>
          </button>
          <button
            type="button"
            onClick={() => setPopup('pendidik')}
            aria-label="Lihat rincian Pendidik"
            className="glass cursor-pointer p-5 text-center transition hover:shadow-md"
          >
            <GraduationCap
              className="mx-auto h-6 w-6 text-teal-700"
              aria-hidden="true"
            />
            <p className="mt-2 text-3xl font-extrabold text-[var(--text)]">
              {statPendidik}
            </p>
            <p className="mt-1 text-sm font-medium text-[var(--text-muted)]">Pendidik</p>
          </button>
          <button
            type="button"
            onClick={() => setPopup('tendik')}
            aria-label="Lihat rincian Tendik"
            className="glass cursor-pointer p-5 text-center transition hover:shadow-md"
          >
            <Briefcase
              className="mx-auto h-6 w-6 text-teal-700"
              aria-hidden="true"
            />
            <p className="mt-2 text-3xl font-extrabold text-[var(--text)]">
              {statTendik}
            </p>
            <p className="mt-1 text-sm font-medium text-[var(--text-muted)]">Tendik</p>
          </button>
        </motion.div>
        <p className="mt-3 text-center text-xs text-[var(--text-muted)]">
          Ketuk salah satu kartu untuk melihat rincian.
        </p>
        <StatistikPopup jenis={popup} onClose={() => setPopup(null)} />
      </div>
    </section>
  )
}
