-- 051_role_wakil_ketua_tim_media.sql
-- v10.55: peran izin edit baru (keputusan Iksan 2026-11-26 ~02:23 WIB).
--
-- 1. Wakil Ketua Kelas (Satiman) = hak SAMA seperti Ketua: pengumuman,
--    jadwal, tugas, materi, piket, struktur, ulangan, acara, kuis,
--    arsip, lampiran (upload). TIDAK seperti sekretaris: tanpa
--    kelompok_presentasi, tautan, aturan, polling, galeri, kas, anggota.
-- 2. Tim Media (Abdul Aziz + Abil) = edit GALERI saja (tambah/hapus
--    foto): baris tabel galeri + file bucket 'galeri'. Bukan yang lain.
-- 3. Wali Kelas (Pak Fariz) = scope Guru yang SUDAH ADA (materi/kuis/
--    acara/ulangan via user_roles 'guru', migrasi 046) — TIDAK ada
--    perubahan di sini; akun aslinya masih menunggu email Google-nya.
--
-- Pola: policy RLS permissive di-OR-kan, jadi tiap hak ketua dicerminkan
-- dengan SATU policy saudara bernama "... wakil_ketua" (bukan mengubah
-- policy lama — supaya riwayat migrasi tetap bisa dibaca). Tim Media
-- mendapat policy galeri sendiri (tabel + bucket Storage).
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('siswa', 'ketua', 'wakil_ketua', 'sekretaris', 'bendahara', 'tim_media'));

-- ---------- Wakil Ketua: cermin semua policy ketua ----------
-- acara
create policy "acara insert wakil_ketua" on public.acara
  for insert to authenticated with check (public.has_role('wakil_ketua'));
create policy "acara update wakil_ketua" on public.acara
  for update to authenticated
  using (public.has_role('wakil_ketua'))
  with check (public.has_role('wakil_ketua'));
create policy "acara delete wakil_ketua" on public.acara
  for delete to authenticated using (public.has_role('wakil_ketua'));

-- attachments (live: sekretaris ATAU ketua)
create policy "attachments insert wakil_ketua" on public.attachments
  for insert to authenticated with check (public.has_role('wakil_ketua'));
create policy "attachments update wakil_ketua" on public.attachments
  for update to authenticated
  using (public.has_role('wakil_ketua'))
  with check (public.has_role('wakil_ketua'));
create policy "attachments delete wakil_ketua" on public.attachments
  for delete to authenticated using (public.has_role('wakil_ketua'));

-- jadwal_pelajaran
create policy "jadwal insert wakil_ketua" on public.jadwal_pelajaran
  for insert to authenticated with check (public.has_role('wakil_ketua'));
create policy "jadwal update wakil_ketua" on public.jadwal_pelajaran
  for update to authenticated
  using (public.has_role('wakil_ketua'))
  with check (public.has_role('wakil_ketua'));
create policy "jadwal delete wakil_ketua" on public.jadwal_pelajaran
  for delete to authenticated using (public.has_role('wakil_ketua'));

-- jadwal_perubahan
create policy "jadwal_perubahan insert wakil_ketua" on public.jadwal_perubahan
  for insert to authenticated with check (public.has_role('wakil_ketua'));
create policy "jadwal_perubahan update wakil_ketua" on public.jadwal_perubahan
  for update to authenticated
  using (public.has_role('wakil_ketua'))
  with check (public.has_role('wakil_ketua'));
create policy "jadwal_perubahan delete wakil_ketua" on public.jadwal_perubahan
  for delete to authenticated using (public.has_role('wakil_ketua'));

-- kuis
create policy "kuis insert wakil_ketua" on public.kuis
  for insert to authenticated with check (public.has_role('wakil_ketua'));
create policy "kuis update wakil_ketua" on public.kuis
  for update to authenticated
  using (public.has_role('wakil_ketua'))
  with check (public.has_role('wakil_ketua'));
create policy "kuis delete wakil_ketua" on public.kuis
  for delete to authenticated using (public.has_role('wakil_ketua'));

-- kuis_soal (tulis + baca soal, sama seperti ketua)
create policy "kuis_soal insert wakil_ketua" on public.kuis_soal
  for insert to authenticated with check (public.has_role('wakil_ketua'));
create policy "kuis_soal update wakil_ketua" on public.kuis_soal
  for update to authenticated
  using (public.has_role('wakil_ketua'))
  with check (public.has_role('wakil_ketua'));
create policy "kuis_soal delete wakil_ketua" on public.kuis_soal
  for delete to authenticated using (public.has_role('wakil_ketua'));
create policy "kuis_soal select wakil_ketua" on public.kuis_soal
  for select to authenticated using (public.has_role('wakil_ketua'));

-- materi
create policy "materi insert wakil_ketua" on public.materi
  for insert to authenticated with check (public.has_role('wakil_ketua'));
create policy "materi update wakil_ketua" on public.materi
  for update to authenticated
  using (public.has_role('wakil_ketua'))
  with check (public.has_role('wakil_ketua'));
create policy "materi delete wakil_ketua" on public.materi
  for delete to authenticated using (public.has_role('wakil_ketua'));

-- pengumuman
create policy "pengumuman insert wakil_ketua" on public.pengumuman
  for insert to authenticated with check (public.has_role('wakil_ketua'));
create policy "pengumuman update wakil_ketua" on public.pengumuman
  for update to authenticated
  using (public.has_role('wakil_ketua'))
  with check (public.has_role('wakil_ketua'));
create policy "pengumuman delete wakil_ketua" on public.pengumuman
  for delete to authenticated using (public.has_role('wakil_ketua'));

-- piket
create policy "piket insert wakil_ketua" on public.piket
  for insert to authenticated with check (public.has_role('wakil_ketua'));
create policy "piket update wakil_ketua" on public.piket
  for update to authenticated
  using (public.has_role('wakil_ketua'))
  with check (public.has_role('wakil_ketua'));
create policy "piket delete wakil_ketua" on public.piket
  for delete to authenticated using (public.has_role('wakil_ketua'));

-- struktur
create policy "struktur insert wakil_ketua" on public.struktur
  for insert to authenticated with check (public.has_role('wakil_ketua'));
create policy "struktur update wakil_ketua" on public.struktur
  for update to authenticated
  using (public.has_role('wakil_ketua'))
  with check (public.has_role('wakil_ketua'));
create policy "struktur delete wakil_ketua" on public.struktur
  for delete to authenticated using (public.has_role('wakil_ketua'));

-- tugas
create policy "tugas insert wakil_ketua" on public.tugas
  for insert to authenticated with check (public.has_role('wakil_ketua'));
create policy "tugas update wakil_ketua" on public.tugas
  for update to authenticated
  using (public.has_role('wakil_ketua'))
  with check (public.has_role('wakil_ketua'));
create policy "tugas delete wakil_ketua" on public.tugas
  for delete to authenticated using (public.has_role('wakil_ketua'));

-- ulangan
create policy "ulangan insert wakil_ketua" on public.ulangan
  for insert to authenticated with check (public.has_role('wakil_ketua'));
create policy "ulangan update wakil_ketua" on public.ulangan
  for update to authenticated
  using (public.has_role('wakil_ketua'))
  with check (public.has_role('wakil_ketua'));
create policy "ulangan delete wakil_ketua" on public.ulangan
  for delete to authenticated using (public.has_role('wakil_ketua'));

-- ---------- Tim Media: galeri saja (tabel + bucket Storage) ----------
create policy "galeri semua tim_media" on public.galeri
  for all to authenticated
  using (public.has_role('tim_media'))
  with check (public.has_role('tim_media'));

create policy "galeri upload tim_media" on storage.objects
  for insert to authenticated
  with check ((bucket_id = 'galeri'::text) and (public.has_role('tim_media')));
create policy "galeri ubah tim_media" on storage.objects
  for update to authenticated
  using ((bucket_id = 'galeri'::text) and (public.has_role('tim_media')))
  with check ((bucket_id = 'galeri'::text) and (public.has_role('tim_media')));
create policy "galeri hapus tim_media" on storage.objects
  for delete to authenticated
  using ((bucket_id = 'galeri'::text) and (public.has_role('tim_media')));

-- Wakil Ketua: upload lampiran (cover tugas/materi, sama seperti ketua
-- di policy live "lampiran upload pengurus"). Hapus file lampiran tetap
-- admin saja (ketua pun tidak bisa) — tidak diubah.
create policy "lampiran upload wakil_ketua" on storage.objects
  for insert to authenticated
  with check ((bucket_id = 'lampiran'::text) and (public.has_role('wakil_ketua')));

-- ---------- RPC yang menyebut ketua: wakil ketua ikut ----------
-- boleh_kirim_push (send-push): ketua boleh broadcast, wakil ikut.
create or replace function public.boleh_kirim_push()
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select public.is_admin()
    or public.has_role('ketua')
    or public.has_role('wakil_ketua')
    or public.has_role('sekretaris');
$function$;

-- ai_cek_rate_limit / ai_sisa_kuota: pengurus (60/hari) — wakil ikut.
create or replace function public.ai_cek_rate_limit()
 returns boolean
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_batas int := 30;
  v_jumlah int;
begin
  if auth.uid() is null then
    return false;
  end if;
  if public.is_admin()
    or public.has_role('ketua')
    or public.has_role('wakil_ketua')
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
$function$;

create or replace function public.ai_sisa_kuota()
 returns table(terpakai integer, batas integer)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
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
    or public.has_role('wakil_ketua')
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
$function$;

-- daftar_selesai_tugas / daftar_nilai_kuis: lihat nama — wakil ikut.
create or replace function public.daftar_selesai_tugas(p_tugas_id uuid)
 returns table(member_id uuid, nama text, selesai_at timestamp with time zone)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not (
    public.is_admin()
    or public.has_role('ketua')
    or public.has_role('wakil_ketua')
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

create or replace function public.daftar_nilai_kuis(p_kuis_id uuid)
 returns table(member_id uuid, nama text, skor integer, total_soal integer, total_poin integer, selesai_at timestamp with time zone)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not (
    public.is_admin()
    or public.has_role('ketua')
    or public.has_role('wakil_ketua')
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

-- CATATAN (bukan perubahan): penentuan `peran` di Edge Function SKB 25 AI
-- (skb25-ai/index.ts) hanya membaca user_roles — ketua/sekretaris dari
-- profiles.role pun tidak terbaca di sana hari ini, jadi wakil_ketua juga
-- tidak. Itu celah lama yang sama untuk ketua; tidak disentuh di sini.
