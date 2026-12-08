-- 024_presentasi_per_mapel.sql
-- Kelompok presentasi dikelompokkan per mapel (folder per mapel di halaman
-- publik /presentasi); status 'sedang tampil' dihapus (tersisa belum/sudah);
-- tombol Hapus kelompok kini memindahkan ke Arsip, bukan hapus permanen.

create table if not exists public.kelompok_presentasi_backup_20261120 as
select * from public.kelompok_presentasi;

-- Pertahanan: bila ada baris 'sedang' (saat migrasi dibuat: 0 baris),
-- jadikan 'belum' sebelum constraint dipersempit.
update public.kelompok_presentasi set status = 'belum' where status = 'sedang';

alter table public.kelompok_presentasi
  add column if not exists mapel text,
  add column if not exists judul text,
  add column if not exists tanggal date,
  add column if not exists diarsipkan boolean not null default false,
  add column if not exists diarsipkan_pada timestamptz;

-- Isi mapel kelompok lama dari namanya (KELOMPOK n IPA / PKN -> IPA / PPKn).
update public.kelompok_presentasi
  set mapel = case when nama ilike '%pkn%' then 'PPKn' else 'IPA' end
  where mapel is null;

alter table public.kelompok_presentasi
  alter column mapel set not null;

-- Status yang tersisa hanya belum/sudah tampil.
alter table public.kelompok_presentasi
  drop constraint if exists kelompok_presentasi_status_check;
alter table public.kelompok_presentasi
  add constraint kelompok_presentasi_status_check
  check (status in ('belum', 'sudah'));
