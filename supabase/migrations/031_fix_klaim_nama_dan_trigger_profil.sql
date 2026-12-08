-- 031_fix_klaim_nama_dan_trigger_profil.sql
-- Hotfix v10.25 (2026-11-21, laporan Iksan dari HP):
--
-- BUG 1 — klaim_nama selalu "Anggota tidak ditemukan":
--   `select email_google into v_allow ...; if v_allow is null then raise
--   exception 'Anggota tidak ditemukan'` menyamakan dua hal yang berbeda:
--   (a) baris anggota memang tidak ada, dan (b) email_google NULL, yang
--   menurut desain justru berarti "belum ada allowlist -> siapa pun boleh
--   klaim sekali (first-come)". Karena belum ada satu pun anggota yang
--   email_google-nya terisi, SEMUA klaim nama gagal. Perbaikan: pakai
--   FOUND untuk mendeteksi baris yang tidak ada; NULL/''
--   berarti boleh klaim.
--
-- BUG 2 — baris profiles sampah bernama email ("rendymuhamad969@gmail.com"):
--   trigger on_auth_user_created (migrasi 001, handle_new_user) membuat
--   baris profiles otomatis setiap ada akun Auth baru, dengan
--   nama = metadata 'nama' ATAU email. Login Google tidak membawa metadata
--   'nama' (Google memakai full_name), jadi jatuh ke email. Akibatnya
--   setiap siswa yang login Google membuat satu baris sampah yang juga
--   muncul di dropdown /pilih-nama. Perbaikan: hapus baris sampah yang
--   tidak terikat ke apa pun, dan DROP trigger-nya — anggota hanya dibuat
--   dari seed + admin; login Google hanya MENAUTKAN lewat member_logins,
--   bukan membuat anggota baru.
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
  if not found then
    raise exception 'Anggota tidak ditemukan';
  end if;
  if v_allow is not null and v_allow <> '' and lower(v_allow) <> lower(v_email) then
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

-- Hapus baris sampah bernama email (hanya yang tidak terikat ke
-- member_logins maupun kas_iuran) lalu matikan trigger pembuatnya.
delete from public.profiles p
where p.nama like '%@%'
  and not exists (select 1 from public.member_logins m where m.member_id = p.id)
  and not exists (select 1 from public.kas_iuran k where k.anggota_id = p.id);

drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();
