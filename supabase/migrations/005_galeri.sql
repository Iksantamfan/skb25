-- 005_galeri.sql
-- Tabel galeri foto kelas: foto ditambah admin dari dashboard, tampil di
-- halaman publik /galeri (terbaru dulu). Foto lama foto-kelas.jpg tetap
-- jadi fallback di halaman publik kalau tabel masih kosong.
-- Dijalankan via Management API (run-sql). Aman diulang
-- (IF NOT EXISTS / DROP POLICY IF EXISTS / WHERE NOT EXISTS).
-- RLS mengikuti pola 003_site_settings.sql untuk tabel konten:
-- SELECT untuk anon + semua user login, FOR ALL untuk admin.
-- Kolom profiles.foto_url sudah ada sejak 001_schema.sql, jadi tidak
-- perlu ditambah di sini.

create table if not exists public.galeri (
  id uuid primary key default gen_random_uuid(),
  url text not null,
  judul text,
  created_at timestamptz not null default now()
);

alter table public.galeri enable row level security;

drop policy if exists "galeri select anon" on public.galeri;
create policy "galeri select anon" on public.galeri
  for select to anon using (true);

drop policy if exists "galeri select login" on public.galeri;
create policy "galeri select login" on public.galeri
  for select to authenticated using (true);

drop policy if exists "galeri semua admin" on public.galeri;
create policy "galeri semua admin" on public.galeri
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Foto pertama: latihan musik di studio (sudah di-host di GitHub Pages).
insert into public.galeri (url, judul)
select 'https://iksantamfan.github.io/skb25-demo/galeri-studio-gitar.jpg', 'Latihan Musik di Studio'
where not exists (
  select 1 from public.galeri
  where url = 'https://iksantamfan.github.io/skb25-demo/galeri-studio-gitar.jpg'
);
