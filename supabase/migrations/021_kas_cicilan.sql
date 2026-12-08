-- Migrasi 021: kas cicilan — iuran boleh dicicil, status turunan dari total transaksi.
--
-- Alasan: iuran bulanan naik jadi Rp 20.000 dan anggota boleh bayar bertahap
-- (cicilan). Status per anggota per bulan dihitung dari TOTAL pembayaran
-- bulan itu: 0 = Belum Bayar, 0 < total < nominal = Cicil, total >= nominal
-- = Lunas. kas_iuran.status tetap hanya 'lunas'/'belum' (CHECK constraint
-- di 001), 'cicil' hanya turunan di aplikasi, bukan nilai kolom.
--
-- ROLLBACK (jalankan manual bila perlu):
--   drop index if exists public.idx_kas_transaksi_anggota_bulan;
--   alter table public.kas_transaksi drop column if exists anggota_id;
--   alter table public.kas_transaksi drop column if exists bulan;
--   update public.site_settings set value = '10000' where key = 'kas_nominal_default';
--   -- Kembalikan nominal baris 'belum' 2026-11 dari backup (nilai asal per baris):
--   update public.kas_iuran k set jumlah = b.jumlah
--     from public.kas_iuran_backup_20261120 b
--     where k.anggota_id = b.anggota_id and k.bulan = b.bulan and k.status = 'belum';
--   drop table if exists public.kas_transaksi_backup_20261120;
--   drop table if exists public.kas_iuran_backup_20261120;
-- Idempotent: semua perintah memakai IF NOT EXISTS / kondisi aman diulang.

-- 1. Backup keadaan sebelum migrasi (sekali saja; bila tabel sudah ada,
--    isinya dari jalan pertama dipertahankan).
create table if not exists public.kas_transaksi_backup_20261120
  as select * from public.kas_transaksi;
create table if not exists public.kas_iuran_backup_20261120
  as select * from public.kas_iuran;

-- 2. Transaksi iuran tertaut ke anggota + bulan, supaya cicilan bisa
--    dijumlahkan per anggota per bulan. Transaksi umum (bukan iuran)
--    tetap boleh tanpa anggota_id/bulan (NULL).
alter table public.kas_transaksi
  add column if not exists anggota_id uuid
    references public.profiles (id) on update cascade on delete set null;
alter table public.kas_transaksi
  add column if not exists bulan text;
create index if not exists idx_kas_transaksi_anggota_bulan
  on public.kas_transaksi (anggota_id, bulan);

-- 3. Nominal iuran bulanan baru Rp 20.000.
--    Saat migrasi jalan, kas_transaksi 0 baris dan kas_iuran 2026-11
--    23 baris semuanya 'belum' (0 lunas), jadi aman menaikkan semua
--    baris 'belum' bulan berjalan; tidak ada baris lunas yang disentuh.
update public.site_settings set value = '20000'
  where key = 'kas_nominal_default';
update public.kas_iuran set jumlah = 20000
  where bulan = '2026-11' and status = 'belum';
