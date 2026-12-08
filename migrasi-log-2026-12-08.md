# Log migrasi SKB 25 — 2026-12-08

Project: `cyzyfidojgffusfkolrj` (skb25, ap-northeast-1, Postgres 17, ACTIVE_HEALTHY)
Helper: `custom.supabase-mgmt-skb25` (akun Supabase terpisah dari KelasX/LIFEOS).
TIDAK menyentuh gvtrtlkhnmixguwpxzju (KelasX) maupun fdyjzykhpczxpsvggvbg (LIFEOS).

## Yang terjadi

- Pengecekan awal (~05:52 UTC): database project baru masih KOSONG (0 tabel public).
- Saat runner mencoba menjalankan 001_schema.sql (~05:56 UTC), call gagal:
  `ERROR 42710: policy "profiles select login" for table "profiles" already exists`.
  Artinya 001 (dan kawan-kawan) SUDAH diterapkan sebelum runner jalan — oleh
  proses lain yang tidak teridentifikasi dari sesi ini (kemungkinan agen
  paralel dengan tugas yang sama, atau Iksan/Pak Fariz lewat SQL Editor).
- Runner BERHENTI di 001 sesuai instruksi (tidak retry buta). Re-run 001
  memang tidak boleh: seed pengumuman/jadwal akan dobel kalau dijalankan
  2x, dan CREATE POLICY di 001 tidak idempotent.
- Verifikasi lanjutan (query agregat — PENTING: list tabel mentah terpotong
  di 32 baris oleh API, jadi hitung pakai count/string_agg) membuktikan
  database SUDAH lengkap.

## Hasil verifikasi akhir

- Tabel public: **59 tabel** (semua dari migrasi 001–053, termasuk backup
  _20261119/_20261120/_20261122; 018/019 memang tidak ada filenya).
- `jadwal_pelajaran`: **210 baris** — Paket A 63, B 63, C 84. ✅
- Senin Paket C 14.20–15.00: **0 baris** (kosong sesuai foto). ✅
- Kolom paket/kelas + CHECK `jadwal_paket_kelas_cocok` ada. ✅
- `profiles`: 23 baris (seed KelasX — lihat catatan data di bawah).
- `user_roles`: **0 baris** — BENAR untuk saat ini: migrasi 030 menghapus
  role yatim (`delete ... where user_id not in (select id from auth.users)`),
  dan `auth.users` masih 0 (belum ada akun Auth). Role admin Iksan baru
  bisa dibuat setelah akun Auth pertama dibuat + profile ditautkan
  (README migrasi langkah 2–3).
- `pengumuman` 2, `kas_transaksi` 4, `kas_iuran` 23, `piket` 45,
  `struktur` 13, `materi` 1 (created_by NULL = restore 038 sudah jalan),
  `galeri` 1, `site_settings` 91 key (termasuk ai_* dan pengingat_ulangan_*).
- RLS aktif di 55 tabel, 220 policy. Fungsi has_role/is_admin/
  ubah_suara_polling/cek_suara_tunggal ada; hasil_polling tidak ada
  (sesuai 020). Storage buckets: foto, foto-anggota, galeri, lampiran,
  materi (5).
- `.env` di `~/workspace/skb25-website/`: URL + anon key BARU sudah diisi
  via Management API (GET /v1/projects/{ref}/api-keys). Nilai key TIDAK
  ditulis di log ini. Cek REST anon ke /rest/v1/jadwal_pelajaran: HTTP 200.

## Catatan data (keputusan masih terbuka)

- Seed di 001 BUKAN data SKB 25: 23 profil murid KelasX (Iksan, Ragil,
  Zafran, dst), 2 pengumuman (menyebut Khanza/Padma), ulangan/materi
  anekdot, kas contoh, piket, struktur. Yang ASLI SKB 25 hanya jadwal
  210 baris. Perlu keputusan Iksan/Pak Fariz: biarkan sebagai placeholder,
  hapus, atau ganti data sekolah asli.
- Nama guru di jadwal masih NULL semua (tidak ada di foto) — diisi lewat
  form admin /jadwal atau dari list guru Pak Fariz.

## Masih kurang (di luar tugas ini, jangan dikerjakan tanpa perintah)

- Edge Functions belum deploy (6 fungsi; butuh OPENROUTER_API_KEY,
  REMINDER_SECRET, VAPID keypair baru; re-patch verify_jwt=false di
  skb25-ai-tamu setelah deploy).
- pg_cron untuk 2 fungsi reminder belum dibuat.
- Repo GitHub baru + domain skb25.my.id belum ada.
- hCaptcha sitekey baru + Google OAuth client domain baru belum ada.
- Akun Auth admin pertama belum dibuat (langkah 2–3 README migrasi).

## 054_prestasi.sql (8 Des ~14:05 WIB)
- Tabel `prestasi` (id, judul, nama NULL-able, tingkat, tanggal NULL-able, keterangan, foto_url, created_at) + index tanggal; RLS 9 policy cermin `acara` (baca publik, tulis admin + ketua/sekretaris; peran `prestasi` di src/lib/roles.ts).
- Seed 2 prestasi nyata: Juara 1 Lomba Cerdas Cermat Tingkat Sudin + Juara 1 Lomba Stand Up Comedy Tingkat Sudin (nama/tanggal NULL — tidak diketahui, tidak dikarang). Foto di public/foto-prestasi/ (awalnya public/prestasi/, dipindah 14:10 WIB karena bentrok dengan route SPA /prestasi — direktori statis bikin GitHub Pages 301; foto_url di DB + seed ikut diubah).
- Key site_settings `pintasan_prestasi_desc` = 'Prestasi siswa SKB 25' (DB + seed 004 + fallback Pengaturan).
- Verifikasi: tabel 2 baris, 9 policy; curl live foto 200 (97.226 + 49.358 byte).
