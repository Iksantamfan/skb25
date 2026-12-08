-- 047_skb25_ai_fase2_fk_guru.sql
-- v10.40 — perbaikan FK user_roles supaya role Guru bisa dibuat.
-- MASALAH (ditemukan saat implementasi Fase 2, terlewat audit Fase 1):
-- user_roles.user_id FK ke profiles(id). Itu hanya bekerja untuk admin
-- (Iksan) karena baris profiles-nya dibuat trigger lama dengan
-- id = auth UID akun kpret595. Guru baru (Pak Fariz) TIDAK punya baris
-- profiles — profiles diasumsikan = 23 siswa (audit §3.3) — sehingga
-- INSERT role guru selalu gagal FK violation 23503. Terbukti live
-- 2026-11-23: insert user_roles untuk auth UID Google Zahro
-- (4c669cbc-d89d-4ee7-af0b-f68d87d67d92) ditolak FK.
-- PERBAIKAN: pindahkan FK ke auth.users(id), mengikuti preseden
-- migrasi 033 (enam FK created_by dipindah dari profiles ke auth.users).
-- Baris admin yang ada tetap valid (3eb9b71e-... adalah auth UID
-- akun kpret595@gmail.com). has_role() tidak berubah (membaca
-- user_roles berdasarkan auth.uid()).
-- Idempotent: aman dijalankan ulang.
alter table public.user_roles drop constraint if exists user_roles_user_id_fkey;
alter table public.user_roles
  add constraint user_roles_user_id_fkey
  foreign key (user_id) references auth.users (id)
  on update cascade on delete cascade;
