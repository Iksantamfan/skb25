import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { Music2, Users } from 'lucide-react'
import { InstagramIcon } from '../icons'
import { supabase } from '../../lib/supabase'
import { useSiteSettings } from '../../lib/useSiteSettings'
import type { Profile } from '../../lib/types'
import { daftarLagu } from '../../lib/lagu'
import { inisial, tampilJabatan, warnaAvatar } from '../../lib/anggota'
import { EmptyState, LoadingSpinner } from '../ui'
import { SectionHeading } from './shared'

// Pengurus = jabatan terisi dan bukan 'anggota'. Jabatan 'anggota'
// (huruf kecil) adalah anggota biasa, bukan pengurus.
// Wali Kelas BUKAN pengurus dan BUKAN siswa — dia tampil di seksi
// sendiri paling atas dan tidak dihitung ke jumlah siswa.
function adalahWaliKelas(p: Profile): boolean {
  return (p.jabatan ?? '').trim().toLowerCase() === 'wali kelas'
}

function adalahPengurus(p: Profile): boolean {
  const jabatan = (p.jabatan ?? '').trim()
  return jabatan !== '' && jabatan.toLowerCase() !== 'anggota' && !adalahWaliKelas(p)
}

function KartuAnggota({
  member,
  onPilih,
}: {
  member: Profile
  onPilih: (m: Profile) => void
}) {
  const punyaLagu = daftarLagu(member).length > 0
  const statusTampil = member.status?.trim() ? member.status.trim() : null
  return (
    <button
      type="button"
      onClick={() => onPilih(member)}
      aria-label={`Lihat detail ${member.nama}`}
      className="glass card-hover group relative min-h-[180px] overflow-hidden rounded-[28px] p-4 pb-3 text-center shadow-[0_8px_32px_rgba(31,60,80,0.12)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)]"
      data-reveal
    >
      {/* Kilau glossy: gradien putih dari atas + kilau diagonal */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[28px] bg-[linear-gradient(180deg,rgba(255,255,255,0.55),rgba(255,255,255,0.08)_45%,transparent_60%)]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -left-8 top-0 h-full w-10 rotate-[18deg] bg-white/25 blur-md transition-transform duration-500 group-hover:translate-x-[240px]"
      />
      <span className="relative flex flex-col items-center">
        {member.foto_url ? (
          <img
            src={member.foto_url}
            alt=""
            loading="lazy"
            className="h-[58px] w-[58px] rounded-full object-cover shadow-sm ring-2 ring-white/70"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-[58px] w-[58px] items-center justify-center rounded-full text-2xl font-semibold text-white shadow-sm ring-2 ring-white/70"
            style={{ backgroundColor: warnaAvatar(member.nama) }}
          >
            {inisial(member.nama)}
          </span>
        )}
        <span className="mt-2 block w-full font-display text-[15px] font-bold leading-snug text-[var(--text)]">
          {member.nama}
        </span>
        {statusTampil ? (
          <span className="mt-0.5 flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-teal-700">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
            />
            <span className="line-clamp-1">{statusTampil}</span>
          </span>
        ) : null}
        <span className="mt-0.5 block text-xs text-[var(--text-muted)]">
          {tampilJabatan(member.jabatan)}
        </span>
        {member.bio && member.bio.trim() !== '' ? (
          <span className="mt-2 line-clamp-2 w-full text-xs leading-relaxed text-[var(--text-muted)]">
            {member.bio}
          </span>
        ) : null}
        {punyaLagu || member.instagram || member.tiktok ? (
          <span className="mt-2.5 flex items-center justify-center gap-1.5">
            {punyaLagu ? (
              <span
                aria-label="Punya lagu favorit"
                title="Punya lagu favorit"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/70 text-[var(--teal)] shadow-sm"
              >
                <Music2 className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            ) : null}
            {member.instagram ? (
              <span
                aria-label="Punya Instagram"
                title="Punya Instagram"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/70 text-[#DB2777] shadow-sm"
              >
                <InstagramIcon className="h-3.5 w-3.5" />
              </span>
            ) : null}
            {member.tiktok ? (
              <span
                aria-label="Punya TikTok"
                title="Punya TikTok"
                className="flex h-7 items-center justify-center rounded-full bg-white/70 px-2 text-[10px] font-bold text-[var(--text)] shadow-sm"
              >
                TikTok
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
    </button>
  )
}

export default function AnggotaSection() {
  const { teks } = useSiteSettings()
  const navigate = useNavigate()
  const [rows, setRows] = useState<Profile[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const reduceMotion = useReducedMotion()

  const muat = useCallback(async () => {
    setStatus('loading')
    const { data, error } = await supabase
      .from('profiles')
      .select('id, nama, jabatan, foto_url, bio, instagram, tiktok, spotify_track, spotify_tracks, status')
      .order('nama', { ascending: true })
    if (error) {
      setRows([])
      setStatus('error')
      return
    }
    setRows((data ?? []) as Profile[])
    setStatus('ready')
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  const waliKelas = useMemo(() => rows.filter(adalahWaliKelas), [rows])
  const pengurus = useMemo(() => rows.filter(adalahPengurus), [rows])
  const anggotaBiasa = useMemo(
    () => rows.filter((r) => !adalahPengurus(r) && !adalahWaliKelas(r)),
    [rows],
  )
  // Jumlah siswa = semua baris KECUALI wali kelas (Pak Fariz bukan siswa).
  const jumlahSiswa = useMemo(
    () => rows.filter((r) => !adalahWaliKelas(r)).length,
    [rows],
  )

  const animasi = reduceMotion
    ? {}
    : {
        initial: { opacity: 0, y: 12 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true },
      }

  return (
    <section id="anggota" className="py-6 sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHeading
          eyebrow={teks('anggota_eyebrow', 'Kenali Kami')}
          title={teks('anggota_title', 'Anggota Kelas')}
          description={teks('anggota_desc', '{jumlah} siswa, ketuk kartu untuk melihat detail.', { jumlah: jumlahSiswa })}
        />
        {status === 'loading' ? (
          <LoadingSpinner label="Memuat anggota..." />
        ) : status === 'error' ? (
          <div className="mt-8">
            <EmptyState
              icon={<Users className="h-8 w-8 text-sky-600" aria-hidden="true" />}
              title="Data anggota belum bisa ditampilkan"
              description="Periksa koneksi internetmu, lalu coba lagi."
              action={
                <button
                  type="button"
                  onClick={() => void muat()}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 transition-colors hover:border-sky-300"
                >
                  Coba lagi
                </button>
              }
            />
          </div>
        ) : rows.length === 0 ? (
          <div className="mt-8">
            <EmptyState
              icon={<Users className="h-8 w-8 text-sky-600" aria-hidden="true" />}
              title="Belum ada data anggota"
              description="Data anggota kelas belum diisi."
            />
          </div>
        ) : (
          <>
            {waliKelas.length > 0 ? (
              <motion.div {...animasi} transition={{ duration: 0.35 }}>
                <div className="mt-8 flex items-baseline gap-2">
                  <h3 className="text-lg font-bold text-slate-800">
                    Wali Kelas
                  </h3>
                  <span className="text-sm font-semibold text-[var(--teal)]">
                    {waliKelas.length} Wali Kelas
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
                  {waliKelas.map((p) => (
                    <KartuAnggota
                      key={p.id}
                      member={p}
                      onPilih={(m) => navigate(`/anggota/${m.id}`)}
                    />
                  ))}
                </div>
              </motion.div>
            ) : null}

            {pengurus.length > 0 ? (
              <motion.div {...animasi} transition={{ duration: 0.35 }}>
                <div className="mt-8 flex items-baseline gap-2">
                  <h3 className="text-lg font-bold text-slate-800">
                    Pengurus Kelas
                  </h3>
                  <span className="text-sm font-semibold text-[var(--teal)]">
                    {pengurus.length} Pengurus
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
                  {pengurus.map((p) => (
                    <KartuAnggota
                      key={p.id}
                      member={p}
                      onPilih={(m) => navigate(`/anggota/${m.id}`)}
                    />
                  ))}
                </div>
              </motion.div>
            ) : null}

            {anggotaBiasa.length > 0 ? (
              <motion.div {...animasi} transition={{ duration: 0.35 }}>
                <div className="mt-10 flex items-baseline gap-2">
                  <h3 className="text-lg font-bold text-slate-800">Anggota</h3>
                  <span className="text-sm font-semibold text-[var(--teal)]">
                    {anggotaBiasa.length} Anggota
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
                  {anggotaBiasa.map((p) => (
                    <KartuAnggota
                      key={p.id}
                      member={p}
                      onPilih={(m) => navigate(`/anggota/${m.id}`)}
                    />
                  ))}
                </div>
              </motion.div>
            ) : null}
          </>
        )}
      </div>
    </section>
  )
}
