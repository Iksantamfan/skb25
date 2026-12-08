# Cara Menghubungkan Akun Guru (SKB25 AI, v10.40)

Role **Guru** dibuat untuk Wali Kelas (Pak Fariz). Guru bisa chat SKB25 AI
dan — lewat Dashboard — membantu membuat materi, kuis, acara, dan ulangan.
Guru **bukan admin penuh**: tidak mengelola kas, anggota, pengaturan situs,
tautan, aturan, polling, kelompok presentasi, galeri, atau pengumuman.

## Desain (penting)

- Role Guru disimpan di tabel **`user_roles`** (baris `role = 'guru'`), **bukan**
  di `profiles.role`. Alasannya: `profiles` diasumsikan = 23 siswa di banyak
  tempat (mis. hitungan `x/23` tugas) — menambah baris guru ke `profiles`
  akan merusak hitungan itu.
- Sejak migrasi 047, `user_roles.user_id` FK ke `auth.users(id)` (sebelumnya
  FK ke `profiles(id)` — itu memblokir pembuatan role guru karena guru tidak
  punya baris `profiles`; sudah diperbaiki dan terverifikasi).
- Guru **tidak perlu** klaim nama di `/pilih-nama` dan tidak punya profil
  siswa — halaman `/profil` menampilkan kartu Guru minimal.

## Akun demo (untuk pengujian)

- **Di test harness** (mock): demo guru = user id
  `00000000-0000-4000-8000-000000000001` (konstanta `DEMO_GURU_UID` di
  `.test-harness/notif-paksa-mock.mjs`). Suite `skb25-ai-test.mjs`
  memakai UID ini untuk menguji: guru bisa chat, bukan admin, dan hanya
  bisa materi/kuis/acara/ulangan.
- **Di live**: TIDAK dibuat akun demo dengan password (tidak ada kredensial
  yang disimpan di repo). Untuk menguji sebagai guru di live, pakai akun
  Google apa pun (mis. akun Google kedua Iksan), login sekali, lalu ikuti
  langkah di bawah dengan email akun itu. Hapus baris role-nya setelah
  selesai menguji (lihat "Mencabut role Guru").

## Menghubungkan akun asli Pak Fariz (nanti, setelah Iksan memberi emailnya)

Langkah ini dilakukan Iksan (atau Mulyono atas perintah Iksan) **setelah**
Pak Fariz memberi tahu alamat email Google-nya:

1. **Pak Fariz login sekali** ke https://skb25.my.id/login dengan tombol
   "Masuk dengan Google" memakai email Google beliau. (Login pertama ini
   hanya membuat akun auth — beliau TIDAK perlu memilih nama di /pilih-nama;
   halaman itu akan mengarahkan guru ke /ai.)
2. **Cari user_id beliau** (jalankan sebagai DB owner):
   ```sql
   select id, email from auth.users where email = 'email-pak-fariz@contoh.id';
   ```
3. **Beri role guru**:
   ```sql
   insert into public.user_roles (user_id, role)
   values ('<user_id dari langkah 2>', 'guru')
   on conflict (user_id, role) do nothing;
   ```
4. **Verifikasi**:
   ```sql
   select user_id, role from public.user_roles where role = 'guru';
   ```
5. Pak Fariz login lagi (atau refresh) — menu Dashboard-nya hanya menampilkan
   Materi, Kuis, Acara, Ulangan (dan SKB25 AI di menu Belajar). Beliau
   **tidak** melihat Kas, Anggota, atau Pengaturan.

## Yang bisa / tidak bisa dilakukan Guru (Fase 2)

Bisa: chat SKB25 AI (riwayat tersimpan, batas 60 pesan/hari), membuat dan
mengubah materi, kuis + soal, acara, dan ulangan.

Tidak bisa: melihat atau mengubah kas, anggota, pengaturan situs, tautan,
aturan, polling, kelompok presentasi, galeri; membaca isi chat siswa lain
(admin pun tidak bisa — hanya statistik jumlah + token); mengubah peran
siapa pun; menerbitkan pengumuman.

Catatan Fase 4 (belum dibangun): semua aksi AI — termasuk draft pengumuman
yang dibuat guru lewat chatbot — wajib melalui alur draft → tinjau →
konfirmasi, dan draft guru harus disetujui pengurus/admin dulu di awal.

## Mencabut role Guru

```sql
delete from public.user_roles where user_id = '<user_id>' and role = 'guru';
```

Akun Google beliau tetap bisa login sebagai tamu biasa setelah role dicabut
(chat tamu, info publik saja).
