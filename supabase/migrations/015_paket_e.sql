-- Migrasi 015 (Paket E): pencarian global.
--
-- Tidak ada perubahan skema. Pencarian memakai anon key yang sama seperti
-- halaman lain, jadi RLS yang sudah ada dihormati; filter dan debounce
-- dilakukan di klien (data kecil). File ini hanya penanda nomor migrasi
-- supaya urutan paket A–E lengkap.
--
-- Rollback: tidak ada (tidak ada perubahan).
select 1;
