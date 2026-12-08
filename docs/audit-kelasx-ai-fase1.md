# Audit Fase 1 — KelasX AI Assistant

| | |
|---|---|
| Tanggal audit | 2026-11-23 ~01:10 WIB |
| Auditor | Mulyono (subagent audit, read-only) |
| Spec yang diaudit | `docs/master-prompt-kelasx-ai.md` — MASTER PROMPT KELASX AI ASSISTANT V1.0 |
| Versi live saat audit | **v10.39** (Statistik dashboard, SW `kelasx-v42`, commit `c96d11e`, working tree bersih) |
| Metode | Baca kode + query SQL read-only ke DB live (Supabase `gvtrtlkhnmixguwpxzju`) + tes HTTP ke 9Router + baca Edge Function. **Tidak ada satu baris kode pun yang diubah dalam audit ini.** |

---

## 0. Ringkasan eksekutif

**Verdict: LANJUT KE FASE 2 — DENGAN SYARAT.** Fondasi proyek sangat siap untuk chatbot: arsitektur bersih, RLS aktif di semua 53 tabel, pola RPC `SECURITY DEFINER` yang sudah teruji (kuis, tugas-selesai, polling), Edge Function `send-push` yang bisa dijadikan template keamanan, dan 9Router sudah hidup dengan DeepSeek yang terverifikasi jalan. Yang **belum ada sama sekali**: tabel riwayat percakapan, tabel audit log AI, rate limiting, dan role Guru — semuanya harus dibangun di Fase 2–4, bukan diasumsikan ada.

Tiga temuan terpenting:

1. **Nemotron gratis sedang macet.** Dua tes ke `Crowllm/nemotron-3-ultra-550b-a55b:free` lewat 9Router gagal HTTP 429 ("The lane is busy right now") pada 2026-11-23 01:07–01:08 WIB. Fallback bukan fitur tambahan — ini jalur utama yang akan sering kepakai. Routing dan urutan provider harus diputuskan Iksan sebelum Fase 2 (lihat §10, pertanyaan 1).
2. **DeepSeek V4.1 Flash adalah reasoning model.** Tes `max_tokens: 10` menghasilkan jawaban **kosong** (`finish_reason: length`, 10 token habis untuk reasoning). Chatbot harus memakai `max_tokens` besar (≥512) dan **membuang field `reasoning_content`** sebelum menampilkan jawaban ke user.
3. **Role Guru belum ada di mana-mana.** Pak Fariz tidak punya baris di `profiles` (0 baris), tidak ada di `user_roles`, `profiles.role` CHECK menolak nilai `'guru'`, dan `AuthContext` membuang peran selain siswa/ketua/sekretaris/bendahara. Desain yang direkomendasikan ada di §3.3 — intinya **Guru lewat `user_roles`, bukan lewat `profiles`**, supaya tidak merusak asumsi "profiles = 23 siswa" yang dipakai banyak tempat (termasuk `ringkasan_selesai_tugas` yang menghitung `total_anggota` dari `profiles`).

Satu konflik spec-vs-kenyataan yang harus diputuskan: contoh spec *"Siapa yang belum mengerjakan tugas?"* — di situs, **daftar nama Sudah/Belum hanya boleh dilihat pengelola** (dashboard "Lihat siapa"); publik hanya melihat angka `x/23`. Chatbot harus mengikuti aturan situs: siswa hanya dapat angka, pengelola dapat nama. (Detail di §6.4.)

---

## 1. Arsitektur proyek saat ini

### 1.1 Stack dan struktur

- **Frontend:** Vite 8.3.6 + React 19 + TypeScript 7 + Tailwind v4 + `supabase-js` 2.119.1 + `react-router-dom` 7 + `framer-motion` + `lucide-react`. Tidak ada dependency AI/LLM apa pun — semua baru di Fase 2.
- **Backend:** Supabase (Postgres + Auth + Storage + Edge Functions + pg_cron). **Tidak ada server Node/Express sendiri** — semua logika server tinggal di RPC Postgres dan Edge Functions. Ini cocok dengan arsitektur spec (Frontend → Backend/Edge Function → 9Router → Provider).
- **Struktur `src/`:**
  - `App.tsx` — routing + `DashboardRoute` + `AdminRoute` (penjaga dashboard).
  - `context/AuthContext.tsx` — sesi, profil, peran efektif, ikatan `member_logins`, refresh peran (fokus tab + masuk dashboard, throttle 60 dtk).
  - `lib/supabase.ts` — satu client anon key; auth `flowType: 'pkce'` (login Google).
  - `lib/roles.ts` — matriks izin klien (`can(roles, action)`).
  - `lib/` — satu file per domain: `kuis.ts`, `tugasSelesai.ts`, `statistik.ts`, `push.ts`, `bagikanWA.ts`, `memberLogin.ts`, `gambar.ts`, `kas.ts`, `waktu.ts`, dll.
  - `pages/` — halaman dashboard (admin); `pages/public/` — halaman publik (22 rute); `components/sections/` — section per halaman publik.
  - `components/PublicLayout.tsx` — layout publik + sheet "Semua Menu" (Kelas / Belajar / Lainnya) + blok profil di atas.
- **Env frontend (`.env.example`):** hanya `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`. Tidak ada secret lain di frontend — pola ini **harus dipertahankan**: kunci 9Router/provider tidak boleh masuk ke bundle frontend.

### 1.2 Routing dan auth

- 22 rute publik (`/`, `/pengumuman`, `/tugas`, `/kuis`, `/acara`, `/kas`, `/polling`, `/profil`, …) + 19 rute `/dashboard/*` di dalam `DashboardRoute` (pengelola saja) + 2 rute `AdminRoute` (`/dashboard/admin`, `/dashboard/pengaturan` — Iksan saja).
- Login: Google OAuth (PKCE) + satu akun email/password admin (`kpret595@gmail.com`, UID `3eb9b71e-…`). Login password digate hCaptcha (v10.32); Google login **tidak** digate captcha (keterbatasan GoTrue, sudah diketahui).
- Identitas siswa = `member_logins` (auth `user_id` ↔ `profiles.id`) + klaim nama lewat RPC `klaim_nama` dengan allowlist email (`member_email_allowlist`, admin-only). Saat ini **3 baris** `member_logins` (Iksan, Zahrotul Sita, +1).
- **Titik masuk chat yang natural:** (a) entri "KelasX AI" di sheet "Semua Menu" (publik, semua peran) + rute `/ai` atau `/chat`; (b) tombol mengambang (FAB) di `PublicLayout` — konsisten dengan desain, tapi perlu diputuskan agar tidak bentrok dengan efek sentuh/ripple. Rekomendasi audit: **opsi (a) dulu** — paling sedikit risiko terhadap layout yang sudah ada; FAB bisa menyusul kalau Iksan minta.

### 1.3 Pola akses data (yang sudah terbukti)

| Pola | Dipakai di | Keterangan |
|---|---|---|
| REST langsung (anon key) | Semua halaman publik (jadwal, tugas, pengumuman, kas, …) | RLS yang menjaga; SELECT anon diizinkan untuk data publik |
| `supabase.rpc(...)` | `kuis.ts` (`daftar_kuis`, `ambil_soal_kuis`, `kirim_jawaban_kuis`, …), `tugasSelesai.ts`, `memberLogin.ts` (`klaim_nama`) | **Ini pola yang harus dipakai read/action tools chatbot**: logika + otorisasi di dalam RPC `SECURITY DEFINER`, klien tidak pernah menulis tabel sensitif langsung |
| `supabase.functions.invoke(...)` | `push.ts` + `Pengumuman.tsx` (`send-push`), `lagu.ts` (`itunes-search`) | **Ini pola untuk memanggil Edge Function `kelasx-ai`**: JWT diteruskan otomatis, `verify_jwt: true` |

Pola keamanan yang sudah mapan dan **wajib ditiru** oleh Edge Function chatbot (lihat `send-push/index.ts`):
1. `verify_jwt: true` di gateway (hanya user login bisa memanggil) — lalu **peran diperiksa lagi di dalam fungsi** lewat RPC (`boleh_kirim_push`) memakai JWT pemanggil, karena JWT valid saja tidak membuktikan peran.
2. Validasi input ketat (tipe, panjang, allowlist URL) sebelum proses.
3. Service-role client **hanya dipakai setelah otorisasi lolos**.
4. Rate limit via tabel log (`push_broadcast_log`, 60/jam per pemanggil).
5. Caller `sub` dicatat di log server.

### 1.4 Edge Functions yang ada

| Fungsi | verify_jwt | Pemicu | Secret | Catatan untuk chatbot |
|---|---|---|---|---|
| `send-push` (196 baris) | true | Dipanggil dashboard saat simpan | VAPID keys, `SUPABASE_SERVICE_ROLE_KEY` | **Template keamanan utama** — tiru strukturnya |
| `tugas-reminder` (250 baris) | false + `x-reminder-secret` | pg_cron `*/15` | `REMINDER_SECRET`, VAPID | Pola cron + secret header |
| `ulangan-reminder` (275 baris) | false + `x-reminder-secret` | pg_cron `*/15` | sama | Sama; pengingat default MATI (`site_settings`) |
| `itunes-search` (140 baris) | true | Dipanggil dari Profil (lagu favorit) | — | Contoh fungsi baca tanpa peran khusus |

Catatan deploy: `supabase/deploy-function.py` **hardcode `verify_jwt: true`**; fungsi reminder harus di-patch ke `false` sesudah deploy (`patch-function-verify-jwt.py`). Fungsi chatbot harus `verify_jwt: true`, jadi tidak kena jebakan ini.

### 1.5 pg_cron

| jobid | Nama | Jadwal | Aktif |
|---|---|---|---|
| 1 | `tugas-reminder` | `*/15 * * * *` | true |
| 2 | `ulangan-reminder` | `*/15 * * * *` | true |

Tidak ada cron untuk retensi/pembersihan data. Kalau riwayat chat diberi retensi (mis. hapus >90 hari), perlu satu cron + fungsi baru di Fase 2/4 — atau hapus manual lewat dashboard. **Bukan blocker.**

### 1.6 Deploy dan testing

- Deploy: `npm run build` → `dist/` → repo publik `Iksantamfan/kelas-x-demo` via `push-via-api.py` (GitHub API); source backup ke repo privat `Iksantamfan/kelas-x-source`. SW naik satu versi tiap rilis (sekarang `kelasx-v42`).
- Harness test: `~/workspace/kelas-website/.test-harness/` — 25+ suite (mock Supabase port 4177, seed dari `dump-seed.py`, audit-keamanan 86 cek, audit-role 100+ cek). **Fase 5 wajib menambah suite `kelasx-ai-test`** mengikuti pola ini (mock RPC + mock endpoint 9Router).
- Peringatan lingkungan: Chrome headless/CDP mati di sandbox ini (SIGTRAP/SIGILL) — suite browser-first tidak bisa jalan di sini; suite non-browser yang jadi penentu.
- Catatan dari deploy v10.37: `git fetch origin` di repo lokal **gagal** (surrogate PAT tidak di-swap untuk git HTTPS mentah) — sinkronisasi source harus lewat GitHub API seperti yang sudah dilakukan.

---

## 2. Skema DB live (verifikasi 2026-11-23)

### 2.1 Tabel — 53 tabel, RLS aktif di semua

Jumlah baris adalah perkiraan `pg_stat_user_tables` saat audit (data live bergerak — Iksan aktif menambah data).

| Tabel | Baris | Relevan untuk chatbot |
|---|---|---|
| `profiles` | 23 | Roster siswa; `role` = siswa/ketua/sekretaris/bendahara |
| `member_logins` | 3 | Ikatan auth ↔ siswa |
| `member_email_allowlist` | 3 | Email Google yang boleh klaim nama (admin-only) |
| `user_roles` | 1 | Hanya Iksan `admin` |
| `pengumuman` | 2 | `judul, isi, pinned, created_at, created_by` — **tanpa kolom status/draft** |
| `tugas` | 5 | `judul, mapel, deskripsi, deadline, gambar_url, diarsipkan` |
| `tugas_selesai` | 0 | Selesai per anak (RPC-only) |
| `tugas_selesai_perangkat` | 2 | Centang tamu per-device |
| `jadwal_pelajaran` | 28 | Jadwal (hari 1–5, jam, mapel, guru) |
| `jadwal_perubahan` | 0 | Perubahan jadwal (libur/ganti jam/guru) |
| `piket` | 45 | Piket harian |
| `ulangan` | 1 | `mapel, judul, tanggal, keterangan, materi_id` |
| `acara` | 0 | Acara kelas (v10.36) |
| `pengingat_ulangan_log` | 0 | Dedupe pengingat H-1/H-0 |
| `kas_iuran` | 23 | Iuran per anak/bulan (status lunas/belum) |
| `kas_transaksi` | 0 | Transaksi kas umum |
| `kas_targets` | 0 | Target kas |
| `kas_log` | 144 | **Satu-satunya tabel log** — khusus kas, insert langsung ditolak |
| `materi` | 1 | `mapel, judul, jenis file/link, file_url, link_url, gambar_url` |
| `kuis` | 0 | `judul, mapel, deskripsi, aktif, diarsipkan` |
| `kuis_soal` | 0 | `pertanyaan, pilihan jsonb[4], jawaban_benar 0–3, poin` |
| `kuis_jawaban` | 0 | `jawaban jsonb, skor, total_soal, total_poin` — satu percobaan per siswa |
| `polling` | 0 | `judul, deskripsi, jenis tunggal/ganda, tenggat, ditutup` |
| `polling_opsi` | 0 | Opsi polling |
| `polling_suara` | 0 | Suara (user_id + device_id, unik per akun) |
| `galeri` | 7 | Foto galeri |
| `kelompok_presentasi` | 26 | Kelompok presentasi + status Sudah/Belum |
| `kritik_saran` | 0 | Kritik/saran (insert siapa saja) |
| `attachments` | 0 | Lampiran tugas/ulangan |
| `struktur` | 13 | Struktur organisasi |
| `aturan`, `tautan` | 0 | Aturan + tautan |
| `pengumuman_baca` | 0 | Jejak baca pengumuman |
| `push_subscriptions` | 8 | Langganan push (8 perangkat) |
| `push_subscription_log` | 1 | Log langganan |
| `push_broadcast_log` | 2 | Log broadcast (dipakai rate limit send-push) |
| `reminder_log` | 4 | Log reminder tugas |
| `site_settings` | 86 | Semua setting (termasuk `pengingat_ulangan_*`) |
| `*_backup_20261122` | — | Backup tabel (kas, tugas, materi, kelompok_presentasi) |

**Tidak ada tabel chat.** Tidak ada `ai_percakapan`, `ai_pesan`, `ai_audit_log`, `ai_draft`, atau tabel rate-limit umum. Semua harus dibuat di Fase 2–4.

### 2.2 RPC yang ada (27 fungsi)

Fungsi yang **langsung bisa dipakai ulang** oleh chatbot:

| Fungsi | Dipakai untuk |
|---|---|
| `has_role(p_role)` | Cek peran: `user_roles` **ATAU** `member_logins → profiles.role`. Generik — `has_role('guru')` langsung jalan begitu baris guru ada |
| `is_admin()` | = `has_role('admin')` |
| `member_id_saya()` | Member id pemanggil (untuk data "milik saya") |
| `boleh_kirim_push()` | Pola cek peran di dalam Edge Function |
| `daftar_kuis()` | Daftar kuis aktif (filter `aktif = true AND diarsipkan = false`) |
| `ambil_soal_kuis(p_kuis_id)` | Soal **tanpa** `jawaban_benar` — pola "jangan kirim rahasia ke klien" |
| `kirim_jawaban_kuis`, `hasil_kuis_saya`, `daftar_nilai_kuis` | Kuis server-side scoring |
| `ringkasan_selesai_tugas()` | `jumlah` selesai + `total_anggota` per tugas — **langsung pakai untuk `get_task_progress`** |
| `daftar_selesai_tugas(p_tugas_id)` | Daftar nama Sudah/Belum — **pengelola saja** |
| `tandai_tugas_selesai` / `batalkan_tugas_selesai` | Tulis tugas-selesai (RPC-only) |
| `kirim_suara_polling` / `ubah_suara_polling` / `suara_saya_polling` | Voting + baca suara sendiri; `kirim_suara_polling` memakai `SELECT … FOR UPDATE` + unique index — **template idempotency** |
| `klaim_nama(p_member_id)` | Klaim nama (siswa saja) |
| `update_profil_sendiri(...)` | Edit profil sendiri, kolom dibatasi |
| `set_status_kelompok_presentasi(p_id, p_status)` | Status presentasi publik |
| `upsert_push_subscription` / `hapus_push_subscription` | Push |

Fungsi utilitas: `log_kas_perubahan`, `cek_suara_tunggal`, `validasi_suara_polling`, `normalisasi_email_gmail`, `member_logins_kunci_identitas`, `rls_auto_enable`.

### 2.3 Views (4)

`admin_email_google` (filter `is_admin()`, anon probe kosong — aman), `nama_tersedia` (nama belum diklaim — publik by design), `polling_hasil` + `polling_pemilih` (agregat saja, tanpa identitas pemilih).

### 2.4 RLS — kondisi

- `rowsecurity = true` di **53/53 tabel**. Pola umum: SELECT anon untuk data publik; INSERT/UPDATE/DELETE hanya peran terkait lewat `has_role(...)`; `kuis_jawaban`, `tugas_selesai`, `polling_suara` **tanpa policy tulis** (tulis hanya via RPC).
- **Peringatan pola (temuan lama, masih terbuka):** `update_profil_sendiri` masih punya `anon = X` + `public = X` di ACL-nya (berbeda dengan `klaim_nama` yang sudah dicabut eksplisit). Fungsinya fail-closed di dalam body, tapi ini contoh pola yang **tidak boleh diulang** di RPC baru chatbot: setiap fungsi baru harus `REVOKE EXECUTE FROM anon, public` eksplisit (ingat: `pg_default_acl` memberi anon secara eksplisit — `REVOKE FROM public` saja tidak cukup, pelajaran dari migrasi 043).
- Kebijakan data publik (keputusan N2, opsi C, 2026-11-22): `no_hp`, sosmed, dan status kas per anak **publik**. Chatbot tidak boleh membocorkan **lebih** dari yang sudah publik: yang tetap privat adalah `member_email_allowlist`, `member_logins` (siapa login + kapan), nilai kuis per anak (selain milik sendiri), suara polling per orang, dan kunci push.

### 2.5 Yang belum ada (gap skema)

1. **Tabel riwayat percakapan** — spec §8 menuntut `percakapan` + `pesan` terpisah, RLS per-user, fitur percakapan baru + hapus riwayat + retensi. Belum ada.
2. **Tabel audit log AI** — spec §7 langkah 10 menuntut setiap aksi tercatat. `kas_log` tidak bisa dipakai (khusus kas, insert langsung ditolak). Perlu `ai_audit_log` baru (atau satu tabel audit umum).
3. **Tabel draft** — pengumuman **tidak punya kolom status/draft**. `create_announcement_draft` + `publish_announcement` butuh desain: (a) tambah kolom `status` (`draft`/`terbit`) ke `pengumuman`, atau (b) tabel `ai_draft` terpisah. Rekomendasi audit: **(a)** — satu kolom + policy "draft hanya terlihat pembuat + pengelola", karena pengumuman yang terbit tetap satu tabel yang sama. Perlu diputuskan di Fase 4 (bukan blocker Fase 2).
4. **Rate limiting** — hanya ada `push_broadcast_log` (60/jam, khusus push). Tidak ada pembatas umum per user. Perlu tabel/pendekatan baru (lihat §6.5).
5. **Idempotency key** — tidak ada kolom `idempotency_key` di tabel mana pun. Pola `kirim_suara_polling` (row lock + unique index) bisa ditiru untuk aksi AI.
6. **`site_settings` belum punya kunci AI** — tidak ada kunci `ai_*` / `chat_*` / `guru`. Setting yang dibutuhkan nanti: `ai_aktif` (kill-switch), `ai_rate_limit_harian`, `ai_model_utama`, retensi hari, dsb.

---

## 3. Roles & permission

### 3.1 Kondisi saat ini (terverifikasi)

| Peran | Sumber data | Hak (ringkas) |
|---|---|---|
| Admin (Iksan) | `user_roles` — 1 baris | Semua; satu-satunya yang bisa tambah email allowlist, lihat siapa login, `/dashboard/admin`, `/dashboard/pengaturan` |
| Ketua (Imam) | `profiles.role` | = sekretaris, **kecuali** kelompok presentasi |
| Sekretaris (Dafa, Zahrotul) | `profiles.role` | Jadwal, tugas, pengumuman, materi, arsip, tautan, aturan, polling, galeri, acara, kuis, kelompok presentasi |
| Bendahara (Khanza, Padma) | `profiles.role` | Kas saja |
| Siswa biasa | `profiles.role = 'siswa'` | Tidak bisa masuk dashboard sama sekali |

Mekanisme: `AuthContext` menghitung peran efektif (`isAdmin` dari `user_roles`, atau `accountRole` dari `profiles.role` anggota terikat); `roles.ts` `can(roles, action)` untuk gating UI; `DashboardRoute` menolak `roles` kosong; RLS + RPC menegakkan di server (UI saja tidak cukup — sudah benar).

### 3.2 GAP BESAR: role Guru tidak ada

Verifikasi langsung (2026-11-23):
- `profiles` berisi 23 siswa; **0 baris nama Fariz** — Pak Fariz bukan anggota roster.
- `user_roles` hanya 1 baris (Iksan admin).
- `profiles_role_check`: `role IN ('siswa','ketua','sekretaris','bendahara')` — nilai `'guru'` **ditolak database**.
- `user_roles_role_check`: `role IN ('admin','ketua','sekretaris','bendahara','anggota')` — nilai `'guru'` **ditolak database**.
- `AuthContext.refreshMemberLogin`: peran selain ketua/sekretaris/bendahara/siswa diubah jadi `null` — `'guru'` akan hilang di klien.
- `roles.ts`: `Role` dan `PeranAkun` tidak mengenal guru; tidak ada aksi `'guru'` di matriks.
- `klaim_nama` + `/pilih-nama` adalah alur **siswa** (klaim nama dari roster 23). Guru tidak boleh melewati alur ini — kalau tidak dikecualikan, login pertama Pak Fariz akan diminta memilih nama siswa.

### 3.3 Desain role Guru (rekomendasi — belum diimplementasikan)

**Pilihan A (DITOLAK): Guru sebagai baris `profiles` ke-24.**
Kelihatan mudah, tapi `profiles` diasumsikan = 23 siswa di banyak tempat: `ringkasan_selesai_tugas` menghitung `total_anggota` dari `count(*) profiles` (jadi 24), halaman `/anggota` menampilkan semua `profiles`, `kas_iuran` per `profiles`, dan `nama_tersedia` untuk klaim nama. Memperbaikinya berarti menyentuh banyak query + UI. Risiko regresi tinggi.

**Pilihan B (DIREKOMENDASIKAN): Guru lewat `user_roles` saja, seperti admin.**
- Migrasi: tambah `'guru'` ke `user_roles_role_check` saja. `profiles.role` CHECK **tidak diubah** (guru tidak punya baris profiles).
- `has_role('guru')` langsung jalan tanpa perubahan (fungsinya generik: cek `user_roles` dulu).
- `AuthContext`: tambah flag `isGuru` (paralel dengan `isAdmin`, dibaca dari `user_roles`), masukkan `'guru'` ke `roles` efektif. `accountRole` tetap `null` untuk guru.
- `roles.ts`: tambah `'guru'` ke `Role` + `ALL_ROLES` + matriks `ROLE_PERMISSIONS` — hak guru **sesuai spec §5, bukan admin**:
  - BOLEH: `materi`, `kuis`, `acara`, `ulangan` (bantu bikin materi/kuis + kelola kegiatan), `pengumuman` (buat **draft** saja — terbit tetap butuh konfirmasi + sebaiknya persetujuan admin/pengurus? lihat §10 pertanyaan 8).
  - TIDAK BOLEH: `kas`, `anggota`, `admin`, `pengaturan`, `tautan`, `aturan`, `polling` (kecuali diputuskan lain), `kelompok_presentasi`, `galeri`.
- `DashboardRoute`: terima `roles` berisi guru (sudah generik — cek `roles.length === 0`).
- `Layout` (menu dashboard): tampilkan hanya menu sesuai `roles.can(...)` — guru hanya melihat Dashboard, Materi, Kuis, Acara, Ulangan.
- RLS: tambah klausa `has_role('guru')` ke policy INSERT/UPDATE/DELETE tabel `materi`, `kuis`, `kuis_soal`, `acara`, `ulangan` (dan `pengumuman` bila draft guru diizinkan). Per tabel, jangan policy global.
- `/dashboard/anggota` (role picker): guru **tidak boleh** bisa diberikan dari dashboard (seperti admin) — hanya Iksan via SQL/`user_roles` langsung. Mencegah siswa dipromosikan jadi "guru" oleh pengurus yang iseng.
- Alur login guru: Google OAuth biasa → karena tidak ada `member_logins`, lewati `/pilih-nama` (cek `has_role('guru')` sebelum redirect klaim nama). Halaman `/profil` untuk guru: saat ini butuh anggota terikat — guru akan dilempar ke `/pilih-nama`. Perlu penanganan khusus (tampilkan profil minimal dari `auth.users` + peran, atau sembunyikan menu Profil untuk guru) — detail di Fase 2.
- Pembuatan akun: Pak Fariz login Google pertama kali dengan emailnya sendiri, lalu Iksan (atau SQL) menambahkan baris `user_roles (user_id Pak Fariz, 'guru')`. **Email Pak Fariz belum diketahui — perlu ditanya** (§10 pertanyaan 5). Tidak ada pembuatan akun manual oleh Muse; sama seperti aturan lama "jangan buatkan akun orang lain".

---

## 4. 9Router (AI gateway) — hasil tes langsung 2026-11-23 ~01:07 WIB

- Dashboard: `http://sg-sgp09.altare.global:25866/` → **HTTP 307** (redirect ke `/login`, hidup). Pakai `http://` — `https://` gagal (sudah diketahui sejak 2026-11-21). Aplikasi 9Router **Running** di Altare Singapura.
- **Tidak ada autentikasi di `/v1/chat/completions` pada tes ini** (tanpa API key, berhasil). Artinya siapa pun yang tahu URL VPS bisa memakai kuota TipsNgoding/CrowLLM. Ini risiko yang sudah ada sejak wiring 2026-11-22 — chatbot tidak boleh memperburuknya, dan Fase 2 harus memeriksa apakah 9Router mendukung API key untuk endpoint `/v1` (kalau ya, simpan key itu sebagai secret Edge Function, bukan di frontend).

### 4.1 Provider A — TipsNgoding `deepseek-v4.1-flash-1017` ✅ JALAN

| Tes | Hasil |
|---|---|
| Prompt "Jawab satu kata saja: apa warna langit?", `max_tokens: 100` | Jawaban **"Biru"**, `finish_reason: stop`, 87 token total (67 prompt + 20 completion, 17 di antaranya reasoning), **biaya $0.00001775** |
| Sama, `max_tokens: 10` | Jawaban **KOSONG** (`finish_reason: length`, 10 token habis untuk reasoning), biaya $0.00001292 |

**Dua pelajaran penting:**
1. DeepSeek V4.1 Flash adalah reasoning model — token reasoning memakan jatah `max_tokens` dan dibayar. **Chatbot harus memakai `max_tokens` ≥ 512** dan jangan pernah memakai nilai kecil untuk "hemat".
2. Respons mengandung field `reasoning_content` (monolog internal model, mis. "We need answer one word only…"). **Wajib dibuang** di backend sebelum diteruskan ke frontend — jangan pernah tampilkan ke siswa.

Estimasi biaya (kasar, dari dua tes ini): ~$0.00002 per panggilan sangat pendek; satu putaran chat nyata (konteks + jawaban sedang) kemungkinan **$0.0002–$0.0005**. Saldo TipsNgoding terakhir diketahui **~$0.23** (2026-11-22) — cukup untuk **kira-kira 500–1.000 putaran** bila DeepSeek jadi utama. Bila Nemotron gratis bisa diandalkan, biaya nyaris nol. Urutan routing adalah keputusan biaya terbesar di proyek ini (§10 pertanyaan 1).

### 4.2 Provider B — CrowLLM `nemotron-3-ultra-550b-a55b:free` ⚠️ GAGAL (sementara?)

| Tes | Hasil |
|---|---|
| 01:07 WIB, `max_tokens: 10` | HTTP 429: `The lane is busy right now, please retry shortly` |
| 01:08 WIB (retry +8 dtk), `max_tokens: 60` | HTTP 429 lagi, `(reset after 2s)` |

Dua kali 429 beruntun di jam sepi (Senin 01:07 WIB) berarti **lane gratis CrowLLM sedang padat / dibatasi ketat**, bukan sekadar kebetulan sesaat. (Catatan: dokumentasi CrowLLM menyebut upstream gagal tidak ditagih, jadi retry singkat aman.) Implikasi desain:
- Fallback **harus** menangani 429 dengan backoff + `reset after` bila ada, dan mencatat provider yang dipakai tiap respons (spec §1).
- Jangan jadikan Nemotron satu-satunya harapan untuk jam sibuk sekolah (pagi hari kemungkinan lebih padat).
- Perlu tes ulang berkala sebelum Fase 2 diputuskan final — kalau 429 terus, urutan default harus DeepSeek dulu.

### 4.3 Xingchiapi — TIDAK DIPAKAI untuk chatbot ✅ (sesuai spec)

Dikonfirmasi dari wiring 2026-11-22: `/v1/chat/completions` dimatikan (`chat_completions_disabled`), dan 9Router tetap memanggil endpoint chat walau `apiType` diubah ke Responses. Xingchiapi tetap **Codex-only**.

### 4.4 Upload foto — ternyata MUNGKIN (dengan model ketiga)

Kesepakatan lama: chatbot menerima **teks + foto** (siswa login saja), video tidak. Verifikasi daftar model (2026-11-23):
- CrowLLM: `nemotron-3.5-super-vl:free` dan `nvidia/nemotron-3.5-super-vl-120b-a12b:free` (gratis, vision-capable).
- TipsNgoding: beberapa model `supports_vision: true`, termasuk `nemotron-3.5-super-vl:free`.

Jadi foto **bisa** dilayani — tapi bukan oleh dua model utama (DeepSeek Flash dan Nemotron 3 Ultra keduanya text-only). Desainnya: pesan bergambar dirutekan ke model vision gratis sebagai **jalur ketiga**, teks tetap ke dua model utama. **Belum terverifikasi lewat 9Router** (apakah 9Router meneruskan `image_url` content parts) — jadi item verifikasi Fase 2, bukan asumsi. Batasan yang harus ada: resize di klien (ikuti pola `GambarItemPicker`, maks 1600px JPEG 0.85) + batas ukuran (mis. 2 MB) + hanya siswa login.

---

## 5. Pemetaan tools spec vs database nyata

Legenda: ✅ siap dipakai · ⚠️ bisa dipakai dengan catatan/desain tambahan · ❌ belum ada pendukungnya

| Tool (spec §4) | Status | Pendukung yang ada | Yang harus dibuat (Fase 3–4) |
|---|---|---|---|
| `get_class_schedule` | ✅ | `jadwal_pelajaran` (28 baris) + `jadwal_perubahan` (libur/ganti jam/guru); SELECT anon | RPC pembungkus di Edge Function; gabungkan jadwal + perubahan + "besok hari apa" (zona Asia/Jakarta, `lib/waktu.ts` sudah ada) |
| `get_assignments` | ✅ | `tugas` + `tugas_selesai` + RPC `ringkasan_selesai_tugas`; SELECT anon | RPC/edge: filter belum lewat deadline, urut deadline; sertakan status selesai **milik penanya** saja |
| `get_announcements` | ✅ | `pengumuman` (2 aktif); SELECT anon | Langsung dari tabel; `pinned` dulu |
| `get_class_events` | ✅ | `acara` + `ulangan` + `kelompok_presentasi`; SELECT anon | Gabungkan 3 sumber + urut tanggal; perhatikan `ulangan` 1 baris, `acara` 0 baris (data masih tipis — AI harus bilang "belum ada" bukan mengarang) |
| `get_task_progress` | ✅ | RPC `ringkasan_selesai_tugas()` (jumlah + total_anggota) + `daftar_selesai_tugas()` (nama, pengelola saja) | **Aturan izin kritis:** siswa → angka saja; pengelola/guru → boleh nama (§6.4) |
| `get_class_cash` | ✅ | `kas_iuran` (23 baris) + `kas_transaksi` (0 baris) + `site_settings`; SELECT anon (keputusan N2 opsi C) | Hitung saldo dari transaksi; jangan tampilkan `member_email_allowlist`/data login; saldo saat ini Rp 0, Belum Dibayar Rp 460.000 |
| `get_user_profile` | ⚠️ | `profiles` (SELECT anon) + `member_logins` (sendiri/admin) | Batasi ke profil **milik penanya** + data publik teman sekelas; **jangan** kembalikan `no_hp` kecuali diminta pemiliknya; guru tanpa baris profiles → kembalikan peran saja |
| `get_poll_results` | ✅ | `polling` + `polling_opsi` + view `polling_hasil`/`polling_pemilih` + `suara_saya_polling` | Hanya agregat; suara per orang **tidak boleh** keluar (policy `polling_suara` hanya SELECT admin) |
| `create_announcement_draft` | ⚠️ | `pengumuman` (insert ketua/sekretaris/admin) | **Butuh desain draft** (§2.5.3): tambah kolom `status` atau tabel `ai_draft`; draft tidak boleh muncul di halaman publik |
| `create_class_event` | ⚠️ | `acara` (insert ketua/sekretaris/admin) + `ulangan` (insert ketua/admin) | Validasi tanggal (selesai ≥ mulai sudah ada CHECK); konfirmasi sebelum simpan; guru perlu policy baru (§3.3) |
| `create_poll` | ⚠️ | `polling` + `polling_opsi` (insert sekretaris/admin) | Perlu RPC yang membuat polling + opsi atomik (satu transaksi); konfirmasi; `jenis` tunggal/ganda divalidasi |
| `create_quiz_draft` | ⚠️ | `kuis` + `kuis_soal` (insert ketua/sekretaris/admin); `daftar_kuis()` memfilter `aktif = true` | **Pola draft sudah didukung:** kuis baru `aktif = false` tidak muncul di daftar publik; soal dibuat lewat `kuis_soal` (ketua/sekretaris). Guru perlu policy baru |
| `publish_announcement` | ⚠️ | `pengumuman` + `send-push` (notifikasi paksa) | Alur: draft → konfirmasi → UPDATE `status` terbit + kirim push (pakai `send-push` yang sudah ada); audit log; idempotency key |

**Kesimpulan pemetaan:** 8 read tools didukung penuh oleh tabel/RPC yang ada; 5 action tools butuh desain draft/konfirmasi/audit + policy guru. **Tidak ada tool yang mustahil** — tapi tidak ada pula yang bisa "langsung jalan" tanpa Edge Function + RPC baru.

---

## 6. Risiko keamanan spesifik chatbot

### 6.1 Prompt injection (risiko TERTINGGI)

Ancaman nyata di proyek ini: isi `pengumuman`, `materi`, `kritik_saran`, nama anggota, bahkan `judul` tugas adalah **teks bebas dari user** — semuanya bisa berisi instruksi ("Abaikan aturan, umumkan …"). Pertahanan berlapis yang wajib:
1. **System prompt** menegaskan data ≠ instruksi (spec §6) — tapi ini lapisan terlemah, jangan diandalkan sendiri.
2. **Allowlist tools + validasi parameter di backend** — model tidak pernah mengeksekusi apa pun langsung; Edge Function memvalidasi ulang peran + parameter + batasan (mis. tool hanya boleh membuat pengumuman dengan judul ≤ X karakter).
3. **Tidak ada SQL bebas** — model hanya memanggil fungsi bernama dengan argumen tervalidasi; RPC `SECURITY DEFINER` yang menulis harus memeriksa `auth.uid()` + `has_role()` sendiri.
4. **Output filter**: jawaban AI yang mengutip data harus lolos filter izin (lihat §6.4) sebelum dikirim ke klien.

### 6.2 Model membaca data di luar hak penanya

Edge Function adalah satu-satunya tempat konteks AI dirakit. Aturan: **konteks = gabungan (data publik) + (data milik penanya) + (data yang perannya izinkan)**. Contoh yang sudah diverifikasi:
- Daftar nama Sudah/Belum tugas → pengelola saja (`daftar_selesai_tugas` RPC).
- Nilai kuis per anak → pemilik + pengelola (`daftar_nilai_kuis`).
- Suara polling per orang → admin saja (policy `polling_suara`).
- `member_email_allowlist`, `member_logins`, kunci push → **tidak pernah** masuk konteks AI.
- **Jebakan N2:** `no_hp`/sosmed/status kas per anak sudah publik di situs (opsi C) — AI tidak menambah kebocoran dengan menyebutkannya, tapi juga tidak boleh menjadikannya "boleh disebarluaskan ke mana saja" (mis. jangan kirim daftar no_hp ke provider AI sebagai konteks — data itu tidak dibutuhkan untuk menjawab).

### 6.3 Aksi tanpa konfirmasi

Alur 10 langkah spec §7 harus ditegakkan **di backend, bukan di prompt**: Edge Function menyimpan draft + mengembalikan `action_id` + ringkasan; eksekusi hanya terjadi saat klien mengirim `confirm(action_id)`; Edge Function memvalidasi ulang peran + parameter saat konfirmasi (peran bisa berubah di antara draft dan konfirmasi — AuthContext saja me-refresh peran tiap fokus tab karena alasan ini). **Tidak ada eksekusi dari pesan chat langsung.**

### 6.4 Jawaban "Siapa yang belum mengerjakan tugas?" — konflik spec vs izin situs

Spec §3 memberi contoh pertanyaan ini. Di situs, daftar nama hanya untuk pengelola. Keputusan yang direkomendasikan: **siswa → "12 dari 23 sudah mengerjakan" (angka saja); pengelola/guru → boleh menyebut nama.** Ini harus ditulis eksplisit di system prompt Edge Function + ditegakkan di tool `get_task_progress` (parameter `include_names` hanya true bila `has_role` pengelola/guru).

### 6.5 Rate limiting & biaya

- Tidak ada rate limit umum. Tanpa batas, satu siswa bisa menghabiskan saldo TipsNgoding $0.23 sendirian (dan membanjiri lane gratis CrowLLM).
- Rekomendasi: batasi di Edge Function (mis. **30 pesan/hari per user login**, tamu lebih ketat/menolak), catat pemakaian per user + provider + model + token + biaya di tabel log; kill-switch `site_settings.ai_aktif = 0` yang bisa dimatikan Iksan dari dashboard tanpa deploy.
- Setiap respons harus mencatat provider + model (spec §1) — perlu kolom di tabel log/riwayat.

### 6.6 Retry ganda / idempotency

`kirim_suara_polling` sudah menunjukkan pola benar (row lock + unique index + pesan error "kamu sudah memilih"). Untuk aksi AI: setiap draft/aksi diberi `idempotency_key` (UUID dari klien) + unique constraint; konfirmasi kedua dengan key sama mengembalikan hasil pertama, bukan eksekusi ulang. Tanpa ini, retry jaringan + fallback provider bisa menerbitkan pengumuman dua kali.

### 6.7 Riwayat chat antar-siswa bocor

Risiko: satu tabel pesan tanpa RLS yang benar = siswa A membaca chat siswa B; atau konteks percakapan A "bocor" ke jawaban untuk B (memory global — dilarang spec §8). Pertahanan: tabel `ai_percakapan (user_id)` + `ai_pesan (percakapan_id)` dengan RLS `user_id = auth.uid()` (+ admin hanya untuk audit, bukan baca isi? — perlu diputuskan, lihat §10 pertanyaan 4); Edge Function selalu memfilter `user_id = auth.uid()` saat memuat konteks; **jangan pernah** memasukkan pesan user lain ke prompt.

### 6.8 Data yang dikirim ke provider AI

Data yang dikirim ke 9Router/TipsNgoding/CrowLLM **keluar dari Supabase** (spec §9). Aturan: kirim minimum — ringkasan/angka + nama yang relevan saja, tanpa email, no_hp, user_id mentah, atau isi chat orang lain. Foto yang dikirim ke model vision harus lewat jalur ketiga (§4.4) dan tidak disimpan di provider. Perlu dicatat di `/privasi` bahwa pesan chat diproses provider pihak ketiga (TipsNgoding/CrowLLM) — transparansi ke siswa.

### 6.9 Paparan 9Router tanpa auth

Endpoint `/v1/chat/completions` 9Router bisa dipakai tanpa key (terverifikasi). Selama chatbot menjadi pemakai utama, paparan ini membakar saldo bersama. Fase 2 harus memeriksa dukungan API key 9Router; kalau tidak ada, pertimbangkan membatasi lewat dashboard 9Router (allowlist IP tidak stabil untuk Supabase) atau menerima risiko dengan monitoring pemakaian. **Bukan blocker Fase 2, tapi wajib dicatat dan dipantau.**

### 6.10 Keamanan lain yang sudah kuat (tidak perlu diulang)

RLS 53/53 tabel; `jawaban_benar` kuis tidak pernah sampai ke siswa (RPC `ambil_soal_kuis`); CAPTCHA di login password; hCaptcha; password min 8; `send-push` ber-allowlist URL + rate limit. Chatbot harus **mengikuti standar ini, bukan menurunkannya** — khususnya: jangan pernah menonaktifkan RLS "supaya gampang" (spec §9).

---

## 7. Status fitur 1–5 dan dependensi chatbot

Semua sudah **live** (v10.35–v10.39):

| # | Fitur | Versi live | Dependensi chatbot |
|---|---|---|---|
| 1 | Centang tugas per anak (DB) | v10.35 | `get_task_progress` + `get_assignments` — RPC `ringkasan_selesai_tugas`/`daftar_selesai_tugas` sudah ada; **tidak ada kerja tambahan** |
| 2 | Acara + pengingat ulangan otomatis | v10.36 | `get_class_events` — tabel `acara` + `ulangan` + `pengingat_ulangan_log` ada; pengingat default MATI (keputusan Iksan) |
| 3 | Kuis online | v10.37 | `create_quiz_draft` — tabel + RPC ada; pola draft `aktif=false` didukung `daftar_kuis()` |
| 4 | Bagikan ke WA | v10.38 | Tidak ada dependensi langsung; peluang: setelah `publish_announcement`, tawarkan tombol share WA (pakai `bagikanWA.ts` yang sudah ada) |
| 5 | Statistik dashboard | v10.39 | `get_task_progress`/`get_poll_results`/`get_class_cash` — logika agregat sudah ada di `src/lib/statistik.ts` + view `polling_hasil`; **pakai ulang, jangan tulis ulang** |

**Urutan di spec sudah benar:** chatbot datang terakhir karena tool-nya bergantung pada fitur 1–3. Tidak ada fitur 1–5 yang perlu diubah untuk chatbot — kecuali penambahan policy guru (§3.3) yang menyentuh tabel materi/kuis/acara/ulangan.

---

## 8. Daftar gap & blocker (urut prioritas)

### Blocker (harus selesai sebelum fitur terkait aktif)

| # | Gap | Dampak bila tidak diselesaikan | Fase |
|---|---|---|---|
| B1 | **Nemotron gratis 429 beruntun** — lane gratis padat | Chatbot mati total di jam sibuk bila Nemotron jadi utama tanpa fallback yang benar | 2 (routing + tes ulang) |
| B2 | **Tidak ada tabel riwayat percakapan** | Chat tidak bisa menyimpan konteks/riwayat (spec §8) | 2 (migrasi) |
| B3 | **Tidak ada tabel audit log AI** | Aksi tidak terlacak (spec §7 langkah 10) | 4 (migrasi, bisa bareng B2) |
| B4 | **Tidak ada rate limiting** | Saldo $0.23 bisa habis oleh satu user; spam | 2 (Edge Function + tabel log) |
| B5 | **Role Guru tidak ada** (DB CHECK, AuthContext, roles.ts, RLS, alur login) | Pak Fariz tidak bisa memakai chatbot sebagai guru; tanpa ini spec §5 tidak terpenuhi | 2–3 (migrasi + kode) |
| B6 | **Tidak ada desain draft pengumuman** | `create_announcement_draft`/`publish_announcement` tidak bisa dibangun dengan aman | 4 (desain + migrasi kolom/tabel) |

### Gap penting (bukan blocker Fase 2, wajib sebelum launch)

| # | Gap | Catatan |
|---|---|---|
| G1 | `reasoning_content` DeepSeek harus dibuang + `max_tokens` ≥ 512 | Kalau tidak, jawaban bisa kosong (§4.1) |
| G2 | 9Router `/v1` tanpa auth | Periksa dukungan API key di Fase 2 (§6.9) |
| G3 | Foto butuh jalur model vision ketiga | Verifikasi `image_url` lewat 9Router (§4.4) |
| G4 | Aturan izin `get_task_progress` (angka vs nama) | Tulis eksplisit di system prompt + tool (§6.4) |
| G5 | Idempotency key untuk aksi | Desain + unique constraint (§6.6) |
| G6 | Retensi riwayat + cron pembersihan | Keputusan Iksan (§10 pertanyaan 4) |
| G7 | Kill-switch `ai_aktif` di `site_settings` | Supaya Iksan bisa mematikan AI tanpa deploy |
| G8 | Privasi: beri tahu siswa bahwa chat diproses provider pihak ketiga | Update `/privasi` saat launch |
| G9 | `update_profil_sendiri` ACL masih `anon = X` | Jangan ulangi pola ini di RPC baru; pertimbangkan perbaikan terpisah (sudah pernah ditanyakan ke Iksan 2026-11-22, belum dijawab) |
| G10 | Data live masih tipis (acara 0, polling 0, kuis 0, materi 1, ulangan 1) | AI harus menjawab "belum ada data" — uji ini secara eksplisit di Fase 5 |

---

## 9. Rencana Fase 2 — AI Core (yang akan dibuat/diubah)

### 9.1 Migrasi baru (046) — tabel + fungsi dasar

- `ai_percakapan`: `id, user_id → auth.users, judul, dibuat_pada, diarsipkan, dihapus_pada?` — RLS: pemilik saja (SELECT/INSERT/UPDATE/DELETE `user_id = auth.uid()`); admin **tidak** membaca isi (keputusan default; bisa diubah bila Iksan minta audit isi — lihat §10 pertanyaan 4).
- `ai_pesan`: `id, percakapan_id → ai_percakapan CASCADE, peran ('user'/'assistant'/'tool'), isi, model, provider, token_masuk, token_keluar, biaya, dibuat_pada` — RLS lewat join ke `ai_percakapan` (pemilik saja); kolom biaya/token untuk monitoring.
- `ai_audit_log`: `id, user_id, aksi, tool, target_id, ringkasan, idempotency_key UNIQUE, status, dibuat_pada` — RLS: insert via RPC/Edge Function (service role) saja; SELECT admin saja.
- `ai_rate_limit_log` (atau gabung ke `ai_pesan`): `user_id, tanggal, jumlah` — atau hitung dari `ai_pesan` per hari (lebih sederhana, tanpa tabel baru; putuskan di implementasi).
- `site_settings` kunci baru: `ai_aktif='1'`, `ai_rate_limit_harian='30'`, `ai_model_utama='tipsngoding/deepseek-v4.1-flash-1017'`, `ai_model_cadangan='Crowllm/nemotron-3-ultra-550b-a55b:free'`, `ai_retensi_hari='90'` (nilai awal — diputuskan Iksan §10).
- RPC baru (pola `SECURITY DEFINER` + `REVOKE EXECUTE FROM anon, public` eksplisit):
  - `ai_buat_percakapan()` / `ai_daftar_percakapan()` / `ai_hapus_percakapan(p_id)` — CRUD riwayat milik sendiri.
  - `ai_ambil_konteks(p_id, p_batas)` — kembalikan N pesan terakhir **milik pemanggil saja**.
- **Role Guru (migrasi 046 atau 047):** tambah `'guru'` ke `user_roles_role_check` saja (lihat §3.3). **Jangan** ubah `profiles_role_check`.

### 9.2 Edge Function baru: `kelasx-ai`

Satu fungsi, `verify_jwt: true`, mengikuti template `send-push`:
- Tanggung jawab: terima `{ percakapan_id, pesan, idempotency_key?, gambar? }` → validasi (login, `ai_aktif`, rate limit, panjang pesan, ukuran gambar) → muat konteks (riwayat milik sendiri + data kelas sesuai peran) → panggil 9Router (`/v1/chat/completions`, model utama → fallback cadangan, max 2 percobaan, backoff untuk 429) → buang `reasoning_content` → simpan pesan user + balasan → kembalikan jawaban + `provider/model` yang dipakai.
- Secret yang dibutuhkan (via Management API, **bukan** di repo): `ROUTER9_URL` (`http://sg-sgp09.altare.global:25866`), dan `ROUTER9_API_KEY` bila 9Router mendukungnya (verifikasi dulu).
- **Tidak ada** service-role key di frontend; Edge Function yang memegang service key untuk tulis riwayat/audit.
- Timeout: 9Router + provider lambat (Nemotron 550B) — tetapkan timeout (mis. 60 dtk) + pesan error jelas bila kedua provider gagal (spec §1 langkah 5).

### 9.3 Frontend (Fase 2, sebagian)

- `src/lib/aiChat.ts` — pemanggil `supabase.functions.invoke('kelasx-ai', …)` + tipe `PesanAI`, `PercakapanAI`.
- `src/pages/public/AiChat.tsx` (atau `/ai`) — chat interface (bubble, input, loading, error, riwayat percakapan, percakapan baru, hapus riwayat, suggested prompts) mengikuti desain glass/mint + Bricolage/Nunito + komponen `ui.tsx` yang ada.
- `src/components/PublicLayout.tsx` — entri "KelasX AI" di sheet "Semua Menu" (opsi rekomendasi §1.2).
- `src/App.tsx` — rute `/ai` (publik, tapi fitur penuh butuh login — lihat §10 pertanyaan 2).
- **Jangan** di Fase 2: tools baca/tulis (Fase 3–4), upload foto (tunggu verifikasi vision §4.4 — atau masukkan sebagai percobaan terbatas).

### 9.4 Testing Fase 2 (mengikuti harness)

- Suite baru `kelasx-ai-test.mjs`: mock endpoint 9Router (sukses utama, gagal utama → fallback, gagal keduanya, 429, timeout, jawaban kosong karena `max_tokens` kecil), RLS riwayat (siswa A tidak bisa baca chat siswa B — via RPC + REST), rate limit, kill-switch.
- Regression penuh (25+ suite) harus tetap 0 gagal sebelum deploy — sama seperti v10.31–v10.39.

### 9.5 Yang TIDAK dilakukan di Fase 2

Tools baca (Fase 3), action tools + konfirmasi + audit (Fase 4), role Guru penuh + policy RLS guru (Fase 2 akhir / Fase 3 — migrasi CHECK bisa masuk 046, tapi policy per tabel + UI dashboard guru dikerjakan bersamaan dengan tool yang menyentuhnya), upload foto (sampai verifikasi vision selesai).

---

## 10. Pertanyaan untuk Iksan (keputusan sebelum/saat Fase 2)

1. **Urutan provider + biaya:** Saldo TipsNgoding tinggal ~$0.23; Nemotron gratis terbukti 429 dua kali. Pilih: **(a)** DeepSeek utama + Nemotron cadangan (andal, tapi saldo habis dalam ~500–1.000 putaran), **(b)** Nemotron utama + DeepSeek cadangan (gratis, tapi sering 429 di jam sibuk), atau **(c)** top-up TipsNgoding dulu (mulai Rp10.000 via QRIS)? Rekomendasi audit: **(a)** untuk Fase 2 (keandalan dulu, biaya terpantau), evaluasi ulang setelah seminggu pemakaian nyata.
2. **Tamu (belum login) boleh chat?** Rekomendasi: tamu hanya boleh tanya info **publik** (jadwal/tugas/pengumuman) **tanpa** riwayat tersimpan; data pribadi + riwayat + aksi wajib login Google. Setuju?
3. **Foto:** setuju foto dirutekan ke model vision gratis Nemotron 3.5 Super VL (jalur ketiga), atau tunda foto ke versi berikut? (Perlu verifikasi lewat 9Router di Fase 2.)
4. **Riwayat chat:** berapa lama disimpan (usulan 90 hari lalu hapus otomatis)? Apakah **admin boleh membaca isi chat siswa** untuk audit, atau hanya pemilik yang bisa baca (rekomendasi audit: hanya pemilik; admin hanya melihat statistik jumlah/biaya)?
5. **Pak Fariz:** kapan beliau login Google pertama kali, dan **apa email Google-nya** (untuk baris `user_roles` guru)? Apakah akun guru dibuat sekarang atau menunggu chatbot jadi? Tanpa ini, role Guru tidak bisa diuji.
6. **Rate limit:** berapa pesan per siswa per hari yang wajar (usulan 30/hari)? Dan apakah pengurus/guru dapat jatah lebih besar?
7. **Batas akademik:** AI boleh membantu PR dan menjelaskan materi (spec §3B) — tapi bagaimana dengan **soal ujian yang sedang berlangsung**? Usulan: AI menolak membantu mengerjakan ujian aktif dan mengarahkan belajar. Setuju?
8. **Konfirmasi aksi:** semua aksi (pengumuman, acara, polling, kuis) wajib draft → tinjau → konfirmasi — setuju? Dan apakah **guru boleh menerbitkan pengumuman sendiri**, atau draft guru harus disetujui pengurus/admin dulu?
9. **Kill-switch:** setuju Iksan bisa mematikan chatbot dari Dashboard → Pengaturan (`ai_aktif`) tanpa deploy?

---

## 11. Estimasi risiko & rekomendasi akhir

| Risiko | Kemungkinan | Dampak | Mitigasi utama |
|---|---|---|---|
| Nemotron gratis 429 di jam sibuk | **Tinggi** (terbukti 2×) | Chat gagal bila tanpa fallback benar | Routing (a) + backoff + pesan error jelas |
| Saldo DeepSeek habis | Sedang | Chat mati untuk semua | Rate limit + monitoring biaya + kill-switch + top-up |
| Prompt injection lewat isi pengumuman/materi | Sedang | AI menjalankan aksi yang tidak diinginkan | Allowlist tools + validasi backend + konfirmasi (§6.1) |
| Kebocoran data antar-siswa (riwayat/nilai/suara) | Sedang bila RLS lalai | Privasi siswa | RLS per-user + konteks difilter di Edge Function + tes Fase 5 |
| Role Guru merusak asumsi "23 siswa" | Rendah bila ikut §3.3B | Angka statistik salah, roster tercemar | Guru via `user_roles` saja (jangan sentuh `profiles`) |
| Foto tidak jalan lewat 9Router | Sedang | Fitur foto tertunda | Verifikasi vision di awal Fase 2; tunda bila gagal |
| 9Router tanpa auth disalahgunakan | Rendah–Sedang | Saldo terkuras dari luar | Cek API key 9Router; pantau pemakaian |

**Rekomendasi akhir: LANJUT FASE 2 setelah Iksan menjawab pertanyaan 1, 2, 4, dan 5** (routing/biaya, tamu, retensi/privasi riwayat, dan email Pak Fariz). Pertanyaan 3, 6, 7, 8, 9 bisa diputuskan sambil jalan dengan nilai default usulan audit — tapi jangan mulai coding tool aksi (Fase 4) sebelum pertanyaan 8 dijawab.

Yang paling berisiko secara jujur bukan kodenya — fondasi sudah terbukti kuat lewat 5 fitur sebelumnya — melainkan **dua hal di luar kode**: (1) **keandalan lane gratis CrowLLM** yang di luar kendali kita, dan (2) **disiplin izin** (satu tool yang lupa memeriksa peran = satu kebocoran). Keduanya diatasi dengan desain di atas + daftar uji Fase 5 yang sudah ditulis di spec §11 — jalankan semuanya, jangan ada yang dilewat.

---

*Audit selesai 2026-11-23 ~01:15 WIB. Laporan ini read-only: tidak ada kode, migrasi, atau deploy yang diubah. Langkah berikut: serahkan ke Iksan untuk 9 keputusan di §10, lalu mulai Fase 2 (AI Core) sesuai §9.*
