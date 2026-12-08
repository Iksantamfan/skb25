-- 022_reminder_mapel.sql
-- Pengingat tugas baru (revisi 2026-11-20): tidak lagi berbasis deadline.
-- Kunci baru reminder_tugas_mapel: daftar mapel yang mau diingatkan,
-- dipisah koma (misal 'TIK,IPS'). Kosong = semua mapel.
-- Kunci lama reminder_tugas_h_min tetap ada di DB tapi tidak dipakai lagi.
-- Aman diulang.

insert into public.site_settings (key, value)
values ('reminder_tugas_mapel', '')
on conflict (key) do nothing;
