-- 035_perbaiki_audit_s1_s5_s9_s12_s14.sql
-- v10.31 — Tahap 1 (S1, S5) + Tahap 4 bagian DB (S9, S12, S14).
-- Audit keamanan Supabase 2026-11-21. Idempotent bila memungkinkan
-- (DROP IF EXISTS / CREATE OR REPLACE) supaya bisa diulang dengan aman.
-- TIDAK mengubah data yang sudah ada; hanya menambah validasi server.

-- ============================================================
-- S1 HIGH — Suara polling: insert langsung via REST dicabut.
-- Suara pertama HANYA lewat RPC kirim_suara_polling (validasi server
-- penuh) + trigger validasi sebagai lapis kedua. Race double-vote
-- (S10) ditutup dengan SELECT ... FOR UPDATE pada baris polling
-- + unique index polling_suara_satu_akun yang sudah ada (migrasi 034).
-- ============================================================

create or replace function public.kirim_suara_polling(
  p_polling_id uuid, p_device_id text, p_opsi_baru uuid[]
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_jenis text;
  v_ditutup boolean;
  v_tenggat timestamptz;
  v_user_id uuid := auth.uid();
  v_opsi uuid;
begin
  if p_device_id is null or btrim(p_device_id) = '' then
    raise exception 'device tidak valid';
  end if;
  if p_opsi_baru is null or array_length(p_opsi_baru, 1) is null then
    raise exception 'pilih minimal satu jawaban';
  end if;

  -- Kunci baris polling selama validasi + insert: dua pemanggilan
  -- bersamaan untuk akun/perangkat yang sama jadi berurutan (S10).
  select jenis, ditutup, tenggat into v_jenis, v_ditutup, v_tenggat
  from public.polling where id = p_polling_id for update;
  if not found then
    raise exception 'polling tidak ditemukan';
  end if;
  if v_ditutup or (v_tenggat is not null and v_tenggat < now()) then
    raise exception 'polling sudah ditutup';
  end if;

  if v_jenis = 'tunggal' and array_length(p_opsi_baru, 1) <> 1 then
    raise exception 'polling tunggal hanya boleh satu pilihan';
  end if;

  -- Semua opsi harus milik polling ini.
  if exists (
    select 1 from unnest(p_opsi_baru) as o(id)
    where not exists (
      select 1 from public.polling_opsi
      where id = o.id and polling_id = p_polling_id
    )
  ) then
    raise exception 'opsi tidak valid';
  end if;

  -- Satu suara per akun per opsi; di polling tunggal, satu suara saja.
  -- (Unique index polling_suara_satu_akun tetap jadi jaring pengaman.)
  if v_user_id is not null then
    if exists (
      select 1 from public.polling_suara
      where polling_id = p_polling_id and user_id = v_user_id
    ) then
      raise exception 'kamu sudah memilih di polling ini';
    end if;
  else
    if exists (
      select 1 from public.polling_suara
      where polling_id = p_polling_id and user_id is null and device_id = p_device_id
    ) then
      raise exception 'perangkat ini sudah memilih di polling ini';
    end if;
  end if;

  foreach v_opsi in array p_opsi_baru loop
    insert into public.polling_suara (polling_id, device_id, opsi_id, user_id)
    values (p_polling_id, p_device_id, v_opsi, v_user_id);
  end loop;
exception when unique_violation then
  raise exception 'kamu sudah memilih opsi ini';
end;
$function$;

-- Trigger lapis kedua: validasi yang sama berlaku untuk SEMUA insert
-- ke polling_suara (termasuk dari RPC lain seperti ubah_suara_polling).
create or replace function public.validasi_suara_polling()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_ditutup boolean;
  v_tenggat timestamptz;
begin
  select ditutup, tenggat into v_ditutup, v_tenggat
  from public.polling where id = new.polling_id;
  if not found then
    raise exception 'polling tidak ditemukan';
  end if;
  if v_ditutup or (v_tenggat is not null and v_tenggat < now()) then
    raise exception 'polling sudah ditutup';
  end if;
  if not exists (
    select 1 from public.polling_opsi
    where id = new.opsi_id and polling_id = new.polling_id
  ) then
    raise exception 'opsi tidak valid';
  end if;
  return new;
end;
$function$;

drop trigger if exists polling_suara_validasi on public.polling_suara;
create trigger polling_suara_validasi
before insert on public.polling_suara
for each row execute function public.validasi_suara_polling();

-- Cabut insert langsung (anon + login). Suara hanya masuk lewat RPC.
drop policy if exists "polling_suara insert anon" on public.polling_suara;
drop policy if exists "polling_suara insert login" on public.polling_suara;

-- ============================================================
-- S5 MEDIUM — URL yang dirender sebagai link harus https://.
-- materi.link_url/file_url, galeri.url, attachments.url: CHECK DB.
-- profiles.instagram/tiktok menyimpan handle polos juga (bukan URL),
-- jadi CHECK-nya hanya melarang skema berbahaya (javascript:/data:/
-- vbscript:) — normalisasi ke URL penuh dilakukan di klien saat
-- simpan (Anggota.tsx) dan saat render (Profil.tsx, lib/sosmed.ts).
-- tautan.url sudah punya CHECK https://% sejak dulu.
-- Nilai yang sudah ada: materi 0 baris, galeri 0 non-https,
-- attachments 0 baris, instagram/tiktok hanya handle polos + 1 URL
-- https — semuanya lolos CHECK baru ini.
-- ============================================================

alter table public.materi
  drop constraint if exists materi_link_url_https,
  add constraint materi_link_url_https
    check (link_url is null or link_url like 'https://%');
alter table public.materi
  drop constraint if exists materi_file_url_https,
  add constraint materi_file_url_https
    check (file_url is null or file_url like 'https://%');
alter table public.galeri
  drop constraint if exists galeri_url_https,
  add constraint galeri_url_https
    check (url is null or url like 'https://%');
alter table public.attachments
  drop constraint if exists attachments_url_https,
  add constraint attachments_url_https
    check (url is null or url like 'https://%');
alter table public.profiles
  drop constraint if exists profiles_instagram_aman,
  add constraint profiles_instagram_aman check (
    instagram is null
    or lower(btrim(instagram)) not like 'javascript:%'
    and lower(btrim(instagram)) not like 'data:%'
    and lower(btrim(instagram)) not like 'vbscript:%'
  );
alter table public.profiles
  drop constraint if exists profiles_tiktok_aman,
  add constraint profiles_tiktok_aman check (
    tiktok is null
    or lower(btrim(tiktok)) not like 'javascript:%'
    and lower(btrim(tiktok)) not like 'data:%'
    and lower(btrim(tiktok)) not like 'vbscript:%'
  );

-- ============================================================
-- S9 LOW — Lapisan kedua untuk T1 (eskalasi peran via member_logins).
-- Selain trigger member_logins_kunci_identitas (migrasi 034), kolom
-- identitas kini DICABUT dari peran authenticated di tingkat hak
-- akses kolom — UPDATE member_id/user_id/email lewat REST ditolak
-- untuk SEMUA akun login, termasuk admin. Perbaikan ikatan admin
-- tetap bisa lewat DB owner (run-sql), bukan lewat API.
-- Heartbeat hanya menyentuh terakhir_aktif, jadi tetap jalan.
-- ============================================================

revoke update (member_id, user_id, email) on public.member_logins from authenticated;
grant update (terakhir_aktif) on public.member_logins to authenticated;

-- ============================================================
-- S12 LOW — klaim_nama: REVOKE eksplisit + normalisasi Gmail.
-- (a) EXECUTE hanya untuk authenticated (+ service_role): anon
--     tidak lagi bisa memanggil RPC-nya sama sekali. Sebelumnya
--     EXECUTE diwarisi dari PUBLIC.
-- (b) Perbandingan allowlist memakai normalisasi Gmail: titik di
--     local-part diabaikan, sufiks +... dibuang, googlemail.com
--     disamakan ke gmail.com — varian alamat yang sama tidak lagi
--     gagal tertutup.
-- ============================================================

create or replace function public.normalisasi_email_gmail(p_email text)
returns text
language sql
immutable
set search_path to 'public'
as $function$
  select case
    when p_email is null then null
    when lower(split_part(p_email, '@', 2)) in ('gmail.com', 'googlemail.com') then
      split_part(replace(split_part(p_email, '@', 1), '.', ''), '+', 1) || '@gmail.com'
    else lower(p_email)
  end;
$function$;

create or replace function public.klaim_nama(p_member_id uuid)
returns member_logins
language plpgsql
security definer
set search_path to 'public'
as $function$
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
  if not exists (select 1 from public.profiles where id = p_member_id) then
    raise exception 'Anggota tidak ditemukan';
  end if;
  select email_google into v_allow
  from public.member_email_allowlist where member_id = p_member_id;
  if v_allow is not null and v_allow <> '' and
     public.normalisasi_email_gmail(v_allow) <> public.normalisasi_email_gmail(v_email) then
    raise exception 'EMAIL_TIDAK_TERDAFTAR';
  end if;
  insert into public.member_logins (member_id, user_id, email)
  values (p_member_id, auth.uid(), v_email)
  returning * into v_row;
  return v_row;
exception when unique_violation then
  raise exception 'Nama ini baru saja diambil, pilih nama lain';
end;
$function$;

revoke execute on function public.klaim_nama(uuid) from public;
grant execute on function public.klaim_nama(uuid) to authenticated;
grant execute on function public.klaim_nama(uuid) to service_role;

-- ============================================================
-- S14 LOW — update_profil_sendiri: batas panjang + validasi lagu.
-- foto_url maks. 512, spotify_track maks. 1024 (nilai terpanjang
-- yang ada sekarang: foto 119, lagu 628). Lagu iTunes wajib punya
-- trackName + artistName; field URL di dalam JSON lagu wajib https://.
-- Batas bio 140 / panggilan 24 sudah ada sejak migrasi 032.
-- ============================================================

create or replace function public.update_profil_sendiri(p_foto_url text, p_spotify_track text, p_bio text, p_nama_panggilan text)
returns profiles
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_member_id uuid;
  v_lagu jsonb;
  v_row public.profiles;
  v_foto_lama text;
  v_foto_ok boolean;
begin
  select member_id into v_member_id
  from public.member_logins
  where user_id = auth.uid();
  if v_member_id is null then
    raise exception 'Belum terikat ke anggota';
  end if;

  if p_bio is not null and char_length(p_bio) > 140 then
    raise exception 'Bio maksimal 140 karakter';
  end if;
  if p_nama_panggilan is not null and char_length(p_nama_panggilan) > 24 then
    raise exception 'Nama panggilan maksimal 24 karakter';
  end if;
  if p_foto_url is not null and char_length(p_foto_url) > 512 then
    raise exception 'URL foto terlalu panjang';
  end if;
  if p_spotify_track is not null and char_length(p_spotify_track) > 1024 then
    raise exception 'Data lagu terlalu panjang';
  end if;

  if p_foto_url is not null and p_foto_url <> '' then
    select foto_url into v_foto_lama from public.profiles where id = v_member_id;
    if p_foto_url <> coalesce(v_foto_lama, '') then
      v_foto_ok := false;
      if p_foto_url like 'https://skb25-new-project-ref.supabase.co/storage/v1/object/public/foto-anggota/' || v_member_id || '/%' then
        v_foto_ok := true;
      elsif exists (select 1 from public.galeri where url = p_foto_url) then
        v_foto_ok := true;
      end if;
      if not v_foto_ok then
        raise exception 'Foto tidak valid';
      end if;
    end if;
  end if;

  if p_spotify_track is not null and p_spotify_track <> '' then
    if p_spotify_track like '{%' then
      begin
        v_lagu := p_spotify_track::jsonb;
      exception when others then
        raise exception 'Lagu tidak valid';
      end;
      if not (v_lagu ? 'source' and (v_lagu ->> 'source') in ('itunes', 'custom')) then
        raise exception 'Lagu tidak valid';
      end if;
      if (v_lagu ->> 'source') = 'custom' and
        (v_lagu ->> 'trackName') is null then
        raise exception 'Lagu tidak valid';
      end if;
      if (v_lagu ->> 'source') = 'itunes' and
        ((v_lagu ->> 'trackName') is null or btrim(v_lagu ->> 'trackName') = ''
         or (v_lagu ->> 'artistName') is null or btrim(v_lagu ->> 'artistName') = '') then
        raise exception 'Lagu tidak valid';
      end if;
      if (v_lagu ->> 'previewUrl') is not null and (v_lagu ->> 'previewUrl') not like 'https://%' then
        raise exception 'Lagu tidak valid';
      end if;
      if (v_lagu ->> 'trackViewUrl') is not null and (v_lagu ->> 'trackViewUrl') not like 'https://%' then
        raise exception 'Lagu tidak valid';
      end if;
      if (v_lagu ->> 'artworkUrl100') is not null and (v_lagu ->> 'artworkUrl100') not like 'https://%' then
        raise exception 'Lagu tidak valid';
      end if;
    elsif p_spotify_track ~ '^https://open\.spotify\.com/(embed/)?track/[A-Za-z0-9]{22}' then
      -- URL track Spotify lama: diterima apa adanya.
      null;
    else
      raise exception 'Lagu tidak valid';
    end if;
  end if;

  update public.profiles
  set foto_url = nullif(p_foto_url, ''),
      spotify_track = nullif(p_spotify_track, ''),
      bio = nullif(p_bio, ''),
      nama_panggilan = nullif(p_nama_panggilan, '')
  where id = v_member_id
  returning * into v_row;
  if v_row is null then
    raise exception 'Anggota tidak ditemukan';
  end if;
  return v_row;
end;
$function$;
