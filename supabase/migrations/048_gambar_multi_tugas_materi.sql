-- 048_gambar_multi_tugas_materi.sql
-- v10.42 — Multi-foto (maks 10) per tugas/materi (upload dari Galeri HP
-- di /dashboard/tugas dan /dashboard/materi, galeri di halaman publik).
--
-- Desain: SATU kolom array baru `gambar_urls text[]` di tiap tabel
-- (bukan tabel lampiran baru) — mengikuti pola migrasi 042 (satu kolom
-- gambar_url, bukan tabel baru). Alasannya sama: tulis/baca ikut jalur
-- REST + RLS baris tugas/materi yang sudah ada (admin/sekretaris/
-- ketua boleh ubah, anon boleh baca), tanpa RPC/policy baru.
-- Kolom lama `gambar_url` TIDAK dihapus dan TIDAK diubah: gambar
-- sampul lama tetap jadi foto pertama galeri (klien menggabungkan
-- gambar_url + gambar_urls, dedupe). Saat form disimpan, klien
-- menulis gambar_url = foto pertama daftar (atau NULL bila kosong),
-- supaya konsumen lama yang membaca gambar_url tetap melihat sampul.
--
-- Batas 10 ditegakkan di DUA tempat: CHECK array_length di sini DAN
-- validasi klien (src/lib/gambar.ts validasiDaftarGambar).
-- Keamanan URL mengikuti pola migrasi 035 (S5) + 042: hanya https://
-- ATAU path relatif same-origin '/...' (bukan '//...'). CHECK tidak
-- boleh berisi subquery, jadi validasi per elemen dibungkus fungsi
-- IMMUTABLE daftar_url_gambar_aman (bool_and atas unnest — semua
-- fungsi di dalamnya IMMUTABLE, jadi fungsi ini boleh IMMUTABLE).
-- RLS: tidak ada policy baru — kolom baru ikut aturan baris yang
-- sudah ada. Data live tidak berubah (semua baris lama: gambar_urls
-- '{}' via DEFAULT, gambar_url tetap apa adanya).
CREATE OR REPLACE FUNCTION public.daftar_url_gambar_aman(urls text[])
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(bool_and(
    u LIKE 'https://%'
    OR (u LIKE '/%' AND u NOT LIKE '//%')
  ), true)
  FROM unnest(urls) AS u;
$$;

ALTER TABLE public.tugas
  ADD COLUMN IF NOT EXISTS gambar_urls text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.materi
  ADD COLUMN IF NOT EXISTS gambar_urls text[] NOT NULL DEFAULT '{}';

ALTER TABLE public.tugas
  DROP CONSTRAINT IF EXISTS tugas_gambar_urls_maks_10;
ALTER TABLE public.tugas
  ADD CONSTRAINT tugas_gambar_urls_maks_10 CHECK (
    array_length(gambar_urls, 1) IS NULL OR array_length(gambar_urls, 1) <= 10
  );
ALTER TABLE public.tugas
  DROP CONSTRAINT IF EXISTS tugas_gambar_urls_aman;
ALTER TABLE public.tugas
  ADD CONSTRAINT tugas_gambar_urls_aman CHECK (
    public.daftar_url_gambar_aman(gambar_urls)
  );

ALTER TABLE public.materi
  DROP CONSTRAINT IF EXISTS materi_gambar_urls_maks_10;
ALTER TABLE public.materi
  ADD CONSTRAINT materi_gambar_urls_maks_10 CHECK (
    array_length(gambar_urls, 1) IS NULL OR array_length(gambar_urls, 1) <= 10
  );
ALTER TABLE public.materi
  DROP CONSTRAINT IF EXISTS materi_gambar_urls_aman;
ALTER TABLE public.materi
  ADD CONSTRAINT materi_gambar_urls_aman CHECK (
    public.daftar_url_gambar_aman(gambar_urls)
  );

-- Bukti: constraint terpasang + tidak ada baris yang melanggar.
SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
WHERE conrelid IN ('public.tugas'::regclass, 'public.materi'::regclass)
  AND conname LIKE '%gambar_urls%'
ORDER BY conname;
SELECT count(*) AS tugas_urls_melanggar FROM public.tugas
WHERE NOT public.daftar_url_gambar_aman(gambar_urls)
   OR (array_length(gambar_urls, 1) IS NOT NULL AND array_length(gambar_urls, 1) > 10);
SELECT count(*) AS materi_urls_melanggar FROM public.materi
WHERE NOT public.daftar_url_gambar_aman(gambar_urls)
   OR (array_length(gambar_urls, 1) IS NOT NULL AND array_length(gambar_urls, 1) > 10);
