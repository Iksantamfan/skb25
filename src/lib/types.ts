export type Role = 'admin' | 'ketua' | 'wakil_ketua' | 'sekretaris' | 'bendahara' | 'tim_media' | 'anggota' | 'guru'

/** Peran AKUN pengelola (v10.25, migrasi 030; v10.55 tambah wakil_ketua
    + tim_media, migrasi 051): disimpan di profiles.role, diatur Iksan
    dari /dashboard/anggota. Terpisah dari jabatan display (kolom
    jabatan). 'admin' tidak ada di sini — admin utama hanya lewat
    user_roles (Iksan) dan tidak bisa diberikan dari dashboard. */
export type PeranAkun = 'siswa' | 'ketua' | 'wakil_ketua' | 'sekretaris' | 'bendahara' | 'tim_media'

export interface Profile {
  id: string
  nama: string
  jabatan: string | null
  foto_url: string | null
  no_hp: string | null
  bio: string | null
  instagram: string | null
  tiktok: string | null
  /** Peran akun pengelola (v10.25). 'siswa' = siswa biasa, tanpa hak kelola. */
  role: string | null
  // Lagu favorit: JSON iTunes { source: "itunes", ... } (baru), JSON
  // custom { source: "custom", ... } (judul diketik sendiri, v10.26),
  // atau URL Spotify lama (1 anggota). Nama kolom dipertahankan.
  spotify_track: string | null
  /** Lagu favorit tambahan (v10.57, migrasi 052): array lagu, maks 4.
      spotify_track tetap jadi lagu pertama (kompatibel ke belakang). */
  spotify_tracks: string[] | null
  /** Status profil (v10.57, migrasi 052): teks bebas, maks 100
      karakter, tanpa link. Kosong = tidak tampil. */
  status: string | null
  /** Cover banner profil (v10.58, migrasi 053): URL gambar di bucket
      foto-anggota (folder anggota sendiri). Posisi tampil
      (object-position, 0-100, default 50) — gambar asli tidak
      pernah di-crop, hanya tampilannya yang diatur posisinya. */
  cover_path: string | null
  cover_pos_x: number | null
  cover_pos_y: number | null
  cover_updated_at: string | null
  cover_updated_by: string | null
  /** Nama panggilan (v10.26): tampil sebagai "Dipanggil: ..." di profil. */
  nama_panggilan: string | null
  created_at: string
}

export type UserRole = {
  user_id: string
  role: Role
}

export interface Pengumuman {
  id: string
  judul: string
  isi: string
  pinned: boolean
  created_at: string
  created_by: string | null
}

export interface JadwalPelajaran {
  id: string
  // Paket kesetaraan SKB 25: A = SD (kelas gabung 1-2/3-4/5-6),
  // B = SMP (7/8/9 pisah), C = SMA (10/11/12 pisah).
  paket: 'A' | 'B' | 'C'
  kelas: string
  hari: number
  jam_mulai: string
  jam_selesai: string
  mapel: string
  guru: string | null
}

export type MateriJenis = 'file' | 'link'

export interface Materi {
  id: string
  mapel: string
  judul: string
  jenis: MateriJenis
  file_url: string | null
  link_url: string | null
  /** Gambar sampul (v10.34, migrasi 042): satu gambar per materi. */
  gambar_url: string | null
  /** Foto tambahan (v10.42, migrasi 048): daftar URL, maks 10 per
      materi. Galeri = gambar_url (sampul, pertama) + gambar_urls. */
  gambar_urls: string[] | null
  created_at: string
  created_by: string | null
  /** Arsip (migrasi 023): true = disembunyikan dari publik, bisa dipulihkan. */
  diarsipkan: boolean
  diarsipkan_pada: string | null
}

export interface Tugas {
  id: string
  judul: string
  mapel: string
  deskripsi: string | null
  deadline: string
  /** Gambar sampul (v10.34, migrasi 042): satu gambar per tugas. */
  gambar_url: string | null
  /** Foto tambahan (v10.42, migrasi 048): daftar URL, maks 10 per
      tugas. Galeri = gambar_url (sampul, pertama) + gambar_urls. */
  gambar_urls: string[] | null
  created_at: string
  created_by: string | null
  /** Arsip (migrasi 023): true = disembunyikan dari publik, bisa dipulihkan. */
  diarsipkan: boolean
  diarsipkan_pada: string | null
}

export interface MemberLogin {
  id: string
  member_id: string
  user_id: string
  email: string
  created_at: string
}

export interface TugasSelesai {
  /** v10.35 (migrasi 043): bentuk baru — user_id = auth.users(id),
      member_id = profiles(id). Bentuk lama (001) memakai user_id =
      profiles(id) dan tidak pernah cocok dengan auth.uid(). */
  id: string
  tugas_id: string
  user_id: string
  member_id: string
  selesai_at: string
}

export interface Piket {
  id: string
  hari: number
  anggota_id: string
}

export type KasJenis = 'masuk' | 'keluar'

export interface KasTransaksi {
  id: string
  jenis: KasJenis
  jumlah: number
  keterangan: string | null
  tanggal: string
  created_at: string
  created_by: string | null
  /** Tautan iuran (migrasi 021). NULL untuk transaksi umum bukan iuran. */
  anggota_id: string | null
  bulan: string | null
}

export type KasIuranStatus = 'lunas' | 'belum'

export interface KasIuran {
  id: string
  anggota_id: string
  bulan: string
  jumlah: number
  status: KasIuranStatus
}

export interface KasLog {
  id: string
  user_id: string | null
  aksi: string
  detail: string | null
  created_at: string
}

export interface Ulangan {
  id: string
  mapel: string
  judul: string
  tanggal: string
  keterangan: string | null
  materi_id: string | null
}

/** Acara kelas (v10.36, migrasi 044): kegiatan di luar ulangan. */
export interface Acara {
  id: string
  judul: string
  deskripsi: string | null
  tanggal_mulai: string
  tanggal_selesai: string | null
  lokasi: string | null
  dibuat_oleh: string | null
  created_at: string
  diarsipkan: boolean
  diarsipkan_pada: string | null
}

/** Prestasi siswa (migrasi 054): juara lomba dsb. Nama + tanggal boleh
    NULL — data nyata sering tidak lengkap. foto_url bisa path lokal
    (/prestasi/...) atau URL Storage. */
export interface Prestasi {
  id: string
  judul: string
  nama: string | null
  tingkat: string | null
  tanggal: string | null
  keterangan: string | null
  foto_url: string | null
  created_at: string
}

/** Kuis online (v10.37, migrasi 045): satu percobaan per siswa, nilai
    dihitung server. */
export interface Kuis {
  id: string
  judul: string
  mapel: string
  deskripsi: string | null
  dibuat_oleh: string | null
  aktif: boolean
  created_at: string
  diarsipkan: boolean
  diarsipkan_pada: string | null
}

/** Soal kuis — bentuk pengelola (dashboard): jawaban_benar ikut
    dibaca karena RLS kuis_soal hanya mengizinkan pengelola. Klien
    siswa TIDAK PERNAH memakai tipe ini; soal siswa datang dari RPC
    ambil_soal_kuis (tanpa jawaban_benar) sebagai KuisSoalPublik. */
export interface KuisSoal {
  id: string
  kuis_id: string
  pertanyaan: string
  pilihan: string[]
  jawaban_benar: number
  poin: number
  urutan: number
  created_at: string
}

/** Soal kuis untuk siswa (dari RPC ambil_soal_kuis): tanpa kunci jawaban. */
export interface KuisSoalPublik {
  soal_id: string
  pertanyaan: string
  pilihan: string[]
  poin: number
  urutan: number
}

export interface KuisJawaban {
  id: string
  kuis_id: string
  user_id: string
  member_id: string
  jawaban: Record<string, number>
  skor: number
  total_soal: number
  total_poin: number
  selesai_at: string
}

export type AttachmentParentType = 'tugas' | 'ulangan'
export type AttachmentTipe = 'link' | 'gambar'

export interface Attachment {
  id: string
  parent_type: AttachmentParentType
  parent_id: string
  tipe: AttachmentTipe
  url: string
  label: string | null
  created_at: string
  created_by: string | null
}

export interface TugasSelesaiPerangkat {
  tugas_id: string
  device_id: string
  selesai_at: string
}

export type KelompokStatus = 'belum' | 'sudah'

export interface KelompokPresentasi {
  id: string
  nama: string
  anggota: string
  mapel: string
  judul: string | null
  tanggal: string | null
  status: KelompokStatus
  urutan: number
  diarsipkan: boolean
  diarsipkan_pada: string | null
  created_at: string
  created_by: string | null
}

export interface Galeri {
  id: string
  url: string
  judul: string | null
  created_at: string
}

export type KritikSaranKategori = 'kritik' | 'saran' | 'lainnya'

export interface KritikSaran {
  id: string
  nama: string | null
  kategori: KritikSaranKategori
  pesan: string
  dibaca: boolean
  created_at: string
}

export type JadwalPerubahanJenis =
  | 'kosong'
  | 'libur'
  | 'ganti_jam'
  | 'ganti_guru'
  | 'lainnya'

export interface JadwalPerubahan {
  id: string
  tanggal: string
  jenis: JadwalPerubahanJenis
  // Paket/kelas yang kena perubahan; null = berlaku untuk semua kelas.
  paket: 'A' | 'B' | 'C' | null
  kelas: string | null
  mapel: string | null
  jam_mulai: string | null
  jam_selesai: string | null
  guru: string | null
  catatan: string | null
  created_at: string
  created_by: string | null
}

export interface Tautan {
  id: string
  judul: string
  url: string
  kategori: string
  deskripsi: string | null
  urutan: number
  created_at: string
  created_by: string | null
}

export interface Aturan {
  id: string
  judul: string
  isi: string
  urutan: number
  created_at: string
  created_by: string | null
}

export interface PengumumanBaca {
  pengumuman_id: string
  device_id: string
  dibaca_at: string
}

export type PollingJenis = 'tunggal' | 'ganda'

export interface Polling {
  id: string
  judul: string
  deskripsi: string | null
  jenis: PollingJenis
  tenggat: string | null
  ditutup: boolean
  created_at: string
  created_by: string | null
}

export interface PollingOpsi {
  id: string
  polling_id: string
  teks: string
  urutan: number
  created_at: string
}

export interface PollingSuara {
  polling_id: string
  opsi_id: string
  device_id: string
  /** Akun yang memilih (v10.29, T4). NULL untuk suara anon lama. */
  user_id: string | null
  dibuat_at: string
}

/** Agregat hasil polling (view polling_hasil, tanpa device_id). */
export interface PollingHasil {
  polling_id: string
  opsi_id: string
  jumlah: number
}

/** Jumlah pemilih per polling (view polling_pemilih). */
export interface PollingPemilih {
  polling_id: string
  jumlah: number
}

export interface KasTarget {
  id: string
  nama: string
  nominal: number
  tanggal_mulai: string
  tenggat: string | null
  aktif: boolean
  created_at: string
  created_by: string | null
}

export interface Struktur {
  id: string
  nama: string
  jabatan: string
  parent_id: string | null
  deskripsi: string | null
  urutan: number
}

// ---- SKB 25 AI (v10.40, Fase 2: AI Core) ----
export interface PercakapanAI {
  id: string
  judul: string
  dibuat_pada: string
  diperbarui_pada: string
  jumlah_pesan: number
}

export interface PesanAI {
  id: string
  peran: 'user' | 'assistant'
  isi: string
  model: string | null
  provider: string | null
  dibuat_pada: string
  // Penanda pesan berfoto (v10.54, vision): base64 TIDAK disimpan —
  // riwayat hanya tahu pesan ini dikirim bersama foto.
  ada_foto: boolean | null
}

export interface HasilKirimAI {
  jawaban: string
  provider: string | null
  model: string | null
  percakapan_id: string | null
  pesan_id: string | null
  terpakai: number | null
  batas: number | null
  mode: 'penuh' | 'tamu'
  duplikat?: boolean
}

export interface StatistikAiHarian {
  tanggal: string
  jumlah_pesan: number
  jumlah_percakapan: number
  total_token_masuk: number
  total_token_keluar: number
  total_biaya: number | null
}
