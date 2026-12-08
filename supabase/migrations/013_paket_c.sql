-- Migrasi 013 (Paket C): pengumuman_baca, polling, polling_opsi,
-- polling_suara + teks site_settings.
--
-- pengumuman_baca: siapa (perangkat) sudah membaca pengumuman. Admin/
-- sekretaris hanya melihat JUMLAH HP yang membaca, bukan nama.
-- polling/polling_opsi/polling_suara: jajak pendapat per perangkat
-- (tanpa akun). Satu suara per perangkat per polling untuk jenis tunggal
-- ditegakkan di aplikasi (hapus suara lama lalu simpan yang baru) dan
-- constraint unik (polling_id, device_id, opsi_id) mencegah suara ganda
-- ke opsi yang sama. Untuk jenis ganda, satu perangkat boleh memilih
-- beberapa opsi (masing-masing sekali).
--
-- Idempotent: CREATE TABLE IF NOT EXISTS, DROP POLICY IF EXISTS sebelum
-- CREATE POLICY, INSERT seed ON CONFLICT DO NOTHING.
-- Rollback: DROP TABLE IF EXISTS pengumuman_baca, polling_suara,
--   polling_opsi, polling CASCADE;
--   DELETE FROM site_settings WHERE key IN ('polling_eyebrow',
--   'polling_title', 'polling_desc', 'pintasan_polling_desc');

-- ============================================================================
-- Tabel pengumuman_baca
-- ============================================================================
create table if not exists public.pengumuman_baca (
  pengumuman_id uuid not null references public.pengumuman (id) on delete cascade,
  device_id text not null,
  dibaca_at timestamptz not null default now(),
  primary key (pengumuman_id, device_id)
);
alter table public.pengumuman_baca enable row level security;

drop policy if exists "pengumuman_baca select anon" on public.pengumuman_baca;
create policy "pengumuman_baca select anon" on public.pengumuman_baca
  for select to anon using (true);
drop policy if exists "pengumuman_baca select login" on public.pengumuman_baca;
create policy "pengumuman_baca select login" on public.pengumuman_baca
  for select to authenticated using (true);
drop policy if exists "pengumuman_baca insert anon" on public.pengumuman_baca;
create policy "pengumuman_baca insert anon" on public.pengumuman_baca
  for insert to anon with check (true);
drop policy if exists "pengumuman_baca insert login" on public.pengumuman_baca;
create policy "pengumuman_baca insert login" on public.pengumuman_baca
  for insert to authenticated with check (true);

-- ============================================================================
-- Tabel polling
-- ============================================================================
create table if not exists public.polling (
  id uuid primary key default gen_random_uuid(),
  judul text not null,
  deskripsi text,
  jenis text not null default 'tunggal' check (jenis in ('tunggal', 'ganda')),
  tenggat timestamptz,
  ditutup boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);
alter table public.polling enable row level security;

drop policy if exists "polling select anon" on public.polling;
create policy "polling select anon" on public.polling
  for select to anon using (true);
drop policy if exists "polling select login" on public.polling;
create policy "polling select login" on public.polling
  for select to authenticated using (true);
drop policy if exists "polling semua admin" on public.polling;
create policy "polling semua admin" on public.polling
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "polling insert sekretaris" on public.polling;
create policy "polling insert sekretaris" on public.polling
  for insert to authenticated
  with check (public.has_role('sekretaris'));
drop policy if exists "polling update sekretaris" on public.polling;
create policy "polling update sekretaris" on public.polling
  for update to authenticated
  using (public.has_role('sekretaris'))
  with check (public.has_role('sekretaris'));
drop policy if exists "polling delete sekretaris" on public.polling;
create policy "polling delete sekretaris" on public.polling
  for delete to authenticated
  using (public.has_role('sekretaris'));

-- ============================================================================
-- Tabel polling_opsi
-- ============================================================================
create table if not exists public.polling_opsi (
  id uuid primary key default gen_random_uuid(),
  polling_id uuid not null references public.polling (id) on delete cascade,
  teks text not null,
  urutan integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.polling_opsi enable row level security;

drop policy if exists "polling_opsi select anon" on public.polling_opsi;
create policy "polling_opsi select anon" on public.polling_opsi
  for select to anon using (true);
drop policy if exists "polling_opsi select login" on public.polling_opsi;
create policy "polling_opsi select login" on public.polling_opsi
  for select to authenticated using (true);
drop policy if exists "polling_opsi semua admin" on public.polling_opsi;
create policy "polling_opsi semua admin" on public.polling_opsi
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "polling_opsi insert sekretaris" on public.polling_opsi;
create policy "polling_opsi insert sekretaris" on public.polling_opsi
  for insert to authenticated
  with check (public.has_role('sekretaris'));
drop policy if exists "polling_opsi update sekretaris" on public.polling_opsi;
create policy "polling_opsi update sekretaris" on public.polling_opsi
  for update to authenticated
  using (public.has_role('sekretaris'))
  with check (public.has_role('sekretaris'));
drop policy if exists "polling_opsi delete sekretaris" on public.polling_opsi;
create policy "polling_opsi delete sekretaris" on public.polling_opsi
  for delete to authenticated
  using (public.has_role('sekretaris'));

-- ============================================================================
-- Tabel polling_suara
-- ============================================================================
create table if not exists public.polling_suara (
  polling_id uuid not null references public.polling (id) on delete cascade,
  opsi_id uuid not null references public.polling_opsi (id) on delete cascade,
  device_id text not null,
  dibuat_at timestamptz not null default now(),
  primary key (polling_id, device_id, opsi_id)
);
alter table public.polling_suara enable row level security;

drop policy if exists "polling_suara select anon" on public.polling_suara;
create policy "polling_suara select anon" on public.polling_suara
  for select to anon using (true);
drop policy if exists "polling_suara select login" on public.polling_suara;
create policy "polling_suara select login" on public.polling_suara
  for select to authenticated using (true);
drop policy if exists "polling_suara insert anon" on public.polling_suara;
create policy "polling_suara insert anon" on public.polling_suara
  for insert to anon with check (true);
drop policy if exists "polling_suara insert login" on public.polling_suara;
create policy "polling_suara insert login" on public.polling_suara
  for insert to authenticated with check (true);
drop policy if exists "polling_suara delete anon" on public.polling_suara;
create policy "polling_suara delete anon" on public.polling_suara
  for delete to anon using (true);
drop policy if exists "polling_suara delete login" on public.polling_suara;
create policy "polling_suara delete login" on public.polling_suara
  for delete to authenticated using (true);

-- ============================================================================
-- Trigger: satu suara per perangkat di polling tunggal
-- (unique polling_id + device_id untuk jenis tunggal; jenis ganda boleh
-- memilih beberapa opsi, masing-masing sekali — dicegah dobel oleh
-- primary key di atas). Aplikasi juga menghapus suara lama sebelum
-- menyimpan yang baru, supaya "ubah pilihan" tetap bisa.
-- ============================================================================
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
    select count(*) into v_ada
    from public.polling_suara
    where polling_id = NEW.polling_id and device_id = NEW.device_id;
    if v_ada > 0 then
      raise exception 'satu perangkat hanya boleh satu suara di polling tunggal';
    end if;
  end if;
  return NEW;
end;
$$;

drop trigger if exists polling_suara_cek_tunggal on public.polling_suara;
create trigger polling_suara_cek_tunggal
  before insert on public.polling_suara
  for each row execute function public.cek_suara_tunggal();

-- ============================================================================
-- Teks baru yang bisa diubah admin (site_settings)
-- ============================================================================
insert into public.site_settings (key, value) values
  ('polling_eyebrow', 'Jajak Pendapat'),
  ('polling_title', 'Polling Sekolah'),
  ('polling_desc', 'Suara kamu dihitung, tanpa perlu login. Hasil terlihat setelah kamu memilih atau setelah polling ditutup.'),
  ('pintasan_polling_desc', 'Ikut jajak pendapat siswa')
on conflict (key) do nothing;
