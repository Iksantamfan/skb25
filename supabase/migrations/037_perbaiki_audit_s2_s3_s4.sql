-- 037_perbaiki_audit_s2_s3_s4.sql
-- v10.31 — Tahap 2: S2 (Storage foto-anggota), S3 (send-push: tabel
-- rate-limit; allowlist URL + batas laju ada di kode fungsi),
-- S4 (upsert_push_subscription: validasi endpoint + rate-limit).
-- Audit keamanan Supabase 2026-11-21.

-- ============================================================
-- S2 MEDIUM — Bucket foto-anggota: upload hanya ke folder sendiri.
-- Folder = member_id yang terikat ke auth.uid() lewat member_logins.
-- Admin boleh ke folder mana pun (mis. upload foto anggota baru yang
-- belum punya id). Upload ke folder orang lain ditolak 403.
-- TIDAK ada policy UPDATE pada bucket ini (dan tidak ditambahkan):
-- upsert=true pada file yang sudah ada ditolak — klien selalu
-- mengunggah dengan upsert:false ke path baru (uuid), jadi alur sah
-- tidak berubah. Foto Iksan saat ini (URL GitHub Pages) tidak
-- tersentuh: ini hanya policy Storage, bukan data.
-- ============================================================

create or replace function public.member_id_saya()
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $function$
  select member_id from public.member_logins where user_id = auth.uid();
$function$;

drop policy if exists "foto-anggota upload autentikasi" on storage.objects;
create policy "foto-anggota upload folder sendiri"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'foto-anggota'
  and (
    public.is_admin()
    -- storage.foldername() mengembalikan text[] (segmen folder);
    -- segmen pertama adalah folder anggota (member_id).
    or (storage.foldername(name))[1] = public.member_id_saya()::text
  )
);

-- ============================================================
-- S3 MEDIUM — Tabel catatan broadcast untuk rate-limit send-push.
-- Fungsi send-push (diedit + redeploy terpisah) mencatat setiap
-- broadcast di sini dan menolak bila pemanggil sudah mengirim >= 60
-- push dalam 1 jam. 60/jam cukup untuk notifikasi paksa yang sah
-- dari alur simpan admin (satu simpan = satu push), tapi menghentikan
-- banjir dari akun pengelola yang disalahgunakan.
-- RLS aktif otomatis (trigger rls_auto_enable); tanpa policy =
-- deny-all untuk anon/authenticated. Hanya service_role (fungsi)
-- yang menulis/membaca.
-- ============================================================

create table if not exists public.push_broadcast_log (
  id uuid primary key default gen_random_uuid(),
  pemanggil text not null,
  dibuat_at timestamptz not null default now()
);
create index if not exists push_broadcast_log_pemanggil_waktu_idx
  on public.push_broadcast_log (pemanggil, dibuat_at);

-- ============================================================
-- S4 MEDIUM — upsert_push_subscription: validasi endpoint + batas.
-- (a) Endpoint harus URL push yang sah: host FCM (Android/Chrome),
--     Mozilla autopush (Firefox), atau Apple Push (Safari/iOS).
--     p256dh/auth harus base64url (charset + panjang sudah ada).
-- (b) Batas laju: maks. 5 pendaftaran per endpoint per jam.
-- (c) Batas total: 100 langganan (saat ini 6 perangkat) — mencegah
--     banjir baris dari banyak endpoint berbeda.
-- 6 langganan lama TIDAK dihapus dan TIDAK divalidasi ulang (mereka
-- tetap bisa menerima broadcast); batas berlaku untuk pendaftaran
-- baru/ubah.
-- ============================================================

create table if not exists public.push_subscription_log (
  endpoint text not null,
  dibuat_at timestamptz not null default now()
);
create index if not exists push_subscription_log_endpoint_waktu_idx
  on public.push_subscription_log (endpoint, dibuat_at);

create or replace function public.upsert_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_host text;
  v_host_ok boolean;
  v_jumlah_jam integer;
  v_total integer;
begin
  if p_endpoint is null or btrim(p_endpoint) = '' or char_length(p_endpoint) > 512 then
    raise exception 'endpoint tidak valid';
  end if;
  -- Host push yang sah: FCM, Mozilla autopush, Apple Push.
  v_host := split_part(split_part(p_endpoint, '://', 2), '/', 1);
  v_host_ok :=
    v_host = 'fcm.googleapis.com'
    or v_host = 'updates.push.services.mozilla.com'
    or v_host like '%.push.services.mozilla.com'
    or v_host = 'web.push.apple.com'
    or v_host like '%.push.apple.com';
  if p_endpoint not like 'https://%' or not v_host_ok then
    raise exception 'endpoint tidak valid';
  end if;
  if p_p256dh is null or btrim(p_p256dh) = '' or char_length(p_p256dh) > 256
     or p_p256dh !~ '^[A-Za-z0-9_-]+={0,2}$' then
    raise exception 'kunci tidak valid';
  end if;
  if p_auth is null or btrim(p_auth) = '' or char_length(p_auth) > 256
     or p_auth !~ '^[A-Za-z0-9_-]+={0,2}$' then
    raise exception 'kunci tidak valid';
  end if;

  -- Batas laju: maks. 5 pendaftaran per endpoint per jam.
  delete from public.push_subscription_log where dibuat_at < now() - interval '1 hour';
  select count(*) into v_jumlah_jam
  from public.push_subscription_log where endpoint = p_endpoint;
  if v_jumlah_jam >= 5 then
    raise exception 'terlalu sering, coba lagi nanti';
  end if;
  insert into public.push_subscription_log (endpoint) values (p_endpoint);

  -- Batas total langganan (saat ini 6 perangkat; batas 100).
  select count(*) into v_total from public.push_subscriptions;
  if v_total >= 100 and not exists (
    select 1 from public.push_subscriptions where endpoint = p_endpoint
  ) then
    raise exception 'langganan penuh';
  end if;

  insert into public.push_subscriptions (endpoint, p256dh, auth)
  values (p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
  set p256dh = excluded.p256dh, auth = excluded.auth;
end;
$function$;
