import { useCallback, useEffect, useRef, useState } from 'react'
import { Settings, ShieldAlert } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { can } from '../lib/roles'
import ReminderSettings from '../components/ReminderSettings'
import UlanganReminderSettings from '../components/UlanganReminderSettings'
import {
  Button,
  Card,
  EmptyState,
  LoadingSpinner,
  NotConfigured,
  PageHeader,
} from '../components/ui'

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]'
const labelClass = 'mb-1.5 block text-sm font-semibold text-[var(--text)] '

interface Field {
  key: string
  label: string
  area?: boolean
  rows?: number
  petunjuk?: string
}

interface Kelompok {
  judul: string
  deskripsi: string
  fields: Field[]
}

/** Nilai awal kalau sebuah key belum ada di database. Sama persis dengan seed migrasi. */
const FALLBACKS: Record<string, string> = {
  hero_title: 'Sistem Informasi SKB 25',
  hero_desc: 'Website Resmi Sanggar Kegiatan Belajar 25',
  hero_caption: 'Guru dan staf SKB 25',
  dashboard_nama: 'Iksan Maulana',
  logo_nama: 'SKB 25',
  logo_tagline: 'Sistem Informasi dan Management',
  site_title: 'Sanggar Kegiatan Belajar 25',
  site_desc:
    'Website SKB 25 SKB: satu kelas, banyak cerita. Lihat pengumuman, jadwal pelajaran, piket, galeri, dan kas kelas.',
  pintasan_eyebrow: 'Jalan Pintas',
  pintasan_title: 'Cari cepat',
  pintasan_desc: 'Semua info kelas ada halamannya sendiri, tinggal pencet.',
  pintasan_anggota_desc: 'Kenalan sama 23 orang di kelas',
  pintasan_jadwal_desc: 'Jadwal pelajaran minggu ini',
  pintasan_presensi_desc: 'Absensi siswa harian',
  pintasan_piket_desc: 'Siapa piket hari ini',
  pintasan_kas_desc: 'Iuran dan pemasukan kelas',
  pintasan_galeri_desc: 'Momen-momen kelas',
  pintasan_materi_desc: 'Materi dan bank soal',
  pintasan_tugas_desc: 'Tugas dan deadline',
  pintasan_prestasi_desc: 'Prestasi siswa SKB 25',
  pintasan_struktur_desc: 'Siapa mengurus apa',
  pintasan_tautan_desc: 'Link penting buat anak kelas',
  pintasan_aturan_desc: 'Aturan kelas yang disepakati',
  pintasan_polling_desc: 'Ikut jajak pendapat kelas',
  hariini_eyebrow: 'Hari Ini',
  hariini_title: 'Hari Ini di Kelas',
  hariini_desc: 'Jadwal dan tugas hari ini, sekilas.',
  pengumuman_eyebrow: 'Pengumuman',
  pengumuman_title: 'Pengumuman',
  pengumuman_desc: 'Info penting dari sekolah, terbaru di atas.',
  anggota_eyebrow: 'Kenali Kami',
  anggota_title: 'Anggota Kelas',
  anggota_desc: '{jumlah} siswa, ketuk kartu untuk melihat detail.',
  jadwal_eyebrow: 'Jadwal Pelajaran',
  jadwal_title: 'Jadwal Pelajaran',
  jadwal_desc: 'Jadwal kegiatan belajar mingguan',
  piket_eyebrow: 'Jadwal Piket',
  piket_title: 'Jadwal Piket Kebersihan',
  piket_desc: 'Petugas kebersihan kelas harian',
  kas_eyebrow: 'Kas Kelas',
  kas_title: 'Kas Kelas',
  kas_desc: 'Iuran bulan {bulan}, dihitung langsung dari catatan bendahara.',
  kas_nominal_default: '10000',
  galeri_eyebrow: 'Dokumentasi',
  galeri_title: 'Galeri Kenangan',
  galeri_desc: 'Momen bareng SKB 25, diabadikan apa adanya.',
  galeri_caption_judul: 'SKB 25 di lapangan basket',
  galeri_caption_desc: 'Foto kelas pertama yang masuk ke galeri.',
  materi_eyebrow: 'Materi dan Bank Soal',
  materi_title: 'Materi dan Bank Soal',
  materi_desc: 'Rangkuman, file, dan tautan belajar dari tiap mata pelajaran.',
  tugas_eyebrow: 'Daftar Tugas',
  tugas_title: 'Tugas dan Deadline',
  tugas_desc: 'Tugas dari guru, diurutkan dari deadline yang paling dekat.',
  struktur_eyebrow: 'Organisasi',
  struktur_title: 'Struktur Organisasi',
  struktur_desc: 'Struktur organisasi SKB 25, dari pembina sampai peserta didik.',
  tautan_eyebrow: 'Tautan Penting',
  tautan_title: 'Tautan Penting',
  tautan_desc: 'Link penting buat anak kelas, semuanya di satu tempat.',
  aturan_eyebrow: 'Aturan Kelas',
  aturan_title: 'Aturan Kelas',
  aturan_desc: 'Aturan yang disepakati bersama, dibaca dulu sebelum protes.',
  polling_eyebrow: 'Jajak Pendapat',
  polling_title: 'Polling Kelas',
  polling_desc: 'Suara kamu dihitung, tanpa perlu login. Hasil terlihat setelah kamu memilih atau setelah polling ditutup.',
  tentang_eyebrow: 'Tentang Kami',
  tentang_title: 'Tentang SKB 25',
  tentang_desc: 'Kenalan dulu sama SKB 25, kelas yang isinya rame dan nggak pernah sepi.',
  tentang_paragraf_1:
    'Kami SKB 25, satu kelas dengan karakter masing-masing. Ada yang rajin, ada yang hobi tidur di kelas, semuanya ada di sini. Website ini arsip kita sendiri, tempat nyimpen pengumuman, jadwal, dan semua momen yang bikin kita ketawa bareng.',
  tentang_paragraf_2: 'Dipimpin oleh {nama}, Plt. Kepala SKB 25.',
  stat_siswa: '187',
  stat_siswa_a: '49',
  stat_siswa_b: '60',
  stat_siswa_c: '78',
  stat_pendidik: '6',
  stat_tendik: '3',
  stat_kepala: '1',
  walikelas_eyebrow: 'Pembimbing Kelas',
  walikelas_title: 'Wali Kelas Kita',
  walikelas_desc: 'Yang mengurus kelas ini dari absen sampai kas.',
  footer_nama: 'SKB 25 - SANGGAR KEGIATAN BELAJAR 25',
  footer_bantuan: 'Sistem Informasi dan Management SKB 25',
}

const KELOMPOK: Kelompok[] = [
  {
    judul: 'Hero Beranda',
    deskripsi: 'Judul besar, deskripsi, dan caption foto pada halaman Beranda.',
    fields: [
      { key: 'hero_title', label: 'Judul hero' },
      { key: 'hero_desc', label: 'Deskripsi hero', area: true, rows: 4 },
      { key: 'hero_caption', label: 'Caption foto hero' },
    ],
  },
  {
    judul: 'Sapaan Dashboard',
    deskripsi: 'Nama yang tampil di sapaan dashboard admin ("Selamat pagi, ..."). Nama asli di daftar anggota tidak berubah.',
    fields: [{ key: 'dashboard_nama', label: 'Nama sapaan' }],
  },
  {
    judul: 'Header dan Tab Browser',
    deskripsi: 'Nama dan tagline logo di kiri atas, plus judul tab browser dan deskripsi situs.',
    fields: [
      { key: 'logo_nama', label: 'Nama logo' },
      { key: 'logo_tagline', label: 'Tagline logo' },
      { key: 'site_title', label: 'Judul tab browser' },
      { key: 'site_desc', label: 'Deskripsi situs (untuk mesin pencari)', area: true, rows: 3 },
    ],
  },
  {
    judul: 'Beranda: Jalan Pintas',
    deskripsi: 'Judul bagian "Cari cepat" di Beranda dan deskripsi tiap kartu jalan pintas.',
    fields: [
      { key: 'pintasan_eyebrow', label: 'Eyebrow' },
      { key: 'pintasan_title', label: 'Judul' },
      { key: 'pintasan_desc', label: 'Deskripsi', area: true, rows: 2 },
      { key: 'pintasan_anggota_desc', label: 'Deskripsi kartu Anggota' },
      { key: 'pintasan_jadwal_desc', label: 'Deskripsi kartu Jadwal' },
      { key: 'pintasan_piket_desc', label: 'Deskripsi kartu Piket' },
      { key: 'pintasan_kas_desc', label: 'Deskripsi kartu Kas' },
      { key: 'pintasan_galeri_desc', label: 'Deskripsi kartu Galeri' },
      { key: 'pintasan_materi_desc', label: 'Deskripsi kartu Materi' },
      { key: 'pintasan_tugas_desc', label: 'Deskripsi kartu Tugas' },
      { key: 'pintasan_struktur_desc', label: 'Deskripsi kartu Struktur' },
      { key: 'pintasan_tautan_desc', label: 'Deskripsi kartu Tautan' },
      { key: 'pintasan_aturan_desc', label: 'Deskripsi kartu Aturan' },
      { key: 'pintasan_polling_desc', label: 'Deskripsi kartu Polling' },
    ],
  },
  {
    judul: 'Seksi Hari Ini',
    deskripsi: 'Eyebrow, judul, dan deskripsi blok "Hari ini" di Beranda.',
    fields: [
      { key: 'hariini_eyebrow', label: 'Eyebrow' },
      { key: 'hariini_title', label: 'Judul' },
      { key: 'hariini_desc', label: 'Deskripsi', area: true, rows: 2 },
    ],
  },
  {
    judul: 'Seksi Pengumuman',
    deskripsi: 'Eyebrow, judul, dan deskripsi halaman Pengumuman.',
    fields: [
      { key: 'pengumuman_eyebrow', label: 'Eyebrow' },
      { key: 'pengumuman_title', label: 'Judul' },
      { key: 'pengumuman_desc', label: 'Deskripsi', area: true, rows: 2 },
    ],
  },
  {
    judul: 'Seksi Anggota',
    deskripsi: 'Eyebrow, judul, dan deskripsi halaman Anggota.',
    fields: [
      { key: 'anggota_eyebrow', label: 'Eyebrow' },
      { key: 'anggota_title', label: 'Judul' },
      {
        key: 'anggota_desc',
        label: 'Deskripsi',
        area: true,
        rows: 2,
        petunjuk: 'Tulis {jumlah} untuk jumlah siswa.',
      },
    ],
  },
  {
    judul: 'Seksi Jadwal',
    deskripsi: 'Eyebrow, judul, dan deskripsi halaman Jadwal.',
    fields: [
      { key: 'jadwal_eyebrow', label: 'Eyebrow' },
      { key: 'jadwal_title', label: 'Judul' },
      { key: 'jadwal_desc', label: 'Deskripsi', area: true, rows: 2 },
    ],
  },
  {
    judul: 'Seksi Piket',
    deskripsi: 'Eyebrow, judul, dan deskripsi halaman Piket.',
    fields: [
      { key: 'piket_eyebrow', label: 'Eyebrow' },
      { key: 'piket_title', label: 'Judul' },
      { key: 'piket_desc', label: 'Deskripsi', area: true, rows: 2 },
    ],
  },
  {
    judul: 'Seksi Kas',
    deskripsi: 'Eyebrow, judul, dan deskripsi halaman Kas.',
    fields: [
      { key: 'kas_eyebrow', label: 'Eyebrow' },
      { key: 'kas_title', label: 'Judul' },
      {
        key: 'kas_desc',
        label: 'Deskripsi',
        area: true,
        rows: 2,
        petunjuk: 'Tulis {bulan} untuk nama bulan berjalan.',
      },
      {
        key: 'kas_nominal_default',
        label: 'Nominal iuran bawaan (Rp)',
        petunjuk: 'Dipakai untuk anggota yang belum tercatat dan sebagai isian awal saat bendahara mencatat iuran baru. Tulis angka saja, contoh 10000.',
      },
    ],
  },
  {
    judul: 'Seksi Galeri',
    deskripsi: 'Eyebrow, judul, deskripsi, dan caption foto halaman Galeri.',
    fields: [
      { key: 'galeri_eyebrow', label: 'Eyebrow' },
      { key: 'galeri_title', label: 'Judul' },
      { key: 'galeri_desc', label: 'Deskripsi', area: true, rows: 2 },
      { key: 'galeri_caption_judul', label: 'Judul caption foto' },
      { key: 'galeri_caption_desc', label: 'Deskripsi caption foto', area: true, rows: 2 },
    ],
  },
  {
    judul: 'Seksi Materi',
    deskripsi: 'Eyebrow, judul, dan deskripsi halaman Materi.',
    fields: [
      { key: 'materi_eyebrow', label: 'Eyebrow' },
      { key: 'materi_title', label: 'Judul' },
      { key: 'materi_desc', label: 'Deskripsi', area: true, rows: 2 },
    ],
  },
  {
    judul: 'Seksi Tugas',
    deskripsi: 'Eyebrow, judul, dan deskripsi halaman Tugas.',
    fields: [
      { key: 'tugas_eyebrow', label: 'Eyebrow' },
      { key: 'tugas_title', label: 'Judul' },
      { key: 'tugas_desc', label: 'Deskripsi', area: true, rows: 2 },
    ],
  },
  {
    judul: 'Seksi Struktur',
    deskripsi: 'Eyebrow, judul, dan deskripsi halaman Struktur.',
    fields: [
      { key: 'struktur_eyebrow', label: 'Eyebrow' },
      { key: 'struktur_title', label: 'Judul' },
      { key: 'struktur_desc', label: 'Deskripsi', area: true, rows: 2 },
    ],
  },
  {
    judul: 'Halaman Tautan',
    deskripsi: 'Eyebrow, judul, dan deskripsi halaman Tautan Penting.',
    fields: [
      { key: 'tautan_eyebrow', label: 'Eyebrow' },
      { key: 'tautan_title', label: 'Judul' },
      { key: 'tautan_desc', label: 'Deskripsi', area: true, rows: 2 },
    ],
  },
  {
    judul: 'Halaman Aturan',
    deskripsi: 'Eyebrow, judul, dan deskripsi halaman Aturan Kelas.',
    fields: [
      { key: 'aturan_eyebrow', label: 'Eyebrow' },
      { key: 'aturan_title', label: 'Judul' },
      { key: 'aturan_desc', label: 'Deskripsi', area: true, rows: 2 },
    ],
  },
  {
    judul: 'Halaman Polling',
    deskripsi: 'Eyebrow, judul, dan deskripsi halaman Polling Kelas.',
    fields: [
      { key: 'polling_eyebrow', label: 'Eyebrow' },
      { key: 'polling_title', label: 'Judul' },
      { key: 'polling_desc', label: 'Deskripsi', area: true, rows: 2 },
    ],
  },
  {
    judul: 'Halaman Tentang',
    deskripsi: 'Eyebrow, judul, deskripsi, dan dua paragraf halaman Tentang.',
    fields: [
      { key: 'tentang_eyebrow', label: 'Eyebrow' },
      { key: 'tentang_title', label: 'Judul' },
      { key: 'tentang_desc', label: 'Deskripsi', area: true, rows: 2 },
      { key: 'tentang_paragraf_1', label: 'Paragraf pertama', area: true, rows: 4 },
      {
        key: 'tentang_paragraf_2',
        label: 'Paragraf kepala SKB',
        area: true,
        rows: 2,
        petunjuk: 'Tulis {nama} untuk nama Plt. Kepala SKB 25.',
      },
      { key: 'stat_siswa', label: 'Jumlah siswa' },
      { key: 'stat_siswa_a', label: 'Siswa Paket A' },
      { key: 'stat_siswa_b', label: 'Siswa Paket B' },
      { key: 'stat_siswa_c', label: 'Siswa Paket C' },
      { key: 'stat_pendidik', label: 'Jumlah pendidik' },
      { key: 'stat_tendik', label: 'Jumlah tendik' },
      { key: 'stat_kepala', label: 'Plt. Kepala' },
    ],
  },
  {
    judul: 'Seksi Wali Kelas',
    deskripsi: 'Eyebrow, judul, dan deskripsi bagian Wali Kelas di halaman Tentang.',
    fields: [
      { key: 'walikelas_eyebrow', label: 'Eyebrow' },
      { key: 'walikelas_title', label: 'Judul' },
      { key: 'walikelas_desc', label: 'Deskripsi', area: true, rows: 2 },
    ],
  },
  {
    judul: 'Footer',
    deskripsi: 'Dua baris teks di bagian bawah setiap halaman publik.',
    fields: [
      { key: 'footer_nama', label: 'Baris nama' },
      { key: 'footer_bantuan', label: 'Baris copyright (tahun otomatis)', area: true, rows: 2 },
    ],
  },
]

const SEMUA_FIELD: Field[] = KELOMPOK.flatMap((k) => k.fields)

export default function PengaturanPage() {
  const { roles, notConfigured } = useAuth()
  const [nilai, setNilai] = useState<Record<string, string>>({})
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading')
  // Muat pertama saja yang menampilkan spinner penuh. Muat ulang
  // (habis submit) tidak menyembunyikan daftar, supaya halaman
  // tidak melompat ke atas.
  const sudahMuat = useRef(false)
  useEffect(() => {
    if (status !== 'loading' && status !== 'error') sudahMuat.current = true
  }, [status])
  const [errorMsg, setErrorMsg] = useState('')
  const [formError, setFormError] = useState('')
  const [sukses, setSukses] = useState('')
  const [saving, setSaving] = useState(false)

  const isAdmin = can(roles, 'admin')

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current
    if (pertama) setStatus('loading')
    setErrorMsg('')
    const { data, error } = await supabase
      .from('site_settings')
      .select('key, value')
    if (error) {
      setStatus('error')
      setErrorMsg(error.message)
      return
    }
    const baru: Record<string, string> = {}
    for (const row of (data ?? []) as { key: string; value: string }[]) {
      baru[row.key] = row.value
    }
    // Key yang belum ada di database diisi nilai awal supaya form tidak kosong.
    for (const f of SEMUA_FIELD) {
      if (baru[f.key] === undefined) baru[f.key] = FALLBACKS[f.key] ?? ''
    }
    setNilai(baru)
    setStatus('ok')
  }, [])

  useEffect(() => {
    if (notConfigured || !isAdmin) return
    void muat()
  }, [notConfigured, isAdmin, muat])

  if (notConfigured) return <NotConfigured />

  if (!isAdmin) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-6 w-6" />}
        title="Tidak ada akses"
        description="Halaman ini hanya untuk admin kelas. Kalau kamu merasa ini keliru, hubungi admin kelas."
      />
    )
  }

  function ubah(key: string, value: string) {
    setNilai((sebelum) => ({ ...sebelum, [key]: value }))
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    const kosong = SEMUA_FIELD.find((f) => !(nilai[f.key] ?? '').trim())
    if (kosong) {
      setFormError(`Field "${kosong.label}" wajib diisi.`)
      setSukses('')
      return
    }
    // Nominal iuran harus angka bulat positif, kalau tidak semua hitungan
    // kas yang memakainya ikut rusak.
    const nominalKas = Number((nilai['kas_nominal_default'] ?? '').trim())
    if (
      !Number.isFinite(nominalKas) ||
      nominalKas <= 0 ||
      Math.round(nominalKas) !== nominalKas
    ) {
      setFormError(
        'Nominal iuran bawaan harus berupa angka bulat lebih dari 0 (contoh: 10000).',
      )
      setSukses('')
      return
    }
    setSaving(true)
    setFormError('')
    setSukses('')
    try {
      const baris = SEMUA_FIELD.map((f) => ({
        key: f.key,
        value: (nilai[f.key] ?? '').trim(),
        updated_at: new Date().toISOString(),
      }))
      const { error } = await supabase
        .from('site_settings')
        .upsert(baris, { onConflict: 'key' })
      if (error) throw new Error(error.message)
      // Baca ulang dari database supaya yang tampil benar-benar nilai tersimpan.
      await muat()
      setSukses('Tersimpan. Semua teks website sudah diperbarui.')
    } catch (err) {
      setFormError(
        err instanceof Error
          ? `Gagal menyimpan: ${err.message}`
          : 'Gagal menyimpan pengaturan.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
      <PageHeader
        title="Pengaturan"
        description="Ubah semua teks yang tampil di website kelas dan dashboard admin. Satu tombol Simpan untuk semuanya."
      />

      {status === 'loading' && <LoadingSpinner label="Memuat pengaturan..." />}
      {status === 'error' && (
        <EmptyState
          title="Gagal memuat pengaturan"
          description={errorMsg || 'Coba muat ulang halaman. Kalau masih gagal, periksa koneksi internet kamu.'}
          action={<Button onClick={() => void muat()}>Coba lagi</Button>}
        />
      )}
      {status === 'ok' && (
        <>
          <form onSubmit={(e) => void simpan(e)} className="space-y-5">
            {KELOMPOK.map((kel) => (
            <Card key={kel.judul}>
              <h2 className="mb-1 flex items-center gap-2 text-base font-bold">
                <Settings className="h-5 w-5 text-[var(--teal)]" />
                {kel.judul}
              </h2>
              <p className="mb-4 text-sm text-[var(--text-muted)]">{kel.deskripsi}</p>
              <div className="space-y-4">
                {kel.fields.map((f) => (
                  <div key={f.key}>
                    <label htmlFor={`pengaturan-${f.key}`} className={labelClass}>
                      {f.label}
                    </label>
                    {f.area ? (
                      <textarea
                        id={`pengaturan-${f.key}`}
                        value={nilai[f.key] ?? ''}
                        onChange={(e) => ubah(f.key, e.target.value)}
                        rows={f.rows ?? 3}
                        className={`${inputClass} min-h-24 resize-y`}
                      />
                    ) : (
                      <input
                        id={`pengaturan-${f.key}`}
                        type="text"
                        value={nilai[f.key] ?? ''}
                        onChange={(e) => ubah(f.key, e.target.value)}
                        className={inputClass}
                      />
                    )}
                    {f.petunjuk ? (
                      <p className="mt-1 text-sm text-[var(--text-muted)]">{f.petunjuk}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            </Card>
          ))}
          {formError && (
            <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
              {formError}
            </p>
          )}
          {sukses && (
            <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
              {sukses}
            </p>
          )}
          <Button type="submit" disabled={saving}>
            {saving ? 'Menyimpan...' : 'Simpan semua pengaturan'}
          </Button>
          </form>
          <div className="mt-5">
            <ReminderSettings />
          </div>
          <div className="mt-5">
            <UlanganReminderSettings />
          </div>
        </>
      )}
    </div>
  )
}
