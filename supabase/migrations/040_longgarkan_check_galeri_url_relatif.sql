-- v10.31 — koreksi S5 (lanjutan): CHECK galeri_url_https di migrasi 035
-- terlalu ketat — menolak URL relatif same-origin ('/foto-kelas.jpg')
-- yang dipakai aplikasi sendiri (foto kelas + fixture galeri).
-- Ancaman S5 adalah skema javascript:/data: (stored XSS), BUKAN path
-- relatif: path '/...' hanya bisa menunjuk ke origin yang sama dan
-- tidak pernah mengeksekusi skrip. Jadi CHECK dilonggarkan: boleh
-- 'https://...' ATAU '/...' (satu slash, bukan '//' protocol-relative
-- yang bisa menunjuk ke origin lain), atau NULL.
-- Data live tidak berubah (7 baris galeri semuanya https:// absolut).
ALTER TABLE galeri DROP CONSTRAINT IF EXISTS galeri_url_https;
ALTER TABLE galeri ADD CONSTRAINT galeri_url_https CHECK (
  url IS NULL
  OR url LIKE 'https://%'
  OR (url LIKE '/%' AND url NOT LIKE '//%')
);
-- Bukti: CHECK baru live + tidak ada baris galeri yang melanggar.
SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
WHERE conrelid = 'galeri'::regclass AND conname = 'galeri_url_https';
SELECT count(*) AS galeri_melanggar FROM galeri
WHERE url IS NOT NULL AND url NOT LIKE 'https://%'
  AND NOT (url LIKE '/%' AND url NOT LIKE '//%');
