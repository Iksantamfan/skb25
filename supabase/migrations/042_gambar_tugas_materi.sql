-- 042_gambar_tugas_materi.sql
-- v10.34 — Gambar sampul SATU per tugas/materi (upload dari Galeri HP
-- di /dashboard/tugas dan /dashboard/materi).
--
-- Satu kolom gambar_url di tiap tabel (bukan tabel lampiran baru):
-- lampiran/attachments yang sudah ada menampung BANYAK file per item
-- (dipakai LampiranManager), sementara fitur ini satu gambar sampul
-- per item yang tampil di halaman publik. File gambarnya sendiri
-- disimpan di bucket 'lampiran' yang sudah ada — alasannya:
--   (1) bucket lampiran hanya menerima gambar (jpeg/png/webp, maks
--       5 MB, migrasi 038/S7) — persis batas fitur ini;
--   (2) policy upload-nya (migrasi 034/T8) sudah admin/sekretaris/
--       ketua — persis peran yang boleh mengubah tugas/materi
--       (src/lib/roles.ts), jadi tidak ada policy baru yang dibuat;
--   (3) baca publik sudah terbuka (policy "lampiran baca publik").
--   Bucket 'materi' TIDAK dipakai: isinya file materi (PDF/dokumen,
--   maks 10 MB), bukan gambar sampul.
-- CHECK gambar_url mengikuti pola migrasi 035 (S5) + 040: hanya
-- https:// ATAU path relatif same-origin '/...' (bukan '//...').
-- Ancaman S5 adalah skema javascript:/data: (stored XSS), bukan path
-- relatif. URL publik Storage (https://<proyek>.supabase.co/...)
-- lolos CHECK ini.
-- RLS: tidak ada policy baru — UPDATE tugas/materi sudah dibatasi
-- admin/sekretaris/ketua (v10.25) dan SELECT anon sudah terbuka;
-- kolom baru ikut aturan baris yang sudah ada.
-- Data live tidak berubah (semua baris lama: gambar_url NULL).
ALTER TABLE public.tugas
  ADD COLUMN IF NOT EXISTS gambar_url text;

ALTER TABLE public.materi
  ADD COLUMN IF NOT EXISTS gambar_url text;

ALTER TABLE public.tugas
  DROP CONSTRAINT IF EXISTS tugas_gambar_url_aman;
ALTER TABLE public.tugas
  ADD CONSTRAINT tugas_gambar_url_aman CHECK (
    gambar_url IS NULL
    OR gambar_url LIKE 'https://%'
    OR (gambar_url LIKE '/%' AND gambar_url NOT LIKE '//%')
  );

ALTER TABLE public.materi
  DROP CONSTRAINT IF EXISTS materi_gambar_url_aman;
ALTER TABLE public.materi
  ADD CONSTRAINT materi_gambar_url_aman CHECK (
    gambar_url IS NULL
    OR gambar_url LIKE 'https://%'
    OR (gambar_url LIKE '/%' AND gambar_url NOT LIKE '//%')
  );

-- Bukti: constraint terpasang + tidak ada baris yang melanggar.
SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
WHERE conrelid IN ('public.tugas'::regclass, 'public.materi'::regclass)
  AND conname IN ('tugas_gambar_url_aman', 'materi_gambar_url_aman')
ORDER BY conname;
SELECT count(*) AS tugas_gambar_melanggar FROM public.tugas
WHERE gambar_url IS NOT NULL AND gambar_url NOT LIKE 'https://%'
  AND NOT (gambar_url LIKE '/%' AND gambar_url NOT LIKE '//%');
SELECT count(*) AS materi_gambar_melanggar FROM public.materi
WHERE gambar_url IS NOT NULL AND gambar_url NOT LIKE 'https://%'
  AND NOT (gambar_url LIKE '/%' AND gambar_url NOT LIKE '//%');
