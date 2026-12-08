-- Migrasi 016: nominal iuran bawaan kas bisa di-set admin.
--
-- Key site_settings 'kas_nominal_default' (rupiah, default 10000).
-- Dipakai sebagai: isian awal form iuran baru di dashboard Kas, hitungan
-- anggota yang belum tercatat (KasSection, LaporanKas), dan label
-- "Belum dicatat" di dashboard Kas.
-- Data iuran yang sudah ada TIDAK diubah (23 baris 2026-11 tetap 10000).
--
-- Idempotent: INSERT ... ON CONFLICT DO NOTHING.
-- Rollback: DELETE FROM site_settings WHERE key = 'kas_nominal_default';

insert into public.site_settings (key, value) values
  ('kas_nominal_default', '10000')
on conflict (key) do nothing;
