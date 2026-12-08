-- Migrasi 006: bucket Storage publik untuk foto anggota.
-- Foto anggota dipilih dari galeri HP lewat input file native di form
-- admin Anggota, dikecilkan di sisi klien, lalu diunggah ke sini.
-- Pola mengikuti migrasi 001 (bucket materi/foto).
insert into storage.buckets (id, name, public)
values ('foto-anggota', 'foto-anggota', true)
on conflict (id) do nothing;

-- Foto anggota: baca publik (tampil di web publik), upload hanya pengguna
-- terautentikasi (admin yang login lewat form Anggota).
drop policy if exists "foto-anggota baca publik" on storage.objects;
create policy "foto-anggota baca publik" on storage.objects
  for select to public using (bucket_id = 'foto-anggota');

drop policy if exists "foto-anggota upload autentikasi" on storage.objects;
create policy "foto-anggota upload autentikasi" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'foto-anggota');
