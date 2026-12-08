-- 039_perbaiki_audit_s13_n1.sql
-- v10.31 — Tahap 4: S13 (selaraskan galeri bucket-vs-tabel + DELETE
-- bucket yang belum ada) + N1 (dokumentasikan policy yang drift).
-- Audit keamanan Supabase 2026-11-21.

-- ============================================================
-- S13 — Galeri: bucket sudah admin+sekretaris (migrasi 034) tapi
-- tabel galeri masih ALL admin saja — sekretaris bisa upload file
-- tapi tidak bisa membuat baris galeri. Diselaraskan ke arah
-- "sekretaris ikut mengelola galeri" (galeri memang tugas sekretaris;
-- klien juga sudah diubah: roles.ts memberi aksi 'galeri' ke
-- sekretaris). Ketua tetap tidak bisa galeri (sesuai matriks peran).
-- Hapus file Storage saat baris galeri dihapus permanen SUDAH
-- dilakukan Galeri.tsx (storage.remove) — tidak ada perubahan di sini.
-- DELETE bucket yang belum ada: lampiran + foto-anggota (admin saja).
-- (foto/galeri/materi sudah punya DELETE policy.)
-- ============================================================

drop policy if exists "galeri semua admin" on public.galeri;
create policy "galeri semua admin sekretaris"
on public.galeri for all to authenticated
using (public.is_admin() or public.has_role('sekretaris'))
with check (public.is_admin() or public.has_role('sekretaris'));

create policy "lampiran hapus admin"
on storage.objects for delete to authenticated
using (bucket_id = 'lampiran' and public.is_admin());

create policy "foto-anggota hapus admin"
on storage.objects for delete to authenticated
using (bucket_id = 'foto-anggota' and public.is_admin());

-- ============================================================
-- N1 NEEDS REVIEW — Drift file-vs-live.
-- 10 policy "X select anon" ada di live (SELECT, peran anon,
-- USING (true)) tetapi pernyataan pembuatannya tidak ada di file
-- migrasi mana pun — kemungkinan dibuat lewat Dashboard Supabase di
-- awal proyek, sebelum pola migrasi dipakai. Perilakunya TIDAK
-- diubah; migrasi ini hanya MENEGASKAN state live secara idempotent
-- (DROP IF EXISTS + CREATE yang sama persis) supaya file dan live
-- sepakat ke depannya. Bila suatu saat ada yang mengubah policy ini,
-- perubahannya harus lewat file migrasi.
-- ============================================================

drop policy if exists "jadwal select anon" on public.jadwal_pelajaran;
create policy "jadwal select anon" on public.jadwal_pelajaran
for select to anon using (true);

drop policy if exists "kas_iuran select anon" on public.kas_iuran;
create policy "kas_iuran select anon" on public.kas_iuran
for select to anon using (true);

drop policy if exists "kas_transaksi select anon" on public.kas_transaksi;
create policy "kas_transaksi select anon" on public.kas_transaksi
for select to anon using (true);

drop policy if exists "materi select anon" on public.materi;
create policy "materi select anon" on public.materi
for select to anon using (true);

drop policy if exists "pengumuman select anon" on public.pengumuman;
create policy "pengumuman select anon" on public.pengumuman
for select to anon using (true);

drop policy if exists "piket select anon" on public.piket;
create policy "piket select anon" on public.piket
for select to anon using (true);

drop policy if exists "profiles select anon" on public.profiles;
create policy "profiles select anon" on public.profiles
for select to anon using (true);

drop policy if exists "struktur select anon" on public.struktur;
create policy "struktur select anon" on public.struktur
for select to anon using (true);

drop policy if exists "tugas select anon" on public.tugas;
create policy "tugas select anon" on public.tugas
for select to anon using (true);

drop policy if exists "ulangan select anon" on public.ulangan;
create policy "ulangan select anon" on public.ulangan
for select to anon using (true);
