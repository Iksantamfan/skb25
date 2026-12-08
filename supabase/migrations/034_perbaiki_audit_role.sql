-- 034_perbaiki_audit_role.sql
-- v10.29: perbaikan SEMUA temuan audit role & permission (T1–T12),
-- laporan: audit-role-permission-2026-11-21.md.
--
-- T1 KRITIS: eskalasi peran via member_logins (PATCH/INSERT langsung).
-- T2 TINGGI: send-push tanpa cek peran (cek peran pindah ke RPC
--   boleh_kirim_push; fungsi Edge-nya diubah terpisah + redeploy).
-- T3 TINGGI: email_google bisa dibaca anon (REVOKE kolom tidak berlaku
--   karena GRANT SELECT tingkat tabel tetap membukanya — karena itu
--   kolomnya DIPINDAH ke tabel khusus admin, bukan di-revoke lagi).
-- T4 TINGGI: suara polling tanpa ikatan akun.
-- T5 TINGGI: push_subscriptions bisa di-UPDATE anon (tulis pindah ke RPC).
-- T6 SEDANG: bucket galeri bisa ditulis siapa pun yang login.
-- T8 RENDAH: bucket lampiran bisa di-upload siapa pun yang login.
-- T11 RENDAH: foto profil bisa dipasang dari URL anggota lain.
-- T7 SEDANG (klien), T9/T10 RENDAH (UI): diperbaiki di kode, bukan di sini.
-- T12 RENDAH: sudah terpenuhi — tugas_selesai_perangkat dan
--   pengumuman_baca sudah punya PRIMARY KEY (tugas/pengumuman_id,
--   device_id) sejak migrasi 012/013 (terverifikasi live); tidak ada
--   perubahan skema di sini.
--
-- Idempotent: DROP ... IF EXISTS / CREATE OR REPLACE di semua tempat.
-- Rollback per bagian ada di komentar masing-masing.

-- ============================================================================
-- T1 — Kunci member_logins: klaim hanya lewat RPC klaim_nama
-- ============================================================================
-- Cabut INSERT langsung: user belum terikat tidak bisa lagi mengklaim
-- anggota mana pun lewat REST (melewati allowlist email). klaim_nama
-- adalah SECURITY DEFINER sehingga tidak terpengaruh policy ini.
drop policy if exists "member_logins insert sendiri" on public.member_logins;

-- Trigger: user biasa hanya boleh mengubah terakhir_aktif (heartbeat
-- "Sedang login" dari AuthContext). member_id / user_id / email yang
-- berubah ditolak — menutup jalan eskalasi peran lewat PATCH baris
-- sendiri ke anggota lain. Admin dikecualikan (perbaikan manual lewat
-- policy "member_logins semua admin" tetap bisa).
create or replace function public.member_logins_kunci_identitas()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_admin() then
    return NEW;
  end if;
  if OLD.member_id is distinct from NEW.member_id
    or OLD.user_id is distinct from NEW.user_id
    or OLD.email is distinct from NEW.email then
    raise exception 'Ikatan anggota tidak boleh diubah';
  end if;
  return NEW;
end;
$$;

drop trigger if exists member_logins_kunci_identitas on public.member_logins;
create trigger member_logins_kunci_identitas
  before update on public.member_logins
  for each row execute function public.member_logins_kunci_identitas();

-- ============================================================================
-- T3 — email_google pindah ke tabel khusus admin
-- ============================================================================
-- KENAPA PINDAH, BUKAN REVOKE ULANG: di Postgres, REVOKE SELECT (kolom)
-- tidak berlaku selama ada GRANT SELECT tingkat tabel — itulah sebabnya
-- revoke di migrasi 029 tidak menutup kolom ini di live (terverifikasi:
-- anon masih punya SELECT pada profiles.email_google). Memindahkan kolom
-- ke tabel yang RLS-nya hanya admin adalah perbaikan struktural.
create table if not exists public.member_email_allowlist (
  member_id uuid primary key references public.profiles(id) on delete cascade,
  email_google text,
  updated_at timestamptz not null default now()
);
alter table public.member_email_allowlist enable row level security;
drop policy if exists "allowlist semua admin" on public.member_email_allowlist;
create policy "allowlist semua admin" on public.member_email_allowlist
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Pindahkan nilai yang sudah ada (saat ini 2 baris terisi).
insert into public.member_email_allowlist (member_id, email_google)
select id, email_google from public.profiles where email_google is not null
on conflict (member_id) do update set email_google = excluded.email_google;

-- klaim_nama: baca allowlist dari tabel baru. Pengecekan "anggota tidak
-- ditemukan" kini terpisah dari allowlist (dulu keduanya memakai NULL
-- yang sama — sumber bug migrasi 031).
create or replace function public.klaim_nama(p_member_id uuid)
returns public.member_logins
language plpgsql
security definer
set search_path = public
as $$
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
  if v_allow is not null and v_allow <> '' and lower(v_allow) <> lower(v_email) then
    raise exception 'EMAIL_TIDAK_TERDAFTAR';
  end if;
  insert into public.member_logins (member_id, user_id, email)
  values (p_member_id, auth.uid(), v_email)
  returning * into v_row;
  return v_row;
exception when unique_violation then
  raise exception 'Nama ini baru saja diambil, pilih nama lain';
end;
$$;

-- View admin: satu baris per anggota (LEFT JOIN supaya anggota tanpa
-- allowlist tetap muncul dengan email NULL, seperti sebelumnya).
create or replace view public.admin_email_google as
select p.id as member_id, a.email_google
from public.profiles p
left join public.member_email_allowlist a on a.member_id = p.id
where public.is_admin();

-- Kolom lama dihapus — sejak ini tidak ada lagi email di tabel profiles.
alter table public.profiles drop column if exists email_google;

-- ============================================================================
-- T2 — RPC cek peran untuk send-push (dipanggil dari Edge Function)
-- ============================================================================
-- Yang boleh broadcast push: admin, atau pemegang aksi 'pengumuman'
-- (ketua/sekretaris) — sama dengan yang boleh memicu kirimNotifPaksa
-- dari halaman kelola. Bendahara dan siswa biasa ditolak (403 di fungsi).
create or replace function public.boleh_kirim_push()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin()
    or public.has_role('ketua')
    or public.has_role('sekretaris');
$$;
grant execute on function public.boleh_kirim_push() to authenticated;

-- ============================================================================
-- T4 — Suara polling terikat akun
-- ============================================================================
-- Kolom user_id (nullable: suara lama tetap ada, tanpa pemilik akun).
alter table public.polling_suara
  add column if not exists user_id uuid references auth.users(id) on delete cascade;

-- Satu suara per akun per opsi. Untuk jenis ganda, satu akun boleh
-- memilih beberapa opsi (masing-masing sekali) — karena itu constraint
-- di sini (polling_id, user_id, opsi_id), cermin PK perangkat
-- (polling_id, device_id, opsi_id), BUKAN (polling_id, user_id) saja
-- yang akan mematahkan polling ganda.
create unique index if not exists polling_suara_satu_akun
  on public.polling_suara (polling_id, user_id, opsi_id)
  where user_id is not null;

-- Trigger tunggal: cegah suara kedua dari AKUN yang sama (dan tetap dari
-- perangkat yang sama untuk suara anon).
create or replace function public.cek_suara_tunggal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_jenis text;
  v_ada integer;
begin
  select jenis into v_jenis from public.polling where id = NEW.polling_id;
  if v_jenis = 'tunggal' then
    if NEW.user_id is not null then
      select count(*) into v_ada
      from public.polling_suara
      where polling_id = NEW.polling_id and user_id = NEW.user_id;
    else
      select count(*) into v_ada
      from public.polling_suara
      where polling_id = NEW.polling_id and device_id = NEW.device_id and user_id is null;
    end if;
    if v_ada > 0 then
      raise exception 'satu akun hanya boleh satu suara di polling tunggal';
    end if;
  end if;
  return NEW;
end;
$$;

-- ubah_suara_polling: pengguna login dicocokkan lewat user_id, pengunjung
-- anon lewat device_id. Tanda tangan fungsi tidak berubah (klien tetap
-- mengirim p_device_id; user_id diambil dari auth.uid() di server).
create or replace function public.ubah_suara_polling(
  p_polling_id uuid,
  p_device_id text,
  p_opsi_baru uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_jenis text;
  v_ditutup boolean;
  v_tenggat timestamptz;
  v_jumlah_lama integer;
  v_opsi uuid;
  v_user_id uuid := auth.uid();
begin
  if p_device_id is null or btrim(p_device_id) = '' then
    raise exception 'device tidak valid';
  end if;
  if p_opsi_baru is null or array_length(p_opsi_baru, 1) is null then
    raise exception 'pilih minimal satu jawaban';
  end if;

  select jenis, ditutup, tenggat into v_jenis, v_ditutup, v_tenggat
  from public.polling where id = p_polling_id;
  if not found then
    raise exception 'polling tidak ditemukan';
  end if;
  if v_ditutup or (v_tenggat is not null and v_tenggat < now()) then
    raise exception 'polling sudah ditutup';
  end if;

  -- Hanya yang sudah punya suara yang boleh mengubah.
  if v_user_id is not null then
    select count(*) into v_jumlah_lama
    from public.polling_suara
    where polling_id = p_polling_id and user_id = v_user_id;
  else
    select count(*) into v_jumlah_lama
    from public.polling_suara
    where polling_id = p_polling_id and device_id = p_device_id and user_id is null;
  end if;
  if v_jumlah_lama = 0 then
    raise exception 'belum ada suara untuk diubah';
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

  if v_user_id is not null then
    delete from public.polling_suara
    where polling_id = p_polling_id and user_id = v_user_id;
  else
    delete from public.polling_suara
    where polling_id = p_polling_id and device_id = p_device_id and user_id is null;
  end if;

  foreach v_opsi in array p_opsi_baru loop
    insert into public.polling_suara (polling_id, device_id, opsi_id, user_id)
    values (p_polling_id, p_device_id, v_opsi, v_user_id);
  end loop;
end;
$$;
grant execute on function public.ubah_suara_polling(uuid, text, uuid[]) to anon, authenticated;

-- Suara milik pemanggil saja (dipakai klien untuk status "sudah memilih"
-- tanpa menerima device_id orang lain). Login: cocok user_id; anon:
-- cocok device_id yang dikirim.
create or replace function public.suara_saya_polling(p_device_id text)
returns table (polling_id uuid, opsi_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select polling_id, opsi_id from (
    select s.polling_id as polling_id, s.opsi_id as opsi_id
    from public.polling_suara s
    where case
      when auth.uid() is not null then s.user_id = auth.uid()
      else s.user_id is null and s.device_id = p_device_id
    end
  ) t;
$$;
grant execute on function public.suara_saya_polling(text) to anon, authenticated;

-- Agregat publik (tanpa device_id): jumlah suara per opsi + jumlah
-- pemilih per polling. View berjalan sebagai pemilik (security_invoker
-- false) sehingga tidak bocor lewat RLS tabel aslinya.
create or replace view public.polling_hasil as
select polling_id, opsi_id, count(*) as jumlah
from public.polling_suara
group by polling_id, opsi_id;
grant select on public.polling_hasil to anon, authenticated;

create or replace view public.polling_pemilih as
select polling_id,
  count(distinct coalesce(user_id::text, 'd:' || device_id)) as jumlah
from public.polling_suara
group by polling_id;
grant select on public.polling_pemilih to anon, authenticated;

-- Policy polling_suara yang baru: SELECT mentah hanya admin; INSERT
-- terikat identitas (login WAJIB user_id = auth.uid(), anon WAJIB
-- user_id NULL); DELETE langsung dicabut untuk semua non-admin
-- (pengubahan suara hanya lewat ubah_suara_polling). Catatan: policy
-- DELETE ini sudah dicabut di migrasi 017, tetapi masih ada di live —
-- dicabut ulang di sini.
drop policy if exists "polling_suara delete anon" on public.polling_suara;
drop policy if exists "polling_suara delete login" on public.polling_suara;
drop policy if exists "polling_suara select anon" on public.polling_suara;
drop policy if exists "polling_suara select login" on public.polling_suara;
drop policy if exists "polling_suara insert anon" on public.polling_suara;
drop policy if exists "polling_suara insert login" on public.polling_suara;
create policy "polling_suara select admin" on public.polling_suara
  for select to authenticated using (public.is_admin());
create policy "polling_suara insert anon" on public.polling_suara
  for insert to anon
  with check (user_id is null and device_id is not null and device_id <> '');
create policy "polling_suara insert login" on public.polling_suara
  for insert to authenticated
  with check (user_id = auth.uid() and device_id is not null and device_id <> '');

-- ============================================================================
-- T5 — Langganan push hanya lewat RPC (endpoint tidak bisa dienumerasi)
-- ============================================================================
-- Upsert berdasarkan endpoint (unik). Siapa pun boleh memanggil RPC ini,
-- tetapi ia hanya bisa menyentuh endpoint yang sudah ia ketahui (miliknya
-- sendiri) — SELECT tabel tetap tertutup untuk non-admin, jadi endpoint
-- orang lain tidak bisa ditemukan lewat API.
create or replace function public.upsert_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_endpoint is null or btrim(p_endpoint) = '' or char_length(p_endpoint) > 512 then
    raise exception 'endpoint tidak valid';
  end if;
  if p_p256dh is null or btrim(p_p256dh) = '' or char_length(p_p256dh) > 256 then
    raise exception 'kunci tidak valid';
  end if;
  if p_auth is null or btrim(p_auth) = '' or char_length(p_auth) > 256 then
    raise exception 'kunci tidak valid';
  end if;
  insert into public.push_subscriptions (endpoint, p256dh, auth)
  values (p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
  set p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;
grant execute on function public.upsert_push_subscription(text, text, text) to anon, authenticated;

create or replace function public.hapus_push_subscription(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_endpoint is null or btrim(p_endpoint) = '' then
    raise exception 'endpoint tidak valid';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
end;
$$;
grant execute on function public.hapus_push_subscription(text) to anon, authenticated;

-- Cabut tulis langsung (INSERT/UPDATE terbuka). Policy "push semua admin"
-- tetap ada; send-push memakai service_role sehingga tidak terpengaruh.
drop policy if exists "push insert siapa saja" on public.push_subscriptions;
drop policy if exists "push update siapa saja" on public.push_subscriptions;

-- ============================================================================
-- T6 — Bucket galeri: tulis hanya admin/sekretaris (cermin bucket foto)
-- ============================================================================
drop policy if exists "galeri upload autentikasi" on storage.objects;
create policy "galeri upload admin sekretaris" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'galeri'
    and (public.is_admin() or public.has_role('sekretaris')));
drop policy if exists "galeri hapus autentikasi" on storage.objects;
create policy "galeri hapus admin sekretaris" on storage.objects
  for delete to authenticated
  using (bucket_id = 'galeri'
    and (public.is_admin() or public.has_role('sekretaris')));
drop policy if exists "galeri ubah admin sekretaris" on storage.objects;
create policy "galeri ubah admin sekretaris" on storage.objects
  for update to authenticated
  using (bucket_id = 'galeri'
    and (public.is_admin() or public.has_role('sekretaris')))
  with check (bucket_id = 'galeri'
    and (public.is_admin() or public.has_role('sekretaris')));

-- ============================================================================
-- T8 — Bucket lampiran: upload hanya pengurus pengelola lampiran
-- (cermin tabel attachments: admin/sekretaris/ketua)
-- ============================================================================
drop policy if exists "lampiran upload autentikasi" on storage.objects;
create policy "lampiran upload pengurus" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'lampiran'
    and (public.is_admin() or public.has_role('sekretaris') or public.has_role('ketua')));

-- ============================================================================
-- T11 — Foto profil: hanya upload sendiri / foto galeri yang sah
-- ============================================================================
-- Aturan foto_url di update_profil_sendiri:
--   '' (hapus) / sama dengan foto saat ini (tidak berubah) -> boleh;
--   URL foto-anggota di folder anggota itu sendiri -> boleh;
--   URL yang terdaftar di tabel galeri -> boleh;
--   sisanya (termasuk URL foto-anggota anggota lain) -> ditolak.
-- Catatan: 5 foto anggota yang sudah ada tersimpan di root bucket
-- (tanpa folder) tetap bisa dipertahankan lewat aturan "tidak berubah";
-- upload baru wajib masuk folder anggota (diubah di klien).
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
