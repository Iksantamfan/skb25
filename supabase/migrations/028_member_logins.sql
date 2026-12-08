-- 028_member_logins.sql
-- Fondasi Login Google (v10.23): kaitkan akun Google siswa ke baris anggota
-- (profiles) supaya centang/vote nanti tercatat atas nama siswa, bukan per HP.
--
-- Satu akun Google hanya boleh terikat ke satu anggota, dan satu anggota
-- hanya boleh punya satu akun (unique di user_id dan member_id).
-- RLS: user hanya bisa baca/insert baris miliknya sendiri; admin bisa
-- mengelola semua (baca + lepas ikatan) lewat /dashboard/anggota.
-- Email TIDAK ditampilkan di halaman publik; hanya admin yang melihatnya
-- di dashboard.

create table if not exists public.member_logins (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null unique references public.profiles(id) on delete cascade,
  user_id uuid not null unique,
  email text not null,
  created_at timestamptz not null default now()
);

alter table public.member_logins enable row level security;

create policy "member_logins select sendiri"
  on public.member_logins for select to authenticated
  using (user_id = auth.uid());

create policy "member_logins insert sendiri"
  on public.member_logins for insert to authenticated
  with check (user_id = auth.uid());

create policy "member_logins semua admin"
  on public.member_logins for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
