-- 038_perbaiki_audit_s7_s8.sql
-- v10.31 — Tahap 3: S7 (batas MIME/ukuran bucket) + S8 (pulihkan materi
-- anekdot + refresh tabel backup yang basi).
-- Audit keamanan Supabase 2026-11-21.

-- ============================================================
-- S7 MEDIUM — Batas MIME + ukuran di semua bucket.
-- foto / foto-anggota / galeri / lampiran: hanya gambar
-- (jpeg/png/webp), maks. 5 MB. File yang sudah ada: semuanya
-- image/jpeg di foto-anggota (12) dan galeri (6) — lolos.
-- lampiran memang hanya menerima gambar (LampiranManager.tsx
-- accept="image/*", upload JPEG) — tidak ada file lain yang
-- dibutuhkan di sana.
-- materi: gambar + PDF + dokumen Office + teks, maks. 10 MB
-- (materi bisa berupa file soal/tugas). Bucket materi saat ini
-- kosong (0 file), jadi tidak ada yang terblokir.
-- ============================================================

update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'],
    file_size_limit = 5242880
where id in ('foto', 'foto-anggota', 'galeri', 'lampiran');

update storage.buckets
set allowed_mime_types = array[
      'image/jpeg', 'image/png', 'image/webp',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentation',
      'text/plain'
    ],
    file_size_limit = 10485760
where id = 'materi';

-- ============================================================
-- S8 MEDIUM — Pulihkan materi anekdot + refresh backup.
-- (1) Restore: 1 baris dari materi_backup_20261120
--     ("Latihan Soal Teks Anekdot", Bahasa Indonesia, jenis link).
--     created_by aslinya (23ae66bb-...) sudah tidak ada di auth.users,
--     jadi dipulihkan dengan created_by NULL (FK created_by ->
--     auth.users tidak mengizinkan UUID yang tidak ada; NULL
--     diizinkan). diarsipkan=false supaya tampil lagi di /materi
--     publik (materi ini diarsipkan Iksan saat mengetes fitur Arsip).
--     Idempotent: hanya insert bila id belum ada di materi.
-- (2) Refresh snapshot backup yang basi (tugas live 4 vs backup 2;
--     kelompok_presentasi live 26 vs backup 11) ke tanggal hari ini.
--     Tabel backup lama (20261119/20261120) TIDAK dihapus — riwayat
--     tetap ada. Backup lengkap di luar Supabase dibuat oleh
--     scripts/backup-db.mjs (lihat BACKUP.md).
-- ============================================================

insert into public.materi
  (id, mapel, judul, jenis, file_url, link_url, created_at, created_by, diarsipkan, diarsipkan_pada)
select
  id, mapel, judul, jenis, file_url, link_url, created_at, null, false, null
from public.materi_backup_20261120
where id not in (select id from public.materi);

drop table if exists public.tugas_backup_20261122;
create table public.tugas_backup_20261122 as select * from public.tugas;

drop table if exists public.kelompok_presentasi_backup_20261122;
create table public.kelompok_presentasi_backup_20261122 as select * from public.kelompok_presentasi;

drop table if exists public.kas_transaksi_backup_20261122;
create table public.kas_transaksi_backup_20261122 as select * from public.kas_transaksi;

drop table if exists public.kas_iuran_backup_20261122;
create table public.kas_iuran_backup_20261122 as select * from public.kas_iuran;

drop table if exists public.materi_backup_20261122;
create table public.materi_backup_20261122 as select * from public.materi;
