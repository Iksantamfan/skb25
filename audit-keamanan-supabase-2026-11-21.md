# Audit Keamanan Komprehensif — KelasX (kelasx.my.id, Supabase)

**Tanggal:** 21 November 2026 (±23:40–00:30 WIB)
**Auditor:** Mulyono + 2 auditor pendukung (audit kode & tes mock) — READ-ONLY
**Ruang lingkup:** Supabase project `gvtrtlkhnmixguwpxzju` + implementasi aktual (kode `~/workspace/kelas-website`, migrasi 001–034, Edge Functions, konfigurasi Auth, Storage, backup)
**Aturan yang dipatuhi:** tidak ada kode diubah, tidak ada database diubah, tidak ada data dihapus/dimodifikasi, RLS tidak dinonaktifkan, tidak ada secret key atau data pribadi siswa yang ditampilkan dalam laporan (bukti berupa jumlah baris, nama policy/fungsi, dan nilai yang dimask).

**Metode:**
- Baca langsung dari database live (read-only, SELECT): `pg_tables`, `pg_policies` (156 policy), `pg_proc` (14 fungsi SECURITY DEFINER + definisi lengkap), `pg_constraint`/`pg_indexes`, `pg_trigger`, `storage.buckets` + policy Storage, `cron.job`, `auth.users` (hitung saja), `auth.mfa_factors` (hitung saja).
- Konfigurasi Auth via Management API (`GET /v1/projects/{ref}/config/auth`) dan Edge Functions (`GET .../functions/{nama}`).
- Probe REST GET dengan anon key (hanya memastikan terbaca/tidak + nama kolom + jumlah baris — isi data pribadi TIDAK disimpan/ditampilkan).
- Baca kode: `src/lib/roles.ts`, `src/context/AuthContext.tsx`, semua halaman dashboard, `src/lib/push.ts`, `src/lib/memberLogin.ts`, `src/components/sections/PollingSection.tsx`, `public/sw.js`, ketiga Edge Function, migrasi 001–034.
- Pemindaian secret: grep seluruh repo + `dist/` + repo deploy publik `kelas-x-demo` (termasuk riwayat git) untuk `service_role`, `sb_secret`, dan token JWT.
- Tes mock (harness `.test-harness/`) untuk re-probe T1–T12 — lihat §2.

**Konteks:** audit ini adalah tindak lanjut audit role & permission sebelumnya (`audit-role-permission-2026-11-21.md`, temuan T1–T12) yang diklaim sudah diperbaiki di v10.29 (migrasi 034, live 2026-11-21 ~23:30 WIB). Audit ini TIDAK mengulang audit itu dari nol — perbaikan T1–T12 diverifikasi ulang dari live (§1), lalu fokus ke 10 area yang belum tercakup penuh (§3–§12) plus temuan baru (§13).

---

## Ringkasan eksekutif

**Tidak ada temuan Critical.** Perbaikan v10.29 (T1–T12) **terverifikasi masih berlaku di live** — celah eskalasi peran (T1), broadcast push tanpa peran (T2), dan kebocoran email (T3) sudah tertutup di tingkat policy/RPC/trigger/fungsi live, bukan hanya di file.

Namun audit menemukan **1 temuan High dan 7 temuan Medium yang baru**, semuanya terbukti dari implementasi aktual:

| # | Temuan | Risiko |
|---|---|---|
| S1 | Insert suara polling langsung via REST melewati SEMUA validasi (polling ditutup, tenggat lewat, opsi milik polling lain) | **High** |
| S2 | Bucket `foto-anggota` masih bisa di-upload siapa pun yang login, ke folder siapa pun, file apa pun | **Medium** |
| S3 | `send-push` menerima URL arbitrer tanpa allowlist/rate limit; service worker membukanya tanpa validasi | **Medium** |
| S4 | `upsert_push_subscription` bisa dipanggil anon tanpa batas — banjir baris + menerima semua broadcast | **Medium** |
| S5 | `materi.link_url` bisa berisi `javascript:` — stored XSS saat diklik (berpotensi mencuri sesi admin) | **Medium** |
| S6 | Postur Auth admin lemah: signup terbuka, tanpa MFA, tanpa CAPTCHA, kebijakan password lemah | **Medium** |
| S7 | Tidak ada batas MIME/ukuran file di SEMUA bucket (5 bucket publik) — hosting konten arbitrer | **Medium** |
| S8 | Strategi backup tidak memadai + sudah terjadi satu kehilangan data (materi live = 0, hanya ada di backup) | **Medium** |
| S9–S15 | Delapan temuan Low (lihat §13) | **Low** |
| N1–N2 | Dua hal NEEDS REVIEW (drift file-vs-live; data publik yang keputusannya masih tertunda) | **NEEDS REVIEW** |

**Kesimpulan singkat:** KelasX **layak digunakan secara internal** dengan syarat S1 dan S5 diperbaiki dulu (keduanya menyangkut integritas/keamanan konten yang diklik/dipakai semua anak), lalu S2–S4 dan S6–S8 menyusul. Tidak ada temuan yang mengharuskan website dimatikan. Detail kesimpulan di §15.

---

## 1. Verifikasi ulang perbaikan v10.29 (T1–T12) — masih berlaku di live

Semua pengecekan di bawah dilakukan terhadap **database live** (bukan hanya file), 21 Nov 2026 ~23:40–00:15 WIB.

| Temuan | Status | Bukti live |
|---|---|---|
| T1 Kritis — eskalasi peran via `member_logins` | ✅ **PASS** | Policy `member_logins` live: hanya `ALL admin`, `SELECT sendiri (user_id = auth.uid())`, `UPDATE sendiri (user_id = auth.uid())` — **tidak ada policy INSERT untuk authenticated**. Trigger `member_logins_kunci_identitas` BEFORE UPDATE **ada dan aktif** (menolak perubahan `member_id`/`user_id`/`email` oleh non-admin, mengizinkan `terakhir_aktif`). UNIQUE `member_id` + UNIQUE `user_id` terverifikasi di `pg_constraint`. |
| T2 Tinggi — `send-push` tanpa cek peran | ✅ **PASS** | Fungsi live **v6, verify_jwt true, ACTIVE**. Kode `send-push/index.ts:99-126` memanggil RPC `boleh_kirim_push` sebagai pemanggil; `boleh_kirim_push()` = `is_admin() OR has_role('ketua') OR has_role('sekretaris')`. Kartu "Tes notifikasi" admin-only (`Dashboard.tsx:199-202`). Sisa: S3 (URL/rate limit). |
| T3 Tinggi — `email_google` dibaca anon | ✅ **PASS** | Probe anon `select=email_google` → **42703 "column profiles.email_google does not exist"**. Tabel baru `member_email_allowlist` punya 1 policy: `ALL admin` saja. View `admin_email_google` berfilter `is_admin()`; probe anon → `[]`. |
| T4 Tinggi — manipulasi suara polling | ⚠️ **SEBAGIAN (lihat S1)** | Yang tertutup: kolom `user_id` ada; partial unique index `polling_suara_satu_akun (polling_id, user_id, opsi_id) WHERE user_id IS NOT NULL` ada; policy INSERT login menuntut `user_id = auth.uid()`; SELECT admin-only; tidak ada policy DELETE; trigger `polling_suara_cek_tunggal` ada; `device_id` tidak dikembalikan ke klien. Yang **belum tertutup: jalur insert langsung** (S1). |
| T5 Tinggi — `push_subscriptions` UPDATE anon | ✅ **PASS** | Policy live: hanya `ALL admin` (1 policy). Tulis hanya via RPC `upsert_push_subscription` / `hapus_push_subscription` (validasi panjang, `ON CONFLICT (endpoint)`). 6 langganan lama utuh. Sisa: S4 (RPC anon tanpa batas). |
| T6 Sedang — bucket `galeri` terbuka | ✅ **PASS** | Policy Storage live: upload/delete/update `galeri` = admin ATAU sekretaris; baca publik. |
| T7 Sedang — peran tidak langsung berlaku | ✅ **PASS (kode)** | `AuthContext.tsx:200-233` refresh peran saat `focus`/`visibilitychange` (throttle 60 dtk) + saat masuk `/dashboard`; grace 1,5 dtk di `DashboardRoute` (`App.tsx:86-107`). Perilaku live tidak diuji langsung (butuh 2 sesi), tetapi server (RLS) memang membaca peran saat ini setiap query. |
| T8 Rendah — bucket `lampiran` terbuka | ✅ **PASS** | Policy Storage live: upload `lampiran` = admin/sekretaris/ketua. (Tidak ada policy DELETE — file yatim tidak bisa dihapus via API; lihat S13.) |
| T9 Rendah — ketua lihat form kelompok presentasi | ✅ **PASS (kode)** | `Tugas.tsx:69-70` memakai `bolehKelolaKelompok = can(roles, 'kelompok_presentasi')` (sekretaris saja). |
| T10 Rendah — ketua lihat tombol arsip yang 403 | ✅ **PASS (kode)** | `Arsip.tsx:34` jenis arsip hanya `tugas | materi | presentasi`, restore/hapus mengikuti `bolehTugas`/`bolehMateri`/`bolehPresentasi`. |
| T11 Rendah — foto profil dari URL anggota lain | ✅ **PASS** | `update_profil_sendiri` (definisi live): foto diterima hanya bila tidak berubah, atau URL `foto-anggota/<member_id>/...` milik sendiri, atau URL yang ada di tabel `galeri`. |
| T12 Rendah — penghitung per-perangkat bisa di-spam | ✅ **PASS (mitigasi sudah ada)** | PK `(tugas_id, device_id)` dan `(pengumuman_id, device_id)` terverifikasi di `pg_constraint`; upsert idempotent di klien. Spam hitungan tetap mungkin secara desain (tanpa akun) — diterima. |

**Catatan verifikasi:** pernyataan "PASS" di atas berarti perbaikannya ada dan berlaku di live pada saat audit. Satu pengecualian metodologis: `send-push` sebagai siswa TIDAK dipanggil live (akan mengirim push sungguhan); buktinya adalah kode v6 + RPC `boleh_kirim_push` + konfigurasi live. Tes mock untuk T1–T12 ada di §2.

---

## 2. Verifikasi mock (T1–T12) — hasil tes harness

**Metode:** tes terhadap mock harness (localhost, tidak menyentuh DB live) + baca kode/migrasi + probe REST GET anon key ke live (hitung baris saja, tanpa isi data pribadi). File tes baru: `.test-harness/audit-role-test-extra.mjs` (31 cek; mock isolasi port 4178).

| Tes | Hasil |
|---|---|
| `audit-role-test-v2.mjs` (T1–T12 + regresi) | **75/75 PASS** (dijalankan 2×) |
| `audit-role-ui-test.mjs` (T7/T9/T10/kartu Tes notifikasi) | **20/20 PASS** |
| `audit-role-test-extra.mjs` (baru: race klaim, anon reads, storage siswa, eskalasi role) | **31/31 PASS** |
| `audit-role-test.mjs` (lama, v10.28) | 9/11 — 2 FAIL-nya **justru bukti perbaikan**: file ini ditulis untuk *mendemonstrasikan* eksploitasi T1 (PATCH member_id diterima + eskalasi berhasil); kini keduanya gagal karena celah tertutup. File ini sudah usang dan menyesatkan bila dijalankan apa adanya. |

**Tabel per T1–T12 (mock):** semua **LULUS** — T1 (PATCH member_id → 400 trigger; POST member_logins langsung → 403; PATCH email → 400; heartbeat terakhir_aktif → 200; klaim via RPC jalan; admin masih bisa perbaiki ikatan); T2 (siswa & bendahara panggil send-push → 403; sekretaris/ketua/admin → 200); T3 (anon GET profiles tanpa email_google; probe live: anon GET profiles 23 baris, 0 mengandung email_google; `select=id,email_google` → 400 "column does not exist"); T4 (vote ganda akun sama → 400/409; vote dengan user_id orang lain → 403; DELETE langsung → 403; GET mentah siswa → kosong); T5 (anon POST/PATCH push_subscriptions → 403 termasuk PATCH massal tanpa filter; upsert/hapus via RPC → 200); T6 (siswa upload/hapus galeri → 403; sekretaris & admin → 200; ketua upload galeri → 403); T7 (siswa masuk /dashboard dilempar; setelah promosi, ketua masuk /dashboard **tanpa reload** + entri Dashboard muncul; jalur focus/visibilitychange hanya terverifikasi dari kode, bukan simulasi ganti tab); T8 (siswa & bendahara upload lampiran → 403; sekretaris & ketua → 200); T9 (ketua tidak melihat "Tambah kelompok"; sekretaris melihat); T10 (ketua tidak melihat "Pulihkan" di Arsip presentasi tapi tetap melihat di Arsip tugas); T11 (foto anggota lain → 400; foto folder sendiri → 200; foto galeri sah → 200; URL arbitrer → 400); T12 (centang/baca ganda → 409 PK; pertama → 201).

**Race klaim ganda:** klaim kedua atas nama yang sudah terikat → ditolak (400), hanya 1 baris `member_logins` tersimpan; akun sudah terikat klaim nama lain → ditolak; klaim nama ber-allowlist dengan email lain → `EMAIL_TIDAK_TERDAFTAR`. **Batas mock (jujur): race sesungguhnya TIDAK dapat diuji di mock** (mockUser satu variabel global, Node single-threaded) — perlindungan race di live bertumpu pada UNIQUE `member_id`/`user_id` + handler `unique_violation` di `klaim_nama`, keduanya terverifikasi dari teks migrasi, bukan eksekusi.

**Anon reads (jumlah baris saja):** mock = live untuk semua tabel yang bermakna — `profiles` 23 (publik), `kas_iuran` 23 (publik), `member_logins`/`push_subscriptions`/`user_roles`/`polling_suara`/`member_email_allowlist`/`admin_email_google` → 0; `nama_tersedia` live 20 (23 − 3 terikat, konsisten dengan 3 anggota yang sudah klaim). Dua sel mock tidak bermakna: `kas_transaksi` dan `kritik_saran` (seed kosong).

**Storage sebagai siswa (login):** galeri/lampiran/materi/foto upload/hapus → 403. `foto-anggota` folder sendiri → 200. **Siswa upload ke folder foto-anggota anggota LAIN → 200** — setia dengan policy live 006 (hanya cek login). **Siswa hapus file anggota lain → 200 di mock, TETAPI live tidak punya policy DELETE untuk `foto-anggota`** sehingga live menolak — mock lebih permisif di sini; hapus lintas-folder BUKAN risiko live. Upload lintas-folder adalah risiko live yang nyata (S2).

**Siswa ubah role sendiri:** PATCH `profiles.role`/`profiles.nama` → 403; POST/PATCH `user_roles` → 403. Semua tertutup.

**Ketidaksesuaian mock-vs-live yang ditemukan (catatan harness):**
1. `kritik_saran` tidak difilter mock — seandainya seed berisi baris, anon akan melihatnya di mock, padahal live SELECT hanya admin. Saat ini tak teruji karena seed 0 baris.
2. DELETE `lampiran`: mock mengizinkan sekretaris/ketua (200); live **tidak punya policy DELETE** → live menolak semua (kecuali service role). Mock lebih permisif.
3. DELETE `foto-anggota`: mock mengizinkan user login mana pun (200); live tidak punya policy DELETE → live menolak. Mock lebih permisif.
4. Default bucket tak dikenal di mock permisif (`peran !== 'anon'`); live deny-by-default (tanpa policy = tolak).
5. Harness rapuh — mock basi di port 4177: tes tidak memverifikasi bind; mock dari run sebelumnya yang tertinggal tetap melayani state termutasi. Disarankan tiap tes kill/buktikan port bebas dulu, atau pakai port acak per run.
6. `audit-role-test.mjs` (v10.28) usang — 2 ceknya mengharapkan eksploitasi T1 berhasil; sebaiknya dipensiunkan/diganti v2.
7. Jalur focus/visibilitychange T7 hanya terverifikasi dari kode, bukan simulasi ganti tab end-to-end.

**Kesimpulan §2:** semua perbaikan T1–T12 terverifikasi berlaku di mock, dan T3 terkonfirmasi tertutup di live. Tidak ada temuan GAGAL pada perbaikan v10.29. Satu-satunya risiko residual nyata dari tes ini adalah upload foto-anggota lintas folder (policy 006, di luar cakupan T1–T12).

---

## 3. Area 1 — RLS seluruh tabel

**Nama komponen:** Row Level Security, 40 tabel skema `public` + 5 bucket Storage.

**Temuan:**
- RLS **aktif di 40/40 tabel** (`pg_tables`, `rowsecurity = true`, 0 tabel tanpa RLS). Total **156 policy** (141 `public` + 15 `storage`).
- **Tidak ada tabel tanpa policy sama sekali** — tabel dengan policy paling sedikit: `member_email_allowlist` (1, admin-only), `push_subscriptions` (1, admin-only), `reminder_log` (1, admin-only). RLS aktif tanpa policy = deny-all (fail-closed).
- **Pertahanan berlapis yang bagus:** event trigger `rls_auto_enable()` (SECURITY DEFINER) otomatis mengaktifkan RLS pada SETIAP tabel baru yang dibuat di skema `public` — tabel baru tidak bisa lolos tanpa RLS.
- Policy permisif `USING=true`/`WITH CHECK=true` yang ditemukan semuanya berada di tempat yang memang didesain publik atau tanpa akun: SELECT anon/authenticated pada tabel konten publik (pengumuman, jadwal, tugas, materi, galeri, kas_iuran, polling, profil, dsb.); INSERT `kritik_saran` untuk siapa saja (sesuai desain — siapa saja boleh mengirim kritik); INSERT/DELETE `tugas_selesai_perangkat` dan INSERT `pengumuman_baca` untuk anon (penghitung per-perangkat tanpa akun, sesuai desain, T12).
- **Tidak ditemukan** policy UPDATE/DELETE permisif pada tabel sensitif (member_logins, member_email_allowlist, push_subscriptions, user_roles, profiles, kas_*).
- Satu anomali traceability (lihat N1): policy `"profiles select anon"` ada di live tetapi pernyataan pembuatannya **tidak ada di file migrasi mana pun**.

**Tingkat risiko:** Low (untuk kondisi saat ini).
**Bukti teknis:** `pg_tables` (40/40 `rowsecurity=true`); `pg_policies` 156 baris; `rls_auto_enable()` event trigger; `profiles` live = 3 policy (`ALL admin`, `SELECT anon`, `SELECT login`) vs file migrasi 001 hanya memuat `SELECT login` + `ALL admin` (grep `profiles select` di `supabase/migrations/*.sql`).
**Rekomendasi:** tidak ada perbaikan darurat. Tambahkan pengecekan berkala (mis. query `pg_tables` + `pg_policies` tiap rilis) agar drift file-vs-live seperti N1 terdeteksi; pertimbangkan skrip yang membandingkan policy live dengan migrasi.
**Status:** PASS (dengan catatan N1).

---

## 4. Area 2 — Kebocoran SUPABASE_SERVICE_ROLE_KEY ke frontend

**Nama komponen:** Secret handling — `.env`, bundle frontend, repo deploy publik, Edge Functions, riwayat git.

**Temuan:** **Tidak ditemukan kebocoran.**
- `.env` lokal hanya berisi 2 kunci: `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` (anon key publik, `sb_publishable_...`, memang didesain untuk frontend). **Tidak ada** service_role key di `.env`.
- `.gitignore` memuat `.env` dan `dist/`; `.env` **tidak pernah ter-commit** di repo kelas-website (`git log --all -- .env` = 0) maupun di repo deploy `kelas-x-demo` (0).
- Bundle `dist/assets/index-DEs3tg7x.js` (1,16 MB): **0 token JWT** (`eyJ...`) di dalamnya. Satu-satunya kecocokan string `sb_secret` adalah kode library `supabase-js` sendiri (`e.startsWith('sb_secret_')` — pengecekan prefix di dalam library, bukan nilai secret). Tidak ada string `service_role` / `SUPABASE_SERVICE_ROLE` di bundle.
- Repo deploy publik `kelas-x-demo` (GitHub Pages): satu-satunya kecocokan di seluruh riwayat git adalah file bundle yang sama (string library di atas). Tidak ada secret di `index.html`, `sw.js`, `manifest.webmanifest`, `llms.txt`, `robots.txt`, `sitemap.xml`.
- Edge Functions memakai `SUPABASE_SERVICE_ROLE_KEY` hanya via `Deno.env` di sisi server (`send-push/index.ts`, `tugas-reminder/index.ts`); tidak ada secret di `src/` atau `public/` (grep `VAPID_PRIVATE` / `REMINDER_SECRET` / `x-reminder-secret` di `src/` + `public/` = kosong; yang ada di klien hanya VAPID **public** key, sesuai desain).
- Satu catatan: anon key memang publik dan sengaja — keamanannya sepenuhnya bergantung pada RLS (yang terverifikasi aktif, §3). Itu desain Supabase yang benar, bukan kebocoran.

**Tingkat risiko:** Low.
**Bukti teknis:** isi `.env` (nama kunci saja); `git log --all -- .env` (0 commit); pemindaian Python atas 2 bundle (0 JWT, 1 kecocokan `sb_secret` = kode library); grep repo deploy.
**Rekomendasi:** tidak ada. Opsional: tambahkan pemindaian secret otomatis (mis. `gitleaks`) ke proses deploy sebagai jaring pengaman.
**Status:** PASS.

---

## 5. Area 3 — Validasi role & permission di sisi server

**Nama komponen:** Penegakan peran server (RLS + RPC + Edge Function) vs gating UI.

**Temuan:**
- **Semua jalur tulis dashboard terbukti dilindungi di server** (audit kode + teks policy live): pengumuman/jadwal/piket/tugas/materi (ketua/sekretaris), kas (bendahara), tautan/aturan/polling (sekretaris), galeri (admin), anggota/peran/allowlist (admin), pengaturan (admin), kritik-saran (admin baca, siapa saja insert). **Tidak ditemukan satu pun jalur tulis yang HANYA digate di UI.**
- `DashboardRoute`/`AdminRoute` + penyembunyian menu konsisten dengan RLS (manipulasi URL tidak membuka data — RLS yang menolak).
- Pengecualian yang diketahui dan diterima: `set_status_kelompok_presentasi` sengaja tanpa cek auth (aturan guru); `kritik_saran` INSERT untuk siapa saja (desain); penghitung per-perangkat (desain).
- **Celah baru di area ini:** jalur insert suara polling langsung (S1, §13) — policy INSERT `polling_suara` tidak memeriksa status polling/kepemilikan opsi, sehingga validasi `ubah_suara_polling` bisa dilewati.

**Tingkat risiko:** Medium (karena S1).
**Bukti teknis:** `pg_policies` (141 policy public); audit kode `src/pages/*.tsx` vs migrasi 001/011/013/014/030/034; `PollingSection.tsx:85-93` (insert langsung).
**Rekomendasi:** perbaiki S1 (pindahkan insert suara pertama ke RPC atau tambah trigger validasi). Di luar itu tidak ada perbaikan.
**Status:** NEEDS REVIEW (karena S1).

---

## 6. Area 4 — Keamanan proses klaim profil siswa

**Nama komponen:** RPC `klaim_nama`, tabel `member_logins` + `member_email_allowlist`, trigger `member_logins_kunci_identitas`.

**Temuan:**
- `klaim_nama` (definisi live, SECURITY DEFINER, `search_path` dikunci): mengambil email dari `auth.users WHERE id = auth.uid()` (sisi server, tidak bisa dipalsukan klien); menolak bila belum login; menolak bila akun sudah terikat; menolak bila anggota tidak ditemukan; memeriksa allowlist (`member_email_allowlist`) dengan perbandingan case-insensitive dan hanya menolak bila allowlist terisi DAN berbeda; INSERT lalu menangkap `unique_violation` menjadi pesan ramah.
- **Race condition tertutup oleh constraint, bukan lock:** tidak ada `SELECT ... FOR UPDATE`, tetapi UNIQUE `member_id` + UNIQUE `user_id` (terverifikasi di `pg_constraint`) membuat dua klaim bersamaan atas nama yang sama berakhir satu menang/satu gagal; tes mock mengonfirmasi tidak ada skenario dua klaim berhasil.
- **Klaim tanpa login Google tidak mungkin secara fungsional:** anon bisa memanggil RPC (default `EXECUTE TO PUBLIC`), tetapi fungsi raise `'Tidak login'` karena `auth.uid()` null. Lebih rapi bila ditambah `REVOKE EXECUTE ... FROM anon` (S12, Low).
- **Trigger `member_logins_kunci_identitas`** (BEFORE UPDATE, aktif di live): non-admin hanya boleh mengubah `terakhir_aktif`; perubahan `member_id`/`user_id`/`email` ditolak. Admin dikecualikan secara sengaja (perbaikan manual).
- **Unlink admin + re-klaim aman:** admin melepas via DELETE (policy admin), user bisa klaim ulang dan allowlist diperiksa lagi dari awal.
- **Dua catatan:**
  1. Tidak ada pengecekan ulang allowlist terhadap ikatan yang **sudah ada** — bila admin mengisi allowlist setelah seseorang (yang salah) terlanjur klaim nama itu, ikatan lama tidak dicabut otomatis; admin harus melepas manual. (Low)
  2. Perbandingan allowlist `lower(v_allow) <> lower(v_email)` menolak varian Gmail yang setara (`nama.andi@` vs `namaandi@`, `+label`) — fail-closed, hanya soal UX. (Low)
- **Hardening yang hilang:** satu-satunya penjaga `member_id` bagi non-admin adalah trigger; policy UPDATE `member_logins` masih mengizinkan UPDATE baris sendiri secara umum. Bila trigger di-drop/dinonaktifkan (atau migrasi 034 tidak diterapkan utuh), T1 terbuka kembali tanpa lapisan kedua. (S9, Low — tetapi satu-satunya sisa risiko T1.)

**Tingkat risiko:** Low (dengan hardening S9).
**Bukti teknis:** definisi `klaim_nama` + `member_logins_kunci_identitas` dari `pg_get_functiondef`; `pg_constraint` (UNIQUE `member_id`/`user_id`); trigger `pg_trigger` (BEFORE UPDATE, aktif); tes mock race klaim (§2).
**Rekomendasi:** tambahkan pertahanan lapis kedua — `REVOKE UPDATE (member_id, user_id, email)` / `GRANT UPDATE (terakhir_aktif)` tingkat kolom untuk `authenticated`; pertimbangkan `REVOKE EXECUTE ON FUNCTION klaim_nama FROM anon`.
**Status:** PASS (dengan hardening S9).

---

## 7. Area 5 — Potensi privilege escalation

**Nama komponen:** `user_roles`, `profiles.role`, `is_admin()`/`has_role()`, semua RPC SECURITY DEFINER, Edge Functions.

**Temuan:**
- `user_roles`: satu-satunya policy tulis adalah `FOR ALL ... is_admin()` — siswa tidak bisa INSERT. Terverifikasi di teks policy live + tes mock (siswa INSERT → ditolak).
- `profiles.role`: satu-satunya policy UPDATE adalah `profiles semua admin`; policy sekretaris sudah dicabut di migrasi 030. CHECK constraint membatasi `role` ke `siswa/ketua/sekretaris/bendahara` (nilai `'admin'` tidak bisa diberikan lewat kolom ini — hanya lewat `user_roles`).
- `is_admin()`/`has_role()`: SECURITY DEFINER, `search_path` dikunci ke `public`, membaca tabel server (`user_roles`, `member_logins JOIN profiles`) dengan `auth.uid()` dari JWT yang divalidasi Supabase Auth. Tidak membaca JWT claims mentah, `raw_user_meta_data`, atau tabel yang bisa ditulis user.
- **Semua 14 fungsi SECURITY DEFINER diaudit:** `klaim_nama`, `update_profil_sendiri`, `boleh_kirim_push`, `ubah_suara_polling`, `suara_saya_polling`, `is_admin`, `has_role`, `cek_suara_tunggal`, `member_logins_kunci_identitas`, `log_kas_perubahan`, `rls_auto_enable` — semuanya memeriksa `auth.uid()`/peran dengan benar. Pengecualian yang sengaja: `set_status_kelompok_presentasi` (tanpa cek auth — aturan guru, risiko diterima) dan `upsert_push_subscription`/`hapus_push_subscription` (tanpa cek auth — sengaja agar anon bisa berlangganan; lihat S4).
- **Tidak ada Edge Function yang menerima role dari body request** — `send-push` tidak membaca field role apa pun; `tugas-reminder` memakai header secret; `itunes-search` tidak memakai peran.
- **Tidak ditemukan** jalur eskalasi baru di area ini selain yang sudah tercakup S1–S5.

**Tingkat risiko:** Low.
**Bukti teknis:** `pg_policies` (user_roles/profiles); `pg_get_functiondef` ke-14 fungsi; `pg_constraint` (CHECK `profiles_role_check`); audit kode `src/pages/Anggota.tsx:627-635`.
**Rekomendasi:** tidak ada perbaikan darurat (lihat S4 dan S9 untuk hardening terkait).
**Status:** PASS.

---

## 8. Area 6 — Keamanan Google OAuth

**Nama komponen:** Konfigurasi Supabase Auth (Management API), akun `auth.users`, token/session, XSS.

**Temuan — yang benar:**
- `external_google_enabled = true`; `site_url = https://kelasx.my.id`; `external_google_skip_nonce_check = false` (benar — nonce diperiksa); `mailer_autoconfirm = false`; `mailer_allow_unverified_email_sign_ins = false`; `external_anonymous_users_enabled = false`; `jwt_exp = 3600` (1 jam); `refresh_token_rotation_enabled = true`; `mailer_secure_email_change_enabled = true`.
- **Tidak ada open redirect yang dapat dieksploitasi:** `uri_allow_list` hanya berisi `https://kelasx.my.id/**` + `http://localhost:3000/**` + `http://localhost:5173/**`. Redirect ke domain lain tidak dimungkinkan; entri localhost hanya berguna bila penyerang menguasai localhost korban (bukan vektor nyata) — tetap layak dibersihkan (S6).
- **Akun `auth.users`: 5 total** (4 Google + 1 email/password) — sesuai yang diketahui (1 akun admin email/password + akun-akun Google). Dua akun Google belum terikat ke anggota mana pun (hanya 2 anggota yang sudah klaim nama) — akun-akun ini memegang JWT valid tetapi tanpa peran; hygiene, lihat S16.
- **Tidak ada XSS mentah:** grep `dangerouslySetInnerHTML` / `innerHTML` / `document.write` di seluruh `src/` = kosong. Semua konten user dirender sebagai teks React (ter-escape). Satu-satunya vektor XSS adalah `javascript:` URL di `materi.link_url` (S5) — bukan dari render HTML mentah.
- **localStorage:** hanya token Supabase (standar supabase-js) + data non-sensitif (UUID perangkat, tema, penanda banner/login, throttle timestamp). Tidak ada PII/secret di localStorage.

**Temuan — yang lemah (S6, Medium):**
- `disable_signup = false` — **pendaftaran akun email/password terbuka untuk siapa saja** via API Auth. Akun baru tidak punya peran (tidak terikat anggota), dan email harus dikonfirmasi dulu (`mailer_autoconfirm = false`), sehingga tidak bisa langsung meniru siswa yang emailnya ada di allowlist — tetapi permukaan serangan membesar tanpa alasan (desain login adalah Google-only + 1 akun admin).
- **Admin tanpa MFA:** `auth.mfa_factors` total = **0** — tidak satu pun akun (termasuk admin) yang mengaktifkan MFA, padahal `mfa_totp_enroll_enabled = true` (fitur tersedia, tidak dipakai).
- **Tanpa CAPTCHA:** `security_captcha_enabled = false` — login admin email/password hanya dilindungi rate limit Supabase (`rate_limit_verify = 30`, `rate_limit_anonymous_users = 30`).
- **Kebijakan password lemah:** `password_min_length = 6`, tanpa syarat karakter, `password_hibp_enabled = false` (tidak memeriksa password yang bocor di publik). Kekuatan password admin sendiri **tidak dapat diverifikasi** tanpa mencoba login (dilarang) — status NEEDS REVIEW.
- `security_update_password_require_reauthentication = false` — password bisa diubah tanpa autentikasi ulang (berbahaya bila sesi dicuri).
- `sessions_single_per_user = false`, `sessions_inactivity_timeout = 0` — sesi curian tetap berlaku berdampingan dengan sesi asli tanpa batas inaktivitas.

**Tingkat risiko:** Medium (gabungan S6).
**Bukti teknis:** `GET /v1/projects/{ref}/config/auth` (nilai-nilai di atas); `auth.users` count (5 = 4 Google + 1 email); `auth.mfa_factors` count (0); grep XSS di `src/`.
**Rekomendasi:** (1) set `disable_signup = true` (pendaftaran email ditutup; login Google + akun admin yang ada tidak terpengaruh); (2) aktifkan MFA TOTP untuk akun admin; (3) naikkan `password_min_length` + aktifkan HIBP + ganti password admin ke yang kuat; (4) aktifkan CAPTCHA bila tersedia; (5) hapus entri localhost dari `uri_allow_list` bila tidak lagi dipakai untuk pengembangan; (6) aktifkan `security_update_password_require_reauthentication`.
**Status:** NEEDS REVIEW (terutama kekuatan password admin — tidak dapat diverifikasi dari luar).

---

## 9. Area 7 — Validasi API & database queries

**Nama komponen:** RPC, Edge Functions, PostgREST (filter/select/embed), validasi input.

**Temuan — yang benar:**
- **Tidak ada raw SQL dari input user:** tidak ada `EXECUTE`/`format(` dinamis di migrasi maupun Edge Function; semua RPC memakai plpgsql terparameterisasi; Edge Function memakai query builder supabase-js. Satu-satunya interpolasi URL eksternal (`itunes-search`, `encodeURIComponent(q)` ke host tetap `itunes.apple.com`) aman dari SSRF.
- **Validasi parameter RPC sebagian besar baik:** `klaim_nama` (allowlist + sudah-terikat + unique); `update_profil_sendiri` (bio ≤140, panggilan ≤24, foto = folder sendiri/galeri, lagu = JSON `itunes`/`custom` atau URL track Spotify); `ubah_suara_polling` (polling ada/ditutup/tenggat, sudah punya suara, opsi milik polling, tunggal = 1 opsi); `upsert_push_subscription` (panjang endpoint ≤512, kunci ≤256).
- **PostgREST embed tidak membocorkan data:** probe anon `profiles?select=...,member_logins(...)` → `member_logins` = null (RLS memblokir embed); `polling?select=...,polling_suara(...)` → 400 (tidak ada relasi yang bisa dieksploitasi); `member_logins` langsung → 0 baris. Filter/order/limit tidak bisa melewati RLS.

**Temuan — celah:**
- **S1 (High):** insert suara polling langsung via REST melewati validasi `ubah_suara_polling` (lihat §13).
- **S5 (Medium):** `materi.link_url` tanpa validasi skema di klien maupun CHECK di DB (lihat §13).
- **S3 (Medium):** `send-push` menerima `url` arbitrer; `title` tanpa batas panjang (lihat §13).
- **S4 (Medium):** `upsert_push_subscription` tanpa validasi format endpoint dan tanpa rate limit (lihat §13).
- **Low:** `update_profil_sendiri` tanpa batas panjang `foto_url`/`spotify_track`; JSON `spotify_track` sumber `itunes` tidak divalidasi field-nya (dampak kosmetik — dirender sebagai teks React); `itunes-search` `q` tanpa batas maksimum/rate limit (hanya memperpanjang URL ke Apple); `tugas-reminder` membandingkan secret dengan `!==` (bukan timing-safe — praktis aman karena secret berentropi tinggi).

**Tingkat risiko:** High (karena S1).
**Bukti teknis:** `pg_get_functiondef` (semua RPC); `send-push/index.ts:74-82`; `itunes-search/index.ts:69-74,96`; `PollingSection.tsx:85-93`; probe embed anon.
**Rekomendasi:** perbaiki S1, S3, S4, S5 sesuai §13.
**Status:** FAIL (karena S1 — satu jalur tulis yang lolos dari validasi server).

---

## 10. Area 8 — Risiko kehilangan data & strategi backup

**Nama komponen:** Hapus permanen, tabel backup, audit trail kas, ekspor/restore.

**Temuan:**
- **Siapa yang bisa hapus permanen:** DELETE (hard-delete) di semua tabel konten hanya untuk admin (`ALL admin`) + pengelola sesuai peran (bendahara untuk kas, ketua/sekretaris untuk pengumuman/tugas/materi/dsb.). Siswa **tidak bisa** hard-delete apa pun kecuali baris centang per-perangkat milik perangkatnya sendiri dan `tugas_selesai` milik sendiri. Semua hapus dari UI dashboard pada dasarnya adalah **arsip (soft-delete, `diarsipkan=true`)** — hapus permanen hanya dari menu arsip dan tetap butuh peran pengelola/admin.
- **Audit trail kas ada dan berfungsi:** trigger `trg_kas_iuran_log` / `trg_kas_transaksi_log` (AFTER INSERT/UPDATE/DELETE) menulis ke `kas_log` via fungsi SECURITY DEFINER; `kas_log` INSERT langsung ditolak (`WITH CHECK (false)`), SELECT hanya admin. Perubahan kas tercatat dengan `user_id` pelaku. (Catatan Low S11: kode klien `Kas.tsx:333 catatLog` mencoba insert langsung ke `kas_log` dan selalu gagal — dead code, audit trail sebenarnya hanya dari trigger.)
- **Sudah terjadi satu kehilangan data (S8):** tabel `materi` live = **0 baris** (termasuk yang diarsipkan) — satu-satunya materi (Latihan Soal Teks Anekdot) tidak ada lagi di live; satu-satunya salinan adalah `materi_backup_20261120` (1 baris). Materi itu hilang saat pengujian arsip (kemungkinan hapus permanen, bukan arsip). Backup tabel menyelamatkannya — tetapi hanya karena kebetulan ada snapshot.
- **Cakupan backup tidak memadai:** hanya 5 tabel yang punya tabel backup (kas_transaksi, kas_iuran, tugas, materi, kelompok_presentasi) — semuanya snapshot tanggal 2026-11-19/20. **Tidak ada backup untuk:** profiles, member_logins, member_email_allowlist, pengumuman, polling (+opsi/suara), galeri, site_settings, user_roles, push_subscriptions, dan semua tabel lain. Backup yang ada pun **sudah basi**: `tugas` live 4 baris vs backup 2 baris; `kelompok_presentasi` live 26 baris vs backup 11 baris.
- **Tidak ada ekspor penuh schema + data di luar Supabase** dan **tidak ada prosedur restore yang terdokumentasi/teruji**. Satu-satunya salinan data di luar Supabase adalah seed tes di `/tmp/ks-seed/` (dump JSON dari live, dibuat ulang tiap sesi tes — bukan backup, dan berisi data sensitif, lihat S15).
- **Tidak ada pencatatan historis** untuk `member_logins`, `send-push`, atau `polling_suara` — penyalahgunaan di masa lalu tidak dapat diaudit mundur (sama seperti catatan audit sebelumnya).

**Tingkat risiko:** Medium (S8).
**Bukti teknis:** policy DELETE (`pg_policies`); `pg_trigger` (kas log triggers); hitung baris: `materi` live 0 vs `materi_backup_20261120` 1; `tugas` live 4 vs backup 2; `kelompok_presentasi` live 26 vs backup 11; `kas_iuran` live 23 vs backup 23; daftar tabel backup (8 tabel `*_backup_*`, semua RLS aktif).
**Rekomendasi:** (1) pulihkan materi anekdot dari `materi_backup_20261120` (sudah lama tertunda); (2) buat snapshot berkala (mis. mingguan) SELURUH tabel via `pg_dump` ke penyimpanan di luar Supabase (repo privat / storage terpisah) + uji restore minimal 1x; (3) dokumentasikan prosedur restore; (4) pertimbangkan trigger audit untuk `member_logins` dan `profiles.role` seperti `kas_log`.
**Status:** NEEDS REVIEW (backup ada tetapi tidak memadai; satu kehilangan data sudah terbukti).

---

## 11. Area 9 — Keamanan Supabase Storage

**Nama komponen:** 5 bucket (`foto`, `foto-anggota`, `galeri`, `lampiran`, `materi`) + 15 policy Storage.

**Temuan — yang benar:**
- Policy tulis sudah mengikuti matriks peran untuk 4 dari 5 bucket: `galeri` (admin/sekretaris), `lampiran` (admin/sekretaris/ketua), `materi` (sekretaris/admin), `foto` (admin/sekretaris). Baca publik untuk semua bucket (sesuai desain — foto kelas publik).
- Klien mengunggah dengan `upsert: false` dan nama file UUID acak (`<uuid>.jpg`, atau `<member_id>/<uuid>.jpg` untuk foto profil) — nama file tidak bisa ditebak berurutan.
- `update_profil_sendiri` membuktikan kepemilikan foto lewat prefix folder `<member_id>/` (T11).

**Temuan — celah:**
- **S2 (Medium): bucket `foto-anggota` luput dari perbaikan 034.** Policy `"foto-anggota upload autentikasi"` (migrasi 006) hanya memeriksa `bucket_id` — **siswa mana pun yang login bisa mengunggah file apa pun ke folder anggota mana pun**. Perbaikan T11 hanya mengawasi URL yang *dipasang* sebagai foto, bukan apa yang *diunggah*. Tidak ada policy DELETE untuk bucket ini, sehingga file sampah sulit dibersihkan lewat API. Tes mock mengonfirmasi: upload `foto-anggota` sebagai siswa **LOLOS**.
- **S7 (Medium): tidak ada batas MIME/ukuran di SEMUA bucket.** `storage.buckets`: kelima bucket `public = true`, `file_size_limit = NULL`, `allowed_mime_types = NULL`. Siapa pun yang bisa upload (termasuk semua siswa login untuk `foto-anggota`) bisa mengunggah file HTML/JS/SVG dan mendapat URL publik `https://...supabase.co/storage/v1/object/public/...` — konten arbitrer di origin tepercaya (potensi phishing/penyalahgunaan). Klien memang memaksa `contentType: 'image/jpeg'` + memeriksa `file.type.startsWith('image/')`, tetapi itu hanya di klien — pemanggilan Storage API langsung bisa mengatur content-type apa pun.
- **NEEDS REVIEW — overwrite file foto anggota lain:** path foto anggota bersifat publik (ada di `profiles.foto_url` yang bisa dibaca anon), sehingga penyerang yang login tahu persis path file foto korban. **Upload ke folder anggota lain terverifikasi bisa** (tes mock: siswa upload ke folder lain → 200, setia dengan policy 006). **Hapus file anggota lain TIDAK terbukti bisa di live:** mock mengizinkan (200) tetapi live tidak punya policy DELETE untuk `foto-anggota` sehingga live menolak — mock lebih permisif di sini. **Overwrite via upload `upsert=true` masih belum terverifikasi** (tidak ada policy UPDATE untuk `foto-anggota` — seharusnya menolak, tetapi semantik upsert Storage belum terverifikasi karena mock tidak memodelkannya dan pengujian live akan menulis data).
- **Inkonsistensi galeri (Low, S13):** sekretaris boleh upload ke bucket `galeri` tetapi tidak bisa membuat baris `galeri` (admin-only) → file yatim.

**Tingkat risiko:** Medium.
**Bukti teknis:** `storage.buckets` (5 bucket, semua `public=true`, `file_size_limit=NULL`, `allowed_mime_types=NULL`); 15 policy Storage (`pg_policies` skema `storage`); `006_foto_anggota.sql:15-18`; `Anggota.tsx:417-424`, `Profil.tsx:501-507` (path `<member_id>/<uuid>.jpg`, `upsert: false` — hanya di klien); tes mock (§2).
**Rekomendasi:** (1) batasi upload `foto-anggota` ke folder milik sendiri — policy Storage memakai `storage.foldername(name)` dicocokkan dengan `member_id` pemanggil (via fungsi pembantu), atau pindahkan upload foto profil ke Edge Function/RPC; (2) set `allowed_mime_types = {image/jpeg, image/png, image/webp}` dan `file_size_limit` (mis. 5 MB) pada semua bucket; (3) verifikasi perilaku upsert-overwrite (uji di proyek staging/mock yang setia, atau periksa dokumentasi Storage) lalu tambahkan policy UPDATE/DELETE yang sesuai; (4) tambahkan policy DELETE admin untuk `foto-anggota` dan `lampiran` agar file yatim bisa dibersihkan.
**Status:** NEEDS REVIEW (S2 terbukti; overwrite S2-belum-terverifikasi).

---

## 12. Area 10 — Akses data siswa oleh pengguna yang tidak berwenang

**Nama komponen:** Data siswa yang bisa dibaca anon/tanpa login; "Sedang login"; file publik v10.30.

**Temuan — yang terbaca anon (probe REST GET, hanya nama kolom + jumlah baris):**
- `profiles` (23 baris): `nama, jabatan, foto_url, bio, instagram, tiktok, no_hp, role, spotify_track, nama_panggilan` — **semua kolom terbaca anon**, termasuk `no_hp` dan `role` tiap anggota. Ini sesuai desain halaman publik (daftar anggota + struktur), TETAPI keputusan privasi untuk nomor WA/sosial masih berstatus "belum diputuskan" oleh Iksan — jadi secara teknis ini paparan PII yang disengaja-sementara, bukan kebocoran yang tidak diketahui.
- `kas_iuran` (23 baris): `anggota_id, bulan, jumlah, status` — status bayar tiap anak terbaca publik (sesuai desain halaman kas publik).
- `site_settings` (83 kunci): semuanya teks UI + konfigurasi reminder — **tidak ada secret** di dalamnya (daftar kunci diperiksa).
- `galeri` (7 baris), `pengumuman` (2 baris), `nama_tersedia` (nama yang belum diklaim) — sesuai desain publik.
- **Yang TIDAK terbaca anon (probe → 0 baris):** `member_logins`, `push_subscriptions`, `user_roles`, `kritik_saran`, `polling_suara`, `member_email_allowlist`, `admin_email_google`, `tugas_selesai`. RLS menyaring dengan benar.
- **"Sedang login" (`terakhir_aktif`) tidak bocor ke publik:** policy `member_logins` SELECT hanya baris sendiri (`user_id = auth.uid()`) + admin; daftar "Sedang login" di dashboard hanya untuk admin. Terverifikasi di teks policy.
- **Embed PostgREST tidak membocorkan data sensitif** (lihat §9).
- **File publik v10.30 bersih:** `llms.txt`, `llms-full.txt`, `robots.txt`, `sitemap.xml` di repo deploy — 0 pola email, 0 pola nomor HP, 0 kata kunci sensitif (`email_google`/`no_hp`/`member_email`).

**Tingkat risiko:** Low (dengan catatan keputusan privasi N2).
**Bukti teknis:** probe REST anon (nama kolom + jumlah baris di atas); `pg_policies` (`member_logins SELECT sendiri`, `admin_email_google` berfilter `is_admin()`); pemindaian pola PII pada 4 file publik v10.30 (0 kecocokan).
**Rekomendasi:** putuskan gating privasi (nomor HP, sosial media, status kas per anak — publik atau login-only?) lalu terapkan di RLS + kolom, bukan hanya di UI. Bila diputuskan privat, cabut SELECT anon untuk kolom-kolom itu (pindahkan ke tabel/view terpisah seperti yang dilakukan untuk `email_google`).
**Status:** NEEDS REVIEW (N2 — menunggu keputusan Iksan; secara teknis berfungsi sesuai desain saat ini).

---

## 13. Temuan baru (di luar T1–T12)

### S1 — HIGH — Insert suara polling langsung via REST melewati semua validasi

**Komponen:** `polling_suara` (INSERT policy) + `src/components/sections/PollingSection.tsx:85-93`.
**Temuan:** suara pertama dikirim lewat `supabase.from('polling_suara').insert(...)` langsung, bukan lewat RPC. Policy INSERT baru (034) hanya memeriksa `user_id = auth.uid()` (login) atau `user_id IS NULL` + `device_id` non-kosong (anon). Akibatnya penyerang (login maupun anon) bisa: memilih di polling yang **sudah ditutup** (`ditutup=true`) atau **lewat tenggat**; memilih **opsi milik polling lain** (FK hanya memastikan `opsi_id` ada, bukan `opsi.polling_id = polling_id` — hasil `polling_hasil` ikut tercemar); dan untuk anon, membuat suara tanpa batas dengan `device_id` baru. Perbaikan T4 hanya menutup jalur ubah/hapus dan pengikatan akun, bukan jalur insert.
**Bukti teknis:** `PollingSection.tsx:85-93`; policy INSERT `polling_suara` (`pg_policies`); tidak ada trigger BEFORE INSERT yang memeriksa status polling (hanya `cek_suara_tunggal` untuk duplikat).
**Rekomendasi:** pindahkan insert suara pertama ke RPC (perluas `ubah_suara_polling` menjadi `kirim_suara_polling` yang memvalidasi ditutup/tenggat/kepemilikan opsi + tunggal/ganda), ATAU tambahkan trigger BEFORE INSERT yang memeriksa ketiganya. Cabut INSERT langsung bila sudah lewat RPC.
**Status:** FAIL.

### S2 — MEDIUM — Bucket `foto-anggota` masih bisa di-upload siapa pun, ke folder siapa pun

**Komponen:** Storage bucket `foto-anggota` (policy `006_foto_anggota.sql:15-18`).
**Temuan:** policy upload hanya memeriksa `bucket_id` — tidak memeriksa peran maupun path. Siswa mana pun yang login bisa mengunggah file apa pun ke folder anggota mana pun (path `<member_id>/<uuid>.jpg` diketahui dari `foto_url` publik). **Terbukti di tes mock: siswa upload ke folder anggota lain → 200.** Tidak ada policy DELETE untuk bucket ini (file sampah sulit dibersihkan lewat API; hapus file anggota lain memang ditolak live karena tidak ada policy DELETE — mock di sini lebih permisif). **Belum terverifikasi:** apakah file foto anggota lain bisa **ditimpa** via upload `upsert=true` langsung ke API (tidak ada policy UPDATE — seharusnya menolak, tetapi semantik upsert Storage belum terverifikasi; mock tidak memodelkannya).
**Bukti teknis:** `006_foto_anggota.sql:15-18` (tidak disentuh 034); 15 policy Storage; tes mock §2.
**Rekomendasi:** lihat §11 (policy berbasis folder milik sendiri / upload via Edge Function; batas MIME/ukuran; policy DELETE admin; verifikasi perilaku upsert).
**Status:** FAIL (upload terbuka terbukti; overwrite NEEDS REVIEW).

### S3 — MEDIUM — `send-push` menerima URL arbitrer tanpa allowlist/rate limit

**Komponen:** `supabase/functions/send-push/index.ts:74-76` + `public/sw.js:99-110`.
**Temuan:** field `url` diterima apa adanya (default `/pengumuman`, string apa pun diterima — termasuk URL eksternal). `title` tidak dibatasi panjangnya (hanya `body` yang dipotong 120 karakter). Service worker `notificationclick` membuka `url` apa adanya via `clients.openWindow(url)`. Kini hanya admin/ketua/sekretaris yang bisa memanggil — tetapi satu akun pengelola yang disalahgunakan/dibajak bisa mendorong push "Pengumuman: klik link ini" ke semua perangkat dengan URL phishing eksternal, berulang kali tanpa batas.
**Bukti teknis:** `send-push/index.ts:74-76,120`; `public/sw.js:99-110`.
**Rekomendasi:** di `send-push`, terima hanya path internal (`/pengumuman`, `/tugas`, dst.) atau URL dengan origin `https://kelasx.my.id`; tambahkan throttle sederhana (mis. maks 1 broadcast/menit per pemanggil, catat pemanggil di log — sebagian sudah ada: `sub` dicatat).
**Status:** NEEDS REVIEW.

### S4 — MEDIUM — `upsert_push_subscription` anon tanpa batas

**Komponen:** RPC `upsert_push_subscription` / `hapus_push_subscription` (034:340-388).
**Temuan:** kedua RPC bisa dipanggil anon (grant `EXECUTE TO PUBLIC`), tanpa memeriksa autentikasi, format endpoint, maupun frekuensi. Siapa pun di internet dengan anon key (publik) bisa: (a) menyisipkan endpoint miliknya sendiri lalu **menerima semua broadcast push** (kontennya pengumuman publik — dampak kerahasiaan rendah, tetapi ini langganan tanpa persetujuan perangkat); (b) **membanjiri** `push_subscriptions` dengan ribuan baris sampah sehingga setiap `send-push`/`tugas-reminder` melambat (iterasi `Promise.allSettled` atas semua baris). Tidak ada validasi bahwa endpoint adalah URL push yang valid (`https://...`, host push yang dikenal).
**Bukti teknis:** definisi RPC dari `pg_get_functiondef`; `information_schema.routine_privileges` (EXECUTE untuk anon); `send-push/index.ts:132-149` (iterasi semua baris).
**Rekomendasi:** validasi format endpoint (`https://` + host push yang dikenal, mis. `fcm.googleapis.com`, `updates.push.services.mozilla.com`, `*.push.apple.com`); batasi frekuensi (mis. maks N upsert per endpoint per jam, atau wajibkan bukti kepemilikan endpoint lewat tantangan); hapus berkala endpoint yang berulang gagal (sebagian sudah ada — penghapusan 410/404 di `send-push`).
**Status:** NEEDS REVIEW.

### S5 — MEDIUM — `materi.link_url` bisa berisi `javascript:` (stored XSS)

**Komponen:** `src/pages/Materi.tsx:168,180,365` + `src/components/sections/MateriSection.tsx:194,213,223` + tabel `materi` (tanpa CHECK URL).
**Temuan:** `link_url` disimpan hanya dengan `.trim()` — tanpa validasi skema di klien dan tanpa CHECK di database — lalu dirender sebagai `<a href={item.link_url} target="_blank">`. Ketua/sekretaris (atau penyerang via REST langsung dengan kredensial pengelola) dapat menyimpan `javascript:...` dan siapa pun yang mengkliknya mengeksekusi JS dalam origin situs. Bandingkan: `tautan.url` **sudah** dilindungi CHECK `url LIKE 'https://%'` (`011_paket_a.sql:63`) + validasi klien. **Rantai dampak:** JS di origin `kelasx.my.id` bisa membaca localStorage (token Supabase) — bila yang mengklik adalah admin, sesinya bisa dicuri (pengambilalihan akun admin). Kemungkinan rendah (butuh peran pengelola yang berniat jahat/dibajak + admin mengklik), dampak tinggi — karena itu Medium dengan catatan dampak High bila akun pengelola dikompromikan.
**Bukti teknis:** `Materi.tsx:168,180` (hanya `.trim()`), `:365` (`<a href={item.link_url}>`); `pg_constraint` (materi: hanya CHECK `jenis`; tautan: CHECK `url LIKE 'https://%'`); `galeri.url` hanya divalidasi klien (`Galeri.tsx:143-147`, "harus diawali https://") — tetapi dirender sebagai `<img src>` sehingga `javascript:` tidak mengeksekusi (Low).
**Rekomendasi:** tambahkan CHECK `link_url LIKE 'https://%'` (atau `http%`) pada `materi.link_url` seperti `tautan.url`, + validasi skema di klien saat simpan. Periksa juga `profil.instagram`/`tiktok` (ditulis admin tanpa validasi, dirender mentah di `Profil.tsx:795` — saat ini hanya self-XSS admin, Low — samakan normalisasinya seperti `MemberDetailModal.tsx:43-58`).
**Status:** FAIL.

### S6 — MEDIUM — Postur Auth admin lemah

**Komponen:** Konfigurasi Supabase Auth + akun admin.
**Temuan:** `disable_signup = false` (pendaftaran email terbuka); **MFA = 0 faktor** untuk semua akun termasuk admin; CAPTCHA mati; password min. 6 karakter tanpa kompleksitas/HIBP; ganti password tanpa autentikasi ulang; `uri_allow_list` masih berisi localhost; multi-sesi + tanpa batas inaktivitas. Kekuatan password admin tidak dapat diverifikasi dari luar (NEEDS REVIEW).
**Bukti teknis:** `GET /v1/projects/{ref}/config/auth` (nilai-nilai di §8); `auth.mfa_factors` count = 0; `auth.users` = 5 (4 Google + 1 email).
**Rekomendasi:** lihat §8 (tutup signup, MFA admin, password kuat + HIBP, CAPTCHA, hapus localhost, wajibkan re-auth untuk ganti password).
**Status:** NEEDS REVIEW.

### S7 — MEDIUM — Tidak ada batas MIME/ukuran file di semua bucket

**Komponen:** `storage.buckets` (5 bucket).
**Temuan:** kelima bucket `public = true`, `file_size_limit = NULL`, `allowed_mime_types = NULL`. Siapa pun yang bisa upload bisa mengunggah file HTML/JS/SVG/eksekutabel dan mendapat URL publik di origin `*.supabase.co` (konten arbitrer di origin tepercaya — potensi phishing/penyalahgunaan). Klien memaksa `contentType: 'image/jpeg'` + cek `file.type`, tetapi itu hanya di klien.
**Bukti teknis:** `SELECT id, name, public, file_size_limit, allowed_mime_types FROM storage.buckets`.
**Rekomendasi:** set `allowed_mime_types = {image/jpeg, image/png, image/webp}` (dan PDF bila lampiran butuh) + `file_size_limit` (mis. 5 MB) pada semua bucket.
**Status:** NEEDS REVIEW.

### S8 — MEDIUM — Strategi backup tidak memadai + sudah terjadi kehilangan data

**Komponen:** Tabel `*_backup_*`, ekspor, prosedur restore.
**Temuan:** lihat §10 — materi live 0 (hanya ada di backup); backup hanya 5 tabel, snapshot 19–20 Nov, sudah basi; tidak ada ekspor penuh; tidak ada prosedur restore yang terdokumentasi/teruji; tidak ada audit trail untuk `member_logins`/`profiles.role`/`polling_suara`.
**Bukti teknis:** hitung baris §10; daftar tabel backup (8 tabel).
**Rekomendasi:** lihat §10.
**Status:** NEEDS REVIEW.

### S9 — LOW — T1 hanya dijaga satu trigger (tanpa lapisan kedua)

**Komponen:** `member_logins` UPDATE policy + trigger `member_logins_kunci_identitas`.
**Temuan:** policy UPDATE masih mengizinkan UPDATE baris sendiri secara umum; satu-satunya yang mencegah perubahan `member_id` adalah trigger. Bila trigger di-drop/dinonaktifkan (atau 034 tidak diterapkan utuh), T1 terbuka kembali.
**Rekomendasi:** `REVOKE UPDATE (member_id, user_id, email)` / `GRANT UPDATE (terakhir_aktif)` tingkat kolom untuk `authenticated`.
**Status:** NEEDS REVIEW.

### S10 — LOW — Race double-vote pada polling tunggal

**Komponen:** trigger `cek_suara_tunggal` (hitung-baris tanpa lock).
**Temuan:** dua insert bersamaan bisa sama-sama menghitung 0 lalu sama-sama insert opsi berbeda; unique index `(polling_id, user_id, opsi_id)` tidak mencegah dua opsi berbeda di polling tunggal. Jendela race kecil; insert berurutan tetap ditolak.
**Rekomendasi:** bila ingin menutup penuh, pindahkan insert suara ke RPC dengan `SELECT ... FOR UPDATE` pada baris polling (sekaligus menutup S1).
**Status:** NEEDS REVIEW.

### S11 — LOW — `kas_log` dari klien tidak pernah tertulis (dead code audit trail)

**Komponen:** `src/pages/Kas.tsx:327-342` (`catatLog`).
**Temuan:** klien mencoba insert langsung ke `kas_log`, tetapi policy `WITH CHECK (false)` selalu menolaknya; error ditelan diam-diam. Jejak audit kas sebenarnya hanya dari trigger server — fungsionalitas tidak hilang, tetapi kode menyesatkan (memberi kesan ada log transparansi per aksi yang sebenarnya tidak tercatat).
**Rekomendasi:** hapus `catatLog` dari klien atau ganti dengan RPC.
**Status:** PASS (fungsi audit berjalan via trigger; kode klien yang menyesatkan).

### S12 — LOW — `klaim_nama` tanpa REVOKE eksplisit + varian Gmail gagal tertutup

**Komponen:** RPC `klaim_nama` (grant default).
**Temuan:** tidak ada `GRANT`/`REVOKE` eksplisit — anon bisa memanggil tetapi gagal di `'Tidak login'`. Perbandingan allowlist menolak varian Gmail yang setara (`nama.andi@` vs `namaandi@`, `+label`) — fail-closed, hanya UX.
**Rekomendasi:** `REVOKE EXECUTE ON FUNCTION klaim_nama FROM anon`; pertimbangkan normalisasi Gmail (hapus titik/`+label`) saat membandingkan allowlist.
**Status:** NEEDS REVIEW.

### S13 — LOW — Inkonsistensi galeri bucket-vs-tabel + tidak ada DELETE bucket

**Komponen:** Storage `galeri` / `lampiran` / `foto-anggota`.
**Temuan:** sekretaris boleh upload bucket `galeri` tetapi tidak bisa membuat baris `galeri` (admin-only) → file yatim. Tidak ada policy DELETE untuk `lampiran` dan `foto-anggota` → file yatim tidak bisa dibersihkan lewat API.
**Rekomendasi:** samakan peran bucket dan tabel (salah satu arah); tambahkan policy DELETE admin untuk `lampiran` dan `foto-anggota`.
**Status:** NEEDS REVIEW.

### S14 — LOW — `update_profil_sendiri` tanpa batas panjang + JSON lagu tidak divalidasi penuh

**Komponen:** RPC `update_profil_sendiri`.
**Temuan:** hanya bio/panggilan yang dibatasi panjang; `p_foto_url`/`p_spotify_track` tanpa batas (baris profil raksasa mungkin terjadi); JSON `spotify_track` sumber `itunes` diterima tanpa memeriksa field lain. Dampak terbatas (dirender sebagai teks React).
**Rekomendasi:** tambahkan batas panjang (mis. 512 karakter) untuk kedua parameter; validasi field JSON `itunes`.
**Status:** NEEDS REVIEW.

### S15 — LOW — Seed tes di `/tmp` berisi data live yang sensitif

**Komponen:** `~/workspace/kelas-website/.test-harness/dump-seed.py` → `/tmp/ks-seed/*.json`.
**Temuan:** seed tes adalah dump JSON lengkap dari live, termasuk `member_email_allowlist.json` (3 baris — email allowlist), `push_subscriptions.json` (6 baris — endpoint + kunci enkripsi push, yang bila bocor memungkinkan dekripsi notifikasi), `profiles.json` (23 baris — termasuk `no_hp`), `kas_log.json`. File ada di `/tmp` VM (izin `rw-rw----`, root), gitignored, bukan di repo — tetapi data sensitif keluar dari kontrol akses Supabase untuk keperluan tes. (Catatan: `member_logins` sengaja dikosongkan di seed — praktik yang benar.)
**Rekomendasi:** kecualikan kolom sensitif dari seed (allowlist email, kunci push, `no_hp`) atau ganti dengan nilai palsu; bersihkan `/tmp/ks-seed/` setelah sesi tes; batasi izin file.
**Status:** NEEDS REVIEW.

---

## 14. Yang terverifikasi AMAN (tidak ada temuan)

- RLS aktif di 40/40 tabel; event trigger `rls_auto_enable` mencegah tabel baru tanpa RLS.
- Tulis pengumuman/tugas/materi/jadwal/kas, ubah `profiles.role`, tambah `user_roles` sebagai siswa → 403 (teks policy + tes mock).
- `klaim_nama` (allowlist + sudah-terikat + unique), `update_profil_sendiri` (4 kolom milik sendiri, tervalidasi), `ubah_suara_polling` (cek polling/ditutup/tenggat/opsi), `suara_saya_polling`, `is_admin`/`has_role` (search_path dikunci) — semuanya benar.
- `tugas-reminder`: cek `x-reminder-secret` di awal (401 bila salah; fail-closed bila secret kosong); `verify_jwt: false` live terverifikasi — dibenarkan karena pg_cron tidak punya JWT; cron `*/15` aktif; secret header ada di perintah cron.
- `itunes-search`: proxy bersih — `q` minimal 2 karakter, `encodeURIComponent`, host tetap, tanpa secret, tanpa rate limit yang berarti (Low).
- `send-push` v6: cek peran via RPC + mencatat `sub` pemanggil; VAPID key hanya di env server; CORS allowlist (kelasx.my.id, github.io, localhost dev).
- `kas_log`: INSERT langsung ditolak, SELECT admin-only; trigger mencatat semua perubahan kas dengan `user_id` pelaku.
- `tugas_selesai`: unique `(tugas_id, user_id)` + tulis hanya milik sendiri.
- Tidak ada service_role key di frontend (repo, bundle, deploy, riwayat git — §4).
- Tidak ada `dangerouslySetInnerHTML`/`innerHTML`/`document.write`; tidak ada secret di localStorage.
- File publik v10.30 (`llms.txt`, `llms-full.txt`, `robots.txt`, `sitemap.xml`): 0 pola email/nomor HP/kata kunci sensitif.
- `set_status_kelompok_presentasi` publik adalah risiko yang diterima (aturan guru), bukan temuan — hanya mengubah kolom `status` pada baris tidak diarsipkan, dengan validasi enum.

---

## 15. Kesimpulan — apakah KelasX layak digunakan secara internal?

**Ya, layak digunakan secara internal — dengan syarat.**

Alasannya:
- **Tidak ada temuan Critical.** Celah Kritis sebelumnya (T1, eskalasi peran) sudah tertutup di live dan terverifikasi dari policy, trigger, constraint, dan tes mock.
- **Tidak ada kebocoran data massal atau eskalasi peran yang masih terbuka.** RLS aktif di semua tabel, penegakan peran ada di server (bukan hanya UI), dan tidak ada service_role key yang bocor ke frontend.
- **Satu temuan High (S1)** menyangkut **integritas polling**, bukan kerahasiaan data atau pengambilalihan akun — hasil polling bisa dimanipulasi, tetapi tidak ada data siswa yang bocor dan tidak ada peran yang bisa dicuri lewat jalur ini.
- **Tujuh temuan Medium** semuanya berbatas: membutuhkan akun login (S2, S4, S7), peran pengelola (S3, S5), atau menyangkut ketahanan operasional (S6, S8) — bukan celah yang bisa dieksploitasi anonim dari internet untuk membaca/mengubah data siswa secara massal.

**Syarat sebelum pemakaian internal dilanjutkan (urut prioritas):**
1. **Perbaiki dulu S1 + S5** (sebelum demo/bimbingan Senin bila memungkinkan): pindahkan insert suara polling ke RPC/trigger validasi; tambahkan CHECK `link_url LIKE 'https://%'` pada `materi.link_url` (+ validasi klien).
2. **Berikutnya S2 + S4 + S3:** kunci bucket `foto-anggota` ke folder milik sendiri; validasi format + rate limit `upsert_push_subscription`; allowlist URL di `send-push`.
3. **Lalu S6 + S7 + S8:** tutup signup email, aktifkan MFA admin + perkuat password, set batas MIME/ukuran bucket, dan buat strategi backup yang nyata (snapshot penuh + prosedur restore teruji) — termasuk memulihkan materi anekdot dari backup.
4. **Keputusan yang masih tertunda (N2):** putuskan gating privasi (`no_hp`, sosial media, status kas per anak — publik atau login-only?) dan terapkan di RLS/kolom.

**Yang tidak perlu dilakukan:** mematikan website. Risiko yang tersisa setelah syarat 1–2 dipenuhi berada pada tingkat yang wajar untuk pemakaian internal kelas (23 siswa + wali kelas), dengan catatan backup (syarat 3) tetap dikerjakan karena satu kehilangan data sudah terbukti terjadi.

---

## Lampiran: bukti-bukti kunci (diredaksi)

- **Policy RLS lengkap (156 baris):** `pg_policies` skema `public` + `storage` — diringkas di §3/§5/§11; dump tersimpan di `/tmp/audit2-policies.json` (bukan di repo).
- **Definisi fungsi SECURITY DEFINER (14):** `pg_get_functiondef` — tersimpan di `/tmp/audit2-funcs.json` (bukan di repo).
- **Konfigurasi Auth:** `GET /v1/projects/{ref}/config/auth` (nilai di §8; secret tidak pernah ditampilkan).
- **Konfigurasi Edge Function live:** `send-push` ACTIVE v6 `verify_jwt: true`; `tugas-reminder` ACTIVE v5 `verify_jwt: false`; `itunes-search` ACTIVE v5 `verify_jwt: true`.
- **Probe REST live (anon key, GET saja, hanya nama kolom + jumlah baris):** `profiles` 200 (kolom termasuk `no_hp`, `role`); `kas_iuran` 200; `member_logins`/`push_subscriptions`/`user_roles`/`kritik_saran`/`polling_suara`/`member_email_allowlist`/`admin_email_google`/`tugas_selesai` → 200 `[]`; `select=email_google` → 42703; embed `member_logins` via `profiles` → null (RLS memblokir).
- **Hitung baris backup:** `materi` live 0 vs backup 1; `tugas` live 4 vs backup 2; `kelompok_presentasi` live 26 vs backup 11; `kas_iuran` live 23 vs backup 23; `kas_transaksi` live 0 vs backup-19 4 / backup-20 0.
- **Akun Auth:** total 5 (4 Google + 1 email/password); MFA factors total 0.
- **Pemindaian secret:** `.env` (2 kunci, tanpa service_role); bundle `dist` + deploy (0 JWT; 1 kecocokan `sb_secret` = kode library supabase-js); riwayat git `kelas-x-demo` (0 secret; `.env` tidak pernah ter-commit).
- **Tes mock:** re-probe T1–T12 (§2); race klaim ganda (§2); anon reads (§2); Storage sebagai siswa (§2).
- **File:baris kunci:** `src/components/sections/PollingSection.tsx:85-93`; `src/pages/Materi.tsx:168,180,365`; `public/sw.js:99-110`; `supabase/functions/send-push/index.ts:74-82,99-126`; `supabase/functions/tugas-reminder/index.ts:74`; `supabase/migrations/034_perbaiki_audit_role.sql` (trigger, allowlist, RPC push, policy Storage); `supabase/migrations/006_foto_anggota.sql:15-18`; `supabase/migrations/011_paket_a.sql:63` (CHECK tautan); `src/pages/Kas.tsx:327-342` (dead code `catatLog`).
