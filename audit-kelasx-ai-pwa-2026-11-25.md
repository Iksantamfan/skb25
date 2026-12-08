# Audit KelasX AI + PWA + Push + Performa — 2026-11-25

**Auditor:** subagent (READ-ONLY) · **Waktu:** 25 Nov 2026 ~18:04–18:35 WIB
**Ruang lingkup:** kelasx.my.id (live v10.49), Supabase project gvtrtlkhnmixguwpxzju,
Edge Functions kelasx-ai / kelasx-ai-tamu, PWA, push, performa.
**Aturan dipatuhi:** tidak ada kode diubah, tidak ada migrasi, tidak ada data DB diubah,
tidak ada deploy. Tes endpoint tamu: 2x (batas tugas) — keduanya gagal (lihat F1).
Baseline: `audit-keamanan-supabase-2026-11-21.md`.

## Ringkasan eksekutif

**1 temuan Critical: endpoint tamu KelasX AI sedang DOWN.** Dua tes POST
`kelasx-ai-tamu` (pesan "Halo") gagal total: tes 1 = HTTP 546
`WORKER_RESOURCE_LIMIT` setelah 151,6 dtk; tes 2 (retry) = HTTP 000, tidak ada
respons sama sekali setelah 150 dtk. Tidak ada model yang menjawab — tamu saat ini
tidak mendapat jawaban AI sama sekali. Penyebab paling mungkin: gateway 9Router
tidak merespons (pola yang sama — timeout ~150 dtk — pernah terjadi 24 Nov, tapi
waktu itu retest normal ~12 dtk; kali ini retest pun gagal).

Sisi positif: kill-switch ON, rantai model sama persis dengan baseline, KaTeX
terverifikasi di kode + bundle live, PWA sehat (sw.js v48, manifest + 3 ikon OK,
8 langganan push), homepage cepat.

## Temuan

### F1 — CRITICAL — Endpoint tamu KelasX AI down (2/2 tes gagal)
- **Bukti:** `POST https://gvtrtlkhnmixguwpxzju.supabase.co/functions/v1/kelasx-ai-tamu`
  header apikey + Bearer anon key, body `{"pesan":"Halo"}`.
  - Tes 1 (~18:05 WIB): `HTTP 546`, body
    `{"code":"WORKER_RESOURCE_LIMIT","message":"Function failed due to not having
    enough compute resources (please check logs)"}`, `time_total 151,59 dtk`.
  - Tes 2 (~18:10 WIB, retry — anggaran 2/2 habis): `HTTP 000`,
    `time_total 150,00 dtk`, `TTFB 0` — koneksi timeout tanpa respons apa pun.
- **Reproduce:** jalankan POST yang sama (catatan: kuota tamu 10/hari/IP — 2 sudah
  terpakai dari IP ini; jangan tes berulang dari IP yang sama hari ini).
- **Dampak:** semua pengunjung tamu tidak mendapat jawaban AI. Rantai login
  (`kelasx-ai`) memakai gateway yang sama — kemungkinan ikut terdampak, TAPI
  belum diuji (di luar anggaran tes tugas ini); perlu dicek terpisah.
- **Rekomendasi:** (1) cek status 9Router di dashboard Altare
  (apakah app `9router` Running / restart bila perlu); (2) cek log Edge Function
  `kelasx-ai-tamu` di Supabase Dashboard untuk konfirmasi titik gagal
  (gateway vs function); (3) setelah pulih, tes ulang 1x dengan pesan "Halo"
  dan catat model + waktu respons.

### F2 — HIGH — Tidak ada deadline total: gateway mati menghabiskan seluruh budget worker
- **Bukti:** `supabase/functions/kelasx-ai-tamu/index.ts:55` — `TIMEOUT_MS = 30000`
  per percobaan model (AbortController, baris 274–304); rantai 5 model ⇒ worst case
  ~5×30 dtk ≈ 150 dtk, persis sama dengan 151,6 dtk yang teramati sebelum 546.
  Kill-switch (`ai_aktif`, baris 1462) dan rate limit tamu (baris 1484–1485) berada
  DI ATAS rantai, jadi keduanya lolos — gantungnya terjadi di pemanggilan gateway.
- **Rekomendasi:** tambah deadline total (mis. 60–90 dtk untuk seluruh rantai,
  bukan hanya per model); bila rantai habis, kembalikan error JSON yang bersih
  (502/503 + pesan ramah) sebelum budget worker habis; tambah alerting bila
  `WORKER_RESOURCE_LIMIT` muncul di log.

### F3 — MEDIUM — Render Markdown/KaTeX live tidak bisa dibuktikan saat ini + harness tes hang di VM
- **Bukti (kode + bundle: PASS):** `src/components/PesanMarkdown.tsx` ada dan benar —
  `remark-math` + `rehype-katex`, normalisasi `\[...\]` → `$$...$$` dan
  `\(...\)` → `$...$`, blok kode dilindungi dari normalisasi, TANPA `rehype-raw`
  (tidak ada HTML mentah dari jawaban model). `package.json`: katex ^0.19.1,
  rehype-katex ^7.0.1. Bundle live `index-D7phJCbd.js` mengandung string "katex"
  (4 kemunculan); font KaTeX ada di `dist/assets/`; `src/index.css:1054-1055`
  punya aturan `.katex-display` / `.katex`.
- **Bukti (tes live: INCONCLUSIVE):** `chat-format-test.mjs` tidak selesai di VM ini —
  run 1 gagal `timeout Runtime.evaluate` (CDP 30 dtk); run 2 (setelah membunuh mock
  basi di port 4177) tanpa output apa pun sampai `timeout 240` membunuhnya.
  Penyebab lingkungan, bukan cacat situs. Catatan: mock memakai jawaban kaleng,
  jadi tes harness pun tidak membuktikan render jawaban live — bukti live butuh
  jawaban AI sungguhan, yang saat ini mustahil karena F1.
- **Rekomendasi:** (1) jalankan ulang chat-format-test setelah AI pulih;
  (2) perbaiki harness sesuai rekomendasi audit 21 Nov §2 item 5: bunuh mock basi /
  verifikasi bind / pakai port acak per run (mock basi di 4177 terulang di audit ini).

### F4 — LOW — Bundle JS memakai Cache-Control max-age=600 (10 menit)
- **Bukti:** `curl -sI https://kelasx.my.id/assets/index-D7phJCbd.js` →
  `Content-Length: 1708053`, `Cache-Control: max-age=600`, tanpa `immutable`.
  Aset ber-hash konten (nama file berubah tiap build) seharusnya boleh di-cache lama.
- **Rekomendasi:** untuk `/assets/*` set `Cache-Control: public, max-age=31536000,
  immutable` (di hosting/CDN); halaman HTML tetap no-cache/short-cache.

### F5 — LOW — TTFB homepage ~0,58 dtk
- **Bukti:** `curl https://kelasx.my.id/` → HTTP 200, 3.951 B, `time_total 0,625 dtk`,
  `time_starttransfer 0,583 dtk` (GitHub Pages). Bukan masalah serius untuk situs
  statis, tapi di atas 0,2–0,3 dtk yang ideal.
- **Rekomendasi:** pantau saja; tidak mendesak.

### F6 — INFO — Hal-hal yang terverifikasi SEHAT
- **site_settings (SELECT read-only):** `ai_aktif = "1"` (kill-switch ON);
  `ai_rantai_model = ["openrouter/anthropic/claude-sonnet-5.5",
  "openrouter/anthropic/claude-haiku-5.5",
  "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free",
  "openrouter/nvidia/nemotron-3.5-super-vl:free", "groq/openai/gpt-oss-120b"]`
  — sama persis dengan baseline. Rate limit: harian 30, pengurus 60, tamu 10;
  retensi 90 hari.
- **PWA:** `sw.js` live berisi `VERSI_CACHE = 'kelasx-v48'` (sesuai ekspektasi);
  `manifest.webmanifest`: name/short_name "Kelas X", display standalone,
  theme #0f766e, 3 ikon — ketiganya HTTP 200 (icon-192 77.530 B, icon-512
  429.968 B, icon-maskable-512 253.745 B).
- **Push:** `SELECT count(*) FROM push_subscriptions` = **8** (naik dari 6 pada
  21 Nov — pertumbuhan wajar).
- **Performa bundle:** `index-D7phJCbd.js` 1.708.053 B mentah (~1,63 MB),
  gzip 471.724 B (~461 KB) dengan `Content-Encoding: gzip`; `index.html` live
  memang mereferensikan `index-D7phJCbd.js` (cocok v10.49).
- **Bonus (lapis S3 audit 21 Nov):** `public/sw.js` `notificationclick` sudah
  memvalidasi same-origin (komentar "v10.31 (S3)") — URL eksternal jatuh ke `/`.
  Allowlist di sisi server `send-push` tidak diverifikasi ulang ronde ini.

## Tidak diverifikasi ronde ini (status dari audit 21 Nov tetap berlaku apa adanya)
- Temuan S1 (High, polling insert bypass), S2/S3/S4/S5/S6/S7/S8 (Medium),
  S9–S15 (Low) dari audit 21 Nov — tidak diuji ulang dalam tugas ini; jangan
  anggap sudah diperbaiki maupun masih terbuka berdasarkan audit ini.
- `verify_jwt` live untuk `kelasx-ai` / `kelasx-ai-tamu` — tidak bisa dicek ulang
  (mgmt client hanya menyediakan `list-projects` + `run-sql`; tidak ada nilai
  `verify_jwt` di `supabase/config.toml` lokal).

## Catatan operasional
- Anggaran tes tamu 2/2 terpakai; kuota tamu 10/hari/IP — 2 sudah terpakai dari IP
  audit ini. Tes ulang sebaiknya besok atau dari IP lain, dan cukup 1x.
- Tidak ada secret/key/nilai kredensial yang ditulis di laporan ini.
- Proses tes lokal (mock + headless Chrome sisa) sudah dibersihkan setelah audit.
