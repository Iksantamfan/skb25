-- 007_push_subscriptions.sql
-- Langganan push notification (PWA): satu baris per perangkat/browser.
-- Pengunjung (anon) bisa INSERT saat mengaktifkan notifikasi; yang bisa
-- baca/hapus hanya admin. Pengiriman dilakukan Edge Function send-push
-- memakai service_role (melewati RLS), jadi SELECT anon TIDAK dibuka.
-- Dijalankan via Management API (run-sql). Aman diulang.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;

drop policy if exists "push insert siapa saja" on public.push_subscriptions;
create policy "push insert siapa saja" on public.push_subscriptions
  for insert to anon, authenticated with check (true);

drop policy if exists "push semua admin" on public.push_subscriptions;
create policy "push semua admin" on public.push_subscriptions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
