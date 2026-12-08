-- Migrasi 041 — Perbaiki langganan push yang gagal sejak v10.31 (v10.33).
--
-- ROOT CAUSE (terverifikasi live 2026-11-22): klien (src/lib/push.ts,
-- arrayBufferKeBase64) memakai window.btoa mentah sehingga kunci p256dh/
-- auth dikirim sebagai base64 STANDAR (bisa mengandung '+' dan '/').
-- Migrasi 037 (S4) memvalidasi kunci dengan regex base64url
-- '^[A-Za-z0-9_-]+={0,2}$' yang MENOLAK '+' dan '/' — akibatnya SEMUA
-- langganan push baru sejak v10.31 gagal di RPC ('kunci tidak valid')
-- dan klien menampilkan "Gagal menyimpan langganan notifikasi. Coba lagi."
-- Bukti live: push_subscriptions tetap 6 (terbaru 2026-11-21),
-- push_subscription_log KOSONG, dan ke-6 baris tersimpan SEMUANYA
-- mengandung '+' atau '/' di p256dh/auth.
--
-- PERBAIKAN DUA SISI (pasangannya di src/lib/push.ts v10.33):
--   (1) Klien sekarang mengirim base64url yang benar (+ -> -, / -> _,
--       tanpa padding '=').
--   (2) Migrasi ini MELONGGARKAN regex kunci di upsert_push_subscription
--       agar menerima BAIK base64url MAUPUN base64 standar
--       ('^[A-Za-z0-9+/_-]+={0,2}$'), supaya klien lama yang masih
--       ter-cache di HP dan 6 baris lama tetap berfungsi.
-- TIDAK ada yang lain yang diubah: batas panjang (<=256), allowlist host
-- endpoint (FCM/Mozilla/Apple), rate limit 5/jam per endpoint, dan cap
-- 100 langganan TETAP seperti migrasi 037. 6 baris lama TIDAK dihapus
-- dan TIDAK diubah — pengiriman push ke mereka sudah terbukti jalan.
-- ============================================================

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
  -- v10.33: kunci diterima dalam base64url MAUPUN base64 standar
  -- ('+' dan '/' dari klien lama yang masih ter-cache tetap sah).
  -- Karakter lain (mis. '!', spasi) tetap ditolak.
  if p_p256dh is null or btrim(p_p256dh) = '' or char_length(p_p256dh) > 256
     or p_p256dh !~ '^[A-Za-z0-9+/_-]+={0,2}$' then
    raise exception 'kunci tidak valid';
  end if;
  if p_auth is null or btrim(p_auth) = '' or char_length(p_auth) > 256
     or p_auth !~ '^[A-Za-z0-9+/_-]+={0,2}$' then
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
