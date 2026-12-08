import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import {
  Camera,
  Check,
  ChevronDown,
  FileQuestion,
  ListChecks,
  LogOut,
  Music2,
  Search,
  Trash2,
  Upload,
  UserRound,
  Wallet,
} from 'lucide-react'
import { InstagramIcon } from '../components/icons'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import {
  batalkanSelesai,
  muatSelesaiSaya,
  tandaiSelesai,
} from '../lib/tugasSelesai'
import {
  NOMINAL_IURAN_FALLBACK,
  LABEL_STATUS_IURAN,
  bulanSekarang,
  kurangIuran,
  labelBulan,
  namaBulanSaja,
  riwayatIuran,
  statusIuran,
  totalBayarIuran,
} from '../lib/kas'
import {
  cariLaguItunes,
  daftarLagu,
  daftarLaguMentah,
  parseLagu,
  pecahJudulLagu,
  serialLaguCustom,
  serialLaguItunes,
} from '../lib/lagu'
import type { HasilPencarianLagu, LaguTersimpan } from '../lib/lagu'
import { usePemutarLagu } from '../lib/usePemutarLagu'
import KartuLagu, { useMetaSpotify } from '../components/KartuLagu'
import { selisihHariWIB } from '../lib/waktu'
import { normalisasiInstagram } from '../lib/sosmed'
import { kecilkanGambar } from './Anggota'
import { kecilkanGambar as kecilkanGambarBesar } from '../lib/gambar'
import { buatIdUnik } from '../lib/gambar'
import BannerProfil from '../components/BannerProfil'
import SheetAturCover from '../components/SheetAturCover'
import type { PosisiCover } from '../components/SheetAturCover'
import type { KuisJawaban, Profile, Tugas } from '../lib/types'
import { Button, EmptyState, LoadingSpinner } from '../components/ui'
import SectionShell from './public/SectionShell'

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message
  return 'Terjadi kesalahan.'
}

function formatTanggal(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function formatJam(iso: string): string {
  return new Date(iso).toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
  })
}

type StatusTugas = 'terlewat' | 'hari-ini' | 'dekat' | 'lama'

/** Sama seperti di TugasSection: label deadline dari selisih WIB. */
function statusTugas(deadline: string): { status: StatusTugas; label: string } {
  if (new Date(deadline).getTime() < Date.now()) {
    return { status: 'terlewat', label: 'Terlewat' }
  }
  const hari = selisihHariWIB(deadline)
  if (hari <= 0) return { status: 'hari-ini', label: 'Hari ini' }
  if (hari === 1) return { status: 'dekat', label: 'Besok' }
  return { status: hari <= 3 ? 'dekat' : 'lama', label: `${hari} hari lagi` }
}

function formatBergabung(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    month: 'short',
    year: 'numeric',
  })
}

function rupiah(n: number): string {
  // Sama seperti halaman Kas: "Rp20.000", tanpa spasi.
  return `Rp${n.toLocaleString('id-ID')}`
}

/** Inisial dari nama, maks 2 huruf, untuk avatar tanpa foto. */
function inisial(nama: string): string {
  const kata = nama.trim().split(/\s+/).filter(Boolean)
  if (kata.length === 0) return '?'
  if (kata.length === 1) return kata[0].slice(0, 2).toUpperCase()
  return (kata[0][0] + kata[1][0]).toUpperCase()
}

/** Batas file cover MENTAH sebelum dikompres (v10.58): foto kamera HP
    bisa 5-15 MB; di atas 20 MB ditolak dengan pesan ramah. */
const UKURAN_COVER_MAKS = 20 * 1024 * 1024

/** Ambil path Storage dari URL publik foto-anggota (untuk hapus file). */
function jalurStorageDariUrl(url: string): string | null {
  const penanda = '/foto-anggota/'
  const i = url.indexOf(penanda)
  if (i < 0) return null
  return url.slice(i + penanda.length)
}

type FilterTugas = 'semua' | 'belum' | 'sudah'

/**
 * Halaman profil sendiri (v10.26, masukan Pak Fariz #3) — mengikuti UI
 * prototipe yang disetujui Iksan: hero cover + avatar, Lagu Favorit,
 * Kas Saya, Tugas Saya, dan form Atur Profil. Bedanya dengan prototipe:
 * tidak ada dropdown "Pratinjau sebagai" — halaman selalu menampilkan
 * profil anggota yang sedang login, dengan DATA ASLI dari database.
 * Centang tugas per anak (DB, v10.35): tercatat atas nama di akun —
 * label jujurnya tampil di seksi Tugas Saya.
 */
export default function ProfilPage() {
  const { user, loading, roles, memberLogin, memberLoginChecked, signOut } =
    useAuth()
  const navigate = useNavigate()

  const [profil, setProfil] = useState<Profile | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [gagal, setGagal] = useState<string | null>(null)

  const [iuranRows, setIuranRows] = useState<
    { id: string; anggota_id: string; bulan: string; jumlah: number; status: string }[]
  >([])
  const [transaksi, setTransaksi] = useState<
    {
      id: string
      jenis: string
      jumlah: number
      tanggal: string
      keterangan: string | null
      anggota_id: string | null
      bulan: string | null
    }[]
  >([])
  const [tugasRows, setTugasRows] = useState<Tugas[]>([])
  const [selesaiSet, setSelesaiSet] = useState<Set<string>>(new Set())
  const [filter, setFilter] = useState<FilterTugas>('semua')
  const [pesanCentang, setPesanCentang] = useState<string | null>(null)
  /** Riwayat kuis saya (v10.37): percobaan milik sendiri + judul kuis. */
  const [kuisRows, setKuisRows] = useState<
    (KuisJawaban & { judul: string; mapel: string })[]
  >([])

  // Form Atur Profil (nilai awal diisi dari profil saat dimuat).
  const [panggilan, setPanggilan] = useState('')
  const [bio, setBio] = useState('')
  const [laguTulis, setLaguTulis] = useState('')
  const [status, setStatus] = useState('')
  const [menyimpan, setMenyimpan] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  // Perubahan foto yang dipentaskan (staged) sampai "Simpan Perubahan":
  // foto: undefined = belum diubah, null/'' = hapus, string = nilai baru.
  // Daftar lagu (v10.59): auto-simpan — staged hanya sesaat selama RPC
  // tambah/hapus berjalan; undefined = sudah tersimpan.
  const [fotoStaged, setFotoStaged] = useState<string | null | undefined>(
    undefined,
  )
  const [daftarLaguStaged, setDaftarLaguStaged] = useState<
    string[] | undefined
  >(undefined)
  // v10.59: lagu auto-simpan — true selama RPC tambah/hapus lagu berjalan,
  // supaya tidak ada dua simpan lagu yang tabrakan.
  const [laguMenyimpan, setLaguMenyimpan] = useState(false)
  const [panelFotoBuka, setPanelFotoBuka] = useState(false)
  const [mengunggahFoto, setMengunggahFoto] = useState(false)
  const [fotoError, setFotoError] = useState<string | null>(null)
  const inputFileFotoRef = useRef<HTMLInputElement | null>(null)

  // Cover profil (v10.58): gambar + posisi dipentaskan di sheet
  // pratinjau; blob baru disimpan di memori sampai "Simpan cover"
  // (upload → update DB → hapus file lama, semua di sheet).
  const [panelCoverBuka, setPanelCoverBuka] = useState(false)
  const [coverSheetBuka, setCoverSheetBuka] = useState(false)
  const [coverStagedBlob, setCoverStagedBlob] = useState<Blob | null>(null)
  const [coverStagedUrl, setCoverStagedUrl] = useState<string | null>(null)
  const [coverPosStaged, setCoverPosStaged] = useState<PosisiCover>({
    x: 50,
    y: 50,
  })
  const [coverMenyiapkan, setCoverMenyiapkan] = useState(false)
  const [coverMenyimpan, setCoverMenyimpan] = useState(false)
  const [coverError, setCoverError] = useState<string | null>(null)
  const [coverHapusKonfirmasi, setCoverHapusKonfirmasi] = useState(false)
  const inputFileCoverRef = useRef<HTMLInputElement | null>(null)

  // Pemilih lagu iTunes (logika sama dengan admin Anggota).
  const [pemilihLaguBuka, setPemilihLaguBuka] = useState(false)
  const [laguCari, setLaguCari] = useState('')
  const [hasilCariLagu, setHasilCariLagu] = useState<HasilPencarianLagu[]>([])
  const [mencariLagu, setMencariLagu] = useState(false)
  const [cariLaguError, setCariLaguError] = useState<'gagal' | null>(null)
  const urutanCariLagu = useRef(0)

  // Tempel link Spotify.
  const [tautanLagu, setTautanLagu] = useState('')
  const [tautanLaguError, setTautanLaguError] = useState<string | null>(null)

  // Pemutar pratinjau lagu (satu <audio> untuk semua lagu favorit).
  const pemutar = usePemutarLagu()

  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<number | null>(null)
  const tampilkanToast = useCallback((pesan: string) => {
    setToast(pesan)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2600)
  }, [])
  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current)
    },
    [],
  )

  const memberId = memberLogin?.member_id ?? null

  const muatProfil = useCallback(async () => {
    if (!memberId) return
    const { data, error } = await supabase
      .from('profiles')
      .select(
        'id, nama, jabatan, foto_url, no_hp, bio, instagram, tiktok, spotify_track, spotify_tracks, status, cover_path, cover_pos_x, cover_pos_y, role, nama_panggilan, created_at',
      )
      .eq('id', memberId)
      .maybeSingle()
    if (error || !data) {
      setGagal(`Profil belum bisa dimuat: ${pesanError(error)}`)
      setProfil(null)
      return
    }
    const row = data as Profile
    setProfil(row)
    setPanggilan(row.nama_panggilan ?? '')
    setBio(row.bio ?? '')
    setStatus(row.status ?? '')
    setFotoStaged(undefined)
    setDaftarLaguStaged(undefined)
  }, [memberId])

  const muat = useCallback(async () => {
    if (!memberId) return
    setMemuat(true)
    setGagal(null)
    const [profilRes, tugasRes, selesaiRes, iuranRes, trxRes, kuisJawabanRes, kuisRes] =
      await Promise.all([
        supabase
          .from('profiles')
          .select(
            'id, nama, jabatan, foto_url, no_hp, bio, instagram, tiktok, spotify_track, spotify_tracks, status, cover_path, cover_pos_x, cover_pos_y, role, nama_panggilan, created_at',
          )
          .eq('id', memberId)
          .maybeSingle(),
        supabase
          .from('tugas')
          .select('id, judul, mapel, deskripsi, deadline, created_at, created_by')
          .eq('diarsipkan', false)
          .order('deadline', { ascending: true }),
        // v10.35: status selesai dari DB (akun ini) — bukan per perangkat.
        muatSelesaiSaya(),
        supabase
          .from('kas_iuran')
          .select('id, anggota_id, bulan, jumlah, status')
          .eq('anggota_id', memberId),
        supabase
          .from('kas_transaksi')
          .select('id, jenis, jumlah, tanggal, keterangan, anggota_id, bulan')
          .eq('anggota_id', memberId)
          .eq('jenis', 'masuk')
          .order('tanggal', { ascending: false }),
        // v10.37: riwayat kuis saya — RLS hanya mengembalikan baris sendiri.
        supabase
          .from('kuis_jawaban')
          .select('id, kuis_id, user_id, member_id, skor, total_soal, total_poin, selesai_at')
          .order('selesai_at', { ascending: false }),
        supabase.from('kuis').select('id, judul, mapel'),
      ])
    if (profilRes.error || !profilRes.data) {
      setGagal(`Profil belum bisa dimuat: ${pesanError(profilRes.error)}`)
      setProfil(null)
    } else {
      const row = profilRes.data as Profile
      setProfil(row)
      setPanggilan(row.nama_panggilan ?? '')
      setBio(row.bio ?? '')
      setStatus(row.status ?? '')
    }
    if (!tugasRes.error && tugasRes.data) {
      setTugasRows(tugasRes.data as Tugas[])
    }
    setSelesaiSet(selesaiRes)
    if (!iuranRes.error && iuranRes.data) {
      setIuranRows(
        iuranRes.data as {
          id: string
          anggota_id: string
          bulan: string
          jumlah: number
          status: string
        }[],
      )
    }
    if (!trxRes.error && trxRes.data) {
      setTransaksi(
        trxRes.data as {
          id: string
          jenis: string
          jumlah: number
          tanggal: string
          keterangan: string | null
          anggota_id: string | null
          bulan: string | null
        }[],
      )
    }
    // v10.37: riwayat kuis — gabung judul/mapel dari tabel kuis.
    if (!kuisJawabanRes.error && kuisJawabanRes.data) {
      const petaKuis = new Map(
        ((kuisRes.data ?? []) as { id: string; judul: string; mapel: string }[]).map(
          (k) => [k.id, k],
        ),
      )
      setKuisRows(
        (kuisJawabanRes.data as KuisJawaban[]).map((j) => ({
          ...j,
          judul: petaKuis.get(j.kuis_id)?.judul ?? 'Kuis',
          mapel: petaKuis.get(j.kuis_id)?.mapel ?? '',
        })),
      )
    }
    setMemuat(false)
  }, [memberId])

  useEffect(() => {
    if (!memberLoginChecked || !memberId) return
    void muat()
  }, [memberLoginChecked, memberId, muat])

  // Pencarian lagu iTunes (debounce 400ms, seperti admin Anggota).
  useEffect(() => {
    if (!pemilihLaguBuka) return
    const kata = laguCari.trim()
    if (kata.length < 2) {
      setHasilCariLagu([])
      setCariLaguError(null)
      setMencariLagu(false)
      return
    }
    setMencariLagu(true)
    setCariLaguError(null)
    const timer = window.setTimeout(() => {
      const urutan = ++urutanCariLagu.current
      void cariLaguItunes(kata).then((hasil) => {
        if (urutan !== urutanCariLagu.current) return
        setMencariLagu(false)
        if (hasil.status === 'gagal') {
          setCariLaguError('gagal')
          setHasilCariLagu([])
        } else {
          setCariLaguError(null)
          setHasilCariLagu(hasil.hasil)
        }
      })
    }, 400)
    return () => window.clearTimeout(timer)
  }, [laguCari, pemilihLaguBuka])

  // Daftar lagu yang tampil (v10.57): yang dipentaskan (staged) kalau
  // ada, kalau tidak yang tersimpan di profil. spotify_tracks dipakai
  // kalau terisi, kalau tidak jatuh ke spotify_track lama (satu lagu).
  const daftarLaguAktif: LaguTersimpan[] = useMemo(() => {
    if (daftarLaguStaged !== undefined) {
      return daftarLagu({
        spotify_track: null,
        spotify_tracks: daftarLaguStaged,
      })
    }
    return profil ? daftarLagu(profil) : []
  }, [daftarLaguStaged, profil])
  const daftarMentahAktif = useMemo(
    () =>
      daftarLaguStaged !== undefined
        ? daftarLaguStaged
        : profil
          ? daftarLaguMentah(profil)
          : [],
    [daftarLaguStaged, profil],
  )
  const metaSpotify = useMetaSpotify(daftarLaguAktif)
  // Pratinjau yang sedang diputar (kalau ada): URL preview iTunes-nya.
  const laguDiputar = pemutar.putarIndex === null ? null : daftarLaguAktif[pemutar.putarIndex]
  const previewUrlDiputar =
    laguDiputar?.kind === 'itunes' ? laguDiputar.lagu.previewUrl : null

  // Hentikan audio saat daftar lagu berganti (misal lagu yang sedang
  // diputar dihapus).
  useEffect(() => {
    if (pemutar.putarIndex === null) return
    if (pemutar.putarIndex >= daftarLaguAktif.length) pemutar.hentikan()
  }, [daftarLaguAktif, pemutar])

  if (loading || !memberLoginChecked) {
    return (
      <SectionShell>
        <LoadingSpinner label="Memuat profil..." />
      </SectionShell>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  if (roles.includes('admin')) {
    return <Navigate to="/dashboard/anggota" replace />
  }
  // v10.40: Guru (via user_roles, bukan profiles) tidak punya profil
  // siswa — tampilkan kartu minimal, bukan /pilih-nama.
  if (roles.includes('guru')) {
    return (
      <SectionShell>
        <div className="py-6 md:py-8">
          <div className="rounded-3xl border border-white/60 bg-white/50 p-6 shadow-sm backdrop-blur">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-teal-500 to-sky-500 text-2xl font-bold text-white">
                G
              </div>
              <div>
                <h1 className="font-display text-2xl font-bold text-[var(--text)]">Guru</h1>
                <p className="text-sm text-[var(--text-muted)]">{user.email ?? ''}</p>
                <span className="mt-1 inline-block rounded-full bg-teal-100 px-2.5 py-1 text-xs font-semibold text-teal-800">
                  Akun Guru
                </span>
              </div>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-[var(--text)]">
              Akun ini untuk wali kelas. Guru bisa membantu membuat materi, kuis, acara, dan ulangan lewat
              Dashboard. Akun Guru bukan admin penuh: tidak mengelola kas, anggota,
              atau pengaturan situs.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link
                to="/dashboard"
                className="inline-flex min-h-11 items-center rounded-full border border-teal-200 bg-white/80 px-4 py-2 text-sm font-semibold text-teal-800"
              >
                Buka Dashboard
              </Link>
              <Button type="button" variant="ghost" onClick={() => void signOut()}>
                Keluar
              </Button>
            </div>
          </div>
        </div>
      </SectionShell>
    )
  }
  if (!memberLogin) return <Navigate to="/" replace />

  // ---- Kas saya (status turunan dari pembayaran, seperti halaman Kas) ----
  const bulanIni = bulanSekarang()
  const iuranBulanIni = iuranRows.find((r) => r.bulan === bulanIni)
  const nominal = iuranBulanIni?.jumlah ?? NOMINAL_IURAN_FALLBACK
  const totalBayar = memberId
    ? totalBayarIuran(memberId, bulanIni, transaksi)
    : 0
  const statusKas = statusIuran(totalBayar, nominal)
  const sisaBayar = kurangIuran(totalBayar, nominal)
  const persenBayar =
    nominal > 0 ? Math.min(100, Math.round((totalBayar / nominal) * 100)) : 0
  const nominalPerBulan = new Map(iuranRows.map((r) => [r.bulan, r.jumlah]))
  const riwayat = memberId
    ? riwayatIuran(memberId, transaksi, nominalPerBulan, NOMINAL_IURAN_FALLBACK)
    : []

  // ---- Tugas saya ----
  const tugasSelesai = tugasRows.filter((t) => selesaiSet.has(t.id)).length
  const tugasTampil = tugasRows.filter((t) => {
    if (filter === 'belum') return !selesaiSet.has(t.id)
    if (filter === 'sudah') return selesaiSet.has(t.id)
    return true
  })

  const fotoTampil =
    fotoStaged !== undefined ? (fotoStaged ?? null) : (profil?.foto_url ?? null)
  // Cover yang tampil (v10.58): path + posisi dari DB; kosong = banner
  // gradasi seperti sekarang.
  const coverTampil = profil?.cover_path ?? null
  const coverPosXTampil = profil?.cover_pos_x ?? 50
  const coverPosYTampil = profil?.cover_pos_y ?? 50
  const namaLengkap = profil?.nama ?? ''
  const namaDepan = namaLengkap.trim().split(/\s+/)[0] ?? ''
  const panggilanTampil = panggilan.trim() || namaDepan
  const jabatanTampil = profil?.jabatan
    ? profil.jabatan.charAt(0).toUpperCase() + profil.jabatan.slice(1)
    : 'Anggota'

  async function toggleSelesai(tugas: Tugas) {
    const sudah = selesaiSet.has(tugas.id)
    setPesanCentang(null)
    // v10.35: centang tercatat atas nama di DB (RPC) — bukan per perangkat.
    const { error } = sudah
      ? await batalkanSelesai(tugas.id)
      : await tandaiSelesai(tugas.id)
    if (error) {
      setPesanCentang(
        sudah
          ? `Gagal membatalkan: ${pesanError(error)}`
          : `Gagal menyimpan: ${pesanError(error)}`,
      )
      return
    }
    if (sudah) {
      setSelesaiSet((lama) => {
        const baru = new Set(lama)
        baru.delete(tugas.id)
        return baru
      })
      tampilkanToast('Centang tugas dibatalkan')
    } else {
      setSelesaiSet((lama) => new Set(lama).add(tugas.id))
      tampilkanToast(`Tugas ditandai selesai atas nama ${panggilanTampil}`)
    }
  }

  // Foto dipilih dari galeri HP: dikecilkan lalu diunggah ke bucket
  // foto-anggota saat dipilih (alur yang sama dengan admin Anggota);
  // URL-nya baru tersimpan ke profil saat "Simpan Perubahan" ditekan.
  // v10.29 (T11): file disimpan di folder anggota sendiri
  // (<member_id>/<uuid>.jpg) supaya RPC update_profil_sendiri bisa
  // membuktikan foto itu hasil upload sendiri, bukan foto anggota lain.
  async function pilihFotoDariHp(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setFotoError('Pilih file gambar (JPG/PNG).')
      return
    }
    if (!memberId) {
      setFotoError('Akun belum terikat ke anggota.')
      return
    }
    setFotoError(null)
    setMengunggahFoto(true)
    try {
      const blob = await kecilkanGambar(file)
      const namaFile = `${memberId}/${buatIdUnik()}.jpg`
      const { error: upErr } = await supabase.storage
        .from('foto-anggota')
        .upload(namaFile, blob, { contentType: 'image/jpeg', upsert: false })
      if (upErr) throw upErr
      const { data: pub } = supabase.storage
        .from('foto-anggota')
        .getPublicUrl(namaFile)
      setFotoStaged(pub.publicUrl)
      tampilkanToast('Foto profil diganti')
    } catch (err) {
      setFotoError(`Gagal mengunggah foto: ${pesanError(err)}`)
    } finally {
      setMengunggahFoto(false)
    }
  }

  /** Hapus file cover lama dari Storage (v10.58). Kegagalan di sini
      tidak fatal — file yatim tidak merusak tampilan. */
  async function hapusFileCoverLama(url: string) {
    const jalur = jalurStorageDariUrl(url)
    if (!jalur) return
    const { error } = await supabase.storage
      .from('foto-anggota')
      .remove([jalur])
    if (error) console.warn('Gagal menghapus cover lama:', error.message)
  }

  /** Pilih gambar cover: kompres di HP, lalu buka sheet pratinjau
      posisi. Validasi sebenarnya = decode (file.type saja tidak bisa
      dipercaya — iOS kadang kosong/salah — dan HEIC di-decode ulang
      jadi JPEG oleh kecilkanGambar via canvas). */
  async function pilihCoverDariHp(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!memberId) {
      setCoverError('Akun belum terikat ke anggota.')
      return
    }
    if (file.size > UKURAN_COVER_MAKS) {
      setCoverError('Ukuran gambar maksimal 20 MB.')
      return
    }
    setCoverError(null)
    setPanelCoverBuka(false)
    setCoverHapusKonfirmasi(false)
    setCoverMenyiapkan(true)
    try {
      const blob = await kecilkanGambarBesar(file, 1600, 0.8)
      if (coverStagedUrl) URL.revokeObjectURL(coverStagedUrl)
      const url = URL.createObjectURL(blob)
      setCoverStagedBlob(blob)
      setCoverStagedUrl(url)
      setCoverPosStaged({ x: 50, y: 50 })
      setCoverSheetBuka(true)
    } catch {
      setCoverError('Gambar tidak bisa dibaca — coba screenshot fotonya.')
    } finally {
      setCoverMenyiapkan(false)
    }
  }

  /** Tutup sheet pratinjau (Batal): gambar baru yang belum disimpan
      dibuang (object URL di-revoke). */
  function tutupSheetCover() {
    if (coverMenyimpan) return
    if (coverStagedUrl) URL.revokeObjectURL(coverStagedUrl)
    setCoverStagedBlob(null)
    setCoverStagedUrl(null)
    setCoverSheetBuka(false)
  }

  /** Buka sheet untuk atur posisi cover yang sudah ada (v10.58):
      tanpa upload ulang, hanya posisi yang diubah. */
  function bukaAturPosisiCover() {
    if (!coverTampil) return
    if (coverStagedUrl) URL.revokeObjectURL(coverStagedUrl)
    setCoverStagedBlob(null)
    setCoverStagedUrl(null)
    setCoverPosStaged({ x: coverPosXTampil, y: coverPosYTampil })
    setPanelCoverBuka(false)
    setCoverHapusKonfirmasi(false)
    setCoverSheetBuka(true)
  }

  /** Simpan dari sheet pratinjau: upload (kalau gambar baru) → update
      DB → hapus file lama. Tanpa gambar baru = atur posisi saja.
      Nilai lain (foto/bio/lagu/status) dikirim apa adanya dari yang
      tersimpan, supaya simpan cover tidak ikut menyimpan edit form
      yang belum ditekan "Simpan Perubahan". */
  async function simpanCover(pos: PosisiCover) {
    if (!profil || coverMenyimpan) return
    setCoverError(null)
    setCoverMenyimpan(true)
    try {
      let urlBaru = coverTampil
      if (coverStagedBlob) {
        if (!memberId) throw new Error('Akun belum terikat ke anggota.')
        const namaFile = `${memberId}/cover-${buatIdUnik()}.jpg`
        const { error: upErr } = await supabase.storage
          .from('foto-anggota')
          .upload(namaFile, coverStagedBlob, {
            contentType: 'image/jpeg',
            upsert: false,
          })
        if (upErr) throw upErr
        const { data: pub } = supabase.storage
          .from('foto-anggota')
          .getPublicUrl(namaFile)
        urlBaru = pub.publicUrl
      }
      if (!urlBaru) throw new Error('Tidak ada gambar cover.')
      const { data, error } = await simpanProfilKeDb(
        daftarLaguMentah(profil),
        { path: urlBaru, x: pos.x, y: pos.y },
        false,
      )
      if (error) throw error
      if (coverStagedBlob && coverTampil && coverTampil !== urlBaru) {
        await hapusFileCoverLama(coverTampil)
      }
      if (coverStagedUrl) URL.revokeObjectURL(coverStagedUrl)
      setCoverStagedBlob(null)
      setCoverStagedUrl(null)
      setCoverSheetBuka(false)
      if (data) setProfil(data)
      else await muatProfil()
      tampilkanToast('Cover tersimpan')
    } catch (err) {
      setCoverError(`Gagal menyimpan cover: ${pesanError(err)}`)
    } finally {
      setCoverMenyimpan(false)
    }
  }

  /** Hapus cover (pemilik): RPC kosongkan path + hapus file Storage. */
  async function hapusCover() {
    if (!profil || coverMenyimpan) return
    setCoverError(null)
    setCoverMenyimpan(true)
    try {
      const { data, error } = await simpanProfilKeDb(
        daftarLaguMentah(profil),
        { path: '', x: 50, y: 50 },
        false,
      )
      if (error) throw error
      if (coverTampil) await hapusFileCoverLama(coverTampil)
      setPanelCoverBuka(false)
      setCoverHapusKonfirmasi(false)
      if (data) setProfil(data)
      else await muatProfil()
      tampilkanToast('Cover dihapus')
    } catch (err) {
      setCoverError(`Gagal menghapus cover: ${pesanError(err)}`)
    } finally {
      setCoverMenyimpan(false)
    }
  }

  /** Tambah satu lagu (v10.59: langsung auto-simpan — tidak lagi
      dipentaskan sampai "Simpan Perubahan"). Nilai form lain (foto/bio/
      status/panggilan) TIDAK ikut terkirim: pakaiStaged=false mengirim
      nilai TERSIMPAN untuk semuanya kecuali daftar lagu. */
  async function tambahLagu(mentah: string) {
    const nilai = mentah.trim()
    if (!nilai || !profil) return
    if (laguMenyimpan) {
      tampilkanToast('Lagu sebelumnya masih disimpan — tunggu sebentar')
      return
    }
    const daftar = daftarMentahAktif
    if (daftar.length >= 4) {
      tampilkanToast(
        'Lagu favorit sudah 4 — hapus satu dulu kalau mau tambah yang baru',
      )
      return
    }
    if (daftar.includes(nilai)) {
      tampilkanToast('Lagu itu sudah ada di daftar favoritmu')
      return
    }
    const daftarBaru = [...daftar, nilai]
    const stagedSebelumnya = daftarLaguStaged
    setDaftarLaguStaged(daftarBaru)
    setLaguMenyimpan(true)
    const { data, error } = await simpanProfilKeDb(
      daftarBaru,
      undefined,
      false,
    )
    setLaguMenyimpan(false)
    if (error) {
      setDaftarLaguStaged(stagedSebelumnya)
      tampilkanToast('Gagal menyimpan lagu, coba lagi.')
      return
    }
    setDaftarLaguStaged(undefined)
    if (data) setProfil(data)
    else await muatProfil()
    tampilkanToast('Lagu tersimpan')
  }

  /** Hapus satu lagu (v10.59: langsung auto-simpan juga). */
  async function hapusLagu(index: number) {
    const daftar = daftarMentahAktif
    if (index < 0 || index >= daftar.length || !profil) return
    if (laguMenyimpan) {
      tampilkanToast('Lagu sebelumnya masih disimpan — tunggu sebentar')
      return
    }
    if (pemutar.putarIndex === index) pemutar.hentikan()
    const daftarBaru = daftar.filter((_, i) => i !== index)
    const stagedSebelumnya = daftarLaguStaged
    setDaftarLaguStaged(daftarBaru)
    setLaguMenyimpan(true)
    const { data, error } = await simpanProfilKeDb(
      daftarBaru,
      undefined,
      false,
    )
    setLaguMenyimpan(false)
    if (error) {
      setDaftarLaguStaged(stagedSebelumnya)
      tampilkanToast('Gagal menyimpan lagu, coba lagi.')
      return
    }
    setDaftarLaguStaged(undefined)
    if (data) setProfil(data)
    else await muatProfil()
    tampilkanToast('Lagu tersimpan')
  }

  function pilihLaguHasil(hasil: HasilPencarianLagu) {
    tambahLagu(serialLaguItunes(hasil))
    setLaguTulis('')
    setPemilihLaguBuka(false)
  }

  function pakaiTautanLagu() {
    const nilai = tautanLagu.trim()
    setTautanLaguError(null)
    if (!nilai) {
      setTautanLaguError('Tempel dulu link lagunya.')
      return
    }
    const parsed = parseLagu(nilai)
    if (!parsed || parsed.kind !== 'spotify') {
      setTautanLaguError(
        'Link belum didukung — tempel link track Spotify, atau cari lagunya lewat iTunes di atas.',
      )
      return
    }
    tambahLagu(nilai)
    setLaguTulis('')
    setTautanLagu('')
  }

  /**
   * Panggil RPC simpan profil (v10.58). Dipakai "Simpan Perubahan"
   * dan sheet cover — satu tempat supaya tidak ada field yang
   * tertinggal. `pakaiStaged` = true (form utama) memakai nilai
   * form/foto/lagu yang sedang dipentaskan; false (aliran cover)
   * memakai nilai TERSIMPAN, supaya simpan/hapus cover tidak ikut
   * menyimpan edit lain yang belum ditekan "Simpan Perubahan".
   * Cover hanya dikirim kalau argumen cover diisi, kalau tidak RPC
   * membiarkannya seperti semula. Mengembalikan baris profil hasil
   * update (dipakai sheet cover untuk memperbarui tampilan tanpa
   * muatProfil, supaya foto/lagu yang sedang dipentaskan tidak
   * ikut ter-reset).
   */
  async function simpanProfilKeDb(
    daftarFinal: string[],
    cover?: { path: string; x: number; y: number } | null,
    pakaiStaged = true,
  ) {
    if (!profil)
      return { data: null, error: new Error('Profil belum dimuat.') }
    const fotoFinal = pakaiStaged
      ? (fotoStaged !== undefined
          ? (fotoStaged ?? '')
          : (profil.foto_url ?? ''))
      : (profil.foto_url ?? '')
    const { data, error } = await supabase.rpc('update_profil_sendiri', {
      p_foto_url: fotoFinal,
      p_spotify_track: daftarFinal[0] ?? '',
      p_spotify_tracks: daftarFinal,
      p_bio: pakaiStaged ? bio.trim() : (profil.bio ?? ''),
      p_nama_panggilan: pakaiStaged
        ? panggilan.trim()
        : (profil.nama_panggilan ?? ''),
      p_status: pakaiStaged ? status.trim() : (profil.status ?? ''),
      ...(cover
        ? {
            p_cover_path: cover.path,
            p_cover_pos_x: cover.x,
            p_cover_pos_y: cover.y,
          }
        : {}),
    })
    return { data: data as Profile | null, error }
  }

  async function simpanProfil(e: FormEvent) {
    e.preventDefault()
    if (!profil || menyimpan) return
    setFormError(null)
    // Daftar lagu final (v10.57): yang dipentaskan, kalau belum diubah
    // yang tersimpan. Teks lagu tulis-sendiri yang belum ditambahkan
    // ikut ditambah di sini (selama masih muat).
    let daftarFinal = daftarMentahAktif
    if (laguTulis.trim()) {
      const [judul, artis] = pecahJudulLagu(laguTulis)
      if (!judul) {
        setFormError('Tulis judul lagunya dulu.')
        return
      }
      if (daftarFinal.length >= 4) {
        setFormError(
          'Lagu favorit sudah 4 — hapus satu lagu dulu kalau mau tambah yang baru.',
        )
        return
      }
      const mentahBaru = serialLaguCustom(judul, artis)
      if (!daftarFinal.includes(mentahBaru))
        daftarFinal = [...daftarFinal, mentahBaru]
    }
    setMenyimpan(true)
    const { error } = await simpanProfilKeDb(daftarFinal)
    setMenyimpan(false)
    if (error) {
      setFormError(`Gagal menyimpan: ${error.message || 'coba lagi.'}`)
      return
    }
    setLaguTulis('')
    setDaftarLaguStaged(undefined)
    setFotoStaged(undefined)
    await muatProfil()
    tampilkanToast('Profil diperbarui')
  }

  return (
    <SectionShell>
      <div className="mx-auto w-full max-w-[1060px] px-1 py-6 sm:py-8">
        {/* Topbar ala prototipe (tanpa chip PROTOTIPE — ini halaman asli). */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-[var(--text)]">
              Profil Saya
            </h1>
            <p className="mt-0.5 text-sm text-[var(--text-muted)]">
              SKB 25 • SKB • skb25.my.id
            </p>
          </div>
        </div>

        {memuat ? (
          <div className="mt-6">
            <LoadingSpinner label="Memuat profil..." />
          </div>
        ) : gagal ? (
          <div className="mt-6">
            <EmptyState
              icon={<UserRound className="h-8 w-8 text-red-500" aria-hidden />}
              title="Profil gagal dimuat"
              description={gagal}
              action={
                <button
                  type="button"
                  onClick={() => void muat()}
                  className="inline-flex min-h-11 items-center rounded-xl border border-white/70 bg-white/70 px-4 py-2 text-sm font-semibold text-[var(--text)] shadow-sm transition hover:bg-white/85"
                >
                  Coba lagi
                </button>
              }
            />
          </div>
        ) : (
          <>
            {/* ===== Kartu profil (hero) ===== */}
            <section
              aria-label="Kartu profil"
              className="glass mt-5 overflow-hidden !rounded-[20px] p-0"
            >
              <BannerProfil
                coverUrl={coverTampil}
                posX={coverPosXTampil}
                posY={coverPosYTampil}
              >
                <button
                  type="button"
                  onClick={() => {
                    setPanelCoverBuka((b) => !b)
                    setCoverHapusKonfirmasi(false)
                  }}
                  aria-expanded={panelCoverBuka}
                  aria-label="Atur cover profil"
                  disabled={coverMenyiapkan}
                  className="absolute bottom-3 right-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white shadow-md transition hover:bg-black/75 disabled:opacity-50"
                >
                  <Camera className="h-5 w-5" aria-hidden />
                </button>
              </BannerProfil>
              <div className="px-5 pb-5 sm:px-6">
                <div className="relative z-10 flex items-end gap-3 -mt-12">
                  {fotoTampil ? (
                    <img
                      src={fotoTampil}
                      alt={`Foto ${namaLengkap}`}
                      className="h-24 w-24 shrink-0 rounded-full border-4 border-white object-cover shadow-md"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full border-4 border-white bg-[var(--teal-solid)] text-3xl font-extrabold text-white shadow-md"
                    >
                      {inisial(namaLengkap)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setPanelFotoBuka((b) => !b)}
                    aria-expanded={panelFotoBuka}
                    aria-label="Ganti foto profil"
                    className="mb-1 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#10262b] px-4 py-2 text-sm font-bold text-white shadow-md transition hover:bg-black"
                  >
                    <Camera className="h-4 w-4" aria-hidden />
                    Ganti Foto
                  </button>
                </div>

                {panelFotoBuka && (
                  <div className="mt-4 rounded-2xl border border-white/70 bg-white/60 p-4 shadow-sm">
                    <p className="text-sm font-bold text-[var(--text)]">
                      Pilih foto profil
                    </p>
                    <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                      Upload foto sendiri dari HP. Foto langsung kepasang di
                      pratinjau dan tersimpan setelah kamu tekan Simpan
                      Perubahan di bawah.
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <label
                        htmlFor="profil-foto-hp"
                        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 border-dashed border-[var(--teal)] px-4 py-2 text-sm font-bold text-[var(--teal)]"
                      >
                        <Upload className="h-4 w-4" aria-hidden />
                        {mengunggahFoto
                          ? 'Mengunggah...'
                          : 'Upload foto dari HP…'}
                      </label>
                      <input
                        ref={inputFileFotoRef}
                        id="profil-foto-hp"
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => void pilihFotoDariHp(e)}
                      />
                      {fotoTampil && (
                        <button
                          type="button"
                          onClick={() => {
                            setFotoStaged(null)
                            tampilkanToast(
                              'Foto akan dihapus saat Simpan Perubahan ditekan',
                            )
                          }}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/70 px-4 py-2 text-sm font-bold text-red-600 shadow-sm"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                          Hapus foto
                        </button>
                      )}
                    </div>
                    {fotoError && (
                      <p role="alert" className="mt-2 text-sm text-red-600">
                        {fotoError}
                      </p>
                    )}
                  </div>
                )}

                {panelCoverBuka && (
                  <div className="mt-4 rounded-2xl border border-white/70 bg-white/60 p-4 shadow-sm">
                    <p className="text-sm font-bold text-[var(--text)]">
                      Cover profil
                    </p>
                    <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                      Gambar di banner atas kartu profilmu. Atur posisinya
                      dulu di pratinjau sebelum disimpan — gambar tidak
                      di-crop, hanya posisinya yang diatur.
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <label
                        htmlFor="profil-cover-hp"
                        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 border-dashed border-[var(--teal)] px-4 py-2 text-sm font-bold text-[var(--teal)]"
                      >
                        <Upload className="h-4 w-4" aria-hidden />
                        {coverMenyiapkan
                          ? 'Menyiapkan…'
                          : coverTampil
                            ? 'Ganti gambar cover…'
                            : 'Pilih gambar cover…'}
                      </label>
                      <input
                        ref={inputFileCoverRef}
                        id="profil-cover-hp"
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => void pilihCoverDariHp(e)}
                      />
                      {coverTampil && (
                        <button
                          type="button"
                          onClick={() => void bukaAturPosisiCover()}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/70 px-4 py-2 text-sm font-bold text-[var(--text)] shadow-sm"
                        >
                          Atur posisi
                        </button>
                      )}
                      {coverTampil && (
                        <button
                          type="button"
                          disabled={coverMenyimpan}
                          onClick={() => {
                            if (coverHapusKonfirmasi) void hapusCover()
                            else setCoverHapusKonfirmasi(true)
                          }}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/70 px-4 py-2 text-sm font-bold text-red-600 shadow-sm disabled:opacity-50"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                          {coverHapusKonfirmasi
                            ? 'Ketuk lagi untuk hapus'
                            : 'Hapus cover'}
                        </button>
                      )}
                    </div>
                    {coverError && (
                      <p role="alert" className="mt-2 text-sm text-red-600">
                        {coverError}
                      </p>
                    )}
                  </div>
                )}

                <h2 className="mt-4 text-[26px] font-extrabold leading-tight text-[var(--text)]">
                  {namaLengkap}
                </h2>
                {profil?.status?.trim() ? (
                  <p className="mt-1 line-clamp-1 text-[15px] font-medium text-[var(--text)]">
                    {profil.status.trim()}
                  </p>
                ) : null}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
                    {jabatanTampil}
                  </span>
                  <span className="inline-flex items-center rounded-full bg-white/70 px-2.5 py-1 text-xs font-bold text-[var(--text-muted)]">
                    Dipanggil: {panggilanTampil}
                  </span>
                  <span className="inline-flex items-center rounded-full bg-white/70 px-2.5 py-1 text-xs font-bold text-[var(--text-muted)]">
                    SKB 25 • SKB
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-2.5 py-1 text-xs font-bold text-sky-800">
                    <span
                      className="h-2 w-2 rounded-full bg-emerald-500"
                      aria-hidden
                    />
                    Sedang login
                  </span>
                </div>
                {profil?.bio ? (
                  <p className="mt-3 text-[15px] leading-relaxed text-[var(--text-muted)]">
                    {profil.bio}
                  </p>
                ) : (
                  <p className="mt-3 text-[15px] leading-relaxed text-[var(--text-muted)]">
                    Belum ada bio — atur di form Atur Profil di bawah.
                  </p>
                )}
                {profil?.instagram && normalisasiInstagram(profil.instagram) && (
                  <a
                    href={normalisasiInstagram(profil.instagram)}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--teal)] hover:underline"
                  >
                    <InstagramIcon className="h-4 w-4" />
                    Instagram
                  </a>
                )}
                <p className="mt-1 text-sm text-[var(--text-muted)]">
                  Bergabung: {profil ? formatBergabung(profil.created_at) : '—'}
                </p>

                <div className="mt-4 grid grid-cols-3 gap-2">
                  <div className="rounded-2xl bg-white/60 px-2 py-3 text-center shadow-sm">
                    <p className="text-[22px] font-extrabold leading-none text-[var(--text)]">
                      {tugasSelesai}/{tugasRows.length}
                    </p>
                    <p className="mt-1 text-xs font-semibold text-[var(--text-muted)]">
                      Tugas Selesai
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/60 px-2 py-3 text-center shadow-sm">
                    <p
                      className={`text-[22px] font-extrabold leading-none ${
                        statusKas === 'lunas'
                          ? 'text-teal-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {LABEL_STATUS_IURAN[statusKas]}
                    </p>
                    <p className="mt-1 text-xs font-semibold text-[var(--text-muted)]">
                      Status Kas
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/60 px-2 py-3 text-center shadow-sm">
                    <p className="text-[22px] font-extrabold leading-none text-[var(--text)]">
                      {daftarLaguAktif.length}
                    </p>
                    <p className="mt-1 text-xs font-semibold text-[var(--text-muted)]">
                      Lagu Favorit
                    </p>
                  </div>
                </div>
              </div>
            </section>

            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              {/* ===== Lagu Favorit ===== */}
              <section
                aria-label="Lagu favorit"
                className="glass !rounded-[20px] p-5"
              >
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                    <Music2 className="h-5 w-5" aria-hidden />
                  </span>
                  <div>
                    <h2 className="text-lg font-extrabold text-[var(--text)]">
                      Lagu Favorit
                    </h2>
                    <p className="mt-0.5 text-sm leading-relaxed text-[var(--text-muted)]">
                      Maksimal 4 lagu. Lagu-lagu ini tampil di profil kamu dan
                      bisa didengerin teman sekelas yang buka profilmu.
                    </p>
                  </div>
                </div>

                {daftarLaguAktif.length > 0 ? (
                  <div className="mt-4 space-y-3">
                    {previewUrlDiputar && (
                      <audio
                        ref={pemutar.audioRef}
                        src={previewUrlDiputar}
                        preload="metadata"
                        onTimeUpdate={pemutar.onTimeUpdate}
                        onLoadedMetadata={pemutar.onLoadedMetadata}
                        onEnded={pemutar.onEnded}
                        className="hidden"
                      />
                    )}
                    {daftarLaguAktif.map((lagu, index) => (
                      <KartuLagu
                        key={`${daftarMentahAktif[index] ?? index}-${index}`}
                        lagu={lagu}
                        meta={
                          lagu.kind === 'spotify'
                            ? (metaSpotify[lagu.trackId] ?? null)
                            : null
                        }
                        sedangPutar={
                          pemutar.putarIndex === index && pemutar.sedangPutar
                        }
                        waktuPutar={
                          pemutar.putarIndex === index ? pemutar.waktuPutar : 0
                        }
                        durasiPutar={
                          pemutar.putarIndex === index ? pemutar.durasiPutar : 0
                        }
                        onTogglePutar={() => pemutar.togglePutar(index)}
                        onHapus={() => hapusLagu(index)}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 rounded-2xl border border-white/70 bg-white/60 px-4 py-3 text-sm text-[var(--text-muted)] shadow-sm">
                    Belum ada lagu favorit — pilih lewat pencarian di bawah
                    atau tempel link Spotify.
                  </p>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPemilihLaguBuka((b) => !b)}
                    aria-expanded={pemilihLaguBuka}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/70 px-4 py-2 text-sm font-bold text-[var(--text)] shadow-sm"
                  >
                    <Search className="h-4 w-4" aria-hidden />
                    {pemilihLaguBuka ? 'Tutup pencarian lagu' : 'Tambah lagu'}
                    <ChevronDown
                      className={`h-4 w-4 transition ${pemilihLaguBuka ? 'rotate-180' : ''}`}
                      aria-hidden
                    />
                  </button>
                </div>

                {pemilihLaguBuka && (
                  <div className="mt-3 rounded-2xl border border-white/70 bg-white/60 p-3 shadow-sm">
                    <label htmlFor="profil-cari-lagu" className="sr-only">
                      Cari lagu di iTunes
                    </label>
                    <input
                      id="profil-cari-lagu"
                      type="search"
                      value={laguCari}
                      onChange={(e) => setLaguCari(e.target.value)}
                      placeholder="Ketik judul lagu atau nama penyanyi..."
                      className="min-h-11 w-full rounded-xl border border-white/70 bg-white/80 px-3 py-2.5 text-sm text-[var(--text)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--teal)]"
                    />
                    {mencariLagu && (
                      <p className="px-1 py-3 text-sm text-[var(--text-muted)]">
                        Mencari lagu...
                      </p>
                    )}
                    {cariLaguError && (
                      <p role="alert" className="px-1 py-3 text-sm text-red-600">
                        Pencarian lagu gagal — coba lagi.
                      </p>
                    )}
                    {!mencariLagu &&
                      !cariLaguError &&
                      laguCari.trim().length < 2 && (
                        <p className="px-1 py-3 text-sm text-[var(--text-muted)]">
                          Ketik judul lagu atau nama penyanyi, minimal 2 huruf.
                        </p>
                      )}
                    {hasilCariLagu.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {hasilCariLagu.map((hasil) => (
                          <li key={hasil.id}>
                            <button
                              type="button"
                              onClick={() => pilihLaguHasil(hasil)}
                              className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-white/80"
                            >
                              {hasil.image ? (
                                <img
                                  src={hasil.image}
                                  alt=""
                                  className="h-10 w-10 shrink-0 rounded-lg object-cover"
                                />
                              ) : (
                                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                                  <Music2 className="h-5 w-5" aria-hidden />
                                </span>
                              )}
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-bold text-[var(--text)]">
                                  {hasil.name}
                                </span>
                                <span className="block truncate text-xs text-[var(--text-muted)]">
                                  {hasil.artists}
                                  {hasil.album ? ` — ${hasil.album}` : ''}
                                </span>
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <div className="mt-3">
                  <label htmlFor="profil-tempel-lagu" className="sr-only">
                    Tempel link Spotify lagu lain
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="profil-tempel-lagu"
                      type="url"
                      value={tautanLagu}
                      onChange={(e) => {
                        setTautanLagu(e.target.value)
                        setTautanLaguError(null)
                      }}
                      placeholder="Tempel link Spotify lagu lain…"
                      className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/70 bg-white/80 px-3 py-2.5 text-sm text-[var(--text)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--teal)]"
                    />
                    <button
                      type="button"
                      onClick={pakaiTautanLagu}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-[#10262b] px-4 py-2 text-sm font-bold text-white shadow-md"
                    >
                      Pakai Lagu Ini
                    </button>
                  </div>
                  {tautanLaguError && (
                    <p role="alert" className="mt-2 text-sm text-red-600">
                      {tautanLaguError}
                    </p>
                  )}
                </div>
              </section>

              {/* ===== Kas Saya ===== */}
              <section
                aria-label="Kas saya"
                className="glass !rounded-[20px] p-5"
              >
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
                    <Wallet className="h-5 w-5" aria-hidden />
                  </span>
                  <div>
                    <h2 className="text-lg font-extrabold text-[var(--text)]">
                      Kas Saya
                    </h2>
                    <p className="mt-0.5 text-sm leading-relaxed text-[var(--text-muted)]">
                      Iuran kelas {rupiah(nominal)} per anak. Status di bawah
                      ini yang dicatat bendahara (Khanza &amp; Padma).
                    </p>
                  </div>
                </div>

                <div
                  className={`mt-4 rounded-2xl px-4 py-3 ${
                    statusKas === 'lunas'
                      ? 'bg-emerald-100 text-emerald-800'
                      : statusKas === 'cicil'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-red-100 text-red-800'
                  }`}
                >
                  <p className="flex items-center gap-2 text-base font-extrabold">
                    {statusKas === 'lunas' && (
                      <Check className="h-5 w-5" aria-hidden />
                    )}
                    {LABEL_STATUS_IURAN[statusKas]} — {labelBulan(bulanIni)}
                  </p>
                  <p className="mt-0.5 text-sm">
                    {statusKas === 'lunas'
                      ? 'Iuran kas kamu udah beres. Makasih!'
                      : statusKas === 'cicil'
                        ? `Kamu baru bayar ${rupiah(totalBayar)} dari ${rupiah(nominal)} — sisa ${rupiah(sisaBayar)}.`
                        : `Kamu belum bayar iuran bulan ini (${rupiah(nominal)}).`}
                  </p>
                </div>

                <dl className="mt-4 space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-2 border-b border-dashed border-[var(--divider)] pb-2">
                    <dt className="font-semibold text-[var(--text-muted)]">
                      Total iuran
                    </dt>
                    <dd className="font-bold text-[var(--text)]">
                      {rupiah(nominal)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-b border-dashed border-[var(--divider)] pb-2">
                    <dt className="font-semibold text-[var(--text-muted)]">
                      Sudah dibayar
                    </dt>
                    <dd className="font-bold text-[var(--text)]">
                      {rupiah(totalBayar)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="font-semibold text-[var(--text-muted)]">
                      Sisa
                    </dt>
                    <dd className="font-bold text-[var(--text)]">
                      {rupiah(sisaBayar)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-3">
                  <div
                    className="h-2 overflow-hidden rounded-full bg-white/70"
                    role="progressbar"
                    aria-valuenow={persenBayar}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Progress pembayaran iuran"
                  >
                    <div
                      className="h-full rounded-full bg-[var(--teal-solid)] transition-all"
                      style={{ width: `${persenBayar}%` }}
                    />
                  </div>
                  <p className="mt-1 text-xs font-semibold text-[var(--text-muted)]">
                    {persenBayar}% terbayar
                  </p>
                </div>

                <div className="mt-4">
                  <p className="text-sm font-extrabold text-[var(--text)]">
                    Riwayat pembayaran
                  </p>
                  {transaksi.length === 0 ? (
                    <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                      Belum ada pembayaran tercatat.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {transaksi.slice(0, 5).map((trx) => (
                        <li
                          key={trx.id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-white/60 px-3 py-2 text-sm shadow-sm"
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-semibold text-[var(--text)]">
                              Iuran kas{' '}
                              {trx.bulan ? namaBulanSaja(trx.bulan) : ''}
                            </span>
                            <span className="block text-xs text-[var(--text-muted)]">
                              {formatTanggal(trx.tanggal)}
                            </span>
                          </span>
                          <span className="shrink-0 font-bold text-[var(--text)]">
                            {rupiah(trx.jumlah)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {riwayat.length > 1 && (
                    <p className="mt-2 text-xs text-[var(--text-muted)]">
                      Total {riwayat.length} bulan tercatat.
                    </p>
                  )}
                </div>
              </section>
            </div>

            {/* ===== Tugas Saya ===== */}
            <section
              aria-label="Tugas saya"
              className="glass mt-4 !rounded-[20px] p-5"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-100 text-sky-700">
                  <ListChecks className="h-5 w-5" aria-hidden />
                </span>
                <div>
                  <h2 className="text-lg font-extrabold text-[var(--text)]">
                    Tugas Saya
                  </h2>
                  <p className="mt-0.5 text-sm leading-relaxed text-[var(--text-muted)]">
                    Daftar tugas aktif buat kamu. Pencet tombol Selesai pas
                    tugasnya udah dikumpulin — centangnya tersimpan di akun
                    kamu, tercatat atas namamu dan kelihatan di semua HP.
                  </p>
                </div>
              </div>

              {pesanCentang && (
                <p
                  role="alert"
                  className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800"
                >
                  {pesanCentang}
                </p>
              )}

              <div
                className="mt-4 flex flex-wrap gap-2"
                role="group"
                aria-label="Filter tugas"
              >
                {(
                  [
                    ['semua', 'Semua'],
                    ['belum', 'Belum Selesai'],
                    ['sudah', 'Sudah Selesai'],
                  ] as [FilterTugas, string][]
                ).map(([nilai, label]) => (
                  <button
                    key={nilai}
                    type="button"
                    onClick={() => setFilter(nilai)}
                    aria-pressed={filter === nilai}
                    className={`inline-flex min-h-11 items-center rounded-full px-4 py-2 text-sm font-bold shadow-sm transition ${
                      filter === nilai
                        ? 'bg-[#10262b] text-white'
                        : 'bg-white/70 text-[var(--text)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {tugasRows.length === 0 ? (
                <p className="mt-4 text-sm text-[var(--text-muted)]">
                  Belum ada tugas aktif. Santai dulu.
                </p>
              ) : tugasTampil.length === 0 ? (
                <p className="mt-4 text-sm text-[var(--text-muted)]">
                  Nggak ada tugas di filter ini. Santai dulu.
                </p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {tugasTampil.map((tugas) => {
                    const { status, label } = statusTugas(tugas.deadline)
                    const selesai = selesaiSet.has(tugas.id)
                    return (
                      <li key={tugas.id}>
                        <div
                          className={`rounded-2xl border border-white/70 bg-white/60 p-4 shadow-sm ${
                            selesai ? 'opacity-60' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <h3
                                className={`text-base font-bold text-[var(--text)] ${
                                  selesai
                                    ? 'line-through decoration-[var(--text-muted)]'
                                    : ''
                                }`}
                              >
                                {tugas.judul}
                              </h3>
                              <p className="mt-1 text-sm font-medium text-teal-700">
                                {tugas.mapel}
                              </p>
                              <p
                                className={`mt-1.5 text-sm ${
                                  status === 'terlewat' || status === 'hari-ini'
                                    ? 'font-semibold text-red-600'
                                    : status === 'dekat'
                                      ? 'font-semibold text-amber-600'
                                      : 'text-[var(--text-muted)]'
                                }`}
                              >
                                Deadline: {formatTanggal(tugas.deadline)},
                                pukul {formatJam(tugas.deadline)}
                                {status !== 'lama' ? ` — ${label}` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void toggleSelesai(tugas)}
                              aria-pressed={selesai}
                              aria-label={
                                selesai
                                  ? `Batalkan selesai: ${tugas.judul}`
                                  : `Tandai selesai: ${tugas.judul}`
                              }
                              className={`inline-flex min-h-11 shrink-0 items-center rounded-full px-4 py-2 text-sm font-bold shadow-sm transition ${
                                selesai
                                  ? 'bg-white/70 text-[var(--text-muted)]'
                                  : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                              }`}
                            >
                              {selesai ? 'Sudah ✓ — Batalkan' : 'Tandai Selesai'}
                            </button>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            {/* ===== Kuis Saya ===== */}
            <section
              aria-label="Kuis saya"
              className="glass mt-4 !rounded-[20px] p-5"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet-100 text-violet-700">
                  <FileQuestion className="h-5 w-5" aria-hidden />
                </span>
                <div>
                  <h2 className="text-lg font-extrabold text-[var(--text)]">
                    Kuis Saya
                  </h2>
                  <p className="mt-0.5 text-sm leading-relaxed text-[var(--text-muted)]">
                    Nilai kuis yang sudah kamu kerjakan. Satu kuis hanya bisa
                    dikerjakan sekali.
                  </p>
                </div>
              </div>

              {kuisRows.length === 0 ? (
                <p className="mt-4 text-sm text-[var(--text-muted)]">
                  Belum ada kuis yang dikerjakan.{' '}
                  <Link to="/kuis" className="font-semibold text-[var(--teal)] hover:underline">
                    Lihat kuis
                  </Link>
                </p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {kuisRows.map((k) => (
                    <li key={k.id}>
                      <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/70 bg-white/60 p-4 shadow-sm">
                        <div className="min-w-0 flex-1">
                          <h3 className="text-base font-bold text-[var(--text)]">
                            {k.judul}
                          </h3>
                          <p className="mt-1 text-sm font-medium text-teal-700">
                            {k.mapel}
                          </p>
                          <p className="mt-1 text-sm text-[var(--text-muted)]">
                            {formatTanggal(k.selesai_at)}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-violet-100 px-3.5 py-1.5 text-sm font-extrabold text-violet-800">
                          {k.skor}/{k.total_poin}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* ===== Atur Profil ===== */}
            <section
              aria-label="Atur profil"
              className="glass mt-4 !rounded-[20px] p-5"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                  <UserRound className="h-5 w-5" aria-hidden />
                </span>
                <div>
                  <h2 className="text-lg font-extrabold text-[var(--text)]">
                    Atur Profil
                  </h2>
                </div>
              </div>

              <p className="mt-4 rounded-2xl bg-sky-100 px-4 py-3 text-sm leading-relaxed text-sky-800">
                Nama lengkap &amp; email nggak bisa diganti di sini — itu
                ngikutin akun kamu. Yang bisa kamu atur sendiri: foto profil,
                nama panggilan, bio, status, dan lagu favorit.
              </p>

              <form onSubmit={(e) => void simpanProfil(e)} className="mt-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="profil-panggilan"
                      className="mb-1.5 block text-sm font-bold text-[var(--text)]"
                    >
                      Nama panggilan
                    </label>
                    <input
                      id="profil-panggilan"
                      type="text"
                      value={panggilan}
                      maxLength={24}
                      onChange={(e) => setPanggilan(e.target.value)}
                      placeholder={namaDepan || 'cth: Zahro'}
                      className="min-h-11 w-full rounded-xl border border-white/70 bg-white/80 px-3 py-2.5 text-sm text-[var(--text)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--teal)]"
                    />
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      Tampil sebagai nama sapaan “Dipanggil …” di bawah nama
                      lengkapmu.
                    </p>
                  </div>
                  <div>
                    <label
                      htmlFor="profil-status"
                      className="mb-1.5 block text-sm font-bold text-[var(--text)]"
                    >
                      Status
                    </label>
                    <input
                      id="profil-status"
                      type="text"
                      value={status}
                      maxLength={100}
                      onChange={(e) => setStatus(e.target.value)}
                      placeholder="cth: Lagi seneng banget hari ini"
                      className="min-h-11 w-full rounded-xl border border-white/70 bg-white/80 px-3 py-2.5 text-sm text-[var(--text)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--teal)]"
                    />
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      Tampil di bawah namamu di kartu anggota (maks 100
                      karakter, tanpa link). Kosongkan kalau tidak mau tampil.
                    </p>
                  </div>
                </div>
                <div className="mt-4">
                  <label
                    htmlFor="profil-lagu-tulis"
                    className="mb-1.5 block text-sm font-bold text-[var(--text)]"
                  >
                    Judul lagu favorit (tulis sendiri)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="profil-lagu-tulis"
                      type="text"
                      value={laguTulis}
                      maxLength={60}
                      onChange={(e) => setLaguTulis(e.target.value)}
                      placeholder="cth: Dan — Sheila On 7"
                      className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/70 bg-white/80 px-3 py-2.5 text-sm text-[var(--text)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--teal)]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!laguTulis.trim()) {
                          setFormError('Tulis judul lagunya dulu.')
                          return
                        }
                        const [judul, artis] = pecahJudulLagu(laguTulis)
                        if (!judul) {
                          setFormError('Tulis judul lagunya dulu.')
                          return
                        }
                        tambahLagu(serialLaguCustom(judul, artis))
                        setLaguTulis('')
                      }}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-[#10262b] px-4 py-2 text-sm font-bold text-white shadow-md"
                    >
                      Tambah lagu
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Kalau lagumu nggak ada di daftar, tulis di sini lalu tekan
                    Tambah lagu (maks 4 lagu).
                  </p>
                </div>
                <div className="mt-4">
                  <label
                    htmlFor="profil-bio"
                    className="mb-1.5 block text-sm font-bold text-[var(--text)]"
                  >
                    Bio singkat
                  </label>
                  <textarea
                    id="profil-bio"
                    value={bio}
                    maxLength={140}
                    rows={3}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Ceritain sedikit tentang kamu..."
                    className="w-full resize-y rounded-xl border border-white/70 bg-white/80 px-3 py-2.5 text-sm text-[var(--text)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--teal)]"
                  />
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Maksimal 140 karakter. Tampil di bawah namamu.
                  </p>
                </div>
                {formError && (
                  <p role="alert" className="mt-3 text-sm font-semibold text-red-600">
                    {formError}
                  </p>
                )}
                <Button
                  type="submit"
                  size="lg"
                  disabled={menyimpan}
                  className="mt-4 w-full"
                >
                  {menyimpan ? 'Menyimpan...' : 'Simpan Perubahan'}
                </Button>
              </form>
            </section>

            <div className="mt-6 flex flex-col items-center gap-2 pb-2">
              <p className="text-center text-xs text-[var(--text-muted)]">
                Profil ini hanya bisa diubah oleh kamu sendiri. Nama lengkap
                &amp; jabatan diatur admin.
              </p>
              <button
                type="button"
                onClick={() => {
                  void signOut()
                  navigate('/login', { replace: true })
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/60 px-4 py-2 text-sm font-bold text-red-600 shadow-sm"
              >
                <LogOut className="h-4 w-4" aria-hidden />
                Keluar
              </button>
              <Link
                to="/privasi"
                className="text-xs font-semibold text-[var(--teal)] hover:underline"
              >
                Kebijakan Privasi
              </Link>
            </div>
          </>
        )}
      </div>

      {toast && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#10262b] px-5 py-3 text-sm font-semibold text-white shadow-xl lg:bottom-6"
        >
          {toast}
        </div>
      )}

      {/* Sheet pratinjau posisi cover (v10.58). */}
      <SheetAturCover
        open={coverSheetBuka}
        onClose={() => tutupSheetCover()}
        gambarUrl={coverStagedUrl ?? coverTampil ?? ''}
        posAwal={coverPosStaged}
        fotoUrl={fotoTampil}
        nama={namaLengkap}
        menyimpan={coverMenyimpan}
        error={coverError}
        onSimpan={(pos) => void simpanCover(pos)}
      />
    </SectionShell>
  )
}
