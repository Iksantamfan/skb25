-- 003_site_settings.sql
-- Tabel pengaturan situs: pasangan key/value untuk teks yang bisa diubah admin
-- dari dashboard, diawali hero_title dan hero_desc untuk hero Beranda.
-- Dijalankan via Management API (run-sql). Aman diulang
-- (IF NOT EXISTS / DROP POLICY IF EXISTS / ON CONFLICT DO NOTHING).
-- RLS mengikuti pola 001_schema.sql untuk tabel konten:
-- SELECT untuk anon + semua user login, FOR ALL untuk admin.

create table if not exists public.site_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.site_settings enable row level security;

drop policy if exists "site_settings select anon" on public.site_settings;
create policy "site_settings select anon" on public.site_settings
  for select to anon using (true);

drop policy if exists "site_settings select login" on public.site_settings;
create policy "site_settings select login" on public.site_settings
  for select to authenticated using (true);

drop policy if exists "site_settings semua admin" on public.site_settings;
create policy "site_settings semua admin" on public.site_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

insert into public.site_settings (key, value) values
  ('hero_title', 'Sistem Informasi SKB 25'),
  ('hero_desc', 'Website Resmi Sanggar Kegiatan Belajar 25')
on conflict (key) do nothing;
