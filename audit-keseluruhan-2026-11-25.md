# Audit Keseluruhan — KelasX (kelasx.my.id) — 25 November 2026

**Tanggal:** 25 November 2026 (~11:00–18:35 WIB)
**Auditor:** independen, READ-ONLY — tidak ada kode diubah, migrasi dijalankan, data DB ditulis, atau deploy dilakukan.
**Live yang diaudit:** v10.49 (bundle `index-D7phJCbd.js`, SW `kelasx-v48`), deploy repo `Iksantamfan/kelas-x-demo`, Supabase project `gvtrtlkhnmixguwpxzju`.
**Baseline:** `audit-role-permission-2026-11-21.md` (v10.29, T1–T12) dan `audit-keamanan-supabase-2026-11-21.md` (v10.31, S1–S15, N1–N2).
**Metode:** 3 auditor paralel — (1) keamanan: RLS/policy/RPC/Edge Functions/secret/hCaptcha/9Router; (2) fungsionalitas + data: curl GET live, test harness mock (localhost:4177), SELECT read-only; (3) KelasX AI + PWA + push + performa. Detail per jalur ada di laporan pendukung `audit-kelasx-ai-pwa-2026-11-25.md` (jalur 3). Tidak ada secret/key/nilai kredensial yang ditulis di laporan ini.

## Ringkasan eksekutif

| Severity | Jumlah |
|---|---|
| Critical | 1 |
| High | 2 |
| Medium | 5 |
| Low | 7 |
| Info (terverifikasi sehat / catatan) | 12 |

**3 temuan terpenting:**

1. **CRITICAL — Endpoint tamu KelasX AI sedang DOWN.** Dua tes POST ke `kelasx-ai-tamu` gagal total: HTTP 546 `WORKER_RESOURCE_LIMIT` setelah 151,6 detik, lalu timeout 150 detik tanpa respons. Tamu tidak mendapat jawaban AI sama sekali. Rantai login (`kelasx-ai`) memakai gateway 9Router yang sama dan kemungkinan ikut terdampak (belum diuji). Dugaan kuat: 9Router/Altare tidak merespons — dashboard 9Router juga tidak terjangkau dari VM ini. **Tindakan:** cek/restart app `9Router` di dashboard Altare dan cek log Edge Function; jangan tes ulang dari IP yang sama hari ini (kuota tamu 2/2 sudah habis).
2. **HIGH — Semua 20 path SPA live mengembalikan HTTP 404.** Body-nya tetap `index.html` (via `404.html`), jadi pengguna browser tidak merasakan apa-apa — tetapi mesin pencari, crawler, dan link preview (WA/Telegram) melihat 404 di setiap deep link. Pilihan: terima sebagai keterbatasan GitHub Pages yang terdokumentasi, atau pindah ke Netlify/Vercel dengan SPA fallback 200.
3. **MEDIUM — Signup email/password masih terbuka + 2 akun Auth baru belum diperiksa.** `disable_signup=false`; `auth.users` naik 5 → 7 sejak 21 Nov, identitas 2 akun baru tidak diperiksa. Akun baru tanpa peran tidak bisa berbuat banyak, tetapi permukaan serangan membesar tanpa alasan (desain login adalah Google-only + 1 akun admin). **Tindakan:** set `disable_signup=true`; admin tinjau 2 akun baru itu.

Di luar itu: **tidak ada temuan Critical lain, tidak ada kebocoran secret, tidak ada eskalasi peran yang terbuka.** Semua perbaikan v10.29/v10.31 yang diklaim **terverifikasi berlaku di live**, dan regresi besar-besaran hijau (1398 lulus; 4 gagal tersisa semuanya drift ekspektasi test, bukan bug produk).

---

## 1. Critical

### A1 — Endpoint tamu KelasX AI down (2/2 tes gagal)
- **Bukti:** `POST https://gvtrtlkhnmixguwpxzju.supabase.co/functions/v1/kelasx-ai-tamu`, header apikey + Bearer anon key, body `{"pesan":"Halo"}`.
  - Tes 1 (~18:05 WIB): **HTTP 546**, body `{"code":"WORKER_RESOURCE_LIMIT","message":"Function failed due to not having enough compute resources (please check logs)"}`, `time_total 151,59 dtk`.
  - Tes 2 (~18:10 WIB, retry — anggaran 2/2 habis): **HTTP 000**, `time_total 150,00 dtk`, TTFB 0 — timeout tanpa respons apa pun.
- **Reproduce:** jalankan POST yang sama. Catatan: kuota tamu 10/hari/IP — 2 sudah terpakai dari IP audit ini; jangan tes berulang dari IP yang sama hari ini.
- **Dampak:** semua pengunjung tamu tidak mendapat jawaban AI. Rantai login (`kelasx-ai`) memakai gateway yang sama — kemungkinan ikut terdampak, TAPI belum diuji (di luar anggaran tes).
- **Rekomendasi:** (1) cek status 9Router di dashboard Altare (apakah app `9router` Running / restart bila perlu); (2) cek log Edge Function `kelasx-ai-tamu` di Supabase Dashboard untuk konfirmasi titik gagal (gateway vs function); (3) setelah pulih, tes ulang 1x dengan pesan "Halo" dan catat model + waktu respons. Lihat juga A4 — dashboard 9Router tidak terjangkau dari VM ini, kemungkinan akar masalah yang sama.

## 2. High

### A2 — Semua path SPA live mengembalikan HTTP 404
- **Bukti:** `curl -sI https://kelasx.my.id/pengumuman` → `HTTP/1.1 404 Not Found` (header GitHub.com/Fastly); `diff` body `/pengumuman` vs `/` identik (3951 byte, bundle sama). Berlaku untuk 20/20 path publik yang dicek (`/pengumuman /anggota /jadwal /piket /kas /galeri /materi /tugas /struktur /ulangan /acara /kuis /ai /tentang /panduan /layar /presentasi /kritik-saran /privasi /login`). `404.html` di repo deploy adalah salinan identik `index.html`.
- **Reproduce:** `curl -I https://kelasx.my.id/<path-apa-pun>`.
- **Dampak:** pengguna browser tidak merasakan apa-apa (SPA boot normal via `404.html`), tapi setiap deep link berstatus 404 bagi mesin pencari, link preview (WA/Telegram), crawler, dan klien non-browser; refresh di halaman mana pun juga 404 di level HTTP.
- **Rekomendasi:** GitHub Pages tidak bisa SPA rewrite dengan status 200 — pilihannya (a) terima sebagai keterbatasan yang terdokumentasi (perilaku pengguna tidak berubah), atau (b) pindah hosting ke Netlify/Vercel dengan SPA fallback (`/* /index.html 200`, sesuai preferensi Iksan untuk hosting publik).

### A3 — Tidak ada deadline total: gateway mati menghabiskan seluruh budget worker
- **Bukti:** `supabase/functions/kelasx-ai-tamu/index.ts:55` — `TIMEOUT_MS = 30000` per percobaan model (AbortController); rantai 5 model ⇒ worst case ~5×30 dtk ≈ 150 dtk, persis sama dengan 151,6 dtk yang teramati sebelum 546 di A1. Kill-switch (`ai_aktif`) dan rate limit tamu berada DI ATAS rantai, jadi keduanya lolos — gantungnya terjadi di pemanggilan gateway 9Router.
- **Rekomendasi:** tambah deadline total (mis. 60–90 dtk untuk seluruh rantai, bukan hanya per model); bila rantai habis, kembalikan error JSON bersih (502/503 + pesan ramah) sebelum budget worker habis; tambah alerting bila `WORKER_RESOURCE_LIMIT` muncul di log.

## 3. Medium

### A4 — Dashboard 9Router tidak dapat diverifikasi (tidak terjangkau dari VM ini)
- **Bukti:** `GET http://sg-sgp09.altare.global:25866/api/settings` dari VM ini: **HTTP 000, timeout 10 detik, 0 byte** (diulang 3×; root `/` dan `/api/health` juga 000). DNS resolve berhasil, tapi koneksi tidak pernah tersambung.
- **Catatan:** ini bukan bukti dashboard down — bisa juga rute egress VM ini yang bermasalah — tetapi korelasinya dengan A1 (AI tamu down) perlu dicek dari jalur lain (HP Iksan / Simular Box). Memori mencatat Altare sempat down 22 Nov dan mematikan chatbot ~9 jam.
- **Rekomendasi:** periksa dari jalur lain dan pastikan `Require login` tetap Enable; bila Altare down lagi, pertimbangkan failover Nodaroo yang sudah disiapkan.

### A5 — Pendaftaran email/password masih terbuka + 2 akun Auth baru belum diperiksa
- **Bukti:** `GET /v1/projects/{ref}/config/auth` → `disable_signup=false`; `auth.users` naik 5 → **7** sejak 21 Nov (2 akun baru, identitas tidak diperiksa — hanya hitungan).
- **Dampak:** akun baru tanpa peran tidak bisa berbuat banyak, tapi permukaan serangan membesar tanpa alasan karena desain login adalah Google-only + 1 akun admin.
- **Rekomendasi:** set `disable_signup = true`; admin meninjau 2 akun baru itu (kapan dibuat, provider apa) lalu menonaktifkan yang tidak dikenal.

### A6 — MFA masih 0 + sisa hardening Auth (sebagian dari S6)
- **Bukti:** `auth.mfa_factors` count = 0 (7 users). `password_hibp_enabled = false`, `uri_allow_list` masih berisi `localhost:3000/5173`, `sessions_single_per_user = false`, `sessions_inactivity_timeout = 0`. Kekuatan password admin tetap tidak dapat diverifikasi dari luar.
- **Yang sudah membaik sejak v10.31:** `security_captcha_enabled = true` (dulu false), `password_min_length = 8` (dulu 6), `security_update_password_require_reauthentication = true` (dulu false).
- **Catatan penting:** MFA sudah **DITOLAK Iksan** (memilih CAPTCHA) — jangan aktifkan tanpa persetujuannya. Yang actionable tanpa persetujuan baru: aktifkan HIBP, hapus entri localhost dari allow list bila tidak dipakai dev, pertimbangkan `sessions_single_per_user`.
- **Rekomendasi:** aktifkan HIBP; bersihkan allow list; tinjau ulang MFA hanya bila Iksan berubah pikiran.

### A7 — Backup masih parsial, belum ada prosedur restore teruji (lanjutan S8)
- **Bukti:** snapshot hanya 5 tabel (kas_iuran, kas_transaksi, tugas, materi, kelompok_presentasi; terbaru 20261122). Tidak ada backup profiles, member_logins, allowlist, pengumuman, polling, galeri, site_settings, user_roles, push_subscriptions, kuis, AI. Tidak ada ekspor penuh di luar Supabase dan tidak ada restore yang terdokumentasi/teruji. Materi yang dulu hilang sudah pulih (live 5 baris).
- **Rekomendasi:** snapshot penuh berkala (mis. mingguan, `pg_dump`) ke penyimpanan di luar Supabase + uji restore 1×; dokumentasikan prosedur restore.

### A8 — Profil "odon kalcer" (jabatan "ga ada") sudah klaim login dan ikut terhitung "23 siswa"
- **Bukti:** `SELECT nama, jabatan, role FROM profiles` → `odon kalcer | ga ada | siswa`; `member_logins` JOIN `profiles` → ia salah satu dari 5 yang terikat.
- **Dampak:** 24 profil − Fariz = 23 "siswa", dan salah satunya baris ini; bila ia bukan siswa asli, jumlah siswa sebenarnya 22 dan semua tampilan "23 siswa"/kas 23 baris ikut salah. (Jabatan lelucon lain: Fitrah Al Khafidh Aulia → `wakil presiden ke 14` — kosmetik.)
- **Rekomendasi:** Iksan konfirmasi — bila bukan siswa, hapus barisnya via Dashboard → Anggota (dan lepas ikatan `member_logins`-nya); bila nama samaran siswa asli, perbaiki nama/jabatan ke yang benar. **Jangan hapus tanpa konfirmasi Iksan.**

## 4. Low

### A9 — Seed tes sensitif di /tmp masih ada (lanjutan S15)
- **Bukti:** `/tmp/ks-seed/` masih berisi `member_email_allowlist.json`, `push_subscriptions.json` (endpoint + kunci enkripsi), `profiles.json`, `kas_log.json`, `member_logins.json`; file bertanggal 25 Nov 11:05–11:06 (diregenerasi hari ini). Izin file ketat, gitignored, bukan di repo — risiko rendah, tapi data sensitif keluar dari kontrol akses Supabase.
- **Rekomendasi:** kecualikan kolom sensitif dari seed (atau ganti nilai palsu) dan bersihkan `/tmp/ks-seed/` setelah sesi tes.

### A10 — Render Markdown/KaTeX live belum bisa dibuktikan
- **Bukti (kode + bundle: PASS):** `src/components/PesanMarkdown.tsx` ada dan benar — `remark-math` + `rehype-katex`, normalisasi `\[...\]` → `$$...$$` dan `\(...\)` → `$...$`, blok kode dilindungi dari normalisasi, TANPA `rehype-raw` (tidak ada HTML mentah dari jawaban model). `package.json`: katex ^0.19.1, rehype-katex ^7.0.1. Bundle live `index-D7phJCbd.js` mengandung string "katex" (4 kemunculan); font KaTeX ada di `dist/assets/`; `src/index.css:1054-1055` punya aturan `.katex-display` / `.katex`.
- **Bukti (tes live: INCONCLUSIVE):** `chat-format-test.mjs` tidak selesai di VM ini — run 1 gagal `timeout Runtime.evaluate` (CDP 30 dtk); run 2 (setelah membunuh mock basi di port 4177) tanpa output apa pun sampai `timeout 240` membunuhnya. Penyebab lingkungan, bukan cacat situs. Catatan: mock memakai jawaban kaleng, jadi tes harness pun tidak membuktikan render jawaban live — bukti live butuh jawaban AI sungguhan, yang saat ini mustahil karena A1. Sebagai pembanding, `chat-format-test` jalur fungsionalitas lolos 9/9 dengan jawaban kaleng.
- **Rekomendasi:** jalankan ulang chat-format-test setelah AI pulih.

### A11 — Bundle JS memakai Cache-Control max-age=600 (10 menit)
- **Bukti:** `curl -sI https://kelasx.my.id/assets/index-D7phJCbd.js` → `Content-Length: 1708053`, `Cache-Control: max-age=600`, tanpa `immutable`. Aset ber-hash konten seharusnya boleh di-cache lama.
- **Rekomendasi:** untuk `/assets/*` set `Cache-Control: public, max-age=31536000, immutable`; halaman HTML tetap no-cache/short-cache.

### A12 — TTFB homepage ~0,58 dtk
- **Bukti:** `curl https://kelasx.my.id/` → HTTP 200, 3.951 B, `time_total 0,625 dtk`, `time_starttransfer 0,583 dtk` (GitHub Pages). Bukan masalah serius, tapi di atas 0,2–0,3 dtk yang ideal.
- **Rekomendasi:** pantau saja; tidak mendesak.

### A13 — 4 check fase3-test gagal karena drift ekspektasi test (bukan bug produk)
- **Bukti:** log `/tmp/regresi-1046/kelasx-ai-fase3-test.mjs.log` baris 21, 22, 66, 94 — test meng-hardcode `acara.length === 0`, sementara seed live kini berisi 1 acara **HARI GURU 2026 (Rabu, 25 Nov 2026)** yang ditambahkan 24 Nov. Produk menjawab dengan benar (`Acara: - HARI GURU 2026 (Rabu, 25 November 2026)`).
- **Rekomendasi:** perbarui test — ubah ekspektasi "acara kosong" menjadi skenario acara terisi, atau buat kasus kosong memakai filter tanggal yang memang kosong.

### A14 — Harness rapuh saat run berurutan (mock stale port 4177)
- **Bukti:** run regresi utama 30 suite: 1398 lulus, 8 gagal + 1 suite crash tanpa ringkasan (`kas-mobile-test`, 0 check). Setelah rerun individual (kill mock/chrome stale, port 4177 bebas): `lompat-test` 39/0, `menu-dashboard-test` 42/0, `kas-mobile-test` 11/0, `multi-foto-test` 101/0 — **semua PASS**. Jadi kegagalan run berurutan adalah flakiness harness, bukan bug produk. `kas-mobile-test` crash di startup (`ErrorEvent` WebSocket uncaught, 0 check). Konsisten dengan catatan audit 21 Nov §2 item 5.
- **Rekomendasi:** runner memverifikasi port 4177 bebas sebelum tiap suite (atau pakai port acak per run), dan `kas-mobile-test` diberi handler error WebSocket agar gagal dengan pesan, bukan crash Node.

### A15 — 2 tugas aktif sudah lewat tenggat
- **Bukti:** `Tugas 1-15` (Matematika, tenggat 23 Nov 2026) dan `Kelompok Lari Jarak Jauh` (PJOK, tenggat 24 Nov 2026), keduanya `diarsipkan=false` (hari ini 25 Nov 2026).
- **Rekomendasi:** arsipkan atau perpanjang tenggat dari dashboard; kebersihan data, bukan bug.

## 5. Info — terverifikasi sehat / catatan

- **B1 — RLS 59/59 tabel aktif; tidak ada policy permisif berbahaya.** Semua `USING true`/`WITH CHECK true` hanya di SELECT konten publik (desain), INSERT `kritik_saran` (desain), dan penghitung per-perangkat (T12, diterima). `polling_suara`: hanya 1 policy (SELECT admin) — tulis hanya via RPC `kirim_suara_polling`. `push_subscriptions`: hanya `ALL admin`. `member_logins`: hanya `ALL admin` + SELECT sendiri + UPDATE sendiri (kolom dibatasi — `authenticated` hanya boleh UPDATE `terakhir_aktif`). `profiles`: `ALL admin` + SELECT anon/login. 19 tabel RLS-aktif tanpa policy = deny-all via REST (fail-closed, by design) — termasuk `ai_pesan`, `ai_pemakaian_harian`, `ai_pemakaian_tamu` (hanya service_role lewat Edge Function) dan 14 tabel `*_backup_*` (hanya owner).
- **B2 — Role.** `user_roles` live: hanya 1 baris, role `admin`. Tidak ada admin tak dikenal, tidak ada baris `guru` (akun asli Pak Fariz memang belum dibuat — sesuai rencana). `profiles`: 23× `siswa` + 1× `sekretaris` (total 24 profil). **Fariz** (id `69f44463-…`, jabatan `Wali Kelas`, role `siswa`): **0 baris `user_roles`** — tidak punya hak apa pun lewat `user_roles`. `CHECK profiles_role_check` = hanya `siswa/ketua/sekretaris/bendahara`. Semua fungsi SECURITY DEFINER kunci (`is_admin`, `has_role`, `klaim_nama`, `update_profil_sendiri`, `kirim_suara_polling`, `boleh_kirim_push`) terverifikasi `search_path` terkunci ke `public`. Matriks `src/lib/roles.ts` konsisten dengan RLS.
- **B3 — Edge Functions verify_jwt sesuai ekspektasi (Management API, live):** kelasx-ai true v9; kelasx-ai-tamu **false** v9 (+ rate limit 10/hari per hash IP via RPC `ai_cek_rate_limit_tamu`); send-push true v8 (+ cek peran via RPC `boleh_kirim_push`); tugas-reminder false v6; ulangan-reminder false v2 (keduanya + cek `x-reminder-secret`, fail-closed bila secret kosong); itunes-search true v6.
- **B4 — Tidak ada secret bocor.** Bundle live `index-D7phJCbd.js` (1.708.053 byte): **0 token JWT**, 0 `service_role`/`SUPABASE_SERVICE`/private key. Satu-satunya kecocokan `sb_secret` adalah kode library `supabase-js` sendiri (cek prefix), sama seperti audit v10.31 — bukan nilai secret. Repo deploy: tidak ada `.env` (file maupun riwayat git), grep secret = 0 hasil. `.env` lokal hanya berisi URL + anon key publik (by design). VAPID private key dan `REMINDER_SECRET` hanya di `Deno.env` sisi server.
- **B5 — hCaptcha di /login terverifikasi.** `src/pages/Login.tsx`: komponen `CaptchaLogin` dirender; submit email/password **ditolak bila `captchaToken` kosong**; token dikirim sebagai `captchaToken` ke `signInWithPassword` dan di-reset setelah tiap percobaan (sekali pakai). **Google login TIDAK digerbangi captcha** — disengaja dan didokumentasikan di kode (GoTrue tidak memeriksa captcha di `/authorize`).
- **B6 — Hitung siswa 23: PASS, tidak ada tempat yang menghitung 24.** Semua titik hitung memfilter `jabatan !== 'wali kelas'` (case-insensitive, trim) **sebelum** menghitung: `About.tsx:47-48`, `AnggotaSection.tsx:151-153`, `Kas.tsx:202`, `KasSection.tsx:86`, `Piket.tsx:66`, `Tugas.tsx:170`, `Kuis.tsx:133-136`, `introData.ts:277` (kas intro: dulu Rp480.000, kini Rp460.000). Bundle live memuat logika yang sama (23 kemunculan string `wali kelas`, termasuk bentuk minified). Satu-satunya caveat adalah A8.
- **B7 — Data inti benar:** kas_iuran 2026-11: **23 baris, 23 belum, 0 lunas, min=max=Rp20.000** (total belum Rp460.000); kas_transaksi **0**; jadwal Kamis 13:00–13:40 = **PPKn, Bu Lia** (`jadwal_perubahan` kosong, tidak ada override); pengumuman aktif **2 baris** (`Ujian TANGGAL 30 NOVEMBER`, `UPACARA HARI GURU TANGGAL 25 NOVEMBER`); tugas aktif **2**; galeri **7 foto**; materi **5 baris** (1 diarsipkan `Latihan Soal Teks Anekdot`, 4 aktif — S8 audit lalu "materi live = 0" kini sudah pulih; 3 berjudul `KISI-KISI` duplikat — Info kebersihan data); polling **0 baris** (tidak ada polling aktif).
- **B8 — PWA sehat:** `sw.js` live berisi `VERSI_CACHE = 'kelasx-v48'`; `manifest.webmanifest`: name/short_name "Kelas X", display standalone, theme #0f766e, 3 ikon — ketiganya HTTP 200 (icon-192 77.530 B, icon-512 429.968 B, icon-maskable-512 253.745 B). `SELECT count(*) FROM push_subscriptions` = **8** (naik dari 6 pada 21 Nov — pertumbuhan wajar).
- **B9 — Performa:** bundle `index-D7phJCbd.js` 1.708.053 B mentah (~1,63 MB), gzip 471.724 B (~461 KB); `index.html` live memang mereferensikan `index-D7phJCbd.js` (cocok v10.49); homepage 3.951 B.
- **B10 — Kuis sepenuhnya via RPC.** `kuis_jawaban` tanpa policy INSERT dan `kuis_soal` SELECT pengelola-only terlihat aneh, tapi klien (`src/lib/kuis.ts`) memakai RPC `daftar_kuis`/`ambil_soal_kuis`/`kirim_jawaban_kuis`/`hasil_kuis_saya` — server-side scoring. Bukan temuan.
- **B11 — `member_logins` live = 5 adalah normal, bukan temuan.** Terikat: Iksan Maulana, Muhammad Ragil, Septa Hafidz, Zahrotul Sita (sekretaris), dan `odon kalcer` (lihat A8). Ekspektasi "HARUS 0" hanya benar untuk **seed** (dump-seed.py memang mengosongkannya); live 5 adalah pertumbuhan normal sejak audit 21 Nov (saat itu 3 terikat). Probe REST anon → `[]` (benar). Imam Cahyadi (jabatan `Ketua Kelas`) **belum klaim nama / belum login** — promosi ketua di DB juga masih `role=siswa` (sama seperti Dafa `Sekretaris`, Khanza/Padma `Bendahara` — jabatan ada, role DB belum dipromosikan). Konsisten dengan rencana, bukan temuan baru.
- **B12 — Routing lengkap.** `/login` ada; `/pilih-nama` dan `/profil` juga ada. Semua `/dashboard/*` ada, masing-masing dibungkus `DashboardRoute` (`/dashboard`, pengumuman, jadwal, materi, tugas, arsip, anggota, galeri, piket, kas, ulangan, acara, kuis, statistik, struktur, tautan, aturan, polling, kritik-saran, plus `/dashboard/admin` dan `/dashboard/pengaturan` yang dilapisi `AdminRoute`). Catch-all `*` → redirect `/`. Menu dashboard (21 item, 4 seksi) semuanya punya rute yang cocok; menu-dashboard-test 42/42 PASS.

## 6. Regresi vs audit v10.29 (T1–T12) dan v10.31 (S1–S15, N1–N2)

| Temuan lama | Status 25 Nov 2026 | Bukti |
|---|---|---|
| T1 Kritis — eskalasi via member_logins | ✅ beres | Tanpa policy INSERT; trigger `member_logins_kunci_identitas` aktif; `authenticated` hanya UPDATE kolom `terakhir_aktif` |
| T2 — send-push tanpa cek peran | ✅ beres | v8 live; kode cek `boleh_kirim_push`; kartu "Tes notifikasi" admin-only |
| T3 — email_google dibaca anon | ✅ beres | Kolom tidak ada lagi di `profiles`; probe anon → 42703 |
| T4/S1 — manipulasi/insert suara polling | ✅ beres | `polling_suara` 1 policy (SELECT admin); RPC `kirim_suara_polling` (validasi ditutup/tenggat/opsi + `FOR UPDATE`, S10 ikut tertutup); trigger `polling_suara_validasi`; klien pakai RPC |
| T5 — push_subscriptions UPDATE anon | ✅ beres | Hanya policy `ALL admin`; tulis via RPC |
| T6 — bucket galeri terbuka | ✅ beres | Upload/hapus admin/sekretaris |
| T7 — peran tidak langsung berlaku | ✅ beres (kode) | Refresh peran saat `focus`/`visibilitychange` |
| T8 — bucket lampiran terbuka | ✅ beres | Upload admin/sekretaris/ketua |
| T9 — form kelompok presentasi untuk ketua | ✅ beres | `bolehKelolaKelompok` sekretaris saja |
| T10 — tombol arsip ketua yang 403 | ✅ beres | Jenis arsip dibatasi per peran |
| T11 — foto profil anggota lain | ✅ beres | `update_profil_sendiri` cek folder sendiri/galeri |
| T12 — penghitung per-perangkat | ✅ mitigasi diterima | PK per-perangkat; spam hitungan tetap mungkin by design |
| S2 — foto-anggota lintas folder | ✅ beres | Policy `foto-anggota upload folder sendiri` live |
| S3 — send-push URL arbitrer | ✅ beres | `urlBoleh()` allowlist kelasx.my.id + path relatif; rate limit 60/jam/pemanggil; SW `notificationclick` validasi same-origin |
| S4 — upsert_push_subscription anon | ✅ beres | Host allowlist FCM/Mozilla/Apple, 5/jam/endpoint, cap 100 langganan |
| S5 — materi.link_url javascript: | ✅ beres | CHECK `materi_link_url_https` live (`https://%`); `tautan`/`galeri` juga ter-CHECK |
| S6 — postur Auth lemah | ⚠️ sebagian | Membaik: CAPTCHA on, min. 8, re-auth on. Sisa: A5 + A6 |
| S7 — tanpa batas MIME/ukuran | ✅ beres | Semua bucket ada allowlist MIME + size limit (5 MB gambar, 10 MB materi) |
| S8 — backup tidak memadai | ⚠️ sebagian | Materi live pulih (5 baris, dulu 0); snapshot 20261122 ada untuk 5 tabel. Sisa: A7 |
| S9 — T1 hanya dijaga trigger | ✅ beres | Grant kolom terverifikasi |
| S10 — race double-vote | ✅ beres | `FOR UPDATE` di RPC kirim suara |
| S11 — catatLog dead code | ✅ beres | `catatLog` tidak ada lagi di `Kas.tsx` |
| S12 — klaim_nama anon | ✅ beres | `has_function_privilege('anon', klaim_nama, EXECUTE) = false` |
| S13 — inkonsistensi galeri/DELETE | ✅ beres | DELETE admin untuk `foto-anggota`+`lampiran`; tabel `galeri` kini admin+sekretaris |
| S14 — update_profil_sendiri tanpa batas | ✅ beres | Def live: foto ≤512, lagu ≤1024, JSON lagu divalidasi |
| S15 — seed tes sensitif di /tmp | ❌ masih terbuka | Lihat A9 |
| N1 — drift file-vs-live | ✅ beres | Migrasi 039 memuat `profiles select anon` |
| N2 — keputusan privasi | ✅ diputuskan | Opsi C: no_hp/sosmed/kas per anak tetap publik (keputusan Iksan) |

**Suite regresi (mock harness):** run utama 30 suite: **1398 lulus, 8 gagal** awal; setelah rerun individual hanya **4 gagal tersisa — semuanya drift ekspektasi test (A13), bukan bug produk**. `intro-test` 89/0, `chat-format-test` 9/9, `audit-keamanan-test` 86/86, `audit-role-test-v2` 79/79, `audit-role-test-extra` 34/34, `audit-role-ui-test` 20/20, `menu-dashboard-test` 42/42.

**Fitur baru sejak v10.31 (spot-check):** cover tugas/materi + multi-foto (multi-foto-test 101/0), kuis via RPC server-side scoring (B10), statistik (rute dashboard ada), intro r3 2D-only (intro-test 89/0), chat-format Markdown/KaTeX (kode + bundle PASS, render live belum terbukti — A10), wali kelas di /anggota (23-count PASS — B6).

## 7. Yang tidak dapat dipastikan (bukan temuan — batas audit ini)

- Dashboard 9Router (requireLogin/tunnel) — host tidak terjangkau dari VM ini (A4).
- Apakah ada penyalahgunaan historis (broadcast push / klaim nama di masa lalu) — tidak ada audit trail untuk `member_logins`/`send-push`/`polling_suara`.
- Perilaku live `send-push` sebagai siswa tidak diuji (akan mengirim push sungguhan); bukti berupa kode v8 + RPC + konfigurasi live.
- Overwrite file `foto-anggota` via `upsert=true` tidak diuji live (tidak ada policy UPDATE pada bucket itu — seharusnya ditolak; semantik upsert Storage belum terverifikasi eksekusi).
- Render Markdown/KaTeX live dengan jawaban AI sungguhan (terhalang A1).
- Rantai login KelasX AI (`kelasx-ai`) tidak dites (gateway sama dengan A1; kemungkinan ikut terdampak).
- Flag lama `update_profil_sendiri` yang punya anon di live ACL (fails closed di dalam fungsi; sudah ditanyakan ke Iksan 22 Nov 2026, belum dijawab) — **tidak diverifikasi ulang ronde ini**, dibawa sebagai catatan terbuka; jangan diperbaiki tanpa persetujuan Iksan.

## 8. Prioritas perbaikan

| # | Perbaikan | Kenapa |
|---|---|---|
| 1 | Cek/restart 9Router di Altare + cek log Edge Function `kelasx-ai-tamu`; tes ulang 1x setelah pulih | A1 (Critical) — AI tamu down |
| 2 | Tambah deadline total rantai AI (60–90 dtk) + error JSON bersih + alerting | A3 (High) — mencegah 150 dtk hang |
| 3 | Terima 404 SPA sebagai keterbatasan terdokumentasi, ATAU pindah ke Netlify/Vercel + SPA fallback 200 | A2 (High) — SEO/preview |
| 4 | Set `disable_signup = true`; tinjau 2 akun Auth baru; aktifkan HIBP; hapus localhost dari allow list | A5 + A6 (Medium) — postur Auth |
| 5 | Verifikasi dashboard 9Router dari jalur lain (HP/Simular Box) — pastikan `Require login` Enable | A4 (Medium) — kemungkinan akar A1 |
| 6 | Snapshot penuh berkala (`pg_dump`) + uji restore 1× | A7 (Medium) — backup |
| 7 | Iksan konfirmasi profil `odon kalcer` (hapus/perbaiki atau biarkan) | A8 (Medium) — hitung 23 siswa |
| 8 | Bersihkan/redaksi seed `/tmp/ks-seed/`; perbarui ekspektasi fase3-test; perbaiki kerapuhan harness; arsipkan 2 tugas lewat tenggat | A9, A13, A14, A15 (Low) |

**Kesimpulan:** website **layak dipakai internal**; tidak ada temuan yang mengharuskan website dimatikan. Yang paling mendesak adalah memulihkan KelasX AI (A1) — kemungkinan besar cukup dengan restart 9Router di Altare.
