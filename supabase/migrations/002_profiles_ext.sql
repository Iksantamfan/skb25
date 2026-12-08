-- 002_profiles_ext.sql
-- Tambah kolom profil anggota untuk kartu anggota glossy:
-- bio singkat, sosmed (instagram, tiktok), dan lagu favorit Spotify.
-- Dijalankan via Management API (run-sql). Aman diulang (IF NOT EXISTS).
-- Kolom baru otomatis ikut policy "profiles select anon" yang sudah ada
-- (policy RLS bekerja per baris, bukan per kolom).

alter table public.profiles
  add column if not exists bio text;

alter table public.profiles
  add column if not exists instagram text;

alter table public.profiles
  add column if not exists tiktok text;

alter table public.profiles
  add column if not exists spotify_track text;
