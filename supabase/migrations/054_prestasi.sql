-- 054_prestasi.sql
-- Prestasi siswa SKB 25 (Juara lomba dsb.) — diminta Iksan 2026-12-08.
--
-- Tabel prestasi: judul + nama peraih + tingkat + tanggal + keterangan
-- + foto_url (opsional, bisa path lokal /foto-prestasi/*.jpg atau URL Storage).
-- Nama dan tanggal boleh NULL — data nyata sering tidak lengkap.
-- RLS cermin acara (migrasi 044): baca publik, tulis admin +
-- ketua/sekretaris (peran 'prestasi' di src/lib/roles.ts).
-- Seed: 2 prestasi nyata (foto sudah ada di public/foto-prestasi/) —
-- INSERT dijaga NOT EXISTS supaya idempotent.

create table if not exists public.prestasi (
  id uuid primary key default gen_random_uuid(),
  judul text not null,
  nama text,
  tingkat text,
  tanggal date,
  keterangan text,
  foto_url text,
  created_at timestamptz not null default now()
);

create index if not exists idx_prestasi_tanggal
  on public.prestasi (tanggal desc nulls last, created_at desc);

alter table public.prestasi enable row level security;

drop policy if exists "prestasi select anon" on public.prestasi;
create policy "prestasi select anon" on public.prestasi
  for select to anon using (true);
drop policy if exists "prestasi select login" on public.prestasi;
create policy "prestasi select login" on public.prestasi
  for select to authenticated using (true);
drop policy if exists "prestasi semua admin" on public.prestasi;
create policy "prestasi semua admin" on public.prestasi
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "prestasi insert ketua" on public.prestasi;
create policy "prestasi insert ketua" on public.prestasi
  for insert to authenticated with check (public.has_role('ketua'));
drop policy if exists "prestasi update ketua" on public.prestasi;
create policy "prestasi update ketua" on public.prestasi
  for update to authenticated
  using (public.has_role('ketua'))
  with check (public.has_role('ketua'));
drop policy if exists "prestasi delete ketua" on public.prestasi;
create policy "prestasi delete ketua" on public.prestasi
  for delete to authenticated using (public.has_role('ketua'));
drop policy if exists "prestasi insert sekretaris" on public.prestasi;
create policy "prestasi insert sekretaris" on public.prestasi
  for insert to authenticated with check (public.has_role('sekretaris'));
drop policy if exists "prestasi update sekretaris" on public.prestasi;
create policy "prestasi update sekretaris" on public.prestasi
  for update to authenticated
  using (public.has_role('sekretaris'))
  with check (public.has_role('sekretaris'));
drop policy if exists "prestasi delete sekretaris" on public.prestasi;
create policy "prestasi delete sekretaris" on public.prestasi
  for delete to authenticated using (public.has_role('sekretaris'));

-- Seed: 2 prestasi nyata. Nama + tanggal tidak diketahui — NULL,
-- jangan dikarang.
insert into public.prestasi (judul, nama, tingkat, tanggal, keterangan, foto_url)
select 'Juara 1 Lomba Cerdas Cermat Tingkat Sudin', null, 'Sudin', null, null, '/foto-prestasi/cerdas-cermat.jpg'
where not exists (
  select 1 from public.prestasi
  where judul = 'Juara 1 Lomba Cerdas Cermat Tingkat Sudin'
);
insert into public.prestasi (judul, nama, tingkat, tanggal, keterangan, foto_url)
select 'Juara 1 Lomba Stand Up Comedy Tingkat Sudin', null, 'Sudin', null, null, '/foto-prestasi/stand-up-comedy.jpg'
where not exists (
  select 1 from public.prestasi
  where judul = 'Juara 1 Lomba Stand Up Comedy Tingkat Sudin'
);

-- Setting teks jalan pintas Prestasi (ikuti pola pintasan_presensi_desc).
insert into public.site_settings (key, value)
values ('pintasan_prestasi_desc', 'Prestasi siswa SKB 25')
on conflict (key) do nothing;

-- Bukti: tabel + policy + isi.
select tablename from pg_tables
where schemaname = 'public' and tablename = 'prestasi';
select policyname from pg_policies
where schemaname = 'public' and tablename = 'prestasi'
order by policyname;
select judul, tingkat, foto_url from public.prestasi order by created_at;
select key, value from public.site_settings
where key = 'pintasan_prestasi_desc';
