-- 043_tugas_selesai_per_anak.sql
-- v10.35 — Centang tugas per anak (DB): siswa yang login + terikat ke
-- anggota bisa menandai tugas "Selesai" atas nama sendiri; halaman
-- publik /tugas menampilkan "x/23 sudah mengerjakan" per tugas.
--
-- KENAPA TABEL LAMA DIBANGUN ULANG (bukan ALTER):
-- tabel tugas_selesai sudah ada sejak migrasi 001, tapi:
--   (1) 0 baris live (belum pernah dipakai — aplikasi memakai
--       tugas_selesai_perangkat), jadi DROP aman;
--   (2) user_id-nya FK ke profiles(id), sementara RLS lamanya
--       membandingkan user_id = auth.uid() — tidak pernah cocok untuk
--       user Google (auth uid != profile id) sejak trigger
--       handle_new_user() dihapus (migrasi 031);
--   (3) tidak ada kolom id/member_id dan tidak ada RPC.
-- Bentuk baru mengikuti brief: user_id -> auth.users(id) (pemilik
-- baris), member_id -> profiles(id) (nama yang ditampilkan), id PK,
-- UNIQUE(tugas_id, user_id). Backup tabel lama ada di
-- tugas_selesai_backup_20261122 (v10.31) — isinya 0 baris.
--
-- KEAMANAN (pola S1 polling, migrasi 035):
-- - Tulis langsung via REST DICABUT: tidak ada policy INSERT/UPDATE/
--   DELETE — centang hanya lewat RPC tandai/batalkan_tugas_selesai.
--   RPC menurunkan member_id dari member_logins di server, jadi klien
--   tidak bisa mengaku sebagai anggota lain.
-- - SELECT: hanya baris sendiri (user_id = auth.uid()); admin boleh
--   semua. Daftar nama per tugas TIDAK bisa dibaca lewat REST —
--   hanya lewat RPC daftar_selesai_tugas yang memeriksa peran
--   pengelola (admin/ketua/sekretaris) di server.
-- - Hitungan "x/23" publik lewat RPC ringkasan_selesai_tugas
--   (SECURITY DEFINER): hanya angka agregat + total anggota, tanpa
--   nama dan tanpa daftar siapa.
-- - REVOKE EXECUTE anon untuk tandai/batalkan/daftar (hanya
--   authenticated); ringkasan boleh anon + authenticated.
--   CATATAN: REVOKE FROM public SAJA tidak cukup — Supabase memasang
--   default privilege (pg_default_acl, peran supabase_admin) yang
--   memberi EXECUTE eksplisit ke anon pada SETIAP fungsi baru, jadi
--   anon harus dicabut eksplisit (seperti klaim_nama di migrasi 035).
--   Tanpa ini, has_function_privilege('anon') tetap true walaupun
--   '=X' (public) sudah hilang. Fungsi-fungsi ini tetap fail-closed
--   (auth.uid() null / peran tidak cocok -> raise), tapi grant-nya
--   harus benar sebagai pertahanan berlapis.
-- - Tugas yang diarsipkan tidak bisa ditandai (RPC menolak).
-- - Idempotent: tandai dua kali tidak menggandakan baris (ON
--   CONFLICT DO NOTHING); batalkan yang tidak ada tidak error.
-- Tamu (tanpa login) tetap memakai tugas_selesai_perangkat seperti
-- dulu — tabel itu TIDAK disentuh migrasi ini.

-- --- Bentuk baru tabel ---
drop table if exists public.tugas_selesai cascade;

create table public.tugas_selesai (
  id uuid primary key default gen_random_uuid(),
  tugas_id uuid not null references public.tugas (id)
    on update cascade on delete cascade,
  user_id uuid not null references auth.users (id)
    on update cascade on delete cascade,
  member_id uuid not null references public.profiles (id)
    on update cascade on delete cascade,
  selesai_at timestamptz not null default now(),
  unique (tugas_id, user_id)
);

create index if not exists idx_tugas_selesai_tugas
  on public.tugas_selesai (tugas_id);
create index if not exists idx_tugas_selesai_user
  on public.tugas_selesai (user_id);
create index if not exists idx_tugas_selesai_member
  on public.tugas_selesai (member_id);

alter table public.tugas_selesai enable row level security;

-- SELECT: baris sendiri; admin boleh semua (dipakai dashboard via RPC,
-- tapi SELECT admin langsung juga sah — admin memang melihat semua).
create policy "tugas_selesai select milik sendiri" on public.tugas_selesai
  for select to authenticated using (user_id = auth.uid());
create policy "tugas_selesai select admin" on public.tugas_selesai
  for select to authenticated using (public.is_admin());
-- TIDAK ADA policy insert/update/delete: tulis hanya lewat RPC di bawah.

-- --- RPC: tandai selesai ---
create or replace function public.tandai_tugas_selesai(p_tugas_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_member_id uuid;
begin
  if auth.uid() is null then
    raise exception 'harus login dulu';
  end if;
  if not exists (
    select 1 from public.tugas
    where id = p_tugas_id and diarsipkan = false
  ) then
    raise exception 'tugas tidak ditemukan';
  end if;
  select member_id into v_member_id
  from public.member_logins
  where user_id = auth.uid();
  if v_member_id is null then
    raise exception 'Belum terikat ke anggota';
  end if;
  insert into public.tugas_selesai (tugas_id, user_id, member_id)
  values (p_tugas_id, auth.uid(), v_member_id)
  on conflict (tugas_id, user_id) do nothing;
end;
$function$;

revoke execute on function public.tandai_tugas_selesai(uuid) from public;
revoke execute on function public.tandai_tugas_selesai(uuid) from anon;
grant execute on function public.tandai_tugas_selesai(uuid) to authenticated;
grant execute on function public.tandai_tugas_selesai(uuid) to service_role;

-- --- RPC: batalkan selesai ---
create or replace function public.batalkan_tugas_selesai(p_tugas_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $function$
begin
  if auth.uid() is null then
    raise exception 'harus login dulu';
  end if;
  delete from public.tugas_selesai
  where tugas_id = p_tugas_id and user_id = auth.uid();
end;
$function$;

revoke execute on function public.batalkan_tugas_selesai(uuid) from public;
revoke execute on function public.batalkan_tugas_selesai(uuid) from anon;
grant execute on function public.batalkan_tugas_selesai(uuid) to authenticated;
grant execute on function public.batalkan_tugas_selesai(uuid) to service_role;

-- --- RPC: ringkasan hitungan publik (x/23) ---
-- Satu baris per tugas AKTIF (tidak diarsipkan): jumlah yang sudah
-- mengerjakan + total anggota kelas (profiles). Tanpa nama.
create or replace function public.ringkasan_selesai_tugas()
returns table (tugas_id uuid, jumlah bigint, total_anggota bigint)
language sql
stable
security definer
set search_path = public
as $$
  select
    t.id as tugas_id,
    count(s.id) as jumlah,
    (select count(*) from public.profiles) as total_anggota
  from public.tugas t
  left join public.tugas_selesai s on s.tugas_id = t.id
  where t.diarsipkan = false
  group by t.id
  order by t.deadline asc;
$$;

grant execute on function public.ringkasan_selesai_tugas() to anon, authenticated;
grant execute on function public.ringkasan_selesai_tugas() to service_role;

-- --- RPC: daftar nama yang sudah mengerjakan (pengelola saja) ---
create or replace function public.daftar_selesai_tugas(p_tugas_id uuid)
returns table (member_id uuid, nama text, selesai_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $function$
begin
  if not (
    public.is_admin()
    or public.has_role('ketua')
    or public.has_role('sekretaris')
  ) then
    raise exception 'tidak berhak melihat daftar ini';
  end if;
  return query
  select s.member_id, p.nama, s.selesai_at
  from public.tugas_selesai s
  join public.profiles p on p.id = s.member_id
  where s.tugas_id = p_tugas_id
  order by s.selesai_at asc;
end;
$function$;

revoke execute on function public.daftar_selesai_tugas(uuid) from public;
revoke execute on function public.daftar_selesai_tugas(uuid) from anon;
grant execute on function public.daftar_selesai_tugas(uuid) to authenticated;
grant execute on function public.daftar_selesai_tugas(uuid) to service_role;

-- Bukti: tabel + kolom + constraint + policy + fungsi.
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'tugas_selesai'
order by ordinal_position;
select conname, pg_get_constraintdef(oid) from pg_constraint
where conrelid = 'public.tugas_selesai'::regclass
order by conname;
select polname, polcmd, pg_get_expr(polqual, polrelid) as memakai,
  pg_get_expr(polwithcheck, polrelid) as dengan_cek
from pg_policy where polrelid = 'public.tugas_selesai'::regclass
order by polname;
select p.proname, p.prokind = 'f' as fungsi,
  has_function_privilege('anon', p.oid, 'execute') as anon_blh,
  has_function_privilege('authenticated', p.oid, 'execute') as login_blh
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('tandai_tugas_selesai', 'batalkan_tugas_selesai',
    'ringkasan_selesai_tugas', 'daftar_selesai_tugas')
order by p.proname;
select count(*) as tugas_selesai_baris from public.tugas_selesai;
