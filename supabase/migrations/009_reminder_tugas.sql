-- 009_reminder_tugas.sql
-- Pengingat tugas otomatis (PWA): jadwal pengiriman dicatat supaya tiap
-- tugas hanya diingatkan sekali per hari. Setting jadwalnya (aktif,
-- hari, jam, H-) disimpan di site_settings dan diubah admin dari
-- /dashboard/pengaturan. Dijalankan via Management API (run-sql).
-- Aman diulang.

create table if not exists public.reminder_log (
  id uuid primary key default gen_random_uuid(),
  tugas_id uuid not null,
  tanggal date not null,
  created_at timestamptz not null default now(),
  unique (tugas_id, tanggal)
);

alter table public.reminder_log enable row level security;

drop policy if exists "reminder semua admin" on public.reminder_log;
create policy "reminder semua admin" on public.reminder_log
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Seed setting pengingat (tidak menimpa yang sudah diubah admin).
insert into public.site_settings (key, value)
values
  ('reminder_tugas_aktif', '0'),
  ('reminder_tugas_hari', '1,2,3,4,5'),
  ('reminder_tugas_jam', '07:00'),
  ('reminder_tugas_h_min', '1')
on conflict (key) do nothing;
