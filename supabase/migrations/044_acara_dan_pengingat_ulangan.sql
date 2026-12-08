-- 044_acara_dan_pengingat_ulangan.sql
-- v10.36 — Acara kelas + pengingat ulangan otomatis.
--
-- (1) Tabel acara: kegiatan kelas (rapat, lomba, kunjungan, dsb.) —
--     terpisah dari ulangan (yang sudah punya halaman countdown sendiri
--     dan tabelnya sendiri sejak migrasi 001). Kolom mengikuti pola
--     tugas/materi: diarsipkan + diarsipkan_pada (hapus di dashboard =
--     arsip, pulihkan/hapus permanen dari /dashboard/arsip).
-- (2) Tabel pengingat_ulangan_log: dedupe pengingat ulangan — satu
--     push per ulangan per jendela ('h-1' = sehari sebelum, 'h-0' =
--     pagi hari H). Pola sama seperti reminder_log (migrasi 009) untuk
--     pengingat tugas.
-- (3) Setting pengingat ulangan di site_settings (tidak menimpa yang
--     sudah ada — ON CONFLICT DO NOTHING; kunci tugas-reminder tidak
--     disentuh).
--
-- RLS acara (cermin ulangan, migrasi 001 + 030):
-- - SELECT anon: hanya yang belum diarsipkan (halaman publik).
-- - SELECT authenticated: semua (pengelola melihat arsip di dashboard).
-- - Tulis: admin (ALL) + ketua/sekretaris (INSERT/UPDATE/DELETE) —
--   sesuai matriks peran src/lib/roles.ts ('acara' untuk ketiga peran
--   itu; bendahara/siswa tidak bisa tulis).
-- - dibuat_oleh -> auth.users(id) (pola migrasi 033).
-- RLS pengingat_ulangan_log: admin saja (cermin reminder_log).
-- Data live tidak berubah (tabel baru, 0 baris).

create table if not exists public.acara (
  id uuid primary key default gen_random_uuid(),
  judul text not null,
  deskripsi text,
  tanggal_mulai timestamptz not null,
  tanggal_selesai timestamptz,
  lokasi text,
  dibuat_oleh uuid references auth.users (id)
    on update cascade on delete set null,
  created_at timestamptz not null default now(),
  diarsipkan boolean not null default false,
  diarsipkan_pada timestamptz,
  constraint acara_selesai_setelah_mulai check (
    tanggal_selesai is null or tanggal_selesai >= tanggal_mulai
  )
);

create index if not exists idx_acara_tanggal_mulai
  on public.acara (tanggal_mulai);
create index if not exists idx_acara_diarsipkan
  on public.acara (diarsipkan);

alter table public.acara enable row level security;

drop policy if exists "acara select anon" on public.acara;
create policy "acara select anon" on public.acara
  for select to anon using (diarsipkan = false);
drop policy if exists "acara select login" on public.acara;
create policy "acara select login" on public.acara
  for select to authenticated using (true);
drop policy if exists "acara semua admin" on public.acara;
create policy "acara semua admin" on public.acara
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "acara insert ketua" on public.acara;
create policy "acara insert ketua" on public.acara
  for insert to authenticated with check (public.has_role('ketua'));
drop policy if exists "acara update ketua" on public.acara;
create policy "acara update ketua" on public.acara
  for update to authenticated
  using (public.has_role('ketua'))
  with check (public.has_role('ketua'));
drop policy if exists "acara delete ketua" on public.acara;
create policy "acara delete ketua" on public.acara
  for delete to authenticated using (public.has_role('ketua'));
drop policy if exists "acara insert sekretaris" on public.acara;
create policy "acara insert sekretaris" on public.acara
  for insert to authenticated with check (public.has_role('sekretaris'));
drop policy if exists "acara update sekretaris" on public.acara;
create policy "acara update sekretaris" on public.acara
  for update to authenticated
  using (public.has_role('sekretaris'))
  with check (public.has_role('sekretaris'));
drop policy if exists "acara delete sekretaris" on public.acara;
create policy "acara delete sekretaris" on public.acara
  for delete to authenticated using (public.has_role('sekretaris'));

-- --- Log dedupe pengingat ulangan ---
create table if not exists public.pengingat_ulangan_log (
  id uuid primary key default gen_random_uuid(),
  ulangan_id uuid not null references public.ulangan (id)
    on update cascade on delete cascade,
  jendela text not null check (jendela in ('h-1', 'h-0')),
  tanggal date not null,
  created_at timestamptz not null default now(),
  unique (ulangan_id, jendela, tanggal)
);

create index if not exists idx_pengingat_ulangan_log_tanggal
  on public.pengingat_ulangan_log (tanggal);

alter table public.pengingat_ulangan_log enable row level security;

drop policy if exists "pengingat ulangan semua admin" on public.pengingat_ulangan_log;
create policy "pengingat ulangan semua admin" on public.pengingat_ulangan_log
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- --- Setting pengingat ulangan (default mati; jam H-1 sore, jam H-0 pagi) ---
insert into public.site_settings (key, value)
values
  ('pengingat_ulangan_aktif', '0'),
  ('pengingat_ulangan_jam_h1', '19:00'),
  ('pengingat_ulangan_jam_h0', '07:00')
on conflict (key) do nothing;

-- Bukti: tabel + policy + setting terpasang.
select tablename from pg_tables
where schemaname = 'public' and tablename in ('acara', 'pengingat_ulangan_log')
order by tablename;
select policyname from pg_policies
where schemaname = 'public' and tablename = 'acara'
order by policyname;
select key, value from public.site_settings
where key like 'pengingat_ulangan_%'
order by key;
