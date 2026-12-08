# Audit Sistem Role & Permission — Website Kelas X (kelasx.my.id)

**Tanggal:** 21 November 2026 (±21:43–22:30 WIB)
**Auditor:** Mulyono (read-only — tidak ada kode diubah, tidak ada migrasi dijalankan, tidak ada tulis ke DB live)
**Ruang lingkup:** seluruh sistem role/permission — UI gating, RLS, RPC, Edge Functions, Storage, sinkronisasi role.
**Stack:** Vite + React + TS + Tailwind, Supabase project `gvtrtlkhnmixguwpxzju`, kode di `~/workspace/kelas-website`.

**Metode:**
- Baca kode gating (`src/lib/roles.ts`, `src/context/AuthContext.tsx`, `src/App.tsx`, `src/components/Layout.tsx`, halaman-halaman, `src/lib/push.ts`, `src/lib/memberLogin.ts`).
- Baca **langsung dari database live (read-only, SELECT)**: 145 policy RLS skema `public`, 15 policy Storage, definisi semua fungsi SECURITY DEFINER, trigger, unique constraint, column grants.
- Probe REST live **read-only** dengan anon key (GET saja): `profiles`, `kritik_saran`, `member_logins`, `push_subscriptions`, `user_roles`, `polling_suara`, `admin_email_google`, `nama_tersedia`.
- Tes REST terhadap **mock harness** (`.test-harness/notif-paksa-mock.mjs`, simulasi RLS) lewat skrip baru `.test-harness/audit-role-test.mjs` — 11/11 PASS. Mock hanya di memori + seed `/tmp/ks-seed`; tidak menyentuh DB live.
- Verifikasi konfigurasi Edge Functions via Management API (status + `verify_jwt`).

**Catatan penting soal mock:** mock TIDAK setia di semua jalur (lihat §7). Temuan yang mengandalkan mock selalu dicocokkan dengan teks policy/kode live. Temuan yang bertumpu pada teks policy live ditandai demikian.

---

## Ringkasan eksekutif

Sistem ini **pada dasarnya dibangun dengan benar**: RLS aktif di semua 30 tabel, sebagian besar penegakan peran dilakukan di server (bukan sekadar sembunyi di UI), dan kontrol negatif dasar bekerja (siswa tidak bisa tulis pengumuman/tugas/kas, tidak bisa ubah `profiles.role`, tidak bisa tambah `user_roles`).

Namun audit menemukan **1 celah KRITIS, 4 celah TINGGI, 2 SEDANG, dan 5 RENDAH** — semuanya nyata dan dapat dibuktikan, bukan teori:

| # | Temuan | Risiko |
|---|--------|--------|
| T1 | Siswa bisa **mengambil alih nama anggota mana pun** lewat REST langsung ke `member_logins` (PATCH/INSERT), melewati allowlist email `klaim_nama` — lalu **mewarisi peran** anggota itu (ketua/sekretaris/bendahara). Terbukti end-to-end di mock + teks policy live. | **Kritis** |
| T2 | Edge Function `send-push` **tidak memeriksa peran pemanggil** — siapa pun yang login (termasuk siswa biasa) bisa broadcast push ke semua perangkat dengan isi dan link apa pun. | **Tinggi** |
| T3 | Kolom `profiles.email_google` **bisa dibaca siapa pun (anon)** lewat REST — padahal migrasi 029 mengklaim sudah di-revoke. Terbukti live: email asli admin terambil. | **Tinggi** |
| T4 | Suara polling bisa dimanipulasi: **vote tanpa batas** (device_id buatan klien, tinggal diganti), **hapus suara siapa pun**, ubah suara perangkat lain (device_id terlihat oleh semua user login). | **Tinggi** |
| T5 | Tabel `push_subscriptions` bisa di-**UPDATE siapa pun (termasuk anon)** tanpa batas baris — endpoint notifikasi bisa dirusak/dibajak. | **Tinggi** |
| T6 | Bucket Storage `galeri` bisa di-upload dan di-**hapus siapa pun yang login** (bukan hanya admin). | **Sedang** |
| T7 | Perubahan role **tidak langsung berlaku** untuk user yang sedang login — hak lama bertahan sampai reload / refresh token (±1 jam). | **Sedang** |
| T8–T12 | Lima temuan Rendah (lihat §5). | **Rendah** |

**Yang paling mendesak:** T1 harus diperbaiki **sebelum Iksan mempromosikan Imam menjadi Ketua** (rencana yang sudah ada). Saat ini belum ada anggota belum-terikat yang memegang peran pengelola — tetapi begitu Imam dipromosikan sebelum ia login, siapa pun bisa mengklaim namanya; dan siapa pun yang sudah lebih dulu mengklaim namanya lewat REST akan otomatis menjadi Ketua saat promosi itu terjadi.

Tidak ada temuan yang mengharuskan website dimatikan malam ini, tetapi T1–T5 sebaiknya diperbaiki sebelum Senin (saat demo/bimbingan ke Pak Fariz dan saat makin banyak anak login).

---

## 1. Jawaban lima pertanyaan audit

### Q1. Apakah setiap role memiliki batasan akses yang benar?

**Sebagian besar benar dan konsisten antara UI dan RLS.** Matriks hasil audit (UI `roles.ts` vs RLS live):

| Fitur | Admin | Ketua | Sekretaris | Bendahara | Siswa | Keterangan |
|---|---|---|---|---|---|---|
| Pengumuman | ✅ tulis | ✅ tulis | ✅ tulis | ❌ | ❌ | UI = RLS (ketua+sekretaris) |
| Jadwal (+perubahan) | ✅ | ✅ | ✅ | ❌ | ❌ | UI = RLS |
| Materi | ✅ | ✅ | ✅ | ❌ | ❌ | UI = RLS |
| Tugas | ✅ | ✅ | ✅ | ❌ | ❌ | UI = RLS |
| Kas (iuran/transaksi/target) | ✅ | ❌ | ❌ | ✅ | ❌ | UI = RLS (bendahara saja) |
| Piket | ✅ | ✅ | ❌ | ❌ | ❌ | UI = RLS (ketua saja) |
| Ulangan | ✅ | ✅ | ❌ | ❌ | ❌ | UI = RLS (ketua saja) |
| Struktur | ✅ | ✅ | ❌ | ❌ | ❌ | UI = RLS (ketua saja) |
| Tautan / Aturan / Polling | ✅ | ❌ | ✅ | ❌ | ❌ | UI = RLS (sekretaris saja) |
| Galeri (tabel) | ✅ | ❌ | ❌ | ❌ | ❌ | UI = RLS; **tapi bucket Storage-nya terbuka (T6)** |
| Anggota / peran | ✅ | ❌ | ❌ | ❌ | ❌ | UI = RLS (admin saja) |
| Arsip | ✅ | ✅ | ✅ | ❌ | ❌ | UI memberi ketua 'arsip' untuk SEMUA jenis; RLS menolak arsip pada tabel sekretaris saja (T10, fail-closed) |
| Profil sendiri | ✅ | ✅ | ✅ | ✅ | ✅ | Via RPC `update_profil_sendiri` (terbatas, tervalidasi); REST langsung 403 |
| Kritik & saran | ✅ baca | ❌ | ❌ | ❌ | ✅ kirim saja | Insert siapa saja; SELECT hanya admin — sesuai desain |
| Presentasi (status) | ✅ | ✅ | ✅ | ✅ | ✅ | **Sengaja publik** via RPC (aturan guru) — risiko diterima, bukan temuan |
| Presentasi (buat/ubah/hapus kelompok) | ✅ | ⚠️ UI ya, RLS tidak | ✅ | ❌ | ❌ | RLS sekretaris saja; UI Tugas memberi ketua form-nya → 403 saat simpan (T9) |
| Lampiran (attachments) | ✅ | ✅ | ✅ | ❌ | ❌ | UI = RLS; **tapi bucket Storage `lampiran` terbuka untuk upload siapa saja (T8)** |
| Pengaturan / reminder | ✅ | ❌ | ❌ | ❌ | ❌ | AdminRoute + RLS admin saja |

**Kesimpulan Q1:** matriks peran sudah benar di tingkat RLS untuk semua fitur inti. Penyimpangan yang ada bersifat: (a) celah yang melewati matriks sama sekali (T1, T2, T5), (b) inkonsistensi UI-vs-RLS yang fail-closed (T9, T10), (c) Storage yang tidak mengikuti matriks tabel (T6, T8).

### Q2. Apakah endpoint API sudah memvalidasi permission di server?

**Sebagian besar ya — kecuali dua endpoint penting.**

- **RLS (PostgREST): ya.** Semua 30 tabel non-backup di skema `public` mengaktifkan RLS. Semua operasi tulis pada tabel konten dijaga `has_role()` / `is_admin()` di server. Klaim lama terverifikasi ulang: kas 403 untuk non-bendahara, jadwal 403 untuk non-ketua/sekretaris, ubah role 403 untuk non-admin, PATCH `profiles` langsung oleh siswa 403 — semuanya terbukti lewat tes mock (`.test-harness/audit-role-test.mjs`, 11/11) dan teks policy live.
- **RPC SECURITY DEFINER: sebagian besar ya.** `klaim_nama` (cek allowlist + sudah-terikat + unique), `update_profil_sendiri` (hanya 4 kolom milik anggota terikat, validasi panjang bio/nama + prefix URL foto + format lagu), `ubah_suara_polling` (cek polling ada/tidak ditutup/perangkat sudah bersuara/opsi milik polling) — semuanya memeriksa dengan benar. Pengecualian: `set_status_kelompok_presentasi` **sengaja tanpa cek auth** (aturan guru — risiko diterima, lihat §6).
- **Edge Functions: SATU TIDAK.** `send-push` tidak memeriksa peran pemanggil sama sekali (T2). `tugas-reminder` benar (cek `x-reminder-secret`, 401 bila salah). `itunes-search` benar untuk fungsinya (proxy API publik gratis, tanpa data sensitif; `verify_jwt: true` live).
- **Storage: TIDAK KONSISTEN.** Bucket `foto` (admin/sekretaris) dan `materi` (sekretaris/admin) benar; bucket `galeri` dan `lampiran` terbuka untuk semua user login (T6, T8).

### Q3. Bisakah pengguna mengakses fitur terlarang dengan memanipulasi URL atau request API?

**Manipulasi URL (client-side) — tidak.** `DashboardRoute` (`src/App.tsx:86-92`) mengarahkan ke `/login` bila belum login dan ke Beranda bila `roles.length === 0` (siswa biasa / belum terikat). `/dashboard/admin` dan `/dashboard/pengaturan` memakai `AdminRoute` (`src/App.tsx:94-107`, hanya `can(roles, 'admin')`). Menu dashboard (`src/components/Layout.tsx:105`) juga menyembunyikan item berdasarkan peran. Ini semua hanya UX — tetapi data di baliknya dijaga RLS, jadi memanipulasi URL tidak membuka data.

**Manipulasi request API (server-side) — YA, pada 5 jalur:**

| Jalur | Cara | Hasil | Temuan |
|---|---|---|---|
| REST `PATCH /member_logins` | Siswa ubah `member_id` di barisnya sendiri ke anggota lain | Diterima; peran anggota itu diwarisi | T1 (Kritis) |
| REST `POST /member_logins` | User belum terikat klaim anggota mana pun langsung | Diterima (policy izinkan); melewati `klaim_nama` + allowlist | T1 (Kritis) |
| Panggil `send-push` langsung | Siswa login panggil Edge Function dengan JWT-nya | Broadcast push ke semua perangkat | T2 (Tinggi) |
| REST `PATCH/DELETE /polling_suara` | Anon/siswa hapus atau tambah suara apa pun | Diterima (policy `true`) | T4 (Tinggi) |
| REST `PATCH /push_subscriptions` | Anon ubah endpoint/kunci baris mana pun | Diterima (policy `USING=true`) | T5 (Tinggi) |
| Storage API `galeri` | Siswa login upload/hapus file di bucket `galeri` | Diterima (policy hanya cek bucket) | T6 (Sedang) |

Yang **tidak** bisa dilakukan (terbukti tertutup): tulis pengumuman/tugas/materi/jadwal/kas sebagai siswa (403), ubah `profiles.role` sendiri (403), tambah baris `user_roles` (403 — teks policy live; mock di sini tidak setia, lihat §7), baca `kritik_saran` / `member_logins` / `push_subscriptions` / `user_roles` sebagai anon (200 dengan `[]` — RLS menyaring; probe live).

### Q4. Apakah perubahan role langsung berlaku dan tersinkronisasi?

**Tidak langsung.** Alur di `src/context/AuthContext.tsx`:

- Peran dimuat sekali saat login (`loadUserData`, baris ±130-175) dan dimuat ulang setiap `onAuthStateChange` — termasuk `TOKEN_REFRESHED` (token Supabase berumur ±1 jam).
- **Tidak ada** Realtime subscription, polling berkala, atau pemicu refresh setelah admin mengubah peran (grep `channel(`/`.subscribe(` di `src/` — nihil, kecuali `pushManager.subscribe` yang tidak terkait).
- `refreshMemberLogin` hanya dipanggil saat login dan setelah "Pilih namamu" berhasil.

**Dampaknya dua arah:**
- Promosi: user yang dipromosikan tetap melihat hak lama (siswa) sampai ia reload halaman / token-nya refresh (±1 jam).
- Demosi (lebih berbahaya): pengurus yang dicopot tetap memegang hak lama di UI sampai reload/refresh — dan karena penegakan tulis ada di RLS yang membaca peran **saat ini** dari DB, hak tulisnya di server sebenarnya sudah hilang seketika; yang tertinggal hanyalah UI yang menampilkan tombol-tombol lama (yang akan 403 saat ditekan). Jadi untuk operasi tulis, server sudah benar; yang tertinggal adalah tampilan.

**Kesimpulan Q4:** sinkronisasi peran di sisi server bersifat seketika (RLS membaca `member_logins`→`profiles.role` setiap query), tetapi **di sisi klien tertunda sampai reload/refresh token (±1 jam)**. Risiko Sedang (T7) — terutama membingungkan (tombol ada tapi 403) dan memberi jendela bagi user yang baru dicopot untuk mencoba-coba (walau server akan menolak).

### Q5. Apakah ada celah privilege escalation?

**Ya — satu Kritis, dan beberapa Tinggi.** Ringkasnya:

1. **Kritis — ambil alih identitas anggota (T1).** Siswa mengubah ikatannya sendiri ke anggota lain (atau mengklaim langsung) dan mewarisi perannya. Allowlist email tidak melindungi jalur ini karena allowlist hanya ada di RPC `klaim_nama`, bukan di policy tabel.
2. **Tinggi — broadcast push tanpa peran (T2).** Bukan eskalasi peran formal, tetapi memberi siswa kemampuan yang seharusnya hanya milik admin/pengelola (mengirim notifikasi ke semua HP).
3. **Tinggi — baca email Google semua anggota (T3).** Bukan eskalasi peran, tetapi kebocoran PII yang mempermudah peniruan identitas dan phishing.
4. **Tinggi — manipulasi polling (T4).** Bukan eskalasi peran, tetapi merusak integritas fitur yang dijanjikan "satu suara per akun".
5. **Tidak terbukti ada eskalasi via:** `user_roles` (hanya admin; teks policy), `profiles.role` (hanya admin; tes mock), `is_admin()`/`has_role()` (SECURITY DEFINER dengan `search_path` dikunci ke `public`, benar), `update_profil_sendiri` (hanya 4 kolom milik sendiri, tervalidasi), `klaim_nama` (allowlist + sudah-terikat + unique — benar **untuk jalur RPC-nya**).

---

## 2. Daftar temuan

### T1 — KRITIS — Siswa bisa mengambil alih nama anggota mana pun dan mewarisi perannya

**Bukti:**
- Policy live `member_logins` (`pg_policies`):
  - `member_logins update sendiri` — UPDATE, authenticated, `USING (user_id = auth.uid())`, `WITH CHECK (user_id = auth.uid())`. **Kolom `member_id` tidak dibatasi** di USING maupun WITH CHECK.
  - `member_logins insert sendiri` — INSERT, authenticated, `WITH CHECK (user_id = auth.uid())`. **`member_id` tidak dibatasi.**
  - Tidak ada trigger di `member_logins` (cek `pg_trigger` — nihil).
- Tes mock `.test-harness/audit-role-test.mjs` (mock meniru policy ini secara setia pada jalur PATCH — `notif-paksa-mock.mjs:160-165`):
  1. Ragil (siswa) POST pengumuman → **403** (baseline benar).
  2. Ragil klaim nama sendiri via RPC → berhasil.
  3. Ragil `PATCH /member_logins?user_id=eq.<uid-ragil>` body `{member_id: <id Zahrotul Sita>}` → **200, tersimpan**.
  4. Ragil POST pengumuman → **201 — eskalasi terbukti** (hak sekretaris).
  5. Kembalikan `member_id` → POST pengumuman kembali **403**.
  - Hasil tes: **11/11 PASS**.
- Mekanisme peran: `has_role()` (`public`, SECURITY DEFINER) membaca `member_logins` → `profiles.role` **setiap query** — jadi peran baru berlaku seketika di server untuk semua operasi tulis.

**Dampak dan kondisi live saat ini (dicek 21 Nov 2026):**
- Anggota yang sudah terikat: Iksan dan Zahrotul Sita (sekretaris). Anggota lain belum terikat; `profiles.role` mereka saat ini `siswa` — kecuali Zahro.
- Artinya **saat ini** belum ada anggota belum-terikat yang memegang peran pengelola. Tetapi celahnya aktif penuh:
  - Begitu Iksan mempromosikan Imam menjadi Ketua **sebelum Imam login**, siapa pun bisa mengklaim nama Imam lewat REST dan menjadi Ketua — padahal rencana promosi Imam sudah ada.
  - Siapa pun yang **lebih dulu** mengklaim/mengalihkan ikatannya ke seorang anggota, otomatis mewarisi peran anggota itu **saat anggota itu dipromosikan nanti**.
  - Allowlist `email_google` tidak melindungi jalur ini sama sekali (allowlist hanya diperiksa di `klaim_nama`, bukan di policy tabel).

**Rekomendasi:** cabut tulis langsung ke `member_logins` untuk user biasa — hapus policy INSERT/UPDATE authenticated, paksa semua penautan lewat RPC `klaim_nama` (dan pelepasan lewat admin). `terakhir_aktif` yang dipakai `AuthContext` untuk "Sedang login" harus dipindah ke RPC khusus (atau trigger `BEFORE UPDATE` yang menolak perubahan `member_id`/`user_id`/`email` dan hanya mengizinkan `terakhir_aktif`). Sampai diperbaiki, **jangan promosikan siapa pun yang belum login dan mengklaim namanya sendiri**; isi dulu `email_google` anggota yang akan dipromosikan — walau itu pun hanya melindungi jalur RPC, bukan jalur REST ini.

### T2 — TINGGI — `send-push` bisa dipanggil siapa pun yang login (broadcast push tanpa peran)

**Bukti:**
- `supabase/functions/send-push/index.ts` — seluruh badan fungsi: tidak ada satu pun pemeriksaan peran / `is_admin()` / `has_role()`. Komentar di baris atas mengklaim "verify_jwt true: hanya user login (admin) yang bisa memanggil" — klaim ini **salah**: `verify_jwt` hanya membuktikan pemanggil punya JWT valid, bukan bahwa ia admin.
- Konfigurasi live terverifikasi via Management API: `send-push` ACTIVE v5, `verify_jwt: true`. Jadi siapa pun dengan akun Google yang login (termasuk siswa biasa, bahkan akun yang belum memilih nama) bisa memanggilnya langsung dengan anon key + JWT-nya dan mengirim push berisi **judul/isi/URL apa pun** ke semua perangkat subscriber (saat ini 6 perangkat: 3 Android + 3 iOS).
- Kartu "Tes notifikasi" di `src/pages/Dashboard.tsx` (memanggil `kirimNotifTes()` → `send-push`) terlihat oleh **semua pengelola** (bendahara/sekretaris/ketua), bukan hanya admin — jadi broadcast via UI pun tidak terbatas pada admin.
- **Tidak diuji dengan pemanggilan live** (sengaja: akan mengirim push sungguhan ke semua HP). Bukti berupa kode + konfigurasi live — tingkat keyakinan tinggi.

**Dampak:** peniruan pengumuman resmi ("Pengumuman: besok libur, klik link ini") ke semua HP kelas; URL di payload bisa mengarah ke situs apa pun (phishing). Tidak ada pencatatan siapa yang memanggil.

**Rekomendasi:** di dalam fungsi, setelah memastikan JWT, periksa peran pemanggil lewat service-role client (baca `user_roles` / panggil `has_role` sebagai pemanggil) dan kembalikan 403 bila bukan admin (atau bukan pemegang aksi `pengumuman`). Batasi juga kartu "Tes notifikasi" di dashboard hanya untuk admin. Catat pemanggil (user id) di log.

### T3 — TINGGI — `email_google` bisa dibaca siapa pun (anon), padahal migrasi 029 mengklaim sudah di-revoke

**Bukti (live, read-only):**
- `GET /rest/v1/profiles?select=id,email_google` dengan **anon key** mengembalikan email asli, mis. baris admin: `{"id":"3eb9b71e-...","email_google":"rendymuhamad969@gmail.com"}`. `select=*` anon juga mengembalikan `email_google` dan `no_hp`.
- `information_schema.column_privileges`: `anon` masih memegang `SELECT` (bahkan `INSERT, UPDATE`) pada `profiles.email_google`.
- Migrasi `029_email_google_terakhir_aktif.sql:24` memang berisi `revoke select (email_google) on public.profiles from anon, authenticated;` — tetapi revoke itu **tidak berlaku di live**. Tidak ditemukan `GRANT` ulang di migrasi 030–033 maupun di file migrasi lain; penyebab pastinya tidak dapat dipastikan dari audit ini (kemungkinan migrasi tidak dijalankan sebagaimana tertulis, atau ada pemberian ulang di luar file migrasi). Fakta live-nya yang menentukan: revoke tidak berlaku.
- View `admin_email_google` sendiri benar (ada filter `where public.is_admin()`, probe anon mengembalikan `[]`). Tetapi view itu tidak berguna sebagai pelindung selama kolomnya sendiri bisa dibaca langsung dari `profiles`.

**Dampak:** semua email Google yang didaftarkan admin (saat ini 2, akan bertambah ke 23) bisa diambil siapa pun di internet dengan anon key yang memang publik. Email adalah PII; kebocoran ini juga mempermudah phishing yang menargetkan anak ("email kamu terdaftar di…") dan peniruan identitas.

**Rekomendasi:** jalankan ulang `REVOKE SELECT (email_google) ON public.profiles FROM anon, authenticated;` di live, lalu **verifikasi dengan probe REST anon** (harus error/tertutup, bukan 200 berisi email). Periksa juga proses penerapan migrasi (run-sql multi-statement — pastikan kegagalan di tengah file tidak lolos diam-diam). Jangka panjang: pindahkan `email_google` ke tabel terpisah yang hanya bisa dibaca admin.

### T4 — TINGGI — Suara polling dapat dimanipulasi tanpa batas

**Bukti:**
- `polling_suara` (kolom: `polling_id, opsi_id, dibuat_at, device_id`) — **tidak ada `user_id`, tidak ada unique constraint apa pun** (cek `pg_constraint` — nihil).
- Policy live: INSERT `true` untuk anon+authenticated; DELETE `true` untuk anon+authenticated; SELECT `true` untuk semua.
- Trigger `polling_suara_cek_tunggal` (aktif, terverifikasi di `pg_trigger`) hanya menolak insert kedua **dengan `device_id` yang sama** pada polling jenis `tunggal`. Tetapi `device_id` dibuat klien (`src/lib/device.ts` — UUID acak di localStorage): hapus localStorage / mode samaran / browser lain = identitas baru = suara baru, tanpa batas.
- `polling_suara` bisa dibaca siapa pun yang login (`src/pages/Polling.tsx:92` membaca `polling_id, opsi_id, device_id` semua baris) — jadi `device_id` orang lain terlihat dan bisa dipakai untuk **menghapus suara mereka** (DELETE terbuka) atau **mengubah suara mereka** lewat RPC `ubah_suara_polling` (yang hanya meminta `device_id`, tanpa bukti kepemilikan).
- Janji produk "satu suara per akun" (desain login Google) **tidak ditegakkan di server sama sekali**.

**Dampak:** hasil polling tidak dapat dipercaya — siapa pun bisa menggelembungkan, menghapus, atau mengubah suara. Untuk polling kelas yang hasilnya dipakai mengambil keputusan, ini merusak.

**Rekomendasi:** tambahkan `user_id` ke `polling_suara` + unique `(polling_id, user_id)` untuk user login (dan unique `(polling_id, device_id)` sebagai penguat untuk anon); cabut policy DELETE untuk non-admin (pengubahan suara hanya lewat `ubah_suara_polling`); sembunyikan `device_id` dari SELECT publik (tampilkan hanya agregat lewat view/RPC).

### T5 — TINGGI — `push_subscriptions` bisa di-UPDATE siapa pun, termasuk anon

**Bukti:**
- Policy live: `push update siapa saja` — UPDATE, peran `{anon, authenticated}`, `USING=true`, `WITH CHECK=true`. Tidak ada batasan baris. (SELECT memang tertutup untuk non-admin — probe anon mengembalikan `[]` — tetapi UPDATE tidak butuh SELECT.)
- Komentar di `src/lib/push.ts` mengakui pola ini disengaja untuk upsert ("tanpa `.select()` … tidak butuh policy SELECT"), tetapi policy yang ditulis (`USING=true`) jauh lebih longgar dari kebutuhan (update baris milik sendiri).
- **Tidak diuji dengan penulisan live** (akan mengubah data live). Bukti berupa teks policy. Satu catatan: eksekusi massal tanpa filter (`PATCH` tanpa `?filter`) sangat mungkin berhasil (perilaku PostgREST baku), tetapi belum diuji live — lihat §6.

**Dampak:** penyerang dapat merusak semua endpoint (push mati untuk semua perangkat) atau mengganti endpoint+kunci dengan miliknya sendiri lalu **menerima isi notifikasi** (server mengenkripsi payload dengan kunci yang ada di baris itu — bila kunci diganti milik penyerang, penyerang bisa mendekripsi).

**Rekomendasi:** cabut policy UPDATE terbuka; ganti dengan RPC SECURITY DEFINER `upsert_subscription(endpoint, p256dh, auth)` yang hanya menyentuh baris dengan endpoint itu (endpoint bersifat unik; penyerang tidak bisa enumerasi endpoint karena SELECT tertutup). Hapus subscription juga lewat RPC yang sama, bukan DELETE langsung (saat ini DELETE hanya admin — `matikanNotifikasi` di `src/lib/push.ts:115-128` memanggil DELETE langsung, sehingga penonaktifan notifikasi oleh user biasa gagal diam-diam di sisi DB; barisnya baru hilang saat `send-push` membersihkan endpoint 410 — perbaiki jalur ini bersamaan).

### T6 — SEDANG — Bucket Storage `galeri` bisa di-upload dan dihapus siapa pun yang login

**Bukti:**
- Policy Storage live (`schemaname='storage'`):
  - `galeri upload autentikasi` — INSERT, authenticated, hanya cek `bucket_id = 'galeri'`.
  - `galeri hapus autentikasi` — DELETE, authenticated, hanya cek `bucket_id = 'galeri'`.
  - Bandingkan: bucket `foto` (upload/hapus/ubah: admin ATAU sekretaris) dan `materi` (sekretaris ATAU admin) sudah benar; bucket `galeri` tidak memeriksa peran sama sekali.
- Tabel `galeri` sendiri benar (tulis hanya admin). Tetapi file di bucket bisa dihapus langsung lewat Storage API tanpa menyentuh tabel — baris galeri akan menunjuk ke URL mati.
- Halaman admin memakai `supabase.storage.from('galeri')` (`src/pages/Galeri.tsx:116-117`).

**Dampak:** siswa mana pun yang login bisa menghapus foto-foto galeri kelas dari storage dan mengunggah file sampah (menghabiskan kuota storage).

**Rekomendasi:** samakan policy bucket `galeri` dengan bucket `foto` (upload/hapus/ubah hanya admin; baca publik tetap).

### T7 — SEDANG — Perubahan peran tidak langsung berlaku di klien yang sedang login

**Bukti:** `src/context/AuthContext.tsx` — peran dimuat saat login dan pada `onAuthStateChange` (termasuk refresh token ±1 jam). Tidak ada Realtime subscription, polling, atau refresh setelah admin mengubah peran (grep `channel(`/`.subscribe(` di `src/` nihil). `refreshMemberLogin` hanya dipanggil saat login dan setelah klaim nama.

**Dampak:** user yang dipromosikan tetap tidak bisa memakai hak barunya sampai reload (±1 jam); user yang dicopot tetap melihat tombol-tombol lama (walau server akan menolak tulisannya dengan 403 — jadi dampak keamanan langsung rendah, tetapi membingungkan dan memberi jendela percobaan).

**Rekomendasi:** muat ulang peran secara berkala (mis. tiap 5 menit + saat window kembali fokus) atau pasang Realtime subscription pada perubahan `profiles.role`; tampilkan pesan bila hak berubah.

### T8 — RENDAH — Bucket Storage `lampiran` bisa di-upload siapa pun yang login

**Bukti:** policy `lampiran upload autentikasi` — INSERT, authenticated, hanya cek bucket. Tidak ada policy DELETE (jadi tidak bisa hapus). Tabel `attachments` sendiri dijaga sekretaris/ketua (RLS), jadi file yang diunggah siswa tidak bisa dirujuk menjadi lampiran — hanya menjadi file yatim.

**Dampak:** spam file yatim + pemakaian kuota storage. **Rekomendasi:** batasi upload `lampiran` ke sekretaris/ketua/admin seperti bucket `materi`.

### T9 — RENDAH — Ketua melihat form ubah kelompok presentasi, tetapi RLS menolak (403)

**Bukti:** `src/pages/Tugas.tsx:591-595` merender `KelompokPresentasiSection` dengan `bolehKelola={bolehUbah}` di mana `bolehUbah = can(roles, 'tugas')` (ketua ATAU sekretaris). Tetapi RLS `kelompok_presentasi` insert/update/delete hanya `has_role('sekretaris')`. Ketua yang menyimpan akan mendapat 403. Fail-closed (aman), tetapi membingungkan.

**Rekomendasi:** beri `bolehKelola` yang memeriksa peran sekretaris secara spesifik untuk bagian kelompok presentasi.

### T10 — RENDAH — Ketua diberi aksi `arsip` untuk tabel yang hanya bisa diarsipkan sekretaris

**Bukti:** `roles.ts` — ketua memiliki aksi `arsip`; arsip = UPDATE `diarsipkan` pada tabel asalnya. Untuk `polling`/`tautan`/`aturan` (sekretaris saja di RLS), upaya arsip oleh ketua akan 403. Fail-closed. **Rekomendasi:** batasi aksi `arsip` per jenis, atau biarkan (dampak hanya UX).

### T11 — RENDAH — `update_profil_sendiri` menerima URL foto apa pun dari bucket `foto-anggota`

**Bukti:** `update_profil_sendiri` hanya memeriksa prefix URL (`.../foto-anggota/%`). Siswa bisa memasang foto anggota lain sebagai fotonya sendiri (peniruan visual di profil/anggota). Dampak kosmetik; tidak ada akses data tambahan.

**Rekomendasi (opsional):** simpan nama file foto saat upload dan cocokkan dengan yang dipasang, atau terima perubahan foto hanya lewat jalur upload yang sama.

### T12 — RENDAH — Penghitung per-perangkat bisa di-spam siapa pun

**Bukti:** `pengumuman_baca` (INSERT `true` anon+authenticated) dan `tugas_selesai_perangkat` (INSERT/DELETE `true` anon+authenticated) — siapa pun bisa menambah/menghapus hitungan baca dan centang perangkat. Ini sesuai desain per-perangkat tanpa akun, tetapi angkanya tidak dapat dipercaya sebagai metrik.

**Rekomendasi:** terima sebagai keterbatasan desain, atau pindahkan hitungan ke sisi server yang terikat akun (sudah ada `tugas_selesai` per akun).

---

## 3. Risiko yang diterima (bukan temuan)

- **`set_status_kelompok_presentasi` bisa dipanggil siapa pun (termasuk anon).** Ini keputusan guru yang disengaja: kelompok yang presentasi mengubah statusnya sendiri dari halaman publik. Fungsi memeriksa `p_status` hanya `belum`/`sudah` dan hanya baris yang tidak diarsipkan. Risiko yang diterima: siapa pun yang membuka halaman bisa membalik status kelompok mana pun; admin mengoreksi dari dashboard. Tidak ada eskalasi peran dari sini (fungsi hanya mengubah satu kolom `status`).
- **Bacaan publik.** `profiles` (nama, jabatan, foto, `no_hp`, sosmed), `kas_iuran` (status bayar per anak), dan `site_settings` bisa dibaca anon — ini desain produk (halaman publik), walau keputusan privasi untuk nomor WA/sosial masih berstatus "belum diputuskan" oleh Iksan. Bukan temuan audit ini, tetapi dicatat: begitu diputuskan, pengetatannya harus di RLS + kolom, bukan hanya di UI.

---

## 4. Yang terverifikasi AMAN (tidak ada temuan)

- RLS aktif di semua 30 tabel non-backup; tabel backup (`*_backup_*`) tanpa policy = tidak bisa diakses via API sama sekali.
- Tulis pengumuman/tugas/materi/jadwal/kas sebagai siswa → 403 (tes mock + teks policy).
- Ubah `profiles.role` / tambah `user_roles` sebagai siswa → 403 (tes mock + teks policy).
- `user_roles` hanya bisa dibaca pemiliknya atau admin; tulis hanya admin.
- `klaim_nama` (jalur RPC): allowlist email, sudah-terikat, unique — benar.
- `update_profil_sendiri`: hanya 4 kolom milik anggota terikat, validasi panjang + format + prefix foto.
- `ubah_suara_polling`: cek polling ada, tidak ditutup, perangkat sudah bersuara, opsi milik polling, tunggal = 1 opsi.
- `tugas-reminder`: cek `x-reminder-secret` (401 bila salah); `verify_jwt: false` live terverifikasi — dibenarkan karena pg_cron tidak punya JWT.
- `itunes-search`: proxy API publik gratis, tanpa data sensitif; `verify_jwt: true` live.
- `is_admin()` / `has_role()`: SECURITY DEFINER dengan `search_path` dikunci ke `public` (aman dari pembajakan search_path).
- `kas_log`: INSERT langsung `CHECK=false` (hanya lewat trigger).
- `tugas_selesai`: unique `(tugas_id, user_id)` + tulis hanya milik sendiri.
- View `admin_email_google`: ada filter `is_admin()`; probe anon mengembalikan `[]`.
- `DashboardRoute`/`AdminRoute` + penyembunyian menu per peran (UI) konsisten dengan RLS untuk semua rute dashboard.

---

## 5. Rekomendasi perbaikan (urut prioritas)

| Prioritas | Perbaikan | Di mana | Kenapa |
|---|---|---|---|
| **1 (Kritis)** | Cabut tulis langsung `member_logins` untuk user biasa; paksa penautan lewat `klaim_nama`; izinkan update hanya `terakhir_aktif` (trigger `BEFORE UPDATE` yang menolak perubahan `member_id`/`user_id`/`email`). Lakukan **sebelum** mempromosikan Imam. | Policy `member_logins` + trigger baru (migrasi 034) | Menutup eskalasi peran T1. |
| **2 (Tinggi)** | Periksa peran pemanggil di `send-push` (403 bila bukan admin/pemegang `pengumuman`); batasi kartu "Tes notifikasi" hanya untuk admin. | `supabase/functions/send-push/index.ts` + `src/pages/Dashboard.tsx` | Menutup broadcast oleh siswa T2. |
| **3 (Tinggi)** | Jalankan ulang `REVOKE SELECT (email_google) …` di live + verifikasi via probe REST anon; audit proses penerapan migrasi. | Live DB + proses deploy migrasi | Menutup kebocoran email T3. |
| **4 (Tinggi)** | Tambah `user_id` + unique `(polling_id, user_id)` di `polling_suara`; cabut DELETE non-admin; sembunyikan `device_id` dari SELECT. | Migrasi + policy `polling_suara` | Menutup manipulasi suara T4. |
| **5 (Tinggi)** | Ganti policy UPDATE terbuka `push_subscriptions` dengan RPC upsert/hapus berbasis endpoint. | Policy + RPC baru | Menutup pembajakan endpoint T5. |
| **6 (Sedang)** | Samakan policy bucket `galeri` dengan `foto` (tulis hanya admin). | Policy Storage `galeri` | Menutup hapus/upload galeri T6. |
| **7 (Sedang)** | Refresh peran berkala / saat fokus / Realtime. | `src/context/AuthContext.tsx` | Menutup jeda sinkronisasi T7. |
| **8 (Rendah)** | Batasi upload `lampiran` ke sekretaris/ketua/admin. | Policy Storage `lampiran` | T8. |
| **9 (Rendah)** | Sembunyikan form kelompok presentasi dari ketua; batasi aksi `arsip` per jenis. | `src/components/KelompokPresentasi.tsx`, `src/pages/Tugas.tsx`, `src/lib/roles.ts` | T9, T10 (UX). |
| **10 (Rendah)** | Validasi kepemilikan foto di `update_profil_sendiri` (opsional). | RPC `update_profil_sendiri` | T11. |

**Verifikasi ulang setelah perbaikan:** jalankan kembali `.test-harness/audit-role-test.mjs` (harus menolak PATCH `member_id`), probe REST anon untuk `email_google` (harus tertutup), dan panggil `send-push` sebagai siswa di mock (harus 403 setelah ada cek peran).

---

## 6. Yang tidak dapat dipastikan (butuh tes lanjutan)

- **Eksekusi massal `PATCH /push_subscriptions` tanpa filter.** Policy mengizinkan UPDATE tanpa batas; apakah PostgREST live benar-benar menerapkan update ke semua baris tanpa filter tidak diuji — pengujian itu akan menulis ke DB live. Keyakinan tinggi berdasarkan perilaku PostgREST baku, tetapi belum terbukti dengan eksekusi.
- **Pemanggilan `send-push` sebagai siswa di live.** Tidak diuji karena akan mengirim push sungguhan ke semua HP. Bukti berupa kode (tidak ada cek peran) + konfigurasi live (`verify_jwt: true`, yang tidak memeriksa peran).
- **Penyebab revoke `email_google` tidak berlaku.** Pernyataan revoke ada di migrasi 029, tetapi tidak ada `GRANT` ulang di file migrasi mana pun; apakah migrasi tidak dijalankan sebagaimana tertulis atau ada pemberian ulang di luar file tidak dapat dipastikan dari audit ini.
- **Apakah ada pemanggilan berbahaya yang sudah terjadi.** Audit ini memeriksa konfigurasi dan kode saat ini, bukan log historis. Tidak ada bukti penyalahgunaan — tetapi juga tidak ada pencatatan yang akan menampilkannya (mis. tidak ada log pemanggil `send-push` atau perubahan `member_logins` yang bisa diaudit mundur tanpa `kas_log` sejenis).

---

## 7. Catatan tentang harness mock (temuan sampingan)

Mock `.test-harness/notif-paksa-mock.mjs` **tidak setia** pada dua jalur, sehingga tes yang sudah ada tidak dapat menangkap T1:

1. `member_logins` **POST**: mock menolak (hanya PATCH yang dimodelkan), padahal live **mengizinkan** INSERT dengan `CHECK (user_id = auth.uid())`. Jalur klaim langsung via REST tidak teruji oleh tes yang ada.
2. `user_roles` **POST**: mock mengizinkan (default-allow untuk tabel yang tidak terdaftar di `bolehTulis`), padahal live **menolak** (hanya admin). Tes mock tidak dapat membuktikan keamanan `user_roles`.

Rekomendasi: perbaiki `bolehTulis` di mock agar memodelkan policy live untuk `member_logins` (INSERT + PATCH) dan `user_roles` (tolak tulis non-admin), dan tambahkan `.test-harness/audit-role-test.mjs` (dibuat dalam audit ini) ke rangkaian regresi.

---

## Lampiran: bukti-bukti kunci

- **Policy RLS lengkap (145 baris):** hasil `pg_policies` skema `public` — diringkas di §1; teks lengkap tersimpan di `/tmp/audit-policies.txt` (bukan di repo).
- **Policy Storage (15 baris):** `/tmp/audit-storage.txt`.
- **Definisi fungsi SECURITY DEFINER:** `/tmp/audit-funcs.txt` (`is_admin`, `has_role`, `klaim_nama`, `update_profil_sendiri`, `set_status_kelompok_presentasi`, `ubah_suara_polling`, `cek_suara_tunggal`).
- **Probe REST live (anon key, GET saja):**
  - `GET /rest/v1/profiles?select=id,email_google` → `200`, berisi `rendymuhamad969@gmail.com` (T3).
  - `GET /rest/v1/kritik_saran`, `/member_logins`, `/push_subscriptions`, `/user_roles`, `/polling_suara` → `200 []` (RLS menyaring — benar).
  - `GET /rest/v1/admin_email_google` → `200 []` (view benar); `GET /rest/v1/nama_tersedia` → berisi nama yang tersedia (sesuai desain).
- **Konfigurasi Edge Function live (Management API):** `send-push` ACTIVE v5 `verify_jwt: true`; `tugas-reminder` ACTIVE v5 `verify_jwt: false`; `itunes-search` ACTIVE v5 `verify_jwt: true`.
- **Tes mock:** `.test-harness/audit-role-test.mjs` — 11/11 PASS (eskalasi T1 terbukti end-to-end; kontrol negatif lolos).
- **File:baris kunci:** `src/lib/roles.ts` (matriks), `src/context/AuthContext.tsx` (muat peran), `src/App.tsx:86-107` (DashboardRoute/AdminRoute), `src/components/Layout.tsx:105` (menu), `src/lib/push.ts:132-201` (kirimNotifPaksa/kirimNotifTes), `supabase/functions/send-push/index.ts` (tanpa cek peran), `supabase/functions/tugas-reminder/index.ts` (cek secret), `supabase/migrations/029_email_google_terakhir_aktif.sql:24` (revoke yang tidak berlaku), `supabase/migrations/030_peran_pengelola.sql` (has_role), `supabase/migrations/033_created_by_auth_users.sql` (FK auth.users).
