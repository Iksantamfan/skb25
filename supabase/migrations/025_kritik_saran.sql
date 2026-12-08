-- 025_kritik_saran.sql
-- Tools Kritik/Saran: form publik (tanpa login) + kotak masuk admin.
-- Pengunjung (anon) hanya boleh INSERT; baca/ubah/hapus hanya admin.
-- Dijalankan via Management API (run-sql). Aman diulang.

create table if not exists public.kritik_saran (
  id uuid primary key default gen_random_uuid(),
  nama text,
  kategori text not null check (kategori in ('kritik', 'saran', 'lainnya')),
  pesan text not null check (char_length(pesan) >= 1 and char_length(pesan) <= 1000),
  dibaca boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.kritik_saran enable row level security;

drop policy if exists "kritik_saran insert siapa saja" on public.kritik_saran;
create policy "kritik_saran insert siapa saja" on public.kritik_saran
  for insert to anon, authenticated with check (true);

drop policy if exists "kritik_saran semua admin" on public.kritik_saran;
create policy "kritik_saran semua admin" on public.kritik_saran
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
