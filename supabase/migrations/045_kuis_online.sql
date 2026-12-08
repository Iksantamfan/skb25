-- 045_kuis_online.sql
-- v10.37 — Kuis online dengan penilaian otomatis (server-side).
--
-- Tabel:
--   kuis          — kuis (judul, mapel, deskripsi, aktif, arsip).
--   kuis_soal     — soal pilihan ganda (4 pilihan, jawaban_benar index
--                   0..3, poin per soal, urutan).
--   kuis_jawaban  — satu percobaan per siswa per kuis (UNIQUE),
--                   jawaban + skor dihitung server.
--
-- KEAMANAN (kritikal — kunci jawaban tidak boleh bocor):
-- - kuis_soal TIDAK PUNYA policy SELECT untuk siswa/anon sama sekali:
--   REST mengembalikan 0 baris untuk mereka. Soal hanya disajikan lewat
--   RPC ambil_soal_kuis (SECURITY DEFINER) yang mengembalikan pertanyaan
--   + pilihan TANPA jawaban_benar. Dashboard pengelola (admin/ketua/
--   sekretaris) membaca/menulis soal lewat REST dengan policy pengelola.
--   Sengaja TIDAK memakai REVOKE kolom pada jawaban_benar: revoke kolom
--   berlaku untuk peran authenticated secara keseluruhan, jadi pengelola
--   (yang juga authenticated) ikut kehilangan akses baca jawaban benar
--   di editor soal. RLS pengelola-saja sudah cukup — siswa/anon tidak
--   punya policy apa pun pada tabel ini.
-- - Penilaian HANYA di server: RPC kirim_jawaban_kuis menghitung skor
--   dari jawaban_benar di DB, menyimpan baris, lalu mengembalikan skor
--   + rincian benar/salah. Klien tidak pernah dipercaya menghitung nilai.
-- - Tulis langsung ke kuis_jawaban DICABUT untuk semua peran (tidak ada
--   policy INSERT/UPDATE/DELETE) — jawaban hanya lewat RPC (pola yang
--   sama dengan tugas_selesai di migrasi 043 dan polling_suara di 035).
-- - Satu percobaan per siswa (UNIQUE kuis_id+user_id; RPC menolak
--   pengiriman kedua dengan pesan ramah — bukan 23505 mentah).
-- - Kunci jawaban baru terungkap SETELAH submit, lewat RPC
--   hasil_kuis_saya (hanya untuk percobaan milik sendiri).
-- - Daftar nilai per kuis hanya untuk pengelola, lewat RPC
--   daftar_nilai_kuis (pola daftar_selesai_tugas, migrasi 043).
-- - REVOKE EXECUTE anon eksplisit untuk RPC yang butuh login (pola 043:
--   REVOKE FROM public saja tidak cukup karena default privilege
--   Supabase memberi EXECUTE ke anon pada fungsi baru).
-- - Kuis yang tidak aktif / diarsipkan / tanpa soal tidak bisa
--   dikerjakan (RPC menolak).
--
-- PENYIMPANGAN KECIL DARI BRIEF (tercatat, bukan diam-diam):
-- - kuis_soal.poin/urutan: poin default 10 (sesuai brief) + kolom
--   urutan (default 0) supaya admin bisa mengurutkan soal.
-- - kuis_jawaban.total_poin: snapshot total poin maksimal saat submit
--   (seperti total_soal) — dibutuhkan halaman /profil "Kuis Saya"
--   untuk menampilkan "skor 30/50" tanpa membaca kuis_soal (yang
--   memang tertutup untuk siswa), juga kalau kuis nanti diarsipkan.

create table if not exists public.kuis (
  id uuid primary key default gen_random_uuid(),
  judul text not null,
  mapel text not null,
  deskripsi text,
  dibuat_oleh uuid references auth.users (id)
    on update cascade on delete set null,
  aktif boolean not null default true,
  created_at timestamptz not null default now(),
  diarsipkan boolean not null default false,
  diarsipkan_pada timestamptz
);

create index if not exists idx_kuis_aktif on public.kuis (aktif);
create index if not exists idx_kuis_diarsipkan on public.kuis (diarsipkan);

create table if not exists public.kuis_soal (
  id uuid primary key default gen_random_uuid(),
  kuis_id uuid not null references public.kuis (id)
    on update cascade on delete cascade,
  pertanyaan text not null,
  pilihan jsonb not null,
  jawaban_benar int not null,
  poin int not null default 10,
  urutan int not null default 0,
  created_at timestamptz not null default now(),
  constraint kuis_soal_pilihan_array check (jsonb_typeof(pilihan) = 'array'),
  constraint kuis_soal_pilihan_4 check (jsonb_array_length(pilihan) = 4),
  constraint kuis_soal_jawaban_benar_range check (jawaban_benar >= 0 and jawaban_benar <= 3),
  constraint kuis_soal_poin_positif check (poin > 0)
);

create index if not exists idx_kuis_soal_kuis on public.kuis_soal (kuis_id);

create table if not exists public.kuis_jawaban (
  id uuid primary key default gen_random_uuid(),
  kuis_id uuid not null references public.kuis (id)
    on update cascade on delete cascade,
  user_id uuid not null references auth.users (id)
    on update cascade on delete cascade,
  member_id uuid not null references public.profiles (id)
    on update cascade on delete cascade,
  jawaban jsonb not null default '{}'::jsonb,
  skor int not null default 0,
  total_soal int not null default 0,
  total_poin int not null default 0,
  selesai_at timestamptz not null default now(),
  unique (kuis_id, user_id)
);

create index if not exists idx_kuis_jawaban_kuis on public.kuis_jawaban (kuis_id);
create index if not exists idx_kuis_jawaban_user on public.kuis_jawaban (user_id);

alter table public.kuis enable row level security;
alter table public.kuis_soal enable row level security;
alter table public.kuis_jawaban enable row level security;

-- --- RLS kuis (cermin acara, migrasi 044) ---
drop policy if exists "kuis select anon" on public.kuis;
create policy "kuis select anon" on public.kuis
  for select to anon using (aktif = true and diarsipkan = false);
drop policy if exists "kuis select login" on public.kuis;
create policy "kuis select login" on public.kuis
  for select to authenticated using (true);
drop policy if exists "kuis semua admin" on public.kuis;
create policy "kuis semua admin" on public.kuis
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "kuis insert ketua" on public.kuis;
create policy "kuis insert ketua" on public.kuis
  for insert to authenticated with check (public.has_role('ketua'));
drop policy if exists "kuis update ketua" on public.kuis;
create policy "kuis update ketua" on public.kuis
  for update to authenticated
  using (public.has_role('ketua'))
  with check (public.has_role('ketua'));
drop policy if exists "kuis delete ketua" on public.kuis;
create policy "kuis delete ketua" on public.kuis
  for delete to authenticated using (public.has_role('ketua'));
drop policy if exists "kuis insert sekretaris" on public.kuis;
create policy "kuis insert sekretaris" on public.kuis
  for insert to authenticated with check (public.has_role('sekretaris'));
drop policy if exists "kuis update sekretaris" on public.kuis;
create policy "kuis update sekretaris" on public.kuis
  for update to authenticated
  using (public.has_role('sekretaris'))
  with check (public.has_role('sekretaris'));
drop policy if exists "kuis delete sekretaris" on public.kuis;
create policy "kuis delete sekretaris" on public.kuis
  for delete to authenticated using (public.has_role('sekretaris'));

-- --- RLS kuis_soal: TIDAK ADA policy untuk siswa/anon ---
-- SELECT/INSERT/UPDATE/DELETE hanya pengelola. Siswa mengerjakan kuis
-- hanya lewat RPC ambil_soal_kuis (tanpa jawaban_benar) dan
-- kirim_jawaban_kuis (penilaian server).
drop policy if exists "kuis_soal select pengelola" on public.kuis_soal;
create policy "kuis_soal select pengelola" on public.kuis_soal
  for select to authenticated using (
    public.is_admin()
    or public.has_role('ketua')
    or public.has_role('sekretaris')
  );
drop policy if exists "kuis_soal semua admin" on public.kuis_soal;
create policy "kuis_soal semua admin" on public.kuis_soal
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "kuis_soal insert ketua" on public.kuis_soal;
create policy "kuis_soal insert ketua" on public.kuis_soal
  for insert to authenticated with check (public.has_role('ketua'));
drop policy if exists "kuis_soal update ketua" on public.kuis_soal;
create policy "kuis_soal update ketua" on public.kuis_soal
  for update to authenticated
  using (public.has_role('ketua'))
  with check (public.has_role('ketua'));
drop policy if exists "kuis_soal delete ketua" on public.kuis_soal;
create policy "kuis_soal delete ketua" on public.kuis_soal
  for delete to authenticated using (public.has_role('ketua'));
drop policy if exists "kuis_soal insert sekretaris" on public.kuis_soal;
create policy "kuis_soal insert sekretaris" on public.kuis_soal
  for insert to authenticated with check (public.has_role('sekretaris'));
drop policy if exists "kuis_soal update sekretaris" on public.kuis_soal;
create policy "kuis_soal update sekretaris" on public.kuis_soal
  for update to authenticated
  using (public.has_role('sekretaris'))
  with check (public.has_role('sekretaris'));
drop policy if exists "kuis_soal delete sekretaris" on public.kuis_soal;
create policy "kuis_soal delete sekretaris" on public.kuis_soal
  for delete to authenticated using (public.has_role('sekretaris'));

-- --- RLS kuis_jawaban: baca baris sendiri (+ admin); tulis HANYA RPC ---
drop policy if exists "kuis_jawaban select milik sendiri" on public.kuis_jawaban;
create policy "kuis_jawaban select milik sendiri" on public.kuis_jawaban
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "kuis_jawaban select admin" on public.kuis_jawaban;
create policy "kuis_jawaban select admin" on public.kuis_jawaban
  for select to authenticated using (public.is_admin());
-- TIDAK ADA policy insert/update/delete: jawaban hanya lewat RPC di bawah.

-- --- RPC: daftar kuis aktif (publik) ---
-- Satu baris per kuis aktif + belum diarsipkan: jumlah soal, apakah
-- akun ini sudah mengerjakan, dan skornya (kalau sudah). Tanpa kunci
-- jawaban. Anon boleh memanggil (sudah_dikerjakan false, skor null).
create or replace function public.daftar_kuis()
returns table (
  id uuid, judul text, mapel text, deskripsi text,
  jumlah_soal bigint, sudah_dikerjakan boolean,
  skor_saya int, total_poin int
)
language sql
stable
security definer
set search_path = public
as $$
  select
    k.id, k.judul, k.mapel, k.deskripsi,
    (select count(*) from public.kuis_soal s where s.kuis_id = k.id) as jumlah_soal,
    exists (
      select 1 from public.kuis_jawaban j
      where j.kuis_id = k.id and j.user_id = auth.uid()
    ) as sudah_dikerjakan,
    (
      select j.skor from public.kuis_jawaban j
      where j.kuis_id = k.id and j.user_id = auth.uid()
    ) as skor_saya,
    (
      select coalesce(sum(s.poin), 0)::int
      from public.kuis_soal s where s.kuis_id = k.id
    ) as total_poin
  from public.kuis k
  where k.aktif = true and k.diarsipkan = false
  order by k.created_at desc;
$$;

grant execute on function public.daftar_kuis() to anon, authenticated;
grant execute on function public.daftar_kuis() to service_role;

-- --- RPC: ambil soal kuis (tanpa jawaban_benar) ---
create or replace function public.ambil_soal_kuis(p_kuis_id uuid)
returns table (
  soal_id uuid, pertanyaan text, pilihan jsonb, poin int, urutan int
)
language plpgsql
stable
security definer
set search_path = public
as $function$
begin
  if auth.uid() is null then
    raise exception 'harus login dulu';
  end if;
  if not exists (
    select 1 from public.member_logins where user_id = auth.uid()
  ) then
    raise exception 'Belum terikat ke anggota';
  end if;
  if not exists (
    select 1 from public.kuis
    where id = p_kuis_id and aktif = true and diarsipkan = false
  ) then
    raise exception 'kuis tidak ditemukan';
  end if;
  if exists (
    select 1 from public.kuis_jawaban
    where kuis_id = p_kuis_id and user_id = auth.uid()
  ) then
    raise exception 'kamu sudah mengerjakan kuis ini';
  end if;
  return query
  select s.id, s.pertanyaan, s.pilihan, s.poin, s.urutan
  from public.kuis_soal s
  where s.kuis_id = p_kuis_id
  order by s.urutan asc, s.created_at asc;
end;
$function$;

revoke execute on function public.ambil_soal_kuis(uuid) from public;
revoke execute on function public.ambil_soal_kuis(uuid) from anon;
grant execute on function public.ambil_soal_kuis(uuid) to authenticated;
grant execute on function public.ambil_soal_kuis(uuid) to service_role;

-- --- RPC: kirim jawaban (penilaian server-side) ---
-- p_jawaban: objek { soal_id: index_pilihan } (index 0..3; soal yang
-- tidak dijawab dianggap salah). Nilai dihitung dari jawaban_benar di
-- DB — klien tidak pernah melihat kunci jawaban sebelum submit.
-- Mengembalikan skor (poin), total poin maksimal, jumlah benar,
-- jumlah soal, dan rincian per soal (termasuk teks pertanyaan + pilihan
-- + jawaban_benar — baru terungkap SETELAH submit, dan hanya untuk
-- pengirim ini).
create or replace function public.kirim_jawaban_kuis(p_kuis_id uuid, p_jawaban jsonb)
returns table (
  skor int, total_poin int, benar int, total_soal int, rincian jsonb
)
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_member_id uuid;
  v_skor int := 0;
  v_total_poin int := 0;
  v_benar int := 0;
  v_total_soal int := 0;
  v_rincian jsonb := '[]'::jsonb;
  r record;
  v_pilihan int;
begin
  if auth.uid() is null then
    raise exception 'harus login dulu';
  end if;
  if not exists (
    select 1 from public.kuis
    where id = p_kuis_id and aktif = true and diarsipkan = false
  ) then
    raise exception 'kuis tidak ditemukan';
  end if;
  select member_id into v_member_id
  from public.member_logins
  where user_id = auth.uid();
  if v_member_id is null then
    raise exception 'Belum terikat ke anggota';
  end if;
  if exists (
    select 1 from public.kuis_jawaban
    where kuis_id = p_kuis_id and user_id = auth.uid()
  ) then
    raise exception 'kamu sudah mengerjakan kuis ini';
  end if;
  if p_jawaban is null or jsonb_typeof(p_jawaban) <> 'object' then
    raise exception 'jawaban tidak valid';
  end if;
  for r in
    select s.id, s.pertanyaan, s.pilihan, s.jawaban_benar, s.poin
    from public.kuis_soal s
    where s.kuis_id = p_kuis_id
    order by s.urutan asc, s.created_at asc
  loop
    v_total_soal := v_total_soal + 1;
    v_total_poin := v_total_poin + r.poin;
    v_pilihan := null;
    if p_jawaban ? r.id::text then
      begin
        v_pilihan := (p_jawaban ->> r.id::text)::int;
      exception when others then
        v_pilihan := null;
      end;
      if v_pilihan is not null and (v_pilihan < 0 or v_pilihan > 3) then
        v_pilihan := null;
      end if;
    end if;
    if v_pilihan is not null and v_pilihan = r.jawaban_benar then
      v_benar := v_benar + 1;
      v_skor := v_skor + r.poin;
      v_rincian := v_rincian || jsonb_build_object(
        'soal_id', r.id, 'pertanyaan', r.pertanyaan, 'pilihan', r.pilihan,
        'pilihan_saya', v_pilihan,
        'jawaban_benar', r.jawaban_benar, 'benar', true, 'poin', r.poin
      );
    else
      v_rincian := v_rincian || jsonb_build_object(
        'soal_id', r.id, 'pertanyaan', r.pertanyaan, 'pilihan', r.pilihan,
        'pilihan_saya', v_pilihan,
        'jawaban_benar', r.jawaban_benar, 'benar', false, 'poin', r.poin
      );
    end if;
  end loop;
  if v_total_soal = 0 then
    raise exception 'kuis belum punya soal';
  end if;
  insert into public.kuis_jawaban
    (kuis_id, user_id, member_id, jawaban, skor, total_soal, total_poin)
  values
    (p_kuis_id, auth.uid(), v_member_id, p_jawaban, v_skor, v_total_soal, v_total_poin);
  return query select v_skor, v_total_poin, v_benar, v_total_soal, v_rincian;
end;
$function$;

revoke execute on function public.kirim_jawaban_kuis(uuid, jsonb) from public;
revoke execute on function public.kirim_jawaban_kuis(uuid, jsonb) from anon;
grant execute on function public.kirim_jawaban_kuis(uuid, jsonb) to authenticated;
grant execute on function public.kirim_jawaban_kuis(uuid, jsonb) to service_role;

-- --- RPC: hasil kuis saya (untuk melihat kembali hasil setelah submit) ---
-- Menghitung ulang rincian benar/salah dari jawaban tersimpan + kunci
-- jawaban saat ini, hanya untuk percobaan milik sendiri. Soal yang
-- sudah dihapus pengelola tidak muncul di rincian.
create or replace function public.hasil_kuis_saya(p_kuis_id uuid)
returns table (
  skor int, total_poin int, benar int, total_soal int,
  selesai_at timestamptz, rincian jsonb
)
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_jawaban jsonb;
  v_rincian jsonb := '[]'::jsonb;
  v_benar int := 0;
  r record;
  v_pilihan int;
  v_row public.kuis_jawaban%rowtype;
begin
  if auth.uid() is null then
    raise exception 'harus login dulu';
  end if;
  select * into v_row
  from public.kuis_jawaban
  where kuis_id = p_kuis_id and user_id = auth.uid();
  if not found then
    raise exception 'belum mengerjakan kuis ini';
  end if;
  v_jawaban := v_row.jawaban;
  for r in
    select s.id, s.pertanyaan, s.pilihan, s.jawaban_benar, s.poin
    from public.kuis_soal s
    where s.kuis_id = p_kuis_id
    order by s.urutan asc, s.created_at asc
  loop
    v_pilihan := null;
    if v_jawaban ? r.id::text then
      begin
        v_pilihan := (v_jawaban ->> r.id::text)::int;
      exception when others then
        v_pilihan := null;
      end;
      if v_pilihan is not null and (v_pilihan < 0 or v_pilihan > 3) then
        v_pilihan := null;
      end if;
    end if;
    if v_pilihan is not null and v_pilihan = r.jawaban_benar then
      v_benar := v_benar + 1;
      v_rincian := v_rincian || jsonb_build_object(
        'soal_id', r.id, 'pertanyaan', r.pertanyaan, 'pilihan', r.pilihan,
        'pilihan_saya', v_pilihan,
        'jawaban_benar', r.jawaban_benar, 'benar', true, 'poin', r.poin
      );
    else
      v_rincian := v_rincian || jsonb_build_object(
        'soal_id', r.id, 'pertanyaan', r.pertanyaan, 'pilihan', r.pilihan,
        'pilihan_saya', v_pilihan,
        'jawaban_benar', r.jawaban_benar, 'benar', false, 'poin', r.poin
      );
    end if;
  end loop;
  return query select
    v_row.skor, v_row.total_poin, v_benar, v_row.total_soal,
    v_row.selesai_at, v_rincian;
end;
$function$;

revoke execute on function public.hasil_kuis_saya(uuid) from public;
revoke execute on function public.hasil_kuis_saya(uuid) from anon;
grant execute on function public.hasil_kuis_saya(uuid) to authenticated;
grant execute on function public.hasil_kuis_saya(uuid) to service_role;

-- --- RPC: daftar nilai per kuis (pengelola saja) ---
create or replace function public.daftar_nilai_kuis(p_kuis_id uuid)
returns table (
  member_id uuid, nama text, skor int, total_soal int,
  total_poin int, selesai_at timestamptz
)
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
  select j.member_id, p.nama, j.skor, j.total_soal, j.total_poin, j.selesai_at
  from public.kuis_jawaban j
  join public.profiles p on p.id = j.member_id
  where j.kuis_id = p_kuis_id
  order by j.selesai_at asc;
end;
$function$;

revoke execute on function public.daftar_nilai_kuis(uuid) from public;
revoke execute on function public.daftar_nilai_kuis(uuid) from anon;
grant execute on function public.daftar_nilai_kuis(uuid) to authenticated;
grant execute on function public.daftar_nilai_kuis(uuid) to service_role;

-- Bukti: tabel + kolom + constraint + policy + fungsi.
select table_name from information_schema.tables
where table_schema = 'public' and table_name in ('kuis', 'kuis_soal', 'kuis_jawaban')
order by table_name;
select conname, pg_get_constraintdef(oid) from pg_constraint
where conrelid in ('public.kuis_soal'::regclass, 'public.kuis_jawaban'::regclass)
order by conname;
select c.relname as tablename, p.polname, p.polcmd
from pg_policy p
join pg_class c on c.oid = p.polrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('kuis', 'kuis_soal', 'kuis_jawaban')
order by c.relname, p.polname;
select p.proname,
  has_function_privilege('anon', p.oid, 'execute') as anon_blh,
  has_function_privilege('authenticated', p.oid, 'execute') as login_blh
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('daftar_kuis', 'ambil_soal_kuis', 'kirim_jawaban_kuis',
    'hasil_kuis_saya', 'daftar_nilai_kuis')
order by p.proname;
select count(*) as kuis_baris from public.kuis;
