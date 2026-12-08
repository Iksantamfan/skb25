-- 046_skb25_ai_fase2.sql
-- v10.40 — SKB 25 AI Fase 2 (AI Core).
-- Keputusan Iksan 2026-11-23 ~01:47 WIB (9 poin, revisi Q1–Q9 audit):
--  (1) Groq utama + DeepSeek cadangan via 9Router; backoff 429 Groq
--      (di Edge Function); evaluasi ulang urutan setelah seminggu.
--  (2) TAMU BOLEH chat info publik tanpa riwayat tersimpan; data
--      pribadi/riwayat/aksi tetap wajib login Google + nama terverifikasi.
--  (3) Foto/vision DITUNDA ke versi berikut (tidak dibangun di Fase 2).
--  (4) Riwayat 90 hari lalu hapus otomatis; hanya pemilik baca isi;
--      admin hanya melihat STATISTIK jumlah + biaya (RPC ai_statistik_*).
--  (5) Role Guru via user_roles (bukan profiles); demo dulu, akun asli
--      Pak Fariz dihubungkan nanti (lihat docs/cara-hubungkan-akun-guru.md).
--  (6) Rate limit: 30 pesan/siswa/hari, pengurus + guru 60/hari.
--      (Groq free tier: 1.000 req/hari, 30 req/menit — batas per-user
--      ini menjaga total di bawah 1.000/hari pada pemakaian wajar.)
--  (7) Ujian aktif: AI menolak membantu (di system prompt Edge Function).
--  (8) Semua aksi draft -> tinjau -> konfirmasi; draft guru butuh
--      persetujuan pengurus/admin dulu (berlaku penuh di Fase 4).
--  (9) Kill-switch ai_aktif di Dashboard -> Pengaturan (default ON),
--      dicek Edge Function + UI; tanpa deploy.
--
-- Fase 2 = AI Core SAJA: chat + riwayat + rate limit + role Guru.
-- Tool baca data kelas (Fase 3) dan aksi (Fase 4) BELUM ada.
-- Idempotent: aman dijalankan ulang.
-- TIDAK ada query verifikasi di akhir file (pelajaran migrasi 045:
-- query verifikasi yang rusak me-rollback seluruh migrasi). Verifikasi
-- dijalankan terpisah setelah migrasi.

-- ============================================================
-- 1. Role Guru: tambah 'guru' ke CHECK user_roles.
--    (BUKAN profiles.role — profiles diasumsikan = 23 siswa.)
-- ============================================================
alter table public.user_roles drop constraint if exists user_roles_role_check;
alter table public.user_roles add constraint user_roles_role_check
  check (role in ('admin', 'ketua', 'sekretaris', 'bendahara', 'anggota', 'guru'));

-- ============================================================
-- 2. Tabel riwayat chat AI.
-- ============================================================
create table if not exists public.ai_percakapan (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  judul text not null default 'Percakapan baru',
  dibuat_pada timestamptz not null default now(),
  diperbarui_pada timestamptz not null default now(),
  diarsipkan boolean not null default false
);
create index if not exists idx_ai_percakapan_user
  on public.ai_percakapan (user_id, diperbarui_pada desc);

create table if not exists public.ai_pesan (
  id uuid primary key default gen_random_uuid(),
  percakapan_id uuid not null references public.ai_percakapan (id) on delete cascade,
  peran text not null check (peran in ('user', 'assistant')),
  isi text not null,
  model text,
  provider text,
  token_masuk int,
  token_keluar int,
  biaya numeric,
  idempotency_key text,
  dibuat_pada timestamptz not null default now(),
  unique (percakapan_id, idempotency_key)
);
create index if not exists idx_ai_pesan_percakapan
  on public.ai_pesan (percakapan_id, dibuat_pada);

-- Audit log aksi AI (struktur dulu, dipakai penuh di Fase 4).
-- ringkasan TIDAK PERNAH berisi isi pesan user / jawaban AI.
create table if not exists public.ai_audit_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  aksi text not null,
  tool text,
  target_id uuid,
  ringkasan text,
  idempotency_key text unique,
  status text not null default 'ok',
  dibuat_pada timestamptz not null default now()
);
create index if not exists idx_ai_audit_log_user
  on public.ai_audit_log (user_id, dibuat_pada desc);

-- Pemakaian harian per user (rate limit server-side).
create table if not exists public.ai_pemakaian_harian (
  user_id uuid not null references auth.users (id) on delete cascade,
  tanggal date not null default current_date,
  jumlah int not null default 0,
  primary key (user_id, tanggal)
);

-- Pemakaian harian tamu (rate limit tamu, kunci = hash IP, bukan IP mentah).
create table if not exists public.ai_pemakaian_tamu (
  ip_hash text not null,
  tanggal date not null default current_date,
  jumlah int not null default 0,
  primary key (ip_hash, tanggal)
);

alter table public.ai_percakapan enable row level security;
alter table public.ai_pesan enable row level security;
alter table public.ai_audit_log enable row level security;
alter table public.ai_pemakaian_harian enable row level security;
alter table public.ai_pemakaian_tamu enable row level security;

-- ============================================================
-- 3. RLS.
--    ai_percakapan: pemilik SAJA (admin TIDAK bisa baca isi chat
--    siswa lain — keputusan Q3/revisi poin 4).
--    ai_pesan: TANPA policy (tulis/baca hanya via RPC + service-role
--    Edge Function; REST mengembalikan 0 baris).
--    ai_audit_log: SELECT admin saja (statistik/audit); tulis hanya
--    service-role (tanpa policy INSERT).
--    ai_pemakaian_harian / ai_pemakaian_tamu: TANPA policy
--    (hanya via RPC).
-- ============================================================
drop policy if exists "ai_percakapan milik sendiri" on public.ai_percakapan;
create policy "ai_percakapan milik sendiri" on public.ai_percakapan
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "ai_audit_log select admin" on public.ai_audit_log;
create policy "ai_audit_log select admin" on public.ai_audit_log
  for select to authenticated
  using (public.is_admin());

-- ============================================================
-- 4. RPC — semua SECURITY DEFINER + REVOKE anon/public eksplisit
--    (pola v10.31: jangan ulangi bug pg_default_acl).
-- ============================================================

-- Boleh chat mode penuh? Login + (terikat anggota ATAU guru ATAU admin).
create or replace function public.ai_boleh_chat()
returns boolean
language sql
security definer
set search_path = public
stable as $$
  select auth.uid() is not null
    and (
      public.is_admin()
      or public.has_role('guru')
      or exists (select 1 from public.member_logins where user_id = auth.uid())
    );
$$;
revoke execute on function public.ai_boleh_chat() from anon, public;
grant execute on function public.ai_boleh_chat() to authenticated;

-- Rate limit: tambah 1 pemakaian hari ini (atomik), true bila <= batas.
-- Batas dari site_settings: siswa ai_rate_limit_harian (default 30),
-- pengurus + guru ai_rate_limit_pengurus (default 60).
create or replace function public.ai_cek_rate_limit()
returns boolean
language plpgsql
security definer
set search_path = public as $$
declare
  v_batas int := 30;
  v_jumlah int;
begin
  if auth.uid() is null then
    return false;
  end if;
  if public.is_admin()
    or public.has_role('ketua')
    or public.has_role('sekretaris')
    or public.has_role('bendahara')
    or public.has_role('guru') then
    select case when value ~ '^[0-9]+$' then value::int else 60 end
      into v_batas from public.site_settings where key = 'ai_rate_limit_pengurus';
    if v_batas is null then v_batas := 60; end if;
  else
    select case when value ~ '^[0-9]+$' then value::int else 30 end
      into v_batas from public.site_settings where key = 'ai_rate_limit_harian';
    if v_batas is null then v_batas := 30; end if;
  end if;
  insert into public.ai_pemakaian_harian (user_id, tanggal, jumlah)
    values (auth.uid(), current_date, 1)
  on conflict (user_id, tanggal)
    do update set jumlah = ai_pemakaian_harian.jumlah + 1
  returning jumlah into v_jumlah;
  return v_jumlah <= v_batas;
end;
$$;
revoke execute on function public.ai_cek_rate_limit() from anon, public;
grant execute on function public.ai_cek_rate_limit() to authenticated;

-- Sisa kuota hari ini (baca saja, tanpa menambah pemakaian).
create or replace function public.ai_sisa_kuota()
returns table (terpakai int, batas int)
language plpgsql
security definer
set search_path = public
stable as $$
declare
  v_batas int := 30;
  v_pakai int := 0;
begin
  if auth.uid() is null then
    return query select 0, 0;
    return;
  end if;
  if public.is_admin()
    or public.has_role('ketua')
    or public.has_role('sekretaris')
    or public.has_role('bendahara')
    or public.has_role('guru') then
    select case when value ~ '^[0-9]+$' then value::int else 60 end
      into v_batas from public.site_settings where key = 'ai_rate_limit_pengurus';
    if v_batas is null then v_batas := 60; end if;
  else
    select case when value ~ '^[0-9]+$' then value::int else 30 end
      into v_batas from public.site_settings where key = 'ai_rate_limit_harian';
    if v_batas is null then v_batas := 30; end if;
  end if;
  select jumlah into v_pakai from public.ai_pemakaian_harian
    where user_id = auth.uid() and tanggal = current_date;
  if v_pakai is null then v_pakai := 0; end if;
  return query select v_pakai, v_batas;
end;
$$;
revoke execute on function public.ai_sisa_kuota() from anon, public;
grant execute on function public.ai_sisa_kuota() to authenticated;

-- Rate limit tamu (dipanggil Edge Function skb25-ai-tamu via service-role).
-- Batas: site_settings ai_rate_limit_tamu (default 10/hari/IP).
create or replace function public.ai_cek_rate_limit_tamu(p_ip_hash text)
returns boolean
language plpgsql
security definer
set search_path = public as $$
declare
  v_batas int := 10;
  v_jumlah int;
begin
  if p_ip_hash is null or length(trim(p_ip_hash)) = 0 then
    return false;
  end if;
  select case when value ~ '^[0-9]+$' then value::int else 10 end
    into v_batas from public.site_settings where key = 'ai_rate_limit_tamu';
  if v_batas is null then v_batas := 10; end if;
  insert into public.ai_pemakaian_tamu (ip_hash, tanggal, jumlah)
    values (left(trim(p_ip_hash), 128), current_date, 1)
  on conflict (ip_hash, tanggal)
    do update set jumlah = ai_pemakaian_tamu.jumlah + 1
  returning jumlah into v_jumlah;
  return v_jumlah <= v_batas;
end;
$$;
revoke execute on function public.ai_cek_rate_limit_tamu(text) from anon, public, authenticated;

-- Buat percakapan baru (milik sendiri).
create or replace function public.ai_buat_percakapan(p_judul text default 'Percakapan baru')
returns public.ai_percakapan
language plpgsql
security definer
set search_path = public as $$
declare
  v_row public.ai_percakapan;
begin
  if auth.uid() is null then
    raise exception 'login dulu';
  end if;
  if not public.ai_boleh_chat() then
    raise exception 'belum terikat ke anggota';
  end if;
  insert into public.ai_percakapan (user_id, judul)
    values (auth.uid(), left(coalesce(nullif(trim(p_judul), ''), 'Percakapan baru'), 80))
  returning * into v_row;
  return v_row;
end;
$$;
revoke execute on function public.ai_buat_percakapan(text) from anon, public;
grant execute on function public.ai_buat_percakapan(text) to authenticated;

-- Daftar percakapan milik sendiri (+ jumlah pesan).
create or replace function public.ai_daftar_percakapan()
returns table (id uuid, judul text, dibuat_pada timestamptz, diperbarui_pada timestamptz, jumlah_pesan bigint)
language sql
security definer
set search_path = public
stable as $$
  select p.id, p.judul, p.dibuat_pada, p.diperbarui_pada,
    (select count(*) from public.ai_pesan m where m.percakapan_id = p.id)
  from public.ai_percakapan p
  where p.user_id = auth.uid() and p.diarsipkan = false
  order by p.diperbarui_pada desc;
$$;
revoke execute on function public.ai_daftar_percakapan() from anon, public;
grant execute on function public.ai_daftar_percakapan() to authenticated;

-- Ambil pesan satu percakapan milik sendiri (isi hanya untuk pemilik).
create or replace function public.ai_ambil_pesan(p_percakapan_id uuid, p_batas int default 50)
returns table (id uuid, peran text, isi text, model text, provider text, dibuat_pada timestamptz)
language sql
security definer
set search_path = public
stable as $$
  select m.id, m.peran, m.isi, m.model, m.provider, m.dibuat_pada
  from public.ai_pesan m
  join public.ai_percakapan p on p.id = m.percakapan_id
  where p.id = p_percakapan_id and p.user_id = auth.uid()
  order by m.dibuat_pada asc
  limit greatest(1, least(coalesce(p_batas, 50), 100));
$$;
revoke execute on function public.ai_ambil_pesan(uuid, int) from anon, public;
grant execute on function public.ai_ambil_pesan(uuid, int) to authenticated;

-- Hapus percakapan milik sendiri (pesan ikut terhapus via cascade).
create or replace function public.ai_hapus_percakapan(p_percakapan_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public as $$
declare
  v_hapus int;
begin
  if auth.uid() is null then
    return false;
  end if;
  delete from public.ai_percakapan
    where id = p_percakapan_id and user_id = auth.uid();
  get diagnostics v_hapus = row_count;
  return v_hapus > 0;
end;
$$;
revoke execute on function public.ai_hapus_percakapan(uuid) from anon, public;
grant execute on function public.ai_hapus_percakapan(uuid) to authenticated;

-- Hapus riwayat yang sudah lewat retensi (dipanggil pg_cron, bukan user).
create or replace function public.ai_hapus_riwayat_kadaluarsa()
returns int
language plpgsql
security definer
set search_path = public as $$
declare
  v_retensi int := 90;
  v_hapus int;
begin
  select case when value ~ '^[0-9]+$' then value::int else 90 end
    into v_retensi from public.site_settings where key = 'ai_retensi_hari';
  if v_retensi is null or v_retensi < 1 then
    v_retensi := 90;
  end if;
  delete from public.ai_percakapan
    where diperbarui_pada < now() - (v_retensi || ' days')::interval;
  get diagnostics v_hapus = row_count;
  return v_hapus;
end;
$$;
revoke execute on function public.ai_hapus_riwayat_kadaluarsa() from anon, public, authenticated;

-- Statistik pemakaian (admin saja; JUMLAH + BIAYA saja, tanpa isi pesan).
-- Dipakai kartu Statistik di Dashboard -> Pengaturan.
create or replace function public.ai_statistik_admin()
returns table (tanggal date, jumlah_pesan bigint, jumlah_percakapan bigint, total_token_masuk bigint, total_token_keluar bigint, total_biaya numeric)
language sql
security definer
set search_path = public
stable as $$
  select m.dibuat_pada::date as tanggal,
    count(*) as jumlah_pesan,
    count(distinct m.percakapan_id) as jumlah_percakapan,
    coalesce(sum(m.token_masuk), 0) as total_token_masuk,
    coalesce(sum(m.token_keluar), 0) as total_token_keluar,
    coalesce(sum(m.biaya), 0) as total_biaya
  from public.ai_pesan m
  where public.is_admin()
    and m.dibuat_pada >= current_date - interval '30 days'
  group by m.dibuat_pada::date
  order by tanggal desc;
$$;
revoke execute on function public.ai_statistik_admin() from anon, public;
grant execute on function public.ai_statistik_admin() to authenticated;

create or replace function public.ai_statistik_admin_per_pengguna()
returns table (user_id uuid, jumlah_pesan bigint, total_biaya numeric)
language sql
security definer
set search_path = public
stable as $$
  select p.user_id, count(*) as jumlah_pesan, coalesce(sum(m.biaya), 0) as total_biaya
  from public.ai_pesan m
  join public.ai_percakapan p on p.id = m.percakapan_id
  where public.is_admin()
    and m.dibuat_pada >= current_date - interval '30 days'
  group by p.user_id
  order by jumlah_pesan desc;
$$;
revoke execute on function public.ai_statistik_admin_per_pengguna() from anon, public;
grant execute on function public.ai_statistik_admin_per_pengguna() to authenticated;

-- ============================================================
-- 5. Hak Guru (Fase 2): bisa bantu materi/kuis/acara/ulangan.
--    BUKAN admin: tanpa kas, anggota, pengaturan, tautan, aturan,
--    polling, kelompok_presentasi, galeri, pengumuman (draft
--    pengumuman Guru butuh persetujuan pengurus/admin — Fase 4).
--    Pola mengikuti policy per-role yang sudah ada.
-- ============================================================
-- materi
drop policy if exists "materi insert guru" on public.materi;
create policy "materi insert guru" on public.materi for insert to authenticated with check (public.has_role('guru'));
drop policy if exists "materi update guru" on public.materi;
create policy "materi update guru" on public.materi for update to authenticated using (public.has_role('guru')) with check (public.has_role('guru'));
drop policy if exists "materi delete guru" on public.materi;
create policy "materi delete guru" on public.materi for delete to authenticated using (public.has_role('guru'));

-- kuis
drop policy if exists "kuis insert guru" on public.kuis;
create policy "kuis insert guru" on public.kuis for insert to authenticated with check (public.has_role('guru'));
drop policy if exists "kuis update guru" on public.kuis;
create policy "kuis update guru" on public.kuis for update to authenticated using (public.has_role('guru')) with check (public.has_role('guru'));
drop policy if exists "kuis delete guru" on public.kuis;
create policy "kuis delete guru" on public.kuis for delete to authenticated using (public.has_role('guru'));

-- kuis_soal
drop policy if exists "kuis_soal insert guru" on public.kuis_soal;
create policy "kuis_soal insert guru" on public.kuis_soal for insert to authenticated with check (public.has_role('guru'));
drop policy if exists "kuis_soal update guru" on public.kuis_soal;
create policy "kuis_soal update guru" on public.kuis_soal for update to authenticated using (public.has_role('guru')) with check (public.has_role('guru'));
drop policy if exists "kuis_soal delete guru" on public.kuis_soal;
create policy "kuis_soal delete guru" on public.kuis_soal for delete to authenticated using (public.has_role('guru'));

-- acara
drop policy if exists "acara insert guru" on public.acara;
create policy "acara insert guru" on public.acara for insert to authenticated with check (public.has_role('guru'));
drop policy if exists "acara update guru" on public.acara;
create policy "acara update guru" on public.acara for update to authenticated using (public.has_role('guru')) with check (public.has_role('guru'));
drop policy if exists "acara delete guru" on public.acara;
create policy "acara delete guru" on public.acara for delete to authenticated using (public.has_role('guru'));

-- ulangan (tulis selama ini ketua saja + admin)
drop policy if exists "ulangan insert guru" on public.ulangan;
create policy "ulangan insert guru" on public.ulangan for insert to authenticated with check (public.has_role('guru'));
drop policy if exists "ulangan update guru" on public.ulangan;
create policy "ulangan update guru" on public.ulangan for update to authenticated using (public.has_role('guru')) with check (public.has_role('guru'));
drop policy if exists "ulangan delete guru" on public.ulangan;
create policy "ulangan delete guru" on public.ulangan for delete to authenticated using (public.has_role('guru'));

-- ============================================================
-- 6. site_settings AI.
--    ai_rantai_model: urutan fallback (Groq -> DeepSeek -> Nemotron).
--    Urutan dievaluasi ulang setelah seminggu (keputusan poin 1).
--    TAMBAH provider baru = edit nilai ini (atau fallback 9Router),
--    TANPA ubah kode.
-- ============================================================
insert into public.site_settings (key, value) values
  ('ai_aktif', '1'),
  ('ai_rate_limit_harian', '30'),
  ('ai_rate_limit_pengurus', '60'),
  ('ai_rate_limit_tamu', '10'),
  ('ai_retensi_hari', '90'),
  ('ai_rantai_model', '["groq/openai/gpt-oss-120b","tipsngoding/deepseek-v4.1-flash-1017","Crowllm/nemotron-3-ultra-550b-a55b:free"]')
on conflict (key) do nothing;
