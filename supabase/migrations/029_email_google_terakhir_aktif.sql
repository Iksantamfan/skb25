-- 029_email_google_terakhir_aktif.sql
-- Fitur Pak Fariz #2 (v10.24): allowlist email Google per anggota +
-- lacak terakhir aktif untuk daftar "Sedang login" di dashboard admin.
--
-- email_google di profiles: email Google yang BOLEH memakai nama anggota
-- itu. Kalau terisi, hanya email itu yang bisa klaim nama tersebut di
-- /pilih-nama; kalau kosong, siapa pun boleh klaim sekali (first-come).
--
-- PERINGATAN PRIVASI: policy RLS bekerja per baris, bukan per kolom, dan
-- profiles bisa dibaca anon (situs publik). Tanpa perlindungan, kolom
-- ini akan terekspos ke seluruh internet lewat REST. Karena itu hak baca
-- kolom ini dicabut dari anon + authenticated; pembacaan admin dan
-- pengecekan klaim hanya lewat fungsi/view SECURITY DEFINER di bawah.
-- Dua tempat yang tadinya select('*') pada profiles (AuthContext,
-- Admin.tsx) diubah ke daftar kolom eksplisit supaya tidak ikut
-- meminta kolom ini.

alter table public.profiles
  add column if not exists email_google text;

alter table public.member_logins
  add column if not exists terakhir_aktif timestamptz;

revoke select (email_google) on public.profiles from anon, authenticated;

-- Daftar nama yang belum terikat (dropdown /pilih-nama). View milik
-- postgres (security_invoker=false) sehingga RLS member_logins yang
-- membatasi ke baris sendiri tidak menyembunyikan nama yang sudah
-- terikat orang lain. Hanya id/nama/jabatan yang terekspos.
create or replace view public.nama_tersedia as
select p.id, p.nama, p.jabatan
from public.profiles p
where not exists (
  select 1 from public.member_logins m where m.member_id = p.id
);

grant select on public.nama_tersedia to anon, authenticated;

-- Email Google terdaftar per anggota, hanya untuk admin (dashboard).
-- Bukan admin -> 0 baris (is_admin() false).
create or replace view public.admin_email_google as
select p.id as member_id, p.email_google
from public.profiles p
where public.is_admin();

grant select on public.admin_email_google to anon, authenticated;

-- Klaim nama (dipanggil dari /pilih-nama). SECURITY DEFINER supaya bisa
-- membaca email_google dan menulis member_logins atas nama pemanggil.
-- Aturan: email_google kosong -> siapa pun boleh klaim sekali;
-- terisi -> email Google pemanggil harus sama (perbandingan
-- case-insensitive; Gmail tidak membedakan huruf besar-kecil).
create or replace function public.klaim_nama(p_member_id uuid)
returns public.member_logins
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_allow text;
  v_row public.member_logins;
begin
  v_email := (select email from auth.users where id = auth.uid());
  if v_email is null then
    raise exception 'Tidak login';
  end if;
  if exists (select 1 from public.member_logins where user_id = auth.uid()) then
    raise exception 'Akun ini sudah terikat ke anggota lain';
  end if;
  select email_google into v_allow from public.profiles where id = p_member_id;
  if v_allow is null then
    raise exception 'Anggota tidak ditemukan';
  end if;
  if v_allow <> '' and lower(v_allow) <> lower(v_email) then
    raise exception 'EMAIL_TIDAK_TERDAFTAR';
  end if;
  insert into public.member_logins (member_id, user_id, email)
  values (p_member_id, auth.uid(), v_email)
  returning * into v_row;
  return v_row;
exception when unique_violation then
  raise exception 'Nama ini baru saja diambil, pilih nama lain';
end;
$$;

-- User terikat boleh memperbarui terakhir_aktif barisnya sendiri
-- (pelacak aktivitas v10.24; admin membaca semua lewat policy admin).
create policy "member_logins update sendiri"
  on public.member_logins for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
