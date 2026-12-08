-- 030_peran_pengelola.sql
-- v10.25: peran akun pengelola — Iksan mengangkat anggota yang sudah
-- login jadi pengelola dari /dashboard/anggota (pilih Ketua / Sekretaris /
-- Bendahara per orang).
--
-- Peran AKUN disimpan di profiles.role — terpisah dari jabatan display
-- (kolom jabatan tetap apa adanya). 'admin' TIDAK ada di CHECK: admin
-- utama tetap hanya lewat user_roles (Iksan) dan tidak bisa diberikan
-- dari dashboard.
alter table public.profiles
  add column if not exists role text not null default 'siswa'
  check (role in ('siswa', 'ketua', 'sekretaris', 'bendahara'));

-- Bersihkan baris user_roles yatim dari seed akun siswa lama (v10.2) yang
-- akun Auth-nya sudah dihapus di v10.3. Baris-baris itu tidak pernah bisa
-- memberi hak ke siapa pun (tidak ada auth user dengan id tersebut);
-- yang tersisa hanya admin Iksan.
delete from public.user_roles
where user_id not in (select id from auth.users);

-- has_role: baca user_roles (admin) ATAU profiles.role anggota yang
-- terikat ke akun ini lewat member_logins. Dipakai semua policy RLS di
-- bawah, jadi penegakan peran terjadi di server, bukan hanya di UI.
create or replace function public.has_role(p_role text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = p_role
  ) or exists (
    select 1
    from public.member_logins ml
    join public.profiles p on p.id = ml.member_id
    where ml.user_id = auth.uid() and p.role = p_role
  );
$$;

-- Jadwal / Tugas / Materi / Perubahan jadwal: ketua kini sama seperti
-- sekretaris (boleh tulis). Sebelumnya hanya sekretaris. Pengumuman
-- sudah ketua+sekretaris sejak awal, tidak berubah.
drop policy if exists "jadwal insert sekretaris" on public.jadwal_pelajaran;
create policy "jadwal insert ketua sekretaris" on public.jadwal_pelajaran
  for insert to authenticated
  with check (public.has_role('sekretaris') or public.has_role('ketua'));
drop policy if exists "jadwal update sekretaris" on public.jadwal_pelajaran;
create policy "jadwal update ketua sekretaris" on public.jadwal_pelajaran
  for update to authenticated
  using (public.has_role('sekretaris') or public.has_role('ketua'))
  with check (public.has_role('sekretaris') or public.has_role('ketua'));
drop policy if exists "jadwal delete sekretaris" on public.jadwal_pelajaran;
create policy "jadwal delete ketua sekretaris" on public.jadwal_pelajaran
  for delete to authenticated
  using (public.has_role('sekretaris') or public.has_role('ketua'));

drop policy if exists "tugas insert sekretaris" on public.tugas;
create policy "tugas insert ketua sekretaris" on public.tugas
  for insert to authenticated
  with check (public.has_role('sekretaris') or public.has_role('ketua'));
drop policy if exists "tugas update sekretaris" on public.tugas;
create policy "tugas update ketua sekretaris" on public.tugas
  for update to authenticated
  using (public.has_role('sekretaris') or public.has_role('ketua'))
  with check (public.has_role('sekretaris') or public.has_role('ketua'));
drop policy if exists "tugas delete sekretaris" on public.tugas;
create policy "tugas delete ketua sekretaris" on public.tugas
  for delete to authenticated
  using (public.has_role('sekretaris') or public.has_role('ketua'));

drop policy if exists "materi insert sekretaris" on public.materi;
create policy "materi insert ketua sekretaris" on public.materi
  for insert to authenticated
  with check (public.has_role('sekretaris') or public.has_role('ketua'));
drop policy if exists "materi update sekretaris" on public.materi;
create policy "materi update ketua sekretaris" on public.materi
  for update to authenticated
  using (public.has_role('sekretaris') or public.has_role('ketua'))
  with check (public.has_role('sekretaris') or public.has_role('ketua'));
drop policy if exists "materi delete sekretaris" on public.materi;
create policy "materi delete ketua sekretaris" on public.materi
  for delete to authenticated
  using (public.has_role('sekretaris') or public.has_role('ketua'));

drop policy if exists "jadwal_perubahan insert sekretaris" on public.jadwal_perubahan;
create policy "jadwal_perubahan insert ketua sekretaris" on public.jadwal_perubahan
  for insert to authenticated
  with check (public.has_role('sekretaris') or public.has_role('ketua'));
drop policy if exists "jadwal_perubahan update sekretaris" on public.jadwal_perubahan;
create policy "jadwal_perubahan update ketua sekretaris" on public.jadwal_perubahan
  for update to authenticated
  using (public.has_role('sekretaris') or public.has_role('ketua'))
  with check (public.has_role('sekretaris') or public.has_role('ketua'));
drop policy if exists "jadwal_perubahan delete sekretaris" on public.jadwal_perubahan;
create policy "jadwal_perubahan delete ketua sekretaris" on public.jadwal_perubahan
  for delete to authenticated
  using (public.has_role('sekretaris') or public.has_role('ketua'));

-- Anggota (profiles): sekretaris TIDAK lagi boleh mengelola anggota —
-- tulis profiles hanya admin ("profiles semua admin" tetap ada).
drop policy if exists "profiles insert sekretaris" on public.profiles;
drop policy if exists "profiles update sekretaris" on public.profiles;
drop policy if exists "profiles delete sekretaris" on public.profiles;
