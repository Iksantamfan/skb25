# Website SKB 25 SKB

Website kelas full-stack untuk siswa SKB 25 SKB. Bahasa tampilan Bahasa Indonesia, mobile-first, dengan backend Supabase (Postgres + Auth + Storage + RLS). Tanpa notifikasi, tanpa APK.

## Fitur

1. **Pengumuman**: daftar terbaru, badge "Baru" (48 jam terakhir), pin untuk yang penting
2. **Jadwal Pelajaran**: per paket/kelas — Paket A (SD, kelas gabung 1-2/3-4/5-6), Paket B (SMP, 7/8/9 pisah), Paket C (SMA, 10/11/12 pisah) — per hari Senin sampai Jumat, hari ini otomatis di-highlight, label "Sedang berlangsung". Jadwal ASLI SKB 25 Semester Ganjil TA 2026/2027 (lihat `jadwal-kbm-skb25.md`).
3. **Materi dan Bank Soal**: dikelompokkan per mapel, upload file (Supabase Storage) atau tambah link, ada pencarian
4. **Tugas dan Deadline**: status selesai per pengguna, urut deadline terdekat, warna merah jika kurang dari 24 jam dan amber jika kurang dari 3 hari, label "Terlambat" jika lewat
5. **Anggota Kelas**: kartu flip (depan foto atau avatar inisial + nama + jabatan, belakang nomor HP + tombol WhatsApp), pencarian dan filter jabatan
6. **Jadwal Piket**: per hari, piket hari ini ditandai jelas
7. **Kas Kelas**: saldo (masuk dikurangi keluar) dengan animasi count-up, grafik batang pemasukan vs pengeluaran, riwayat transaksi, status iuran tiap anggota (lunas/belum), log perubahan kas untuk transparansi
8. **Countdown Ulangan**: hitung mundur hari/jam/menit/detik ke ulangan terdekat, merah saat H-1
9. **Struktur Kelas**: bagan organisasi interaktif, klik node untuk lihat detail
10. **Login dengan role**: Admin, Ketua Kelas, Sekretaris, Bendahara, Anggota. Hak akses dicek di backend lewat RLS Supabase, bukan cuma disembunyikan di UI. Satu akun bisa punya lebih dari satu role.
11. **Dark mode**: toggle matahari/bulan, tersimpan di browser, default mengikuti pengaturan sistem.

## Teknologi

- Frontend: Vite + React 19 + TypeScript + Tailwind CSS v4, Framer Motion, canvas-confetti, lucide-react
- Backend: Supabase (Postgres, Auth email/password, Storage, Row Level Security)
- Desain: lihat `DESIGN.md` (palet emerald + amber, Plus Jakarta Sans)

## Menjalankan lokal

```bash
cd skb25-website
npm install
cp .env.example .env
# isi VITE_SUPABASE_ANON_KEY di .env dengan anon key dari
# dashboard Supabase: Settings > API
npm run dev
```

Buka http://localhost:5173. Jika `.env` belum diisi, aplikasi menampilkan layar "Belum terhubung ke Supabase" beserta petunjuk.

## Menyiapkan Supabase (wajib, satu kali)

Koneksi API dari luar hanya bisa membaca, jadi langkah ini dilakukan manual di dashboard Supabase.

1. Buka project https://skb25-new-project-ref.supabase.co, masuk ke **SQL Editor**.
2. Tempel seluruh isi `supabase/migrations/001_schema.sql`, lalu **Run**. File ini membuat 13 tabel, fungsi `has_role`/`is_admin`, trigger profil dan log kas, RLS + 66 policy, 2 bucket Storage (`materi`, `foto`), dan seed data contoh.
3. Buat akun admin pertama di **Authentication > Users > Add user** (isi email, password, dan di User Metadata tambahkan `nama`).
4. Tautkan akun itu ke baris seed dengan menjalankan di SQL Editor (ganti `<id user Auth>` dengan UUID dari langkah 3):
   ```sql
   UPDATE profiles SET id = '<id user Auth>' WHERE nama = 'Iksan Maulana';
   ```
   Akun itu sudah punya role `admin` dan `ketua` dari seed.
5. Akun siswa lain dibuat dengan cara yang sama, lalu tautkan ke baris seed masing-masing dan atur role-nya di tabel `user_roles` (atau lewat halaman Admin di website setelah login sebagai admin).

Detail lengkap ada di `supabase/migrations/README.md`.

Catatan seed: 12 anggota memakai nama asli kelas. Piket dan sebagian kas adalah **data contoh** (ditandai CONTOH di SQL) dan harus diganti dengan data asli. **Jadwal pelajaran adalah DATA ASLI** — JADWAL KBM GURU Semester Ganjil SKB 25 TA 2026/2027 (210 baris, lihat `jadwal-kbm-skb25.md` + `jadwal-kbm-foto.jpg`): Paket A Senin–Kamis 06.30–09.00, Paket B 08.00–10.50, Paket C 10.30–15.00, Jumat semua paket Pembiasaan & Pemberdayaan 06.30–10.30. Nama guru BELUM ada di dokumen asli (kolom guru NULL — isi lewat form admin /jadwal). Senin Paket C jam 14.20–15.00 memang kosong. Ulangan B. Indonesia "Ulangan Teks Anekdot" 2026-11-19 dan materi link latihan soal anekdot adalah data nyata.

## Build dan deploy (Netlify, gratis)

```bash
npm run build
```

Hasil build ada di folder `dist/`. Deploy:

- **Cara cepat**: seret folder `dist/` ke https://app.netlify.com/drop (perlu akun Netlify agar tidak kedaluwarsa).
- **Cara terhubung repo**: hubungkan repo Git ke Netlify, build command `npm run build`, publish directory `dist`. File `netlify.toml` sudah berisi pengaturan ini, termasuk redirect SPA.
- **Environment variable di Netlify**: isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` di Site settings > Environment variables, lalu redeploy.
- **Domain custom**: setelah deploy, atur di Netlify: Domain settings > Add a domain, lalu ikuti petunjuk DNS dari registrar tempat domain dibeli.

## Struktur folder

```
skb25-website/
  DESIGN.md                  arah desain (antislop)
  CONTRACT.md                kontrak antar builder
  netlify.toml               konfigurasi deploy Netlify
  .env.example               contoh environment variable
  supabase/migrations/
    001_schema.sql           skema + RLS + seed
    README.md                cara menjalankan migrasi
  src/
    main.tsx                 entry point
    App.tsx                  router + proteksi route + shortcut keyboard
    index.css                Tailwind v4, CSS variables terang/gelap
    lib/                     supabase client, types, roles
    context/                 AuthContext, ThemeContext
    components/              Layout, ui (Card/Button/Badge/Modal/dll),
                             PengumumanCard, OrgChart, FlipCard, KasChart
    pages/                   12 halaman (Dashboard, Login, Admin,
                             Pengumuman, Jadwal, Materi, Tugas, Anggota,
                             Piket, Kas, Countdown, Struktur)
```

## Keamanan

- Auth memakai Supabase Auth (bcrypt + JWT bawaan). Rate limit login bawaan Supabase Auth.
- Semua query memakai Supabase client (parameterized), RLS menegakkan role di database.
- Jangan pernah menulis `service_role` key ke frontend atau ke file `.env` yang ikut deploy. Frontend hanya memakai `anon` key.
- File `.env` sudah ada di `.gitignore` bawaan Vite.

## Batasan yang diketahui

- Notifikasi (Telegram/WhatsApp) sengaja tidak dibuat atas permintaan pemilik.
- Tidak ada versi APK/PWA.
- Bundle JS hasil build sekitar 755 kB (peringatan chunk size Vite) karena semua halaman di-bundle jadi satu; code-splitting per route bisa ditambahkan nanti jika diperlukan.
- Migrasi SQL belum dijalankan di project Supabase (menunggu langkah manual di atas); aplikasi menampilkan kondisi kosong yang jelas sampai tabel dibuat.
