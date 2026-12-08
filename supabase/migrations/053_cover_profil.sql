-- ============================================================
-- 053_cover_profil.sql — v10.58: cover profil ("thumbnail")
-- + pratinjau posisi.
--
-- - profiles.cover_path: URL cover di bucket foto-anggota
--   (folder anggota sendiri, {member_id}/cover-<uuid>.jpg).
-- - profiles.cover_pos_x / cover_pos_y: posisi tampil cover
--   (object-position, 0-100, default 50). Disimpan, BUKAN crop
--   permanen — gambar asli tetap utuh (aturan anti-crop).
-- - profiles.cover_updated_at / cover_updated_by: jejak perubahan
--   (dipakai kalau admin menghapus cover anggota).
-- - RPC update_profil_sendiri: tambah p_cover_path +
--   p_cover_pos_x + p_cover_pos_y (semua default null = tidak
--   diubah; '' untuk path = hapus cover). Tanda tangan lama
--   (6 argumen) tetap jalan — tiga parameter baru punya default.
-- - Edit cover oleh pemilik sendiri (RPC); admin menghapus dari
--   /dashboard/anggota (update langsung + hapus file Storage).
-- ============================================================

alter table public.profiles
  add column if not exists cover_path text;

alter table public.profiles
  add column if not exists cover_pos_x smallint not null default 50;

alter table public.profiles
  add column if not exists cover_pos_y smallint not null default 50;

alter table public.profiles
  add column if not exists cover_updated_at timestamptz;

alter table public.profiles
  add column if not exists cover_updated_by uuid;

-- Posisi cover harus 0-100 (pengaman lapis kedua; RPC juga
-- menegakkannya dengan pesan error ramah).
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_cover_pos_x_range'
  ) then
    alter table public.profiles
      add constraint profiles_cover_pos_x_range
      check (cover_pos_x between 0 and 100);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_cover_pos_y_range'
  ) then
    alter table public.profiles
      add constraint profiles_cover_pos_y_range
      check (cover_pos_y between 0 and 100);
  end if;
end $$;

-- ============================================================
-- update_profil_sendiri: tambah p_cover_path + p_cover_pos_x +
-- p_cover_pos_y. Fungsi lama (6 argumen) di-drop dulu supaya
-- tidak ada dua overload yang membingungkan.
-- ============================================================

drop function if exists public.update_profil_sendiri(text, text, text, text, text, text[]);

create or replace function public.update_profil_sendiri(
  p_foto_url text,
  p_spotify_track text,
  p_bio text,
  p_nama_panggilan text,
  p_status text default null,
  p_spotify_tracks text[] default null,
  p_cover_path text default null,
  p_cover_pos_x smallint default null,
  p_cover_pos_y smallint default null
)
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
  v_tracks text[];
  v_satu text;
  v_status_baru text;
  v_cover_ok boolean;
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

  -- v10.57: status maks 100 karakter, tanpa link.
  if p_status is not null then
    v_status_baru := nullif(btrim(p_status), '');
    if v_status_baru is not null and char_length(v_status_baru) > 100 then
      raise exception 'Status maksimal 100 karakter';
    end if;
    if v_status_baru is not null and
      (v_status_baru ilike '%http://%' or v_status_baru ilike '%https://%') then
      raise exception 'Status tidak boleh berisi link';
    end if;
  end if;

  -- v10.58: cover profil — path harus URL foto-anggota milik
  -- sendiri (aturan yang sama dengan foto_url), posisi 0-100.
  -- null = tidak diubah, '' = hapus cover.
  if p_cover_path is not null and char_length(p_cover_path) > 512 then
    raise exception 'URL cover terlalu panjang';
  end if;
  if p_cover_pos_x is not null and (p_cover_pos_x < 0 or p_cover_pos_x > 100) then
    raise exception 'Posisi cover tidak valid';
  end if;
  if p_cover_pos_y is not null and (p_cover_pos_y < 0 or p_cover_pos_y > 100) then
    raise exception 'Posisi cover tidak valid';
  end if;
  if p_cover_path is not null and p_cover_path <> '' then
    v_cover_ok := false;
    if p_cover_path like 'https://skb25-new-project-ref.supabase.co/storage/v1/object/public/foto-anggota/' || v_member_id || '/%' then
      v_cover_ok := true;
    end if;
    if not v_cover_ok then
      raise exception 'Cover tidak valid';
    end if;
  end if;

  -- v10.57: daftar lagu = array yang dikirim; kalau null, turunkan
  -- dari p_spotify_track (pemanggil lama / pemakaian satu lagu).
  if p_spotify_tracks is null then
    if p_spotify_track is not null and p_spotify_track <> '' then
      v_tracks := array[p_spotify_track];
    else
      v_tracks := '{}'::text[];
    end if;
  else
    v_tracks := p_spotify_tracks;
  end if;
  if cardinality(v_tracks) > 4 then
    raise exception 'Maksimal 4 lagu favorit';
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

  -- Validasi tiap lagu di daftar (aturan sama dengan lagu tunggal
  -- sejak migrasi 032/035): JSON itunes/custom atau URL Spotify.
  foreach v_satu in array v_tracks loop
    if v_satu is not null and v_satu <> '' then
      if char_length(v_satu) > 1024 then
        raise exception 'Data lagu terlalu panjang';
      end if;
      if v_satu like '{%' then
        begin
          v_lagu := v_satu::jsonb;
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
      elsif v_satu ~ '^https://open\.spotify\.com/(embed/)?track/[A-Za-z0-9]{22}' then
        -- URL track Spotify lama: diterima apa adanya.
        null;
      else
        raise exception 'Lagu tidak valid';
      end if;
    end if;
  end loop;

  update public.profiles
  set foto_url = nullif(p_foto_url, ''),
      spotify_track = nullif(coalesce(v_tracks[1], p_spotify_track), ''),
      spotify_tracks = v_tracks,
      bio = nullif(p_bio, ''),
      nama_panggilan = nullif(p_nama_panggilan, ''),
      status = case when p_status is null then status else v_status_baru end,
      cover_path = case
        when p_cover_path is null then cover_path
        when p_cover_path = '' then null
        else p_cover_path
      end,
      cover_pos_x = case
        when p_cover_path = '' then 50
        when p_cover_pos_x is null then cover_pos_x
        else p_cover_pos_x
      end,
      cover_pos_y = case
        when p_cover_path = '' then 50
        when p_cover_pos_y is null then cover_pos_y
        else p_cover_pos_y
      end,
      cover_updated_at = case
        when p_cover_path is not null
          or p_cover_pos_x is not null
          or p_cover_pos_y is not null
        then now()
        else cover_updated_at
      end,
      cover_updated_by = case
        when p_cover_path is not null
          or p_cover_pos_x is not null
          or p_cover_pos_y is not null
        then auth.uid()
        else cover_updated_by
      end
  where id = v_member_id
  returning * into v_row;
  if v_row is null then
    raise exception 'Anggota tidak ditemukan';
  end if;
  return v_row;
end;
$function$;
