-- Migrasi 026: bucket Storage publik untuk foto galeri.
-- Foto galeri dipilih dari galeri HP lewat input file native di form
-- admin Galeri, dikecilkan di sisi klien (lib/gambar.ts), lalu diunggah
-- ke sini. Pola mengikuti migrasi 006 (bucket foto-anggota).
insert into storage.buckets (id, name, public)
values ('galeri', 'galeri', true)
on conflict (id) do nothing;

-- Foto galeri: baca publik (tampil di carousel publik), upload dan hapus
-- hanya pengguna terautentikasi (admin yang login lewat form Galeri).
drop policy if exists "galeri baca publik" on storage.objects;
create policy "galeri baca publik" on storage.objects
  for select to public using (bucket_id = 'galeri');

drop policy if exists "galeri upload autentikasi" on storage.objects;
create policy "galeri upload autentikasi" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'galeri');

drop policy if exists "galeri hapus autentikasi" on storage.objects;
create policy "galeri hapus autentikasi" on storage.objects
  for delete to authenticated
  using (bucket_id = 'galeri');
