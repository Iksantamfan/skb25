-- 033_created_by_auth_users.sql
-- v10.28 (2026-11-21, laporan Iksan dari HP — Zahro gagal simpan pengumuman):
--
--   insert or update on table "pengumuman" violates foreign key
--   constraint "pengumuman_created_by_fkey"
--
-- Akar masalah: created_by di 6 tabel menunjuk profiles(id), dan aplikasi
-- mengisi created_by dengan auth.uid() (Pengumuman.tsx). Skema itu hanya
-- jalan kalau setiap akun Auth punya baris profiles dengan id yang sama —
-- dulu begitu karena trigger handle_new_user (migrasi 001) membuat baris
-- profiles otomatis tiap signup. Migrasi 031 MENGHAPUS trigger itu (baris
-- otomatis mengotori daftar anggota), sehingga sesi login Google (UID baru,
-- tanpa baris profiles) gagal di setiap form yang mengisi created_by.
-- Sesi admin email tetap jalan karena UID-nya sama dengan baris profiles
-- seed "Iksan Maulana".
--
-- Perbaikan: created_by secara semantik adalah "akun login mana yang
-- membuat", bukan "anggota mana" — pindahkan FK-nya ke auth.users(id).
-- Anggota yang menautkan tetap terlacak lewat member_logins. Perilaku
-- ON UPDATE / ON DELETE tiap FK dipertahankan seperti semula.
--
-- Cek live sebelum migrasi (2026-11-21): 0 nilai created_by yatim
-- terhadap auth.users — pengumuman 2 baris (keduanya UID admin),
-- tugas 4 baris (created_by NULL semua), materi / kas_transaksi /
-- jadwal_perubahan / tautan 0 baris. Langkah null-kan yatim di bawah
-- tetap dijalankan defensif supaya pembuatan FK tidak gagal.

update public.pengumuman
set created_by = null
where created_by is not null
  and not exists (select 1 from auth.users u where u.id = pengumuman.created_by);

update public.materi
set created_by = null
where created_by is not null
  and not exists (select 1 from auth.users u where u.id = materi.created_by);

update public.tugas
set created_by = null
where created_by is not null
  and not exists (select 1 from auth.users u where u.id = tugas.created_by);

update public.kas_transaksi
set created_by = null
where created_by is not null
  and not exists (select 1 from auth.users u where u.id = kas_transaksi.created_by);

update public.jadwal_perubahan
set created_by = null
where created_by is not null
  and not exists (select 1 from auth.users u where u.id = jadwal_perubahan.created_by);

update public.tautan
set created_by = null
where created_by is not null
  and not exists (select 1 from auth.users u where u.id = tautan.created_by);

alter table public.pengumuman
  drop constraint pengumuman_created_by_fkey,
  add constraint pengumuman_created_by_fkey
    foreign key (created_by) references auth.users(id)
    on update cascade on delete set null;

alter table public.materi
  drop constraint materi_created_by_fkey,
  add constraint materi_created_by_fkey
    foreign key (created_by) references auth.users(id)
    on update cascade on delete set null;

alter table public.tugas
  drop constraint tugas_created_by_fkey,
  add constraint tugas_created_by_fkey
    foreign key (created_by) references auth.users(id)
    on update cascade on delete set null;

alter table public.kas_transaksi
  drop constraint kas_transaksi_created_by_fkey,
  add constraint kas_transaksi_created_by_fkey
    foreign key (created_by) references auth.users(id)
    on update cascade on delete set null;

alter table public.jadwal_perubahan
  drop constraint jadwal_perubahan_created_by_fkey,
  add constraint jadwal_perubahan_created_by_fkey
    foreign key (created_by) references auth.users(id);

alter table public.tautan
  drop constraint tautan_created_by_fkey,
  add constraint tautan_created_by_fkey
    foreign key (created_by) references auth.users(id);
