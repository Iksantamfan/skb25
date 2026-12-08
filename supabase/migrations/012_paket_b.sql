-- Migrasi 012 (Paket B): attachments, tugas_selesai_perangkat,
-- kelompok_presentasi, ulangan.materi_id, bucket 'lampiran'.
--
-- attachments: lampiran tugas/ulangan (link atau gambar). Gambar dikecilkan
-- di sisi klien (sisi maks 1600px, target <500KB) lalu diunggah ke bucket
-- 'lampiran' sebelum baris ini disimpan.
-- tugas_selesai_perangkat: centang "Sudah dikerjakan" per perangkat tanpa
-- login (tabel tugas_selesai yang ada butuh user_id, anon tidak bisa isi).
-- device_id adalah UUID acak di localStorage, bukan data pribadi.
-- kelompok_presentasi: kelompok presentasi dengan status tampil.
-- Teks lama (daftar kelompok di dalam deskripsi tugas) TIDAK dimigrasi
-- otomatis — dibiarkan sampai Iksan menghapusnya sendiri.
--
-- Idempotent: CREATE TABLE IF NOT EXISTS, DROP POLICY IF EXISTS sebelum
-- CREATE POLICY, ADD COLUMN IF NOT EXISTS, bucket ON CONFLICT DO NOTHING.
-- Rollback: DROP TABLE IF EXISTS attachments, tugas_selesai_perangkat,
--   kelompok_presentasi CASCADE;
--   ALTER TABLE public.ulangan DROP COLUMN IF EXISTS materi_id;
--   DELETE FROM storage.objects WHERE bucket_id = 'lampiran';
--   DELETE FROM storage.buckets WHERE id = 'lampiran';

-- ============================================================================
-- Tabel attachments
-- ============================================================================
create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  parent_type text not null check (parent_type in ('tugas', 'ulangan')),
  parent_id uuid not null,
  tipe text not null check (tipe in ('link', 'gambar')),
  url text not null,
  label text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);
alter table public.attachments enable row level security;

drop policy if exists "attachments select anon" on public.attachments;
create policy "attachments select anon" on public.attachments
  for select to anon using (true);
drop policy if exists "attachments select login" on public.attachments;
create policy "attachments select login" on public.attachments
  for select to authenticated using (true);
drop policy if exists "attachments semua admin" on public.attachments;
create policy "attachments semua admin" on public.attachments
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- Sekretaris kelola lampiran tugas, ketua kelola lampiran ulangan.
drop policy if exists "attachments insert pengurus" on public.attachments;
create policy "attachments insert pengurus" on public.attachments
  for insert to authenticated
  with check (public.has_role('sekretaris') or public.has_role('ketua'));
drop policy if exists "attachments update pengurus" on public.attachments;
create policy "attachments update pengurus" on public.attachments
  for update to authenticated
  using (public.has_role('sekretaris') or public.has_role('ketua'))
  with check (public.has_role('sekretaris') or public.has_role('ketua'));
drop policy if exists "attachments delete pengurus" on public.attachments;
create policy "attachments delete pengurus" on public.attachments
  for delete to authenticated
  using (public.has_role('sekretaris') or public.has_role('ketua'));

-- ============================================================================
-- Tabel tugas_selesai_perangkat (centang per perangkat, tanpa login)
-- ============================================================================
create table if not exists public.tugas_selesai_perangkat (
  tugas_id uuid not null references public.tugas (id) on delete cascade,
  device_id text not null,
  selesai_at timestamptz not null default now(),
  primary key (tugas_id, device_id)
);
alter table public.tugas_selesai_perangkat enable row level security;

drop policy if exists "tugas_selesai_perangkat select anon" on public.tugas_selesai_perangkat;
create policy "tugas_selesai_perangkat select anon" on public.tugas_selesai_perangkat
  for select to anon using (true);
drop policy if exists "tugas_selesai_perangkat select login" on public.tugas_selesai_perangkat;
create policy "tugas_selesai_perangkat select login" on public.tugas_selesai_perangkat
  for select to authenticated using (true);
drop policy if exists "tugas_selesai_perangkat insert anon" on public.tugas_selesai_perangkat;
create policy "tugas_selesai_perangkat insert anon" on public.tugas_selesai_perangkat
  for insert to anon with check (true);
drop policy if exists "tugas_selesai_perangkat delete anon" on public.tugas_selesai_perangkat;
create policy "tugas_selesai_perangkat delete anon" on public.tugas_selesai_perangkat
  for delete to anon using (true);
drop policy if exists "tugas_selesai_perangkat insert login" on public.tugas_selesai_perangkat;
create policy "tugas_selesai_perangkat insert login" on public.tugas_selesai_perangkat
  for insert to authenticated with check (true);
drop policy if exists "tugas_selesai_perangkat delete login" on public.tugas_selesai_perangkat;
create policy "tugas_selesai_perangkat delete login" on public.tugas_selesai_perangkat
  for delete to authenticated using (true);

-- ============================================================================
-- Tabel kelompok_presentasi
-- ============================================================================
create table if not exists public.kelompok_presentasi (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  anggota text not null default '',
  status text not null default 'belum' check (status in ('belum', 'sedang', 'sudah')),
  urutan integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);
alter table public.kelompok_presentasi enable row level security;

drop policy if exists "kelompok_presentasi select anon" on public.kelompok_presentasi;
create policy "kelompok_presentasi select anon" on public.kelompok_presentasi
  for select to anon using (true);
drop policy if exists "kelompok_presentasi select login" on public.kelompok_presentasi;
create policy "kelompok_presentasi select login" on public.kelompok_presentasi
  for select to authenticated using (true);
drop policy if exists "kelompok_presentasi semua admin" on public.kelompok_presentasi;
create policy "kelompok_presentasi semua admin" on public.kelompok_presentasi
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "kelompok_presentasi insert sekretaris" on public.kelompok_presentasi;
create policy "kelompok_presentasi insert sekretaris" on public.kelompok_presentasi
  for insert to authenticated
  with check (public.has_role('sekretaris'));
drop policy if exists "kelompok_presentasi update sekretaris" on public.kelompok_presentasi;
create policy "kelompok_presentasi update sekretaris" on public.kelompok_presentasi
  for update to authenticated
  using (public.has_role('sekretaris'))
  with check (public.has_role('sekretaris'));
drop policy if exists "kelompok_presentasi delete sekretaris" on public.kelompok_presentasi;
create policy "kelompok_presentasi delete sekretaris" on public.kelompok_presentasi
  for delete to authenticated
  using (public.has_role('sekretaris'));

-- ============================================================================
-- Ulangan: materi terkait (opsional)
-- ============================================================================
alter table public.ulangan
  add column if not exists materi_id uuid references public.materi (id) on delete set null;

-- ============================================================================
-- Bucket 'lampiran' untuk gambar lampiran tugas/ulangan
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('lampiran', 'lampiran', true)
on conflict (id) do nothing;

drop policy if exists "lampiran baca publik" on storage.objects;
create policy "lampiran baca publik" on storage.objects
  for select to public using (bucket_id = 'lampiran');

drop policy if exists "lampiran upload autentikasi" on storage.objects;
create policy "lampiran upload autentikasi" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'lampiran');
