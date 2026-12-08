-- Migrasi 023: Hapus -> Arsip untuk tugas & materi (item 10 + 13, 2026-11-20).
-- Tombol admin tetap bernama "Hapus", tapi baris hanya ditandai diarsipkan:
-- tersembunyi dari halaman publik & pengingat, bisa dipulihkan dari /dashboard/arsip.
-- Backup tabel dibuat dulu supaya data asli bisa dikembalikan bila perlu.

create table if not exists public.tugas_backup_20261120 as
  select * from public.tugas;
create table if not exists public.materi_backup_20261120 as
  select * from public.materi;

alter table public.tugas
  add column if not exists diarsipkan boolean not null default false;
alter table public.tugas
  add column if not exists diarsipkan_pada timestamptz;

alter table public.materi
  add column if not exists diarsipkan boolean not null default false;
alter table public.materi
  add column if not exists diarsipkan_pada timestamptz;

create index if not exists idx_tugas_diarsipkan on public.tugas (diarsipkan);
create index if not exists idx_materi_diarsipkan on public.materi (diarsipkan);
