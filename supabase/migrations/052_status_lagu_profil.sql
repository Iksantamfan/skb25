-- ============================================================
-- 052_status_lagu_profil.sql — v10.57: status profil + lagu
-- favorit lebih dari 1 (maks 4).
--
-- - profiles.status: teks bebas, maks 100 karakter, tanpa link.
--   Edit oleh pemilik sendiri (RPC update_profil_sendiri);
--   admin menghapus dari /dashboard/anggota (update langsung).
-- - profiles.spotify_tracks: array lagu (format sama dengan
--   spotify_track: JSON iTunes/custom atau URL Spotify lama).
--   spotify_track tetap jadi lagu pertama (kompatibel ke belakang).
-- - RPC statistik_anggota: agregat publik untuk halaman detail
--   anggota (tugas selesai/total + status kas bulan ini).
-- ============================================================

alter table public.profiles
  add column if not exists status text;

alter table public.profiles
  add column if not exists spotify_tracks text[] not null default '{}';

-- Batas panjang status (maks 100) + maks 4 lagu. RPC juga
-- menegakkannya (pesan error ramah); CHECK ini pengaman lapis kedua.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_status_max'
  ) then
    alter table public.profiles
      add constraint profiles_status_max
      check (status is null or char_length(status) <= 100);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_spotify_tracks_max'
  ) then
    alter table public.profiles
      add constraint profiles_spotify_tracks_max
      check (cardinality(spotify_tracks) <= 4);
  end if;
end $$;

-- Backfill: lagu lama (spotify_track) jadi satu-satunya isi array.
update public.profiles
set spotify_tracks = array[spotify_track]
where spotify_track is not null
  and spotify_track <> ''
  and spotify_tracks = '{}';

-- ============================================================
-- update_profil_sendiri: tambah p_status + p_spotify_tracks.
-- Tanda tangan lama (4 argumen) tetap jalan — dua parameter baru
-- punya nilai default. Fungsi lama di-drop dulu supaya tidak ada
-- dua overload yang membingungkan.
-- ============================================================

drop function if exists public.update_profil_sendiri(text, text, text, text);

create or replace function public.update_profil_sendiri(
  p_foto_url text,
  p_spotify_track text,
  p_bio text,
  p_nama_panggilan text,
  p_status text default null,
  p_spotify_tracks text[] default null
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
      status = case when p_status is null then status else v_status_baru end
  where id = v_member_id
  returning * into v_row;
  if v_row is null then
    raise exception 'Anggota tidak ditemukan';
  end if;
  return v_row;
end;
$function$;

-- ============================================================
-- statistik_anggota: agregat publik untuk halaman detail anggota.
-- Hanya angka + label status (data kas per siswa memang publik
-- menurut keputusan privasi N2 opsi C). Bisa dipanggil tamu.
-- ============================================================

create or replace function public.statistik_anggota(p_member_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_bulan text := to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM');
  v_nominal integer;
  v_total integer;
  v_tugas_total integer;
  v_tugas_selesai integer;
begin
  select count(*) into v_tugas_total
  from public.tugas
  where diarsipkan = false;

  select count(*) into v_tugas_selesai
  from public.tugas_selesai ts
  join public.tugas t on t.id = ts.tugas_id
  where ts.member_id = p_member_id
    and t.diarsipkan = false;

  select jumlah into v_nominal
  from public.kas_iuran
  where anggota_id = p_member_id and bulan = v_bulan
  limit 1;
  v_nominal := coalesce(v_nominal, 20000);

  select coalesce(sum(jumlah), 0) into v_total
  from public.kas_transaksi
  where jenis = 'masuk'
    and anggota_id = p_member_id
    and bulan = v_bulan;

  return jsonb_build_object(
    'tugas_selesai', v_tugas_selesai,
    'tugas_total', v_tugas_total,
    'kas_status', case
      when v_total <= 0 then 'belum'
      when v_total >= v_nominal then 'lunas'
      else 'cicil'
    end
  );
end;
$function$;

revoke execute on function public.statistik_anggota(uuid) from public;
grant execute on function public.statistik_anggota(uuid) to anon, authenticated;
