# Serah Terima — Website SKB 25 (skb25.my.id)

Dokumen ini disusun untuk Bapak Fariz Fadhlillah sebagai panduan
melanjutkan pengembangan dan pengelolaan website SKB 25.
Terakhir diperbarui: 8 Desember 2026.

## Gambaran Umum

- **Website:** SKB 25 — Sanggar Kegiatan Belajar 25. Website resmi
  sekolah (bukan OSIS, bukan website kelas). Dikembangkan berdasarkan
  website Kelas X (kelasx.my.id) dengan penyesuaian untuk kebutuhan
  sekolah.
- **Teknologi:** Vite + React + TypeScript + Tailwind CSS.
  Backend: Supabase (PostgreSQL, Auth, Storage).
  Hosting: GitHub Pages (branch `gh-pages`).
- **Branch:** `main` berisi source code. `gh-pages` berisi hasil build
  saja — mohon tidak diedit manual karena akan ditimpa setiap deploy.
- **Domain:** `skb25.my.id`, dibeli melalui IDwebhost. DNS: 4 record A
  apex ke GitHub Pages (185.199.108.153 / .109 / .110 / .111).
  File `public/CNAME` berisi `skb25.my.id`. HTTPS masih dalam proses
  penerbitan sertifikat oleh GitHub (per 8 Desember 2026 situs masih
  dapat diakses melalui HTTP) — mohon dicek berkala.

## Menjalankan di Komputer Lokal

```bash
npm install
npm run dev        # server pengembangan
npx tsc -b && npm run build   # build produksi, hasil di folder dist/
```

File `.env` (tidak di-commit, sudah tercantum di `.gitignore`):

```
VITE_SUPABASE_URL=https://cyzyfidojgffusfkolrj.supabase.co
VITE_SUPABASE_ANON_KEY=<kunci anon — diminta kepada Iksan>
```

## Deploy (GitHub Pages)

1. Build terlebih dahulu (`npx tsc -b && npm run build`). Build akan
   gagal bila terdapat error TypeScript — dan folder `dist/` yang lama
   tidak ikut diperbarui, sehingga mohon selalu memeriksa hasil build
   sebelum deploy.
2. Salin `dist/index.html` menjadi `dist/404.html` (fallback untuk SPA).
3. Deploy isi `dist/` ke branch `gh-pages` (menimpa seluruh branch).
   Penting: file `assets/` lama jangan dihapus — browser menyimpan
   `index.html` hingga 10 menit, dan HTML lama tersebut masih merujuk
   ke bundle lama. Bila bundle lama ikut terhapus, halaman akan tampil
   putih di browser yang masih menyimpan HTML lama. Setiap deploy:
   bundle baru dan bundle sebelumnya harus sama-sama ada di `assets/`.
4. Tunggu sekitar 1 menit, lalu periksa `http://skb25.my.id/` di tab
   baru (intro pembuka hanya muncul sekali per sesi, jadi gunakan tab
   baru untuk melihat perubahan).

## Supabase

- **Project ref:** `cyzyfidojgffusfkolrj`, region ap-northeast-1,
  PostgreSQL 17. URL: https://cyzyfidojgffusfkolrj.supabase.co
- **Migrasi:** `supabase/migrations/` (001–054 beserta seed). Riwayat:
  `migrasi-log-2026-12-08.md`.
- **Bucket Storage:** `foto`, `foto-anggota`, `galeri`, `lampiran`,
  `materi`.
- **Akun:** login email + password (login Google sudah dihapus).
  Akun dibuat melalui dashboard Supabase (Auth), lalu peran diatur di
  halaman `/dashboard/admin` (berkas `src/lib/roles.ts`).
  Iksan sebagai admin utama. Peran guru saat ini: materi, kuis, acara,
  dan prestasi. Peran guru tidak mencakup pengumuman, jadwal, tugas,
  struktur, galeri, pengaturan, aturan, dan polling — bila guru
  memerlukan akses lebih, tambahkan di `ROLE_PERMISSIONS`.
  Belum ada peran khusus untuk tendik.
- **Data per 8 Desember 2026:** jadwal 210 baris (Paket A/B/C —
  sumber: `jadwal-kbm-skb25.md`), struktur organisasi 14 baris
  (`struktur-organisasi-skb25.md`), prestasi 2 baris, galeri 0 baris,
  serta `site_settings` (statistik resmi: 187 siswa [Paket A 49,
  B 60, C 78], 6 pendidik, 3 tendik). Data lama milik Kelas X (kas,
  piket, profil siswa, dan sejenisnya) sudah dihapus seluruhnya.
  Halaman admin khusus kelas (kas, anggota, piket, ulangan, tautan)
  sudah dihapus dari website ini karena website SKB 25 hanya memuat
  keperluan sekolah.

## Hal yang Perlu Ditindaklanjuti

- Akun admin Iksan serta akun pendidik/tendik belum dibuat.
- Nama guru pada jadwal masih kosong (foto jadwal tidak mencantumkan
  nama guru).
- Nama siswa dan tanggal pada 2 data prestasi masih kosong — mohon
  dilengkapi bila datanya sudah tersedia.
- Foto hero saat ini menggunakan foto guru/staf (sebelumnya foto
  kelas) — Galeri dan intro pembuka ikut memakai foto yang sama.
  Mohon diputuskan apakah foto ini dipertahankan atau dikembalikan.
- HTTPS dan instalasi PWA menunggu sertifikat GitHub selesai.
- Domain masih berada di akun IDwebhost Iksan — diputuskan 9 Desember 2026:
  akun IDwebhost tersebut diserahkan sekalian kepada Bapak (akun hanya
  berisi domain ini; pembayaran terakhir memakai QRIS sekali bayar,
  jadi tidak ada tagihan otomatis). Mohon ganti password akun setelah
  masuk. Perpanjangan tahunan berikutnya menjadi tanggung jawab
  pemegang akun.

## Berkas Rujukan

- `jadwal-kbm-skb25.md` — jadwal KBM (transkripsi dari foto).
- `struktur-organisasi-skb25.md` — struktur organisasi (dari foto).
- `migrasi-log-2026-12-08.md` — riwayat migrasi database.
- `src/lib/roles.ts` — matriks izin peran.
- `src/components/IntroSplash.tsx` — animasi pembuka (8 detik).
