# Serah Terima — Website SKB 25 (skb25.my.id)

Dokumen ini buat Pak Fariz (dan Muse-nya) supaya bisa lanjut ngembangin
website ini tanpa Iksan. Ditulis 8 Des 2026.

## Gambaran

- **Website:** SKB 25 — Sanggar Kegiatan Belajar 25 (sekolah, bukan OSIS,
  bukan kelas X). Duplikat dari website Kelas X (kelasx.my.id), rebrand.
- **Stack:** Vite + React + TypeScript + Tailwind. Backend: Supabase
  (Postgres + Auth + Storage). Hosting: GitHub Pages (branch `gh-pages`).
- **Branch:** `main` = source code (file-file di repo ini).
  `gh-pages` = hasil build saja (jangan edit manual, ditimpa tiap deploy).
- **Domain:** `skb25.my.id` — dibeli Iksan di IDwebhost. DNS: 4 record A
  apex ke GitHub Pages (185.199.108.153 / .109 / .110 / .111).
  `public/CNAME` berisi `skb25.my.id`. HTTPS masih proses sertifikat
  GitHub (per 8 Des 2026 masih HTTP saja) — cek berkala, jangan dipaksa.

## Jalanin lokal

```bash
npm install
npm run dev        # dev server
npx tsc -b && npm run build   # build produksi -> folder dist/
```

`.env` (jangan di-commit, sudah di `.gitignore`) — minta isinya ke Iksan:

```
VITE_SUPABASE_URL=https://cyzyfidojgffusfkolrj.supabase.co
VITE_SUPABASE_ANON_KEY=<kunci anon, minta ke Iksan>
```

## Deploy (GitHub Pages)

1. Build dulu (`npx tsc -b && npm run build`). Build gagal kalau ada
   error TypeScript — dan `dist/` lama diam-diam tidak ke-update, jadi
   selalu cek output build sebelum deploy.
2. Copy `dist/index.html` ke `dist/404.html` (fallback SPA).
3. Deploy isi `dist/` ke branch `gh-pages` (timpa seluruh branch).
   PENTING: jangan hapus file `assets/` lama — browser menyimpan
   `index.html` sampai 10 menit, dan HTML lama itu masih merujuk bundle
   lama. Kalau bundle lama ikut terhapus, halaman jadi putih di browser
   yang pegang HTML lama. Jadi tiap deploy: bundle baru + bundle
   sebelumnya sama-sama harus ada di `assets/`.
4. Tunggu ~1 menit, cek `http://skb25.my.id/` di tab baru (intro splash
   cuma muncul sekali per sesi, jadi buka tab baru buat lihat perubahan).

## Supabase

- **Project ref:** `cyzyfidojgffusfkolrj`, region ap-northeast-1,
  Postgres 17. URL: https://cyzyfidojgffusfkolrj.supabase.co
- **Migrasi:** `supabase/migrations/` (001–054 + seed). Log:
  `migrasi-log-2026-12-08.md`.
- **Bucket Storage:** `foto`, `foto-anggota`, `galeri`, `lampiran`,
  `materi`.
- **Akun:** login email + password saja (login Google sudah dihapus).
  Akun dibuat dari dashboard Supabase (Auth), lalu peran diatur di
  halaman `/dashboard/anggota` (file `src/lib/roles.ts`).
  Iksan = admin utama. Peran guru: materi, kuis, acara, prestasi,
  ulangan (tanpa pengumuman/jadwal/tugas/struktur/galeri/kas/anggota/
  pengaturan — kalau guru perlu lebih, tambah di `ROLE_PERMISSIONS`).
  Belum ada role khusus tendik.
- **Data per 8 Des 2026:** jadwal 210 baris (Paket A/B/C — sumber:
  `jadwal-kbm-skb25.md`), struktur 14 baris (`struktur-organisasi-skb25.md`),
  prestasi 2 baris, galeri 1, site_settings (statistik resmi: 187 siswa
  [A 49, B 60, C 78], 6 pendidik, 3 tendik). Data kelas X lama (kas, piket,
  profil murid, dll.) sudah dihapus total.

## Yang masih menggantung (per 8 Des 2026)

- Akun admin Iksan + akun pendidik/tendik belum dibuat.
- Nama guru di jadwal masih kosong (foto jadwal tidak mencantumkan nama).
- Nama + tanggal di 2 prestasi masih kosong (jangan dikarang).
- Foto hero = foto guru/staf (dulu foto kelas) — Galeri + intro ikut
  pakai foto yang sama; putuskan mau dipertahankan atau dibalik.
- HTTPS + install PWA menunggu sertifikat GitHub.
- Domain masih di akun IDwebhost Iksan — kalau Iksan sudah pindah
  sekolah, domain harus dipindah ke akun sekolah sebelum masa
  aktifnya habis.

## File rujukan

- `jadwal-kbm-skb25.md` — jadwal KBM asli dari foto (transkripsi).
- `struktur-organisasi-skb25.md` — struktur organisasi dari foto.
- `migrasi-log-2026-12-08.md` — riwayat migrasi database.
- `src/lib/roles.ts` — matriks izin peran.
- `src/components/IntroSplash.tsx` — animasi pembuka (8 detik).
