import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useSiteSettings } from '../lib/useSiteSettings'
import { Modal } from './ui'

export type JenisStatistik = 'siswa' | 'pendidik' | 'tendik' | 'kepala'

type BarisStruktur = {
  id: string
  nama: string
  jabatan: string
  urutan: number
}

// Klasifikasi dari tabel struktur (permintaan Iksan 8 Des 2026: ambil dari struktur).
// Revisi 15:07 WIB: Plt. Kepala keluar dari tendik, jadi kategori sendiri.
// - kepala: Plt. Kepala SKB 25
// - tendik: Urusan Tata Usaha + Kebersihan
// - pendidik: Bidang ... + Koordinator ...
// - pembina + peserta didik tidak masuk popup.
function jenisDariJabatan(jabatan: string): JenisStatistik | null {
  if (jabatan === 'Plt. Kepala SKB 25') return 'kepala'
  if (jabatan.startsWith('Urusan ') || jabatan === 'Kebersihan') return 'tendik'
  if (jabatan.startsWith('Bidang ') || jabatan.startsWith('Koordinator ')) return 'pendidik'
  return null
}

const JUDUL: Record<JenisStatistik, string> = {
  siswa: 'Siswa',
  pendidik: 'Pendidik',
  tendik: 'Tendik',
  kepala: 'Plt. Kepala',
}

export default function StatistikPopup({
  jenis,
  onClose,
}: {
  jenis: JenisStatistik | null
  onClose: () => void
}) {
  const { teks } = useSiteSettings()
  const [rows, setRows] = useState<BarisStruktur[]>([])
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')

  // Daftar nama pendidik/tendik dimuat dari tabel struktur saat popup dibuka.
  useEffect(() => {
    if (!jenis || jenis === 'siswa') return
    let batal = false
    setStatus('loading')
    supabase
      .from('struktur')
      .select('id, nama, jabatan, urutan')
      .order('urutan', { ascending: true })
      .then(({ data, error }) => {
        if (batal) return
        if (error) {
          setStatus('error')
          return
        }
        setRows(
          ((data ?? []) as BarisStruktur[]).filter(
            (r) => jenisDariJabatan(r.jabatan) === jenis,
          ),
        )
        setStatus('ready')
      })
    return () => {
      batal = true
    }
  }, [jenis])

  if (!jenis) return null

  return (
    <Modal open={Boolean(jenis)} onClose={onClose} title={JUDUL[jenis]}>
      {jenis === 'siswa' ? (
        <div>
          <ul className="space-y-2">
            {(
              [
                ['Paket A', teks('stat_siswa_a', '49')],
                ['Paket B', teks('stat_siswa_b', '60')],
                ['Paket C', teks('stat_siswa_c', '78')],
              ] as const
            ).map(([paket, jumlah]) => (
              <li
                key={paket}
                className="flex items-center justify-between rounded-2xl border border-white/70 bg-white/60 px-4 py-3"
              >
                <span className="text-base font-bold text-[var(--text)]">{paket}</span>
                <span className="font-display text-xl font-extrabold text-[var(--teal)]">
                  {jumlah}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-center text-sm text-[var(--text-muted)]">
            Total{' '}
            <span className="font-bold text-[var(--text)]">
              {teks('stat_siswa', '187')}
            </span>{' '}
            siswa
          </p>
        </div>
      ) : status === 'loading' ? (
        <p className="py-4 text-center text-sm text-[var(--text-muted)]">Memuat...</p>
      ) : status === 'error' ? (
        <p className="py-4 text-center text-sm text-[var(--text-muted)]">
          Daftar tidak bisa dimuat. Periksa koneksi lalu coba lagi.
        </p>
      ) : rows.length === 0 ? (
        <p className="py-4 text-center text-sm text-[var(--text-muted)]">
          Belum ada data {JUDUL[jenis].toLowerCase()}.
        </p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li
              key={r.id}
              className="rounded-2xl border border-white/70 bg-white/60 px-4 py-3"
            >
              <p className="text-base font-bold text-[var(--text)]">{r.nama}</p>
              <p className="mt-0.5 text-sm text-[var(--text-muted)]">{r.jabatan}</p>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
