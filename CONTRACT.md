# CONTRACT.md — Kontrak kerja builder website kelas

File ini mengikat semua builder. Baca sebelum menulis kode. Jangan ubah kontrak tanpa sepengetahuan koordinator.

## Aturan umum

- Bahasa tampilan: Bahasa Indonesia. **Dilarang memakai em dash (—) di teks mana pun.** Pakai koma, titik, atau tanda kurung.
- Mobile-first, antislop mode DURING. Ikuti `DESIGN.md` (palet emerald + amber, Plus Jakarta Sans, radius kartu 20px).
- Jangan pernah menulis API key, token, atau password ke file, log, atau chat. Supabase URL dan anon key hanya dibaca dari `import.meta.env.VITE_SUPABASE_URL` dan `import.meta.env.VITE_SUPABASE_ANON_KEY`. Jika env kosong, tampilkan layar "Belum terhubung ke Supabase" dengan petunjuk, jangan crash.
- Semua halaman baca data dari Supabase. Jika tabel belum ada (user belum menjalankan migrasi), tampilkan kondisi kosong yang jelas, bukan error mentah.
- Setiap tampilan data wajib punya kondisi: memuat, kosong, dan gagal (R-27).
- Setiap tombol harus berfungsi (R-26). Tombol edit hanya tampil jika role pengguna diizinkan (cek via `can()` di `src/lib/roles.ts`).
- Hormati `prefers-reduced-motion`. Animasi hanya transform/opacity.
- Jangan sentuh file di luar kepemilikanmu (lihat bawah). Jika butuh perubahan di file orang lain, tulis di laporan akhir, jangan diubah sendiri.

## Kepemilikan file

| Builder | File yang dimiliki |
|---|---|
| SQL | `supabase/` (semua isinya) |
| Shell/Auth | `src/lib/`, `src/context/`, `src/App.tsx`, `src/main.tsx`, `src/index.css`, `src/components/Layout.tsx`, `src/components/ui.tsx`, `src/pages/Login.tsx`, `src/pages/Dashboard.tsx`, `src/pages/Admin.tsx`, `index.html` (judul + font + meta) |
| Fitur A | `src/pages/Pengumuman.tsx`, `src/pages/Jadwal.tsx`, `src/pages/Piket.tsx`, `src/pages/Countdown.tsx`, `src/pages/Struktur.tsx`, `src/components/PengumumanCard.tsx`, `src/components/OrgChart.tsx` |
| Fitur B | `src/pages/Materi.tsx`, `src/pages/Tugas.tsx`, `src/pages/Anggota.tsx`, `src/pages/Kas.tsx`, `src/components/FlipCard.tsx`, `src/components/KasChart.tsx` |

## Rute dan komponen (nama ekspor harus persis)

- `/` → DashboardPage (default export dari `src/pages/Dashboard.tsx`)
- `/login` → LoginPage (`src/pages/Login.tsx`)
- `/pengumuman` → PengumumanPage (`src/pages/Pengumuman.tsx`)
- `/jadwal` → JadwalPage (`src/pages/Jadwal.tsx`)
- `/materi` → MateriPage (`src/pages/Materi.tsx`)
- `/tugas` → TugasPage (`src/pages/Tugas.tsx`)
- `/anggota` → AnggotaPage (`src/pages/Anggota.tsx`)
- `/piket` → PiketPage (`src/pages/Piket.tsx`)
- `/kas` → KasPage (`src/pages/Kas.tsx`)
- `/ulangan` → CountdownPage (`src/pages/Countdown.tsx`)
- `/struktur` → StrukturPage (`src/pages/Struktur.tsx`)
- `/admin` → AdminPage (`src/pages/Admin.tsx`)

Semua page adalah default export. Shell/Auth yang menulis `App.tsx` dan mengimpor semua page di atas dengan path tersebut.

## Kontrak data Supabase (nama tabel dan kolom harus persis)

Tabel dibuat oleh builder SQL di `supabase/migrations/001_schema.sql`. Frontend memakai nama ini:

- `profiles`: `id` (uuid, FK auth.users), `nama` text, `jabatan` text, `foto_url` text, `no_hp` text, `created_at`
- `user_roles`: `user_id` uuid, `role` text (`admin`, `ketua`, `sekretaris`, `bendahara`, `anggota`), unique(user_id, role)
- `pengumuman`: `id` uuid, `judul` text, `isi` text, `pinned` boolean, `created_at`, `created_by` uuid
- `jadwal_pelajaran`: `id` uuid, `hari` int (1 Senin sampai 5 Jumat), `jam_mulai` time, `jam_selesai` time, `mapel` text, `guru` text
- `materi`: `id` uuid, `mapel` text, `judul` text, `jenis` text (`file` atau `link`), `file_url` text, `link_url` text, `created_at`, `created_by` uuid
- `tugas`: `id` uuid, `judul` text, `mapel` text, `deskripsi` text, `deadline` timestamptz, `created_at`, `created_by` uuid
- `tugas_selesai`: `tugas_id` uuid, `user_id` uuid, `selesai_at` timestamptz, unique(tugas_id, user_id)
- `piket`: `id` uuid, `hari` int (1-5), `anggota_id` uuid (FK profiles)
- `kas_transaksi`: `id` uuid, `jenis` text (`masuk` atau `keluar`), `jumlah` int (rupiah), `keterangan` text, `tanggal` date, `created_at`, `created_by` uuid
- `kas_iuran`: `id` uuid, `anggota_id` uuid, `bulan` text (`2026-11`), `jumlah` int, `status` text (`lunas` atau `belum`), unique(anggota_id, bulan)
- `kas_log`: `id` uuid, `user_id` uuid, `aksi` text, `detail` text, `created_at`
- `ulangan`: `id` uuid, `mapel` text, `judul` text, `tanggal` timestamptz, `keterangan` text
- `struktur`: `id` uuid, `nama` text, `jabatan` text, `parent_id` uuid (nullable, FK struktur), `deskripsi` text, `urutan` int

Bucket Storage: `materi` (public, untuk file materi) dan `foto` (public, untuk foto anggota).

## Kontrak role (cek di frontend via `can()`, penegakan nyata di RLS)

- admin: semua
- ketua: edit pengumuman, piket, ulangan, struktur
- sekretaris: edit jadwal_pelajaran, tugas, materi, anggota (profiles), pengumuman
- bendahara: edit kas_transaksi dan kas_iuran
- anggota: hanya lihat

`src/lib/roles.ts` (dibuat Shell/Auth) menyediakan `useRoles()` dan `can(action)` dengan action: `pengumuman`, `jadwal`, `materi`, `tugas`, `anggota`, `piket`, `kas`, `ulangan`, `struktur`, `admin`.

## Desain dan tema

- CSS variables di `src/index.css` untuk terang/gelap. Toggle matahari/bulan, simpan di localStorage, default mengikuti `prefers-color-scheme`.
- Dark mode memakai class `dark` di `<html>`.
- Keyboard shortcut: `d` untuk dark mode, `/` untuk fokus pencarian (diimplementasikan Shell/Auth di App).
- Breakpoint: HP <768px (bottom nav), tablet 768-1024px (2 kolom), PC >1024px (sidebar kiri, konten max-w-6xl).
