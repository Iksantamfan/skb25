-- 032_profil_sendiri.sql
-- Halaman profil sendiri v10.26 (masukan Pak Fariz #3): tiap anak yang
-- login bisa mengatur profilnya sendiri — foto, nama panggilan, bio,
-- lagu favorit. Admin tetap mengatur semua lewat /dashboard/anggota.
--
-- KENAPA RPC, BUKAN POLICY UPDATE: policy RLS tidak bisa membatasi
-- kolom. Kalau siswa boleh UPDATE baris profiles-nya sendiri lewat REST,
-- dia bisa mengubah kolom apa pun — termasuk role (naik jadi bendahara /
-- ketua sendiri) dan email_google (membuka allowlist namanya untuk
-- sembarang email). Karena itu tulis profil sendiri HANYA lewat RPC
-- SECURITY DEFINER ini, yang hanya menyentuh 4 kolom: foto_url,
-- spotify_track, bio, nama_panggilan. REST PATCH profiles tetap
-- admin-only ("profiles semua admin", migrasi 001) — siswa yang mencoba
-- PATCH langsung tetap ditolak 403.
alter table public.profiles
  add column if not exists nama_panggilan text;

-- Batas panjang dipertahankan di dua lapis: CHECK di kolom + validasi
-- di RPC (pesan error yang ramah di HP). Bio 140, panggilan 24.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_nama_panggilan_panjang'
  ) then
    alter table public.profiles
      add constraint profiles_nama_panggilan_panjang
      check (nama_panggilan is null or char_length(nama_panggilan) <= 24);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_bio_panjang'
  ) then
    alter table public.profiles
      add constraint profiles_bio_panjang
      check (bio is null or char_length(bio) <= 140);
  end if;
end $$;

-- Edit profil sendiri (dipanggil dari /profil). SECURITY DEFINER supaya
-- bisa menulis profiles atas nama pemanggil yang terikat.
-- Aturan nilai:
--   foto_url: kosong (hapus foto) atau URL publik bucket foto-anggota.
--   spotify_track: kosong (hapus lagu), JSON iTunes {source:"itunes",...},
--     atau URL track Spotify (format lama). Link YouTube / teks bebas
--     TIDAK diterima di sini — lagu tulis-sendiri disimpan sebagai
--     JSON {source:"custom", trackName, artistName} oleh aplikasi.
--   bio: kosong atau maks 140 karakter.
--   nama_panggilan: kosong atau maks 24 karakter.
create or replace function public.update_profil_sendiri(
  p_foto_url text,
  p_spotify_track text,
  p_bio text,
  p_nama_panggilan text
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member_id uuid;
  v_lagu jsonb;
  v_row public.profiles;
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

  if p_foto_url is not null and p_foto_url <> '' and
    p_foto_url not like 'https://skb25-new-project-ref.supabase.co/storage/v1/object/public/foto-anggota/%' then
    raise exception 'Foto tidak valid';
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
$$;
