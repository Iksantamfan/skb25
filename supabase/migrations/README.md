# Migrasi Supabase, Website SKB 25 PKBM

## Cara menjalankan

Migrasi ini harus dijalankan manual lewat SQL Editor di dashboard Supabase.
Koneksi API Supabase yang dipakai Muse saat ini belum bisa menulis ke database,
jadi file SQL di sini tidak bisa dijalankan otomatis dari Muse.

### Langkah 1: jalankan skema dan seed

1. Buka dashboard Supabase project kelas, lalu buka **SQL Editor**.
2. Buka file `001_schema.sql` di folder ini, salin seluruh isinya.
3. Tempel ke SQL Editor, lalu klik **Run**.
4. Pastikan tidak ada error. Kalau ada error di tengah jalan, perbaiki dan jalankan
   ulang dari awal (tabel memakai `IF NOT EXISTS`, tapi seed tanpa unique key
   akan dobel kalau file dijalankan dua kali, lihat catatan di bawah).

### Langkah 2: buat akun Auth pertama

1. Di dashboard Supabase, buka **Authentication, Users**, lalu **Add user**.
2. Isi email dan password akun admin pertama (misalnya akun Iksan).
3. Setelah user dibuat, klik user tersebut dan salin **User UID**-nya.

### Langkah 3: tautkan akun Auth ke baris seed

Baris seed di `profiles` dibuat dulu dengan UUID tetap, tanpa FK ke `auth.users`,
supaya seed bisa jalan sebelum akun Auth ada. Setelah akun dibuat, tautkan
dengan mengganti `id` baris seed menjadi UID Auth. Jalankan di SQL Editor:

```sql
update public.profiles
set id = '<uid auth dari langkah 2>'
where nama = 'Iksan Maulana';
```

Ganti `<uid auth dari langkah 2>` dengan UID yang disalin, dan ganti nama kalau
akun admin pertama bukan Iksan. FK di tabel lain memakai `ON UPDATE CASCADE`,
jadi `created_by` dan referensi lain ikut berubah otomatis ke UID baru.
Role `admin` dan `ketua` untuk Iksan sudah di-seed di `user_roles`, jadi setelah
ditautkan akun tersebut langsung bisa mengelola semuanya.

Untuk anggota lain, ulangi langkah 2 dan 3 per orang, atau biarkan mereka
daftar sendiri lewat halaman login. Kalau mereka daftar sendiri, trigger
`on_auth_user_created` otomatis membuat baris `profiles` baru dari akun Auth
(nama diambil dari metadata `nama`, kalau kosong pakai email).

## Isi file

- `001_schema.sql`: skema lengkap (13 tabel, index, fungsi `has_role` dan
  `is_admin`, trigger profil baru dan trigger log kas, RLS beserta policy,
  bucket Storage `materi` dan `foto` beserta policy-nya), lalu seed data
  contoh di bagian akhir file.
- Seed: 12 anggota, 2 pengumuman (1 pinned), 1 ulangan, 1 materi, jadwal
  pelajaran ASLI SKB 25 (210 baris, Paket A/B/C — lihat `jadwal-kbm-skb25.md`
  di root repo; nama guru NULL karena dokumen asli tidak mencantumkannya),
  piket contoh, kas contoh (3 masuk, 1 keluar, iuran November untuk semua
  anggota), dan struktur contoh.

## Catatan penting

- **Jangan jalankan file dua kali.** Seed untuk `profiles`, `user_roles`, dan
  `kas_iuran` aman diulang (`ON CONFLICT DO NOTHING`), tapi pengumuman,
  jadwal, piket, kas_transaksi, ulangan, materi, dan struktur akan dobel.
  Kalau tidak sengaja dobel, hapus baris duplikatnya manual dari Table Editor.
- **Jabatan di seed hanya contoh** (ganti dengan data asli lewat halaman Admin
  atau Table Editor). **Jadwal di seed adalah data asli** SKB 25 Semester
  Ganjil TA 2026/2027 — jangan diganti dengan jadwal karangan; kalau ada
  perubahan jam/mapel, ubah lewat halaman /jadwal atau Table Editor.
  Nama guru masih kosong (NULL) dan diisi belakangan.
- **Saldo kas dihitung dari data.** Jangan menulis angka saldo manual di mana pun,
  saldo selalu dihitung dari `kas_transaksi` dan `kas_iuran`.
- **Tidak ada kredensial di folder ini.** URL dan anon key Supabase hanya dibaca
  dari environment variable frontend (`VITE_SUPABASE_URL` dan
  `VITE_SUPABASE_ANON_KEY`), bukan dari file migrasi.
- **Log kas otomatis.** Setiap perubahan di `kas_transaksi` dan `kas_iuran`
  menulis baris ke `kas_log` lewat trigger. Baris seed kas ikut tercatat di
  `kas_log` dengan `user_id` NULL karena dijalankan dari SQL Editor tanpa login,
  itu wajar.
