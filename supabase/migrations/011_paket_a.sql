-- Migrasi 011 (Paket A): jadwal_perubahan, tautan, aturan + teks site_settings.
--
-- jadwal_perubahan: perubahan jadwal sementara (kosong/libur/ganti jam/
-- ganti guru/lainnya). Hanya tampil pada tanggalnya (filter tanggal di
-- aplikasi, tanpa job terjadwal) dan hilang otomatis setelah lewat.
-- tautan: halaman "Tautan penting" (hanya URL https).
-- aturan: halaman "Aturan kelas".
--
-- Idempotent: CREATE TABLE IF NOT EXISTS, DROP POLICY IF EXISTS sebelum
-- CREATE POLICY, INSERT seed ON CONFLICT DO NOTHING.
-- Rollback: DROP TABLE IF EXISTS jadwal_perubahan, tautan, aturan CASCADE;
--   DELETE FROM site_settings WHERE key IN ('hariini_eyebrow','hariini_title',
--   'hariini_desc','tautan_eyebrow','tautan_title','tautan_desc',
--   'aturan_eyebrow','aturan_title','aturan_desc','pintasan_tautan_desc',
--   'pintasan_aturan_desc');

-- ============================================================================
-- Tabel jadwal_perubahan
-- ============================================================================
create table if not exists public.jadwal_perubahan (
  id uuid primary key default gen_random_uuid(),
  -- Paket/kelas yang kena perubahan; NULL = berlaku untuk semua kelas.
  -- (Paket A gabung 1-2/3-4/5-6; B pisah 7/8/9; C pisah 10/11/12.)
  paket text check (paket in ('A', 'B', 'C')),
  kelas text check (kelas in ('1-2', '3-4', '5-6', '7', '8', '9', '10', '11', '12')),
  tanggal date not null,
  jenis text not null check (jenis in ('kosong', 'libur', 'ganti_jam', 'ganti_guru', 'lainnya')),
  mapel text,
  jam_mulai time,
  jam_selesai time,
  guru text,
  catatan text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);
alter table public.jadwal_perubahan enable row level security;

drop policy if exists "jadwal_perubahan select anon" on public.jadwal_perubahan;
create policy "jadwal_perubahan select anon" on public.jadwal_perubahan
  for select to anon using (true);
drop policy if exists "jadwal_perubahan select login" on public.jadwal_perubahan;
create policy "jadwal_perubahan select login" on public.jadwal_perubahan
  for select to authenticated using (true);
drop policy if exists "jadwal_perubahan semua admin" on public.jadwal_perubahan;
create policy "jadwal_perubahan semua admin" on public.jadwal_perubahan
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "jadwal_perubahan insert sekretaris" on public.jadwal_perubahan;
create policy "jadwal_perubahan insert sekretaris" on public.jadwal_perubahan
  for insert to authenticated
  with check (public.has_role('sekretaris'));
drop policy if exists "jadwal_perubahan update sekretaris" on public.jadwal_perubahan;
create policy "jadwal_perubahan update sekretaris" on public.jadwal_perubahan
  for update to authenticated
  using (public.has_role('sekretaris'))
  with check (public.has_role('sekretaris'));
drop policy if exists "jadwal_perubahan delete sekretaris" on public.jadwal_perubahan;
create policy "jadwal_perubahan delete sekretaris" on public.jadwal_perubahan
  for delete to authenticated
  using (public.has_role('sekretaris'));

-- ============================================================================
-- Tabel tautan
-- ============================================================================
create table if not exists public.tautan (
  id uuid primary key default gen_random_uuid(),
  judul text not null,
  url text not null check (url like 'https://%'),
  kategori text not null default 'Umum',
  deskripsi text,
  urutan integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);
alter table public.tautan enable row level security;

drop policy if exists "tautan select anon" on public.tautan;
create policy "tautan select anon" on public.tautan
  for select to anon using (true);
drop policy if exists "tautan select login" on public.tautan;
create policy "tautan select login" on public.tautan
  for select to authenticated using (true);
drop policy if exists "tautan semua admin" on public.tautan;
create policy "tautan semua admin" on public.tautan
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "tautan insert sekretaris" on public.tautan;
create policy "tautan insert sekretaris" on public.tautan
  for insert to authenticated
  with check (public.has_role('sekretaris'));
drop policy if exists "tautan update sekretaris" on public.tautan;
create policy "tautan update sekretaris" on public.tautan
  for update to authenticated
  using (public.has_role('sekretaris'))
  with check (public.has_role('sekretaris'));
drop policy if exists "tautan delete sekretaris" on public.tautan;
create policy "tautan delete sekretaris" on public.tautan
  for delete to authenticated
  using (public.has_role('sekretaris'));

-- ============================================================================
-- Tabel aturan
-- ============================================================================
create table if not exists public.aturan (
  id uuid primary key default gen_random_uuid(),
  judul text not null,
  isi text not null,
  urutan integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);
alter table public.aturan enable row level security;

drop policy if exists "aturan select anon" on public.aturan;
create policy "aturan select anon" on public.aturan
  for select to anon using (true);
drop policy if exists "aturan select login" on public.aturan;
create policy "aturan select login" on public.aturan
  for select to authenticated using (true);
drop policy if exists "aturan semua admin" on public.aturan;
create policy "aturan semua admin" on public.aturan
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "aturan insert sekretaris" on public.aturan;
create policy "aturan insert sekretaris" on public.aturan
  for insert to authenticated
  with check (public.has_role('sekretaris'));
drop policy if exists "aturan update sekretaris" on public.aturan;
create policy "aturan update sekretaris" on public.aturan
  for update to authenticated
  using (public.has_role('sekretaris'))
  with check (public.has_role('sekretaris'));
drop policy if exists "aturan delete sekretaris" on public.aturan;
create policy "aturan delete sekretaris" on public.aturan
  for delete to authenticated
  using (public.has_role('sekretaris'));

-- ============================================================================
-- Teks baru yang bisa diubah admin (site_settings)
-- ============================================================================
insert into public.site_settings (key, value) values
  ('hariini_eyebrow', 'Hari Ini'),
  ('hariini_title', 'Hari Ini di Kelas'),
  ('hariini_desc', 'Jadwal dan tugas hari ini, sekilas.'),
  ('tautan_eyebrow', 'Tautan Penting'),
  ('tautan_title', 'Tautan Penting'),
  ('tautan_desc', 'Link penting buat anak kelas, semuanya di satu tempat.'),
  ('aturan_eyebrow', 'Aturan Kelas'),
  ('aturan_title', 'Aturan Kelas'),
  ('aturan_desc', 'Aturan yang disepakati bersama, dibaca dulu sebelum protes.'),
  ('pintasan_tautan_desc', 'Link penting buat anak kelas'),
  ('pintasan_aturan_desc', 'Aturan kelas yang disepakati')
on conflict (key) do nothing;
