import { useAuth } from '../context/AuthContext'
import type { PeranAkun, Role } from './types'

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Admin',
  ketua: 'Ketua Kelas',
  wakil_ketua: 'Wakil Ketua Kelas',
  sekretaris: 'Sekretaris',
  bendahara: 'Bendahara',
  tim_media: 'Tim Media',
  anggota: 'Anggota',
  guru: 'Guru',
}

export const ALL_ROLES: Role[] = [
  'admin',
  'ketua',
  'wakil_ketua',
  'sekretaris',
  'bendahara',
  'tim_media',
  'anggota',
  'guru',
]

/** Label peran akun untuk pemilih peran di /dashboard/anggota (v10.25). */
export const PERAN_AKUN_LABELS: Record<PeranAkun, string> = {
  siswa: 'Siswa biasa',
  ketua: 'Ketua Kelas',
  wakil_ketua: 'Wakil Ketua Kelas',
  sekretaris: 'Sekretaris',
  bendahara: 'Bendahara',
  tim_media: 'Tim Media',
}

export const ALL_PERAN_AKUN: PeranAkun[] = [
  'siswa',
  'ketua',
  'wakil_ketua',
  'sekretaris',
  'bendahara',
  'tim_media',
]

// Matriks izin (v10.25, keputusan Iksan 2026-11-21; v10.55 tambah
// wakil_ketua + tim_media, keputusan Iksan 2026-11-26). Admin bisa semua.
// Ketua sama seperti sekretaris (jadwal, tugas, pengumuman, materi +
// arsip/restore untuk jenis itu); keduanya TIDAK bisa mengelola kas,
// anggota, atau peran. PENGECUALIAN v10.29: kelompok presentasi hanya
// sekretaris (RLS kelompok_presentasi sekretaris saja) — ketua tidak
// mendapat aksi 'kelompok_presentasi', supaya form-nya tidak muncul
// lalu gagal 403 saat disimpan. Bendahara hanya kas. Siswa biasa tidak
// bisa masuk dashboard sama sekali. Izin lama yang tidak disentuh
// keputusan itu dipertahankan (ketua: piket/ulangan/struktur;
// sekretaris: tautan/aturan/polling).
// v10.55: WAKIL KETUA = daftar izin ketua yang SAMA PERSIS (bukan
// sekretaris — tanpa kelompok_presentasi/tautan/aturan/polling/galeri).
// TIM MEDIA = hanya 'galeri' (tambah/hapus foto galeri + upload bucket
// galeri); tanpa semua yang lain, termasuk dashboard konten lainnya.
const ROLE_PERMISSIONS: Record<Role, string[]> = {
  admin: [
    'pengumuman',
    'jadwal',
    'materi',
    'tugas',
    'anggota',
    'piket',
    'kas',
    'ulangan',
    'struktur',
    'galeri',
    'admin',
    'tautan',
    'aturan',
    'polling',
    'kritik_saran',
    'arsip',
    'kelompok_presentasi',
    'acara',
    // Prestasi (migrasi 054): sama seperti acara.
    'prestasi',
    // v10.37: kuis online — sama seperti tugas/materi (konten pengurus).
    'kuis',
  ],
  ketua: [
    'pengumuman',
    'jadwal',
    'tugas',
    'materi',
    'arsip',
    'piket',
    'ulangan',
    'struktur',
    'acara',
    'prestasi',
    // v10.37: kuis online — ketua sama seperti sekretaris.
    'kuis',
  ],
  // v10.55: Wakil Ketua = izin ketua yang sama persis (keputusan
  // Iksan 2026-11-26). Daftar ini harus tetap sama dengan 'ketua' —
  // kalau ketua berubah, ubah juga yang ini.
  wakil_ketua: [
    'pengumuman',
    'jadwal',
    'tugas',
    'materi',
    'arsip',
    'piket',
    'ulangan',
    'struktur',
    'acara',
    'prestasi',
    'kuis',
  ],
  sekretaris: [
    'jadwal',
    'tugas',
    'materi',
    'pengumuman',
    'arsip',
    'tautan',
    'aturan',
    'polling',
    'kelompok_presentasi',
    // v10.31 (S13): galeri selaras dengan bucket Storage (admin +
    // sekretaris) — sebelumnya sekretaris bisa upload file galeri tapi
    // tidak bisa membuat baris galeri (tabel hanya admin).
    'galeri',
    // v10.36: acara kelas — ketua/sekretaris sama seperti tugas/materi.
    'acara',
    'prestasi',
    // v10.37: kuis online — ketua/sekretaris sama seperti tugas/materi.
    'kuis',
  ],
  bendahara: ['kas'],
  // v10.55: Tim Media = hanya galeri (keputusan Iksan 2026-11-26).
  tim_media: ['galeri'],
  anggota: [],
  // v10.40: Guru (via user_roles, bukan profiles — migrasi 046).
  // Bisa bantu materi/kuis/acara/ulangan. BUKAN admin: tanpa kas,
  // anggota, pengaturan, tautan, aturan, polling, kelompok_presentasi,
  // galeri, pengumuman (draft pengumuman Guru butuh persetujuan
  // pengurus/admin dulu — Fase 4).
  guru: ['materi', 'kuis', 'acara', 'prestasi', 'ulangan'],
}

export function can(roles: string[], action: string): boolean {
  return roles.some((role) =>
    (ROLE_PERMISSIONS[role as Role] ?? []).includes(action),
  )
}

// Membaca peran EFEKTIF user yang sedang login dari AuthContext:
// 'admin' kalau punya baris user_roles admin (Iksan), kalau tidak peran
// akun dari profiles.role anggota yang terikat (v10.25, migrasi 030).
// Hasilnya tetap string[], ditambah metode .can(action) supaya halaman
// bisa menulis roles.can('pengumuman') tanpa impor can secara terpisah.
export type RolesResult = string[] & { can: (action: string) => boolean }

export function useRoles(): RolesResult {
  const { roles } = useAuth()
  const result = [...roles] as RolesResult
  result.can = (action: string) => can(roles, action)
  return result
}
