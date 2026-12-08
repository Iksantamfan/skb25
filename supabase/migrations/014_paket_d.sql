-- Migrasi 014 (Paket D): kas_targets.
--
-- Target tabungan kas kelas. Progress dihitung dari SALDO kas saat ini
-- dibanding nominal target (bukan dari tag per transaksi), dengan label
-- yang menjelaskan itu di tampilan. Hanya satu target aktif dalam satu
-- waktu (unique index parsial di bawah; aplikasi menonaktifkan target
-- lama dulu sebelum mengaktifkan yang baru).
--
-- Idempotent: CREATE TABLE IF NOT EXISTS, CREATE UNIQUE INDEX IF NOT
-- EXISTS, DROP POLICY IF EXISTS sebelum CREATE POLICY.
-- Rollback: DROP TABLE IF EXISTS kas_targets CASCADE;

create table if not exists public.kas_targets (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  nominal integer not null check (nominal > 0),
  tanggal_mulai date not null,
  tenggat date,
  aktif boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

-- Hanya satu target aktif dalam satu waktu.
create unique index if not exists kas_targets_satu_aktif
  on public.kas_targets (aktif) where aktif;

alter table public.kas_targets enable row level security;

drop policy if exists "kas_targets select anon" on public.kas_targets;
create policy "kas_targets select anon" on public.kas_targets
  for select to anon using (true);
drop policy if exists "kas_targets select login" on public.kas_targets;
create policy "kas_targets select login" on public.kas_targets
  for select to authenticated using (true);
drop policy if exists "kas_targets semua admin" on public.kas_targets;
create policy "kas_targets semua admin" on public.kas_targets
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "kas_targets insert bendahara" on public.kas_targets;
create policy "kas_targets insert bendahara" on public.kas_targets
  for insert to authenticated
  with check (public.has_role('bendahara'));
drop policy if exists "kas_targets update bendahara" on public.kas_targets;
create policy "kas_targets update bendahara" on public.kas_targets
  for update to authenticated
  using (public.has_role('bendahara'))
  with check (public.has_role('bendahara'));
drop policy if exists "kas_targets delete bendahara" on public.kas_targets;
create policy "kas_targets delete bendahara" on public.kas_targets
  for delete to authenticated
  using (public.has_role('bendahara'));
