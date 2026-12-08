import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { createPortal } from 'react-dom'
import {
  BookOpen,
  CalendarDays,
  ClipboardList,
  LayoutGrid,
  Megaphone,
  ScrollText,
  Search,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { NAMA_HARI } from '../lib/waktu'
import { LoadingSpinner } from './ui'

type JenisHasil =
  | 'halaman'
  | 'pengumuman'
  | 'tugas'
  | 'jadwal'
  | 'materi'
  | 'aturan'

interface Hasil {
  jenis: JenisHasil
  id: string
  judul: string
  sub: string
  ke: string
  /** Kata kunci tambahan yang ikut dicari (mis. nama seksi). */
  kunci?: string
}

const JENIS_LABEL: Record<JenisHasil, string> = {
  halaman: 'Halaman',
  pengumuman: 'Pengumuman',
  tugas: 'Tugas',
  jadwal: 'Jadwal',
  materi: 'Materi',
  aturan: 'Aturan',
}

const JENIS_IKON: Record<JenisHasil, typeof Search> = {
  halaman: LayoutGrid,
  pengumuman: Megaphone,
  tugas: ClipboardList,
  jadwal: CalendarDays,
  materi: BookOpen,
  aturan: ScrollText,
}

const URUTAN_JENIS: JenisHasil[] = [
  'halaman',
  'pengumuman',
  'tugas',
  'jadwal',
  'materi',
  'aturan',
]

/**
 * Entri halaman statis: supaya kata kunci nama halaman ("tugas", "jadwal",
 * ...) selalu mengembalikan hasil walaupun isi tabelnya tidak
 * mengandung kata itu. Entri ini tersedia langsung tanpa menunggu fetch.
 * Hanya halaman publik yang masih ada — fitur kelas lama (kas, piket,
 * ulangan, kuis, presentasi, tautan, panduan, anggota) tidak masuk sini.
 */
const HALAMAN: Hasil[] = [
  { jenis: 'halaman', id: '/', judul: 'Beranda', sub: 'Hari ini, pengumuman terbaru, dan jalan pintas.', ke: '/', kunci: 'beranda home utama' },
  { jenis: 'halaman', id: '/pengumuman', judul: 'Pengumuman', sub: 'Info penting dari sekolah.', ke: '/pengumuman', kunci: 'pengumuman info' },
  { jenis: 'halaman', id: '/jadwal', judul: 'Jadwal Pelajaran', sub: 'Jadwal pelajaran Senin sampai Jumat.', ke: '/jadwal', kunci: 'jadwal pelajaran mapel guru' },
  { jenis: 'halaman', id: '/galeri', judul: 'Galeri', sub: 'Momen bareng SKB 25.', ke: '/galeri', kunci: 'galeri foto dokumentasi' },
  { jenis: 'halaman', id: '/materi', judul: 'Materi', sub: 'Rangkuman, file, dan tautan belajar.', ke: '/materi', kunci: 'materi belajar soal rangkuman' },
  { jenis: 'halaman', id: '/tugas', judul: 'Tugas', sub: 'Tugas dari guru dan deadline-nya.', ke: '/tugas', kunci: 'tugas pr deadline' },
  { jenis: 'halaman', id: '/kritik-saran', judul: 'Kritik & Saran', sub: 'Kirim kritik atau saran buat sekolah, boleh anonim.', ke: '/kritik-saran', kunci: 'kritik saran masukan pendapat anonim' },
  { jenis: 'halaman', id: '/struktur', judul: 'Struktur Organisasi', sub: 'Struktur organisasi SKB 25, dari pembina sampai peserta didik.', ke: '/struktur', kunci: 'struktur organisasi pengurus' },
  { jenis: 'halaman', id: '/tentang', judul: 'Tentang SKB 25', sub: 'Kenalan sama SKB 25.', ke: '/tentang', kunci: 'tentang' },
  { jenis: 'halaman', id: '/polling', judul: 'Polling', sub: 'Ikut jajak pendapat.', ke: '/polling', kunci: 'polling jajak pendapat voting suara' },
  { jenis: 'halaman', id: '/aturan', judul: 'Aturan', sub: 'Aturan yang disepakati bersama.', ke: '/aturan', kunci: 'aturan tata tertib' },
  { jenis: 'halaman', id: '/layar', judul: 'Mode Layar', sub: 'Tampilan besar untuk TV atau proyektor.', ke: '/layar', kunci: 'layar tv proyektor' },
]

/**
 * Pencarian global: satu kolom, hasil dikelompokkan per jenis. Semua query
 * memakai anon key yang sama seperti halaman lain, jadi RLS dihormati.
 * Filter di klien + debounce (data kecil). Hasil hanya judul/deskripsi —
 * tanpa nomor HP, nama pembayar kas, atau data pribadi lain.
 *
 * Yang ikut dicari tiap hasil: judul + sub + label jenis + kata kunci.
 * Label jenis penting: judul tugas "Presentasi" tidak mengandung kata
 * "tugas", jadi tanpa label jenis, mengetik "tugas" tidak menemukan apa pun.
 */
export default function PencarianGlobal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const [kata, setKata] = useState('')
  const [kataDebounce, setKataDebounce] = useState('')
  const [semua, setSemua] = useState<Hasil[]>(HALAMAN)
  const [memuat, setMemuat] = useState(false)
  const [gagal, setGagal] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)

  // Debounce 300ms.
  useEffect(() => {
    const timer = window.setTimeout(() => setKataDebounce(kata.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [kata])

  // Muat semua data yang bisa dicari saat overlay dibuka.
  useEffect(() => {
    if (!open) return
    let aktif = true
    setKata('')
    setKataDebounce('')
    setGagal(false)
    setMemuat(true)
    async function muat() {
      const [p, t, m, at, j] = await Promise.all([
        supabase.from('pengumuman').select('id, judul, isi'),
        supabase.from('tugas').select('id, judul, mapel, deskripsi').eq('diarsipkan', false),
        supabase.from('materi').select('id, judul, mapel').eq('diarsipkan', false),
        supabase.from('aturan').select('id, judul, isi'),
        supabase
          .from('jadwal_pelajaran')
          .select('id, hari, mapel, guru, jam_mulai, jam_selesai'),
      ])
      if (!aktif) return
      if (
        p.error || t.error || m.error || at.error || j.error
      ) {
        setGagal(true)
        // Halaman statis tetap bisa dicari walau data gagal dimuat.
        setSemua(HALAMAN)
        setMemuat(false)
        return
      }
      // Jadwal digabung per hari + mapel + guru supaya tidak dobel
      // (satu mapel bisa dua jam berurutan).
      const jadwalUnik = new Map<string, {
        id: string
        hari: number
        mapel: string
        guru: string | null
        jam_mulai: string
        jam_selesai: string
      }>()
      for (const r of ((j.data ?? []) as {
        id: string
        hari: number
        mapel: string
        guru: string | null
        jam_mulai: string
        jam_selesai: string
      }[])) {
        const kunciDedupe = `${r.hari}|${r.mapel.toLowerCase()}|${(r.guru ?? '').toLowerCase()}`
        if (!jadwalUnik.has(kunciDedupe)) jadwalUnik.set(kunciDedupe, r)
      }
      const hasil: Hasil[] = [
        ...((p.data ?? []) as { id: string; judul: string; isi: string }[]).map(
          (r) => ({
            jenis: 'pengumuman' as const,
            id: r.id,
            judul: r.judul,
            sub: r.isi ?? '',
            ke: '/pengumuman',
          }),
        ),
        ...((t.data ?? []) as {
          id: string
          judul: string
          mapel: string
          deskripsi: string | null
        }[]).map((r) => ({
          jenis: 'tugas' as const,
          id: r.id,
          judul: r.judul,
          sub: `${r.mapel}${r.deskripsi ? ` — ${r.deskripsi}` : ''}`,
          ke: '/tugas',
        })),
        ...[...jadwalUnik.values()].map((r) => ({
          jenis: 'jadwal' as const,
          id: r.id,
          judul: r.mapel,
          sub: `${NAMA_HARI[r.hari] ?? ''} ${r.jam_mulai.slice(0, 5)}–${r.jam_selesai.slice(0, 5)}${r.guru ? ` · ${r.guru}` : ''}`,
          ke: '/jadwal',
          kunci: 'jadwal pelajaran',
        })),
        ...((m.data ?? []) as { id: string; judul: string; mapel: string }[]).map(
          (r) => ({
            jenis: 'materi' as const,
            id: r.id,
            judul: r.judul,
            sub: r.mapel,
            ke: '/materi',
          }),
        ),
        ...((at.data ?? []) as { id: string; judul: string; isi: string }[]).map(
          (r) => ({
            jenis: 'aturan' as const,
            id: r.id,
            judul: r.judul,
            sub: r.isi ?? '',
            ke: '/aturan',
          }),
        ),
      ]
      setSemua([...HALAMAN, ...hasil])
      setMemuat(false)
    }
    void muat()
    return () => {
      aktif = false
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const tutup = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', tutup)
    document.body.style.overflow = 'hidden'
    inputRef.current?.focus()
    return () => {
      window.removeEventListener('keydown', tutup)
      document.body.style.overflow = ''
    }
  }, [open, onClose])

  const hasil = useMemo(() => {
    const q = kataDebounce.toLowerCase()
    if (q.length < 2) return [] as Hasil[]
    return semua.filter((h) => {
      const teksCari =
        `${h.judul} ${h.sub ?? ''} ${JENIS_LABEL[h.jenis]} ${h.kunci ?? ''}`.toLowerCase()
      return teksCari.includes(q)
    })
  }, [semua, kataDebounce])

  const perJenis = useMemo(() => {
    const peta = new Map<JenisHasil, Hasil[]>()
    for (const h of hasil) {
      const daftar = peta.get(h.jenis) ?? []
      daftar.push(h)
      peta.set(h.jenis, daftar)
    }
    return URUTAN_JENIS.filter((j) => (peta.get(j)?.length ?? 0) > 0).map(
      (j) => ({ jenis: j, daftar: (peta.get(j) ?? []).slice(0, 5) }),
    )
  }, [hasil])

  // Footer menghitung yang benar-benar ditampilkan (maks 5 per jenis),
  // bukan total hasil sebelum dipotong.
  const jumlahTampil = useMemo(
    () => perJenis.reduce((s, g) => s + g.daftar.length, 0),
    [perJenis],
  )

  if (!open) return null

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/40 p-4 pt-20 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Pencarian"
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-3xl bg-[var(--bg)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-white/60 px-4 py-3">
          <Search className="h-5 w-5 shrink-0 text-[var(--text-muted)]" aria-hidden />
          <input
            ref={inputRef}
            type="search"
            value={kata}
            onChange={(e) => setKata(e.target.value)}
            placeholder="Cari pengumuman, tugas, materi, jadwal..."
            aria-label="Cari di website sekolah"
            className="min-h-[44px] w-full bg-transparent text-base text-[var(--text)] outline-none placeholder:text-[var(--text-muted)]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pencarian"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full bg-white/70 text-[var(--text)] hover:bg-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div data-lenis-prevent className="max-h-[60vh] overflow-y-auto px-4 py-3">
          {memuat && <LoadingSpinner label="Memuat pencarian..." />}
          {!memuat && gagal && (
            <p className="py-4 text-center text-sm text-red-700">
              Pencarian gagal dimuat. Coba tutup lalu buka lagi.
            </p>
          )}
          {!memuat && !gagal && kataDebounce.length < 2 && (
            <p className="py-4 text-center text-sm text-[var(--text-muted)]">
              Ketik minimal 2 huruf untuk mencari.
            </p>
          )}
          {!memuat && !gagal && kataDebounce.length >= 2 && hasil.length === 0 && (
            <p className="py-4 text-center text-sm text-[var(--text-muted)]">
              Tidak ada hasil untuk "{kataDebounce}".
            </p>
          )}
          {!memuat &&
            !gagal &&
            perJenis.map(({ jenis, daftar }) => {
              const Ikon = JENIS_IKON[jenis]
              return (
                <section key={jenis} className="mb-4">
                  <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-[var(--text-muted)]">
                    <Ikon className="h-4 w-4" aria-hidden />
                    {JENIS_LABEL[jenis]}
                  </h2>
                  <ul className="space-y-2">
                    {daftar.map((h) => (
                      <li key={`${h.jenis}-${h.id}`}>
                        <Link
                          to={h.ke}
                          onClick={onClose}
                          className="block rounded-2xl border border-white/60 bg-white/60 px-4 py-3 hover:bg-white"
                        >
                          <span className="block text-sm font-bold text-[var(--text)]">
                            {h.judul}
                          </span>
                          {h.sub ? (
                            <span className="mt-0.5 line-clamp-1 block text-sm text-[var(--text-muted)]">
                              {h.sub}
                            </span>
                          ) : null}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })}
          {!memuat && !gagal && hasil.length > 0 && (
            <p className="pb-2 text-center text-sm text-[var(--text-muted)]">
              {jumlahTampil}
              {hasil.length > jumlahTampil ? ` dari ${hasil.length}` : ''} hasil — ketuk
              untuk membuka halamannya.
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
