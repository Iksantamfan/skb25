-- Migrasi 010 (prasyarat): perbaikan data kas November 2026.
--
-- Masalah: kas_transaksi dan kas_iuran tidak terhubung. Tiga iuran November
-- sudah tercatat sebagai transaksi masuk ("Iuran kas November, ...") tapi
-- status iuran di kas_iuran tetap 'belum', dan 11 anggota belum punya baris
-- iuran sama sekali. Akibatnya halaman Kas menulis "0/23 lunas" dan
-- "Total Belum Dibayar" hanya menghitung 12 siswa yang tercatat.
--
-- Idempotent: aman dijalankan ulang — run ke-2 tidak mengubah apa pun.
-- Rollback: kembalikan dari tabel backup kas_iuran_backup_20261119
-- (dan kas_transaksi_backup_20261119), lalu hapus baris yang dibuat di sini.

-- Cadangan dulu, sebelum perbaikan (dibuat sekali saja).
create table if not exists kas_iuran_backup_20261119 as
  select * from kas_iuran;
create table if not exists kas_transaksi_backup_20261119 as
  select * from kas_transaksi;

-- 3 pembayar yang sudah tercatat di kas_transaksi -> 'lunas'.
-- Update kalau baris sudah ada, insert kalau belum ada.
insert into kas_iuran (anggota_id, bulan, jumlah, status)
select p.id, '2026-11', 10000, 'lunas'
from profiles p
where p.nama in ('Iksan Maulana', 'Muhammad Ragil', 'Nur Siti')
on conflict (anggota_id, bulan) do update set status = 'lunas', jumlah = 10000;

-- 11 anggota yang belum punya baris iuran 2026-11 -> 'belum' Rp10.000.
insert into kas_iuran (anggota_id, bulan, jumlah, status)
select p.id, '2026-11', 10000, 'belum'
from profiles p
where not exists (
  select 1 from kas_iuran k where k.anggota_id = p.id and k.bulan = '2026-11'
)
on conflict (anggota_id, bulan) do nothing;
