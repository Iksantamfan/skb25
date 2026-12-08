-- ============================================================================
-- 001_schema.sql
-- Skema Supabase untuk Website SKB 25 PKBM.
-- Jalankan file ini satu kali di SQL Editor Supabase (dashboard).
-- Urutan isi file: ekstensi, tabel, index, fungsi helper, trigger,
-- RLS dan policy, bucket Storage, lalu seed data contoh di bagian akhir.
-- Tidak ada API key, token, atau password di file ini.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Ekstensi
-- pgcrypto menyediakan gen_random_uuid() untuk id default.
-- ----------------------------------------------------------------------------
create extension if not exists pgcrypto;

-- ============================================================================
-- BAGIAN 1: TABEL
-- ============================================================================

-- ----------------------------------------------------------------------------
-- profiles: data anggota kelas.
-- Alasan profiles.id TANPA foreign key ke auth.users:
-- seed harus bisa jalan sebelum akun Auth dibuat. Baris seed dibuat dulu
-- dengan UUID tetap, lalu akun Auth pertama ditautkan belakangan dengan
-- UPDATE profiles SET id = '<id user auth>' WHERE nama = '...'.
-- Semua FK lain ke profiles memakai ON UPDATE CASCADE ON DELETE SET NULL,
-- supaya id profile bisa diganti ke id Auth tanpa menghapus data terkait.
-- Pengecualian: user_roles memakai RESTRICT agar role tidak hilang diam-diam
-- saat sebuah profile dihapus.
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  jabatan text,
  foto_url text,
  no_hp text,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- user_roles: satu user bisa punya lebih dari satu role.
-- Role yang dikenal: admin, ketua, sekretaris, bendahara, anggota.
-- ----------------------------------------------------------------------------
create table if not exists public.user_roles (
  user_id uuid not null references public.profiles (id)
    on update cascade on delete restrict,
  role text not null check (role in ('admin', 'ketua', 'sekretaris', 'bendahara', 'anggota')),
  unique (user_id, role)
);

-- ----------------------------------------------------------------------------
-- pengumuman: pengumuman kelas, bisa dipin (pinned) ke atas.
-- ----------------------------------------------------------------------------
create table if not exists public.pengumuman (
  id uuid primary key default gen_random_uuid(),
  judul text not null,
  isi text not null,
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
    on update cascade on delete set null
);

-- ----------------------------------------------------------------------------
-- jadwal_pelajaran: hari 1 = Senin sampai 5 = Jumat.
-- ----------------------------------------------------------------------------
create table if not exists public.jadwal_pelajaran (
  id uuid primary key default gen_random_uuid(),
  -- Paket kesetaraan: A = SD, B = SMP, C = SMA (SKB 25, TA 2026/2027).
  -- Paket A gabung (kelas 1-2, 3-4, 5-6); Paket B pisah (7, 8, 9);
  -- Paket C pisah (10, 11, 12).
  paket text not null default 'C' check (paket in ('A', 'B', 'C')),
  kelas text not null default '10' check (kelas in ('1-2', '3-4', '5-6', '7', '8', '9', '10', '11', '12')),
  hari int not null check (hari between 1 and 5),
  jam_mulai time not null,
  jam_selesai time not null,
  mapel text not null,
  guru text,
  constraint jadwal_paket_kelas_cocok check (
    (paket = 'A' and kelas in ('1-2', '3-4', '5-6')) or
    (paket = 'B' and kelas in ('7', '8', '9')) or
    (paket = 'C' and kelas in ('10', '11', '12'))
  )
);

-- ----------------------------------------------------------------------------
-- materi: jenis 'file' (file_url, dari bucket Storage materi)
-- atau 'link' (link_url).
-- ----------------------------------------------------------------------------
create table if not exists public.materi (
  id uuid primary key default gen_random_uuid(),
  mapel text not null,
  judul text not null,
  jenis text not null check (jenis in ('file', 'link')),
  file_url text,
  link_url text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
    on update cascade on delete set null
);

-- ----------------------------------------------------------------------------
-- tugas: tugas kelas dengan deadline.
-- ----------------------------------------------------------------------------
create table if not exists public.tugas (
  id uuid primary key default gen_random_uuid(),
  judul text not null,
  mapel text not null,
  deskripsi text,
  deadline timestamptz not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
    on update cascade on delete set null
);

-- ----------------------------------------------------------------------------
-- tugas_selesai: penanda tugas selesai per user.
-- user_id memakai SET NULL mengikuti aturan umum file ini, walau secara
-- praktik baris ini biasanya dihapus bersama tugasnya (lihat FK tugas_id).
-- ----------------------------------------------------------------------------
create table if not exists public.tugas_selesai (
  tugas_id uuid not null references public.tugas (id)
    on update cascade on delete cascade,
  user_id uuid references public.profiles (id)
    on update cascade on delete set null,
  selesai_at timestamptz not null default now(),
  unique (tugas_id, user_id)
);

-- ----------------------------------------------------------------------------
-- piket: jadwal piket, hari 1 = Senin sampai 5 = Jumat.
-- ----------------------------------------------------------------------------
create table if not exists public.piket (
  id uuid primary key default gen_random_uuid(),
  hari int not null check (hari between 1 and 5),
  anggota_id uuid references public.profiles (id)
    on update cascade on delete set null
);

-- ----------------------------------------------------------------------------
-- kas_transaksi: arus kas. jenis 'masuk' atau 'keluar', jumlah dalam rupiah.
-- ----------------------------------------------------------------------------
create table if not exists public.kas_transaksi (
  id uuid primary key default gen_random_uuid(),
  jenis text not null check (jenis in ('masuk', 'keluar')),
  jumlah int not null check (jumlah > 0),
  keterangan text,
  tanggal date not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
    on update cascade on delete set null
);

-- ----------------------------------------------------------------------------
-- kas_iuran: iuran bulanan per anggota. bulan ditulis 'YYYY-MM', contoh '2026-11'.
-- ----------------------------------------------------------------------------
create table if not exists public.kas_iuran (
  id uuid primary key default gen_random_uuid(),
  anggota_id uuid references public.profiles (id)
    on update cascade on delete set null,
  bulan text not null,
  jumlah int not null check (jumlah > 0),
  status text not null check (status in ('lunas', 'belum')),
  unique (anggota_id, bulan)
);

-- ----------------------------------------------------------------------------
-- kas_log: jejak perubahan kas. Ditulis otomatis oleh trigger, bukan oleh user.
-- ----------------------------------------------------------------------------
create table if not exists public.kas_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id)
    on update cascade on delete set null,
  aksi text not null,
  detail text,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- ulangan: jadwal ulangan dan ujian, dipakai halaman countdown.
-- ----------------------------------------------------------------------------
create table if not exists public.ulangan (
  id uuid primary key default gen_random_uuid(),
  mapel text not null,
  judul text not null,
  tanggal timestamptz not null,
  keterangan text
);

-- ----------------------------------------------------------------------------
-- struktur: struktur organisasi kelas. parent_id menunjuk ke jabatan di atasnya.
-- ----------------------------------------------------------------------------
create table if not exists public.struktur (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  jabatan text not null,
  parent_id uuid references public.struktur (id)
    on update cascade on delete set null,
  deskripsi text,
  urutan int not null default 0
);

-- ============================================================================
-- BAGIAN 2: INDEX
-- Index pada kolom yang sering difilter atau diurutkan.
-- ============================================================================
create index if not exists idx_pengumuman_created_at
  on public.pengumuman (created_at desc);
create index if not exists idx_jadwal_hari
  on public.jadwal_pelajaran (paket, kelas, hari, jam_mulai);
create index if not exists idx_materi_created_at
  on public.materi (created_at desc);
create index if not exists idx_tugas_deadline
  on public.tugas (deadline);
create index if not exists idx_tugas_selesai_tugas
  on public.tugas_selesai (tugas_id);
create index if not exists idx_tugas_selesai_user
  on public.tugas_selesai (user_id);
create index if not exists idx_piket_hari
  on public.piket (hari);
create index if not exists idx_kas_transaksi_tanggal
  on public.kas_transaksi (tanggal desc);
create index if not exists idx_kas_iuran_bulan
  on public.kas_iuran (bulan);
create index if not exists idx_kas_log_created_at
  on public.kas_log (created_at desc);
create index if not exists idx_ulangan_tanggal
  on public.ulangan (tanggal);
create index if not exists idx_struktur_parent
  on public.struktur (parent_id);

-- ============================================================================
-- BAGIAN 3: FUNGSI HELPER ROLE
-- SECURITY DEFINER supaya fungsi bisa membaca user_roles tanpa terhalang RLS
-- (policy di bawah memanggil fungsi ini, jadi fungsi tidak boleh ikut RLS).
-- ============================================================================

-- has_role: true jika user yang sedang login punya role tersebut.
create or replace function public.has_role(p_role text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = auth.uid()
      and role = p_role
  );
$$;

-- is_admin: jalan pintas untuk has_role('admin'), dipakai di banyak policy.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_role('admin');
$$;

-- ============================================================================
-- BAGIAN 4: TRIGGER
-- ============================================================================

-- ----------------------------------------------------------------------------
-- handle_new_user: saat akun baru dibuat di Auth (auth.users),
-- buat baris profiles-nya otomatis. Nama diambil dari metadata 'nama',
-- kalau kosong pakai email. ON CONFLICT DO NOTHING supaya tidak bentrok
-- dengan baris seed yang id-nya nanti ditautkan ke akun Auth.
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, nama, created_at)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'nama', new.email, 'Anggota Baru'),
    now()
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- log_kas_perubahan: setiap INSERT, UPDATE, atau DELETE di kas_transaksi
-- dan kas_iuran, tulis satu baris ke kas_log. user_id diisi auth.uid()
-- (bernilai NULL kalau perubahan dilakukan dari SQL Editor tanpa login).
-- Fungsi ini SECURITY DEFINER supaya bisa menulis ke kas_log walau policy
-- kas_log menolak insert langsung dari user biasa.
-- ----------------------------------------------------------------------------
create or replace function public.log_kas_perubahan()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_jenis text;
  v_jumlah int;
  v_aksi text;
begin
  if (tg_op = 'DELETE') then
    v_aksi := 'hapus';
    if (tg_table_name = 'kas_transaksi') then
      v_jenis := old.jenis;
    else
      v_jenis := old.status;
    end if;
    v_jumlah := old.jumlah;
  else
    v_aksi := case when tg_op = 'INSERT' then 'tambah' else 'ubah' end;
    if (tg_table_name = 'kas_transaksi') then
      v_jenis := new.jenis;
    else
      v_jenis := new.status;
    end if;
    v_jumlah := new.jumlah;
  end if;

  insert into public.kas_log (user_id, aksi, detail)
  values (
    auth.uid(),
    tg_table_name || ' ' || v_aksi,
    'Tabel ' || tg_table_name || ', jenis ' || v_jenis || ', jumlah Rp' || v_jumlah
  );

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_kas_transaksi_log on public.kas_transaksi;
create trigger trg_kas_transaksi_log
  after insert or update or delete on public.kas_transaksi
  for each row execute function public.log_kas_perubahan();

drop trigger if exists trg_kas_iuran_log on public.kas_iuran;
create trigger trg_kas_iuran_log
  after insert or update or delete on public.kas_iuran
  for each row execute function public.log_kas_perubahan();

-- ============================================================================
-- BAGIAN 5: ROW LEVEL SECURITY (RLS) DAN POLICY
-- Matriks role dari CONTRACT.md:
-- admin: semua. ketua: edit pengumuman, piket, ulangan, struktur.
-- sekretaris: edit jadwal_pelajaran, tugas, materi, profiles, pengumuman.
-- bendahara: edit kas_transaksi dan kas_iuran. anggota: hanya select.
-- Pola per tabel: satu policy SELECT untuk semua user login, satu policy
-- FOR ALL untuk admin, lalu policy INSERT, UPDATE, DELETE per role editor.
-- Tanpa policy yang cocok, akses ditolak (default RLS).
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.pengumuman enable row level security;
alter table public.jadwal_pelajaran enable row level security;
alter table public.materi enable row level security;
alter table public.tugas enable row level security;
alter table public.tugas_selesai enable row level security;
alter table public.piket enable row level security;
alter table public.kas_transaksi enable row level security;
alter table public.kas_iuran enable row level security;
alter table public.kas_log enable row level security;
alter table public.ulangan enable row level security;
alter table public.struktur enable row level security;

-- ----------------------------------------------------------------------------
-- profiles: semua user login boleh lihat. Sekretaris boleh kelola data anggota.
-- ----------------------------------------------------------------------------
create policy "profiles select login" on public.profiles
  for select to authenticated using (true);
create policy "profiles semua admin" on public.profiles
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "profiles insert sekretaris" on public.profiles
  for insert to authenticated with check (public.has_role('sekretaris'));
create policy "profiles update sekretaris" on public.profiles
  for update to authenticated
  using (public.has_role('sekretaris'))
  with check (public.has_role('sekretaris'));
create policy "profiles delete sekretaris" on public.profiles
  for delete to authenticated using (public.has_role('sekretaris'));

-- ----------------------------------------------------------------------------
-- user_roles: user boleh lihat role miliknya sendiri, admin boleh lihat semua
-- dan menjadi satu-satunya yang boleh mengubah role.
-- ----------------------------------------------------------------------------
create policy "user_roles select sendiri atau admin" on public.user_roles
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy "user_roles semua admin" on public.user_roles
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ----------------------------------------------------------------------------
-- pengumuman: ketua dan sekretaris boleh edit.
-- ----------------------------------------------------------------------------
create policy "pengumuman select login" on public.pengumuman
  for select to authenticated using (true);
create policy "pengumuman semua admin" on public.pengumuman
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "pengumuman insert ketua sekretaris" on public.pengumuman
  for insert to authenticated
  with check (public.has_role('ketua') or public.has_role('sekretaris'));
create policy "pengumuman update ketua sekretaris" on public.pengumuman
  for update to authenticated
  using (public.has_role('ketua') or public.has_role('sekretaris'))
  with check (public.has_role('ketua') or public.has_role('sekretaris'));
create policy "pengumuman delete ketua sekretaris" on public.pengumuman
  for delete to authenticated
  using (public.has_role('ketua') or public.has_role('sekretaris'));

-- ----------------------------------------------------------------------------
-- jadwal_pelajaran: sekretaris boleh edit.
-- ----------------------------------------------------------------------------
create policy "jadwal select login" on public.jadwal_pelajaran
  for select to authenticated using (true);
create policy "jadwal semua admin" on public.jadwal_pelajaran
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "jadwal insert sekretaris" on public.jadwal_pelajaran
  for insert to authenticated with check (public.has_role('sekretaris'));
create policy "jadwal update sekretaris" on public.jadwal_pelajaran
  for update to authenticated
  using (public.has_role('sekretaris'))
  with check (public.has_role('sekretaris'));
create policy "jadwal delete sekretaris" on public.jadwal_pelajaran
  for delete to authenticated using (public.has_role('sekretaris'));

-- ----------------------------------------------------------------------------
-- materi: sekretaris boleh edit.
-- ----------------------------------------------------------------------------
create policy "materi select login" on public.materi
  for select to authenticated using (true);
create policy "materi semua admin" on public.materi
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "materi insert sekretaris" on public.materi
  for insert to authenticated with check (public.has_role('sekretaris'));
create policy "materi update sekretaris" on public.materi
  for update to authenticated
  using (public.has_role('sekretaris'))
  with check (public.has_role('sekretaris'));
create policy "materi delete sekretaris" on public.materi
  for delete to authenticated using (public.has_role('sekretaris'));

-- ----------------------------------------------------------------------------
-- tugas: sekretaris boleh edit.
-- ----------------------------------------------------------------------------
create policy "tugas select login" on public.tugas
  for select to authenticated using (true);
create policy "tugas semua admin" on public.tugas
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "tugas insert sekretaris" on public.tugas
  for insert to authenticated with check (public.has_role('sekretaris'));
create policy "tugas update sekretaris" on public.tugas
  for update to authenticated
  using (public.has_role('sekretaris'))
  with check (public.has_role('sekretaris'));
create policy "tugas delete sekretaris" on public.tugas
  for delete to authenticated using (public.has_role('sekretaris'));

-- ----------------------------------------------------------------------------
-- tugas_selesai: semua user login boleh lihat. Insert dan delete hanya untuk
-- baris milik sendiri (user_id = auth.uid()). Admin boleh kelola semua.
-- ----------------------------------------------------------------------------
create policy "tugas_selesai select login" on public.tugas_selesai
  for select to authenticated using (true);
create policy "tugas_selesai semua admin" on public.tugas_selesai
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "tugas_selesai insert milik sendiri" on public.tugas_selesai
  for insert to authenticated with check (user_id = auth.uid());
create policy "tugas_selesai delete milik sendiri" on public.tugas_selesai
  for delete to authenticated using (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- piket: ketua boleh edit.
-- ----------------------------------------------------------------------------
create policy "piket select login" on public.piket
  for select to authenticated using (true);
create policy "piket semua admin" on public.piket
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "piket insert ketua" on public.piket
  for insert to authenticated with check (public.has_role('ketua'));
create policy "piket update ketua" on public.piket
  for update to authenticated
  using (public.has_role('ketua'))
  with check (public.has_role('ketua'));
create policy "piket delete ketua" on public.piket
  for delete to authenticated using (public.has_role('ketua'));

-- ----------------------------------------------------------------------------
-- kas_transaksi: bendahara boleh edit.
-- ----------------------------------------------------------------------------
create policy "kas_transaksi select login" on public.kas_transaksi
  for select to authenticated using (true);
create policy "kas_transaksi semua admin" on public.kas_transaksi
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "kas_transaksi insert bendahara" on public.kas_transaksi
  for insert to authenticated with check (public.has_role('bendahara'));
create policy "kas_transaksi update bendahara" on public.kas_transaksi
  for update to authenticated
  using (public.has_role('bendahara'))
  with check (public.has_role('bendahara'));
create policy "kas_transaksi delete bendahara" on public.kas_transaksi
  for delete to authenticated using (public.has_role('bendahara'));

-- ----------------------------------------------------------------------------
-- kas_iuran: bendahara boleh edit.
-- ----------------------------------------------------------------------------
create policy "kas_iuran select login" on public.kas_iuran
  for select to authenticated using (true);
create policy "kas_iuran semua admin" on public.kas_iuran
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "kas_iuran insert bendahara" on public.kas_iuran
  for insert to authenticated with check (public.has_role('bendahara'));
create policy "kas_iuran update bendahara" on public.kas_iuran
  for update to authenticated
  using (public.has_role('bendahara'))
  with check (public.has_role('bendahara'));
create policy "kas_iuran delete bendahara" on public.kas_iuran
  for delete to authenticated using (public.has_role('bendahara'));

-- ----------------------------------------------------------------------------
-- kas_log: hanya admin boleh lihat. Insert langsung dari user selalu ditolak
-- (WITH CHECK false); baris hanya ditulis oleh trigger log_kas_perubahan,
-- yang berjalan sebagai SECURITY DEFINER dan tidak terhalang RLS.
-- Tidak ada policy UPDATE atau DELETE, jadi tidak ada yang bisa mengubah log.
-- ----------------------------------------------------------------------------
create policy "kas_log select admin" on public.kas_log
  for select to authenticated using (public.is_admin());
create policy "kas_log insert langsung ditolak" on public.kas_log
  for insert to authenticated with check (false);

-- ----------------------------------------------------------------------------
-- ulangan: ketua boleh edit.
-- ----------------------------------------------------------------------------
create policy "ulangan select login" on public.ulangan
  for select to authenticated using (true);
create policy "ulangan semua admin" on public.ulangan
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "ulangan insert ketua" on public.ulangan
  for insert to authenticated with check (public.has_role('ketua'));
create policy "ulangan update ketua" on public.ulangan
  for update to authenticated
  using (public.has_role('ketua'))
  with check (public.has_role('ketua'));
create policy "ulangan delete ketua" on public.ulangan
  for delete to authenticated using (public.has_role('ketua'));

-- ----------------------------------------------------------------------------
-- struktur: ketua boleh edit.
-- ----------------------------------------------------------------------------
create policy "struktur select login" on public.struktur
  for select to authenticated using (true);
create policy "struktur semua admin" on public.struktur
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "struktur insert ketua" on public.struktur
  for insert to authenticated with check (public.has_role('ketua'));
create policy "struktur update ketua" on public.struktur
  for update to authenticated
  using (public.has_role('ketua'))
  with check (public.has_role('ketua'));
create policy "struktur delete ketua" on public.struktur
  for delete to authenticated using (public.has_role('ketua'));

-- ============================================================================
-- BAGIAN 6: STORAGE BUCKET DAN POLICY
-- Bucket 'materi' untuk file materi, 'foto' untuk foto anggota. Keduanya public
-- supaya file bisa dibaca tanpa login.
-- Catatan: nama policy storage di bawah mengikuti konvensi Supabase
-- (policy di tabel storage.objects). Kalau dashboard menampilkan nama yang
-- berbeda, yang penting adalah isi USING dan WITH CHECK-nya.
-- ============================================================================
insert into storage.buckets (id, name, public)
values
  ('materi', 'materi', true),
  ('foto', 'foto', true)
on conflict (id) do nothing;

-- Materi: baca publik, upload dan ubah hanya sekretaris atau admin.
create policy "materi baca publik" on storage.objects
  for select to public using (bucket_id = 'materi');
create policy "materi upload sekretaris admin" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'materi'
    and (public.has_role('sekretaris') or public.is_admin()));
create policy "materi ubah sekretaris admin" on storage.objects
  for update to authenticated
  using (bucket_id = 'materi'
    and (public.has_role('sekretaris') or public.is_admin()))
  with check (bucket_id = 'materi'
    and (public.has_role('sekretaris') or public.is_admin()));
create policy "materi hapus sekretaris admin" on storage.objects
  for delete to authenticated
  using (bucket_id = 'materi'
    and (public.has_role('sekretaris') or public.is_admin()));

-- Foto: baca publik, upload dan ubah hanya admin atau sekretaris.
create policy "foto baca publik" on storage.objects
  for select to public using (bucket_id = 'foto');
create policy "foto upload admin sekretaris" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'foto'
    and (public.is_admin() or public.has_role('sekretaris')));
create policy "foto ubah admin sekretaris" on storage.objects
  for update to authenticated
  using (bucket_id = 'foto'
    and (public.is_admin() or public.has_role('sekretaris')))
  with check (bucket_id = 'foto'
    and (public.is_admin() or public.has_role('sekretaris')));
create policy "foto hapus admin sekretaris" on storage.objects
  for delete to authenticated
  using (bucket_id = 'foto'
    and (public.is_admin() or public.has_role('sekretaris')));

-- ============================================================================
-- BAGIAN 7: SEED DATA
-- Data contoh supaya website langsung terlihat hidup setelah migrasi.
-- UUID profiles di bawah TETAP, jangan diubah, karena README memakai nama
-- untuk menautkan akun Auth pertama ke baris seed ini.
-- Catatan: insert ke kas_transaksi dan kas_iuran memicu trigger kas_log,
-- jadi kas_log ikut terisi otomatis (user_id NULL karena dijalankan dari
-- SQL Editor tanpa login, itu wajar).
-- Seed ini aman diulang untuk profiles, user_roles, dan kas_iuran
-- (ON CONFLICT DO NOTHING). Tabel seed lain tanpa unique key akan dobel
-- kalau file dijalankan dua kali, jadi jalankan file ini sekali saja.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 23 anggota kelas, nama lengkap + jabatan ASLI (dari daftar yang dikirim Iksan,
-- dicatat 2026-11-19 00:20 WIB). no_hp dikosongkan.
-- ----------------------------------------------------------------------------
insert into public.profiles (id, nama, jabatan, foto_url, no_hp)
values
  ('ff90eb6e-12a8-42c2-9036-546f5b70a453', 'Iksan Maulana', 'Creator Website Dan Keamanan', null, null),
  ('b53fbb62-1e21-417a-9ed4-d8166c58010b', 'Muhammad Ragil', 'anggota', null, null),
  ('23ae66bb-b8cb-4c33-aef4-304f84b10f20', 'Muhammad Zafran', 'anggota', null, null),
  ('9bf57105-9018-4a15-aaa2-e6e967d99e85', 'Nur Siti', 'anggota', null, null),
  ('58ebef7f-b0fa-4e18-abed-87f240260c35', 'Dafa Subhan', 'Sekretaris', null, null),
  ('d2004ddd-06d7-4917-a8f4-d9ad5d995eef', 'Padma Regina Putri', 'Bendahara', null, null),
  ('34a96efd-ea91-4e02-bd2a-5a76eee403f1', 'Abdul Aziz Agoestian', 'Tim Media', null, null),
  ('1a54f025-3bc5-4965-b252-4cba3037e51c', 'Claudia Praditaningrum', 'anggota', null, null),
  ('92bfa421-2d51-409a-aeab-034df0b7be07', 'M. Refaldi Rizki', 'anggota', null, null),
  ('98436b19-e8cc-4c60-872c-ff1928424694', 'Habil El Fachri', 'Kebersihan', null, null),
  ('d0fa8695-725d-4aec-8f55-362a6d5efc16', 'Septa Hafidz Hafrizal', 'anggota', null, null),
  ('925730f0-0c5c-47aa-9bb9-6bcbc3af073d', 'Jericho Marvel Bintara', 'Keamanan', null, null),
  ('96cbf953-229e-46b5-8257-e74e92d92d0a', 'Zahrotul Sita', 'Sekretaris', null, null),
  ('f4b5d448-d587-41b1-ae08-1d263ec1569c', 'Adila Azahra', 'anggota', null, null),
  ('5984df51-03ec-46b0-b957-b54b2f034463', 'Abil Raifi Pramana', 'Tim Media', null, null),
  ('5459b14c-a5ef-4660-bd36-47abcc2ac84e', 'M. Erlangga Lesmana', 'anggota', null, null),
  ('e7c640d9-9d68-435e-b120-f5713e62f374', 'Ahmad Romadhon', 'Kebersihan', null, null),
  ('52b3cae0-5409-40a0-a0af-d571f2f56662', 'Khanza Nurul Aulia', 'Bendahara', null, null),
  ('873d5965-fb66-457d-b02c-d78264cf060a', 'Indy Ryendri', 'anggota', null, null),
  ('48221c0d-9226-4730-8bc7-a8298fe64b18', 'Imam Cahyadi', 'Ketua Kelas', null, null),
  ('dad20fbb-4976-4415-9701-78caabf8aef0', 'Muhammad Khadafi', 'anggota', null, null),
  ('dd2d8650-bc24-4d3a-84ea-c2a18ba4f735', 'Fitrah Al Khafidh Aulia', 'anggota', null, null),
  ('37d6a451-5ff7-46ff-8b4c-34a7e3944158', 'Satiman', 'Wakil Ketua Kelas', null, null)
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- Role awal, mengikuti struktur kelas ASLI (dicatat 2026-11-19 00:20 WIB).
-- Iksan admin (pengelola website). Ketua Kelas asli: Imam Cahyadi.
-- Sekretaris: Dafa Subhan + Zahrotul Sita. Bendahara: Khanza + Padma.
-- ----------------------------------------------------------------------------
insert into public.user_roles (user_id, role)
values
  ('ff90eb6e-12a8-42c2-9036-546f5b70a453', 'admin'), -- Iksan Maulana
  ('48221c0d-9226-4730-8bc7-a8298fe64b18', 'ketua'), -- Imam Cahyadi
  ('58ebef7f-b0fa-4e18-abed-87f240260c35', 'sekretaris'), -- Dafa Subhan
  ('96cbf953-229e-46b5-8257-e74e92d92d0a', 'sekretaris'), -- Zahrotul Sita
  ('52b3cae0-5409-40a0-a0af-d571f2f56662', 'bendahara'), -- Khanza Nurul Aulia
  ('d2004ddd-06d7-4917-a8f4-d9ad5d995eef', 'bendahara'), -- Padma Regina Putri
  ('b53fbb62-1e21-417a-9ed4-d8166c58010b', 'anggota'), -- Muhammad Ragil
  ('23ae66bb-b8cb-4c33-aef4-304f84b10f20', 'anggota'), -- Muhammad Zafran
  ('9bf57105-9018-4a15-aaa2-e6e967d99e85', 'anggota'), -- Nur Siti
  ('34a96efd-ea91-4e02-bd2a-5a76eee403f1', 'anggota'), -- Abdul Aziz Agoestian
  ('1a54f025-3bc5-4965-b252-4cba3037e51c', 'anggota'), -- Claudia Praditaningrum
  ('92bfa421-2d51-409a-aeab-034df0b7be07', 'anggota'), -- M. Refaldi Rizki
  ('98436b19-e8cc-4c60-872c-ff1928424694', 'anggota'), -- Habil El Fachri
  ('d0fa8695-725d-4aec-8f55-362a6d5efc16', 'anggota'), -- Septa Hafidz Hafrizal
  ('925730f0-0c5c-47aa-9bb9-6bcbc3af073d', 'anggota'), -- Jericho Marvel Bintara
  ('f4b5d448-d587-41b1-ae08-1d263ec1569c', 'anggota'), -- Adila Azahra
  ('5984df51-03ec-46b0-b957-b54b2f034463', 'anggota'), -- Abil Raifi Pramana
  ('5459b14c-a5ef-4660-bd36-47abcc2ac84e', 'anggota'), -- M. Erlangga Lesmana
  ('e7c640d9-9d68-435e-b120-f5713e62f374', 'anggota'), -- Ahmad Romadhon
  ('873d5965-fb66-457d-b02c-d78264cf060a', 'anggota'), -- Indy Ryendri
  ('dad20fbb-4976-4415-9701-78caabf8aef0', 'anggota'), -- Muhammad Khadafi
  ('dd2d8650-bc24-4d3a-84ea-c2a18ba4f735', 'anggota'), -- Fitrah Al Khafidh Aulia
  ('37d6a451-5ff7-46ff-8b4c-34a7e3944158', 'anggota') -- Satiman
on conflict (user_id, role) do nothing;

-- ----------------------------------------------------------------------------
-- Pengumuman: 1 pinned tentang ulangan besok, 1 biasa tentang kas kelas.
-- ----------------------------------------------------------------------------
insert into public.pengumuman (judul, isi, pinned, created_by)
values
  (
    'Ulangan Bahasa Indonesia Besok',
    'Besok, Kamis 19 November 2026, ada Ulangan Teks Anekdot. Pelajari struktur anekdot: abstraksi, orientasi, krisis, reaksi, koda. Bawa alat tulis lengkap dan datang tepat waktu.',
    true,
    'ff90eb6e-12a8-42c2-9036-546f5b70a453'
  ),
  (
    'Iuran Kas Kelas November',
    'Iuran kas bulan November Rp10.000 per anggota. Yang belum lunas mohon segera membayar ke bendahara (Khanza Nurul Aulia / Padma Regina Putri) paling lambat akhir bulan. Terima kasih.',
    false,
    '52b3cae0-5409-40a0-a0af-d571f2f56662'
  );

-- ----------------------------------------------------------------------------
-- Ulangan: Bahasa Indonesia, 19 November 2026 pukul 07.00 WIB
-- (ditulis 2026-11-19 00:00:00+00).
-- ----------------------------------------------------------------------------
insert into public.ulangan (mapel, judul, tanggal, keterangan)
values (
  'Bahasa Indonesia',
  'Ulangan Teks Anekdot',
  '2026-11-19 00:00:00+00',
  'Pelajari struktur anekdot: abstraksi, orientasi, krisis, reaksi, koda'
);

-- ----------------------------------------------------------------------------
-- Materi: latihan soal teks anekdot (tautan).
-- ----------------------------------------------------------------------------
insert into public.materi (mapel, judul, jenis, file_url, link_url, created_by)
values (
  'Bahasa Indonesia',
  'Latihan Soal Teks Anekdot',
  'link',
  null,
  'https://muse.ai/s/latihan-soal-teks-anekdot-xzxf6xd8jkxlvhxr/7oJxsZ7GMi_ox42dVQpA4ujgLWUe3R9MwvnfD1_YLe8',
  '23ae66bb-b8cb-4c33-aef4-304f84b10f20'
);

-- ----------------------------------------------------------------------------
-- Jadwal pelajaran SKB 25 ASLI (dari foto jadwal yang dikirim Iksan,
-- dicatat 2026-11-19 00:16 WIB). Nama guru belum diketahui, diisi NULL.
-- Makan MBG, Istirahat, dan Pembiasaan ikut dicatat supaya jadwal harian lengkap.
-- ----------------------------------------------------------------------------
-- Seed jadwal_pelajaran SKB 25 — dari JADWAL KBM GURU SEMESTER GANJIL,
-- SKB 25, TA 2026/2027 (lihat jadwal-kbm-skb25.md + jadwal-kbm-foto.jpg).
-- Paket A gabung (1-2, 3-4, 5-6); Paket B pisah (7, 8, 9);
-- Paket C pisah (10, 11, 12). Guru NULL: dokumen tidak mencantumkan
-- nama guru per sel — diisi belakangan lewat form admin /jadwal.
-- Senin Paket C 14.20-15.00 memang KOSONG (terverifikasi dari foto).
insert into public.jadwal_pelajaran (paket, kelas, hari, jam_mulai, jam_selesai, mapel, guru)
values
  ('A', '1-2', 1, '06:30', '07:00', 'PJOK', NULL),
  ('A', '1-2', 1, '07:00', '07:30', 'PJOK', NULL),
  ('A', '1-2', 1, '07:30', '08:00', 'SBK', NULL),
  ('A', '1-2', 1, '08:00', '08:30', 'SBK', NULL),
  ('A', '1-2', 1, '08:30', '09:00', 'Istirahat & Makan MBG', NULL),
  ('A', '1-2', 2, '06:30', '07:00', 'PDK', NULL),
  ('A', '1-2', 2, '07:00', '07:30', 'PDK', NULL),
  ('A', '1-2', 2, '07:30', '08:00', 'B.INDO', NULL),
  ('A', '1-2', 2, '08:00', '08:30', 'B.INDO', NULL),
  ('A', '1-2', 2, '08:30', '09:00', 'Istirahat & Makan MBG', NULL),
  ('A', '1-2', 3, '06:30', '07:00', 'PAI', NULL),
  ('A', '1-2', 3, '07:00', '07:30', 'PAI', NULL),
  ('A', '1-2', 3, '07:30', '08:00', 'PLBJ', NULL),
  ('A', '1-2', 3, '08:00', '08:30', 'PLBJ', NULL),
  ('A', '1-2', 3, '08:30', '09:00', 'Istirahat & Makan MBG', NULL),
  ('A', '1-2', 4, '06:30', '07:00', 'PKN', NULL),
  ('A', '1-2', 4, '07:00', '07:30', 'PKN', NULL),
  ('A', '1-2', 4, '07:30', '08:00', 'MTK', NULL),
  ('A', '1-2', 4, '08:00', '08:30', 'MTK', NULL),
  ('A', '1-2', 4, '08:30', '09:00', 'Istirahat & Makan MBG', NULL),
  ('A', '1-2', 5, '06:30', '10:30', 'Pembiasaan & Pemberdayaan', NULL),
  ('A', '3-4', 1, '06:30', '07:00', 'IPAS', NULL),
  ('A', '3-4', 1, '07:00', '07:30', 'IPAS', NULL),
  ('A', '3-4', 1, '07:30', '08:00', 'PJOK', NULL),
  ('A', '3-4', 1, '08:00', '08:30', 'PJOK', NULL),
  ('A', '3-4', 1, '08:30', '09:00', 'Istirahat & Makan MBG', NULL),
  ('A', '3-4', 2, '06:30', '07:00', 'B.INDO', NULL),
  ('A', '3-4', 2, '07:00', '07:30', 'B.INDO', NULL),
  ('A', '3-4', 2, '07:30', '08:00', 'MTK', NULL),
  ('A', '3-4', 2, '08:00', '08:30', 'MTK', NULL),
  ('A', '3-4', 2, '08:30', '09:00', 'Istirahat & Makan MBG', NULL),
  ('A', '3-4', 3, '06:30', '07:00', 'PDK', NULL),
  ('A', '3-4', 3, '07:00', '07:30', 'PLBJ', NULL),
  ('A', '3-4', 3, '07:30', '08:00', 'PAI', NULL),
  ('A', '3-4', 3, '08:00', '08:30', 'PAI', NULL),
  ('A', '3-4', 3, '08:30', '09:00', 'Istirahat & Makan MBG', NULL),
  ('A', '3-4', 4, '06:30', '07:00', 'SBK', NULL),
  ('A', '3-4', 4, '07:00', '07:30', 'SBK', NULL),
  ('A', '3-4', 4, '07:30', '08:00', 'PKN', NULL),
  ('A', '3-4', 4, '08:00', '08:30', 'PKN', NULL),
  ('A', '3-4', 4, '08:30', '09:00', 'Istirahat & Makan MBG', NULL),
  ('A', '3-4', 5, '06:30', '10:30', 'Pembiasaan & Pemberdayaan', NULL),
  ('A', '5-6', 1, '06:30', '07:00', 'PAI', NULL),
  ('A', '5-6', 1, '07:00', '07:30', 'PAI', NULL),
  ('A', '5-6', 1, '07:30', '08:00', 'PKN', NULL),
  ('A', '5-6', 1, '08:00', '08:30', 'PKN', NULL),
  ('A', '5-6', 1, '08:30', '09:00', 'Istirahat & Makan MBG', NULL),
  ('A', '5-6', 2, '06:30', '07:00', 'MTK', NULL),
  ('A', '5-6', 2, '07:00', '07:30', 'MTK', NULL),
  ('A', '5-6', 2, '07:30', '08:00', 'PJOK', NULL),
  ('A', '5-6', 2, '08:00', '08:30', 'PJOK', NULL),
  ('A', '5-6', 2, '08:30', '09:00', 'Istirahat & Makan MBG', NULL),
  ('A', '5-6', 3, '06:30', '07:00', 'B.INDO', NULL),
  ('A', '5-6', 3, '07:00', '07:30', 'B.INDO', NULL),
  ('A', '5-6', 3, '07:30', '08:00', 'SBK', NULL),
  ('A', '5-6', 3, '08:00', '08:30', 'SBK', NULL),
  ('A', '5-6', 3, '08:30', '09:00', 'Istirahat & Makan MBG', NULL),
  ('A', '5-6', 4, '06:30', '07:00', 'PDK', NULL),
  ('A', '5-6', 4, '07:00', '07:30', 'PLBJ', NULL),
  ('A', '5-6', 4, '07:30', '08:00', 'IPAS', NULL),
  ('A', '5-6', 4, '08:00', '08:30', 'IPAS', NULL),
  ('A', '5-6', 4, '08:30', '09:00', 'Istirahat & Makan MBG', NULL),
  ('A', '5-6', 5, '06:30', '10:30', 'Pembiasaan & Pemberdayaan', NULL),
  ('B', '7', 1, '08:00', '08:30', 'Makan MBG', NULL),
  ('B', '7', 1, '08:30', '09:05', 'PJOK', NULL),
  ('B', '7', 1, '09:05', '09:40', 'PJOK', NULL),
  ('B', '7', 1, '09:40', '10:15', 'IPS', NULL),
  ('B', '7', 1, '10:15', '10:50', 'IPS', NULL),
  ('B', '7', 2, '08:00', '08:30', 'Makan MBG', NULL),
  ('B', '7', 2, '08:30', '09:05', 'MTK', NULL),
  ('B', '7', 2, '09:05', '09:40', 'MTK', NULL),
  ('B', '7', 2, '09:40', '10:15', 'PKN', NULL),
  ('B', '7', 2, '10:15', '10:50', 'TIK', NULL),
  ('B', '7', 3, '08:00', '08:30', 'Makan MBG', NULL),
  ('B', '7', 3, '08:30', '09:05', 'B.INGGRIS', NULL),
  ('B', '7', 3, '09:05', '09:40', 'B.INGGRIS', NULL),
  ('B', '7', 3, '09:40', '10:15', 'IPA', NULL),
  ('B', '7', 3, '10:15', '10:50', 'IPA', NULL),
  ('B', '7', 4, '08:00', '08:30', 'Makan MBG', NULL),
  ('B', '7', 4, '08:30', '09:05', 'B.INDO', NULL),
  ('B', '7', 4, '09:05', '09:40', 'B.INDO', NULL),
  ('B', '7', 4, '09:40', '10:15', 'PAI', NULL),
  ('B', '7', 4, '10:15', '10:50', 'SBK', NULL),
  ('B', '7', 5, '06:30', '10:30', 'Pembiasaan & Pemberdayaan', NULL),
  ('B', '8', 1, '08:00', '08:30', 'Makan MBG', NULL),
  ('B', '8', 1, '08:30', '09:05', 'PKN', NULL),
  ('B', '8', 1, '09:05', '09:40', 'TIK', NULL),
  ('B', '8', 1, '09:40', '10:15', 'PJOK', NULL),
  ('B', '8', 1, '10:15', '10:50', 'PJOK', NULL),
  ('B', '8', 2, '08:00', '08:30', 'Makan MBG', NULL),
  ('B', '8', 2, '08:30', '09:05', 'IPS', NULL),
  ('B', '8', 2, '09:05', '09:40', 'IPS', NULL),
  ('B', '8', 2, '09:40', '10:15', 'MTK', NULL),
  ('B', '8', 2, '10:15', '10:50', 'MTK', NULL),
  ('B', '8', 3, '08:00', '08:30', 'Makan MBG', NULL),
  ('B', '8', 3, '08:30', '09:05', 'IPA', NULL),
  ('B', '8', 3, '09:05', '09:40', 'IPA', NULL),
  ('B', '8', 3, '09:40', '10:15', 'B.INGGRIS', NULL),
  ('B', '8', 3, '10:15', '10:50', 'B.INGGRIS', NULL),
  ('B', '8', 4, '08:00', '08:30', 'Makan MBG', NULL),
  ('B', '8', 4, '08:30', '09:05', 'PAI', NULL),
  ('B', '8', 4, '09:05', '09:40', 'SBK', NULL),
  ('B', '8', 4, '09:40', '10:15', 'B.INDO', NULL),
  ('B', '8', 4, '10:15', '10:50', 'B.INDO', NULL),
  ('B', '8', 5, '06:30', '10:30', 'Pembiasaan & Pemberdayaan', NULL),
  ('B', '9', 1, '08:00', '08:30', 'Makan MBG', NULL),
  ('B', '9', 1, '08:30', '09:05', 'PAI', NULL),
  ('B', '9', 1, '09:05', '09:40', 'SBK', NULL),
  ('B', '9', 1, '09:40', '10:15', 'PKN', NULL),
  ('B', '9', 1, '10:15', '10:50', 'TIK', NULL),
  ('B', '9', 2, '08:00', '08:30', 'Makan MBG', NULL),
  ('B', '9', 2, '08:30', '09:05', 'PJOK', NULL),
  ('B', '9', 2, '09:05', '09:40', 'PJOK', NULL),
  ('B', '9', 2, '09:40', '10:15', 'B.INDO', NULL),
  ('B', '9', 2, '10:15', '10:50', 'B.INDO', NULL),
  ('B', '9', 3, '08:00', '08:30', 'Makan MBG', NULL),
  ('B', '9', 3, '08:30', '09:05', 'MTK', NULL),
  ('B', '9', 3, '09:05', '09:40', 'MTK', NULL),
  ('B', '9', 3, '09:40', '10:15', 'B.INGGRIS', NULL),
  ('B', '9', 3, '10:15', '10:50', 'B.INGGRIS', NULL),
  ('B', '9', 4, '08:00', '08:30', 'Makan MBG', NULL),
  ('B', '9', 4, '08:30', '09:05', 'IPS', NULL),
  ('B', '9', 4, '09:05', '09:40', 'IPS', NULL),
  ('B', '9', 4, '09:40', '10:15', 'IPA', NULL),
  ('B', '9', 4, '10:15', '10:50', 'IPA', NULL),
  ('B', '9', 5, '06:30', '10:30', 'Pembiasaan & Pemberdayaan', NULL),
  ('C', '10', 1, '10:30', '11:00', 'Makan MBG', NULL),
  ('C', '10', 1, '11:00', '11:40', 'IPA', NULL),
  ('C', '10', 1, '11:40', '12:20', 'IPA', NULL),
  ('C', '10', 1, '12:20', '13:00', 'Istirahat', NULL),
  ('C', '10', 1, '13:00', '13:40', 'MTK', NULL),
  ('C', '10', 1, '13:40', '14:20', 'MTK', NULL),
  ('C', '10', 2, '10:30', '11:00', 'Makan MBG', NULL),
  ('C', '10', 2, '11:00', '11:40', 'PKN', NULL),
  ('C', '10', 2, '11:40', '12:20', 'IPS', NULL),
  ('C', '10', 2, '12:20', '13:00', 'Istirahat', NULL),
  ('C', '10', 2, '13:00', '13:40', 'IPS', NULL),
  ('C', '10', 2, '13:40', '14:20', 'PJOK', NULL),
  ('C', '10', 2, '14:20', '15:00', 'PJOK', NULL),
  ('C', '10', 3, '10:30', '11:00', 'Makan MBG', NULL),
  ('C', '10', 3, '11:00', '11:40', 'SBK', NULL),
  ('C', '10', 3, '11:40', '12:20', 'B.INGGRIS', NULL),
  ('C', '10', 3, '12:20', '13:00', 'Istirahat', NULL),
  ('C', '10', 3, '13:00', '13:40', 'B.INGGRIS', NULL),
  ('C', '10', 3, '13:40', '14:20', 'TIK', NULL),
  ('C', '10', 3, '14:20', '15:00', 'TIK', NULL),
  ('C', '10', 4, '10:30', '11:00', 'Makan MBG', NULL),
  ('C', '10', 4, '11:00', '11:40', 'B.INDO', NULL),
  ('C', '10', 4, '11:40', '12:20', 'B.INDO', NULL),
  ('C', '10', 4, '12:20', '13:00', 'Istirahat', NULL),
  ('C', '10', 4, '13:00', '13:40', 'PKN', NULL),
  ('C', '10', 4, '13:40', '14:20', 'PAI', NULL),
  ('C', '10', 4, '14:20', '15:00', 'PAI', NULL),
  ('C', '10', 5, '06:30', '10:30', 'Pembiasaan & Pemberdayaan', NULL),
  ('C', '11', 1, '10:30', '11:00', 'Makan MBG', NULL),
  ('C', '11', 1, '11:00', '11:40', 'PJOK', NULL),
  ('C', '11', 1, '11:40', '12:20', 'PJOK', NULL),
  ('C', '11', 1, '12:20', '13:00', 'Istirahat', NULL),
  ('C', '11', 1, '13:00', '13:40', 'SBK', NULL),
  ('C', '11', 1, '13:40', '14:20', 'PAI', NULL),
  ('C', '11', 2, '10:30', '11:00', 'Makan MBG', NULL),
  ('C', '11', 2, '11:00', '11:40', 'SOSIO', NULL),
  ('C', '11', 2, '11:40', '12:20', 'EKONOMI', NULL),
  ('C', '11', 2, '12:20', '13:00', 'Istirahat', NULL),
  ('C', '11', 2, '13:00', '13:40', 'EKONOMI', NULL),
  ('C', '11', 2, '13:40', '14:20', 'B.INDO', NULL),
  ('C', '11', 2, '14:20', '15:00', 'B.INDO', NULL),
  ('C', '11', 3, '10:30', '11:00', 'Makan MBG', NULL),
  ('C', '11', 3, '11:00', '11:40', 'PKN', NULL),
  ('C', '11', 3, '11:40', '12:20', 'B.INGGRIS', NULL),
  ('C', '11', 3, '12:20', '13:00', 'Istirahat', NULL),
  ('C', '11', 3, '13:00', '13:40', 'B.INGGRIS', NULL),
  ('C', '11', 3, '13:40', '14:20', 'MTK', NULL),
  ('C', '11', 3, '14:20', '15:00', 'MTK', NULL),
  ('C', '11', 4, '10:30', '11:00', 'Makan MBG', NULL),
  ('C', '11', 4, '11:00', '11:40', 'TIK', NULL),
  ('C', '11', 4, '11:40', '12:20', 'TIK', NULL),
  ('C', '11', 4, '12:20', '13:00', 'Istirahat', NULL),
  ('C', '11', 4, '13:00', '13:40', 'GEOGRAF', NULL),
  ('C', '11', 4, '13:40', '14:20', 'SEJARAH', NULL),
  ('C', '11', 4, '14:20', '15:00', 'SEJARAH', NULL),
  ('C', '11', 5, '06:30', '10:30', 'Pembiasaan & Pemberdayaan', NULL),
  ('C', '12', 1, '10:30', '11:00', 'Makan MBG', NULL),
  ('C', '12', 1, '11:00', '11:40', 'SOSIO', NULL),
  ('C', '12', 1, '11:40', '12:20', 'PKN', NULL),
  ('C', '12', 1, '12:20', '13:00', 'Istirahat', NULL),
  ('C', '12', 1, '13:00', '13:40', 'TIK', NULL),
  ('C', '12', 1, '13:40', '14:20', 'TIK', NULL),
  ('C', '12', 2, '10:30', '11:00', 'Makan MBG', NULL),
  ('C', '12', 2, '11:00', '11:40', 'PJOK', NULL),
  ('C', '12', 2, '11:40', '12:20', 'PJOK', NULL),
  ('C', '12', 2, '12:20', '13:00', 'Istirahat', NULL),
  ('C', '12', 2, '13:00', '13:40', 'PAI', NULL),
  ('C', '12', 2, '13:40', '14:20', 'EKONOMI', NULL),
  ('C', '12', 2, '14:20', '15:00', 'EKONOMI', NULL),
  ('C', '12', 3, '10:30', '11:00', 'Makan MBG', NULL),
  ('C', '12', 3, '11:00', '11:40', 'MTK', NULL),
  ('C', '12', 3, '11:40', '12:20', 'MTK', NULL),
  ('C', '12', 3, '12:20', '13:00', 'Istirahat', NULL),
  ('C', '12', 3, '13:00', '13:40', 'GEOGRAF', NULL),
  ('C', '12', 3, '13:40', '14:20', 'B.INGGRIS', NULL),
  ('C', '12', 3, '14:20', '15:00', 'B.INGGRIS', NULL),
  ('C', '12', 4, '10:30', '11:00', 'Makan MBG', NULL),
  ('C', '12', 4, '11:00', '11:40', 'SEJARAH', NULL),
  ('C', '12', 4, '11:40', '12:20', 'SEJARAH', NULL),
  ('C', '12', 4, '12:20', '13:00', 'Istirahat', NULL),
  ('C', '12', 4, '13:00', '13:40', 'SBK', NULL),
  ('C', '12', 4, '13:40', '14:20', 'B.INDO', NULL),
  ('C', '12', 4, '14:20', '15:00', 'B.INDO', NULL),
  ('C', '12', 5, '06:30', '10:30', 'Pembiasaan & Pemberdayaan', NULL);

-- ----------------------------------------------------------------------------
-- Piket SKB 25 ASLI (dari jadwal piket yang dikirim Iksan,
-- dicatat 2026-11-19 00:19 WIB). Jumat: @semua, semua 22 anggota piket.
-- ----------------------------------------------------------------------------
insert into public.piket (hari, anggota_id)
values
  -- Senin: Claudia, Ragil, Hafidz, Zafran, Zahro, Adila
  (1, '1a54f025-3bc5-4965-b252-4cba3037e51c'), -- Senin, Claudia Praditaningrum
  (1, 'b53fbb62-1e21-417a-9ed4-d8166c58010b'), -- Senin, Muhammad Ragil
  (1, 'd0fa8695-725d-4aec-8f55-362a6d5efc16'), -- Senin, Septa Hafidz Hafrizal
  (1, '23ae66bb-b8cb-4c33-aef4-304f84b10f20'), -- Senin, Muhammad Zafran
  (1, '96cbf953-229e-46b5-8257-e74e92d92d0a'), -- Senin, Zahrotul Sita
  (1, 'f4b5d448-d587-41b1-ae08-1d263ec1569c'), -- Senin, Adila Azahra
  -- Selasa: Abil, Erlangga, Putri, Habil, Romadhon
  (2, '5984df51-03ec-46b0-b957-b54b2f034463'), -- Selasa, Abil Raifi Pramana
  (2, '5459b14c-a5ef-4660-bd36-47abcc2ac84e'), -- Selasa, M. Erlangga Lesmana
  (2, 'd2004ddd-06d7-4917-a8f4-d9ad5d995eef'), -- Selasa, Padma Regina Putri
  (2, '98436b19-e8cc-4c60-872c-ff1928424694'), -- Selasa, Habil El Fachri
  (2, 'e7c640d9-9d68-435e-b120-f5713e62f374'), -- Selasa, Ahmad Romadhon
  -- Rabu: Khanza, Abdul Aziz, Indie, Imam, Dafa, Revaldi
  (3, '52b3cae0-5409-40a0-a0af-d571f2f56662'), -- Rabu, Khanza Nurul Aulia
  (3, '34a96efd-ea91-4e02-bd2a-5a76eee403f1'), -- Rabu, Abdul Aziz Agoestian
  (3, '873d5965-fb66-457d-b02c-d78264cf060a'), -- Rabu, Indy Ryendri
  (3, '48221c0d-9226-4730-8bc7-a8298fe64b18'), -- Rabu, Imam Cahyadi
  (3, '58ebef7f-b0fa-4e18-abed-87f240260c35'), -- Rabu, Dafa Subhan
  (3, '92bfa421-2d51-409a-aeab-034df0b7be07'), -- Rabu, M. Refaldi Rizki
  -- Kamis: Nursiti, Ikhsan, Jerico, Khadafi, Fitra
  (4, '9bf57105-9018-4a15-aaa2-e6e967d99e85'), -- Kamis, Nur Siti
  (4, 'ff90eb6e-12a8-42c2-9036-546f5b70a453'), -- Kamis, Iksan Maulana
  (4, '925730f0-0c5c-47aa-9bb9-6bcbc3af073d'), -- Kamis, Jericho Marvel Bintara
  (4, 'dad20fbb-4976-4415-9701-78caabf8aef0'), -- Kamis, Muhammad Khadafi
  (4, 'dd2d8650-bc24-4d3a-84ea-c2a18ba4f735'), -- Kamis, Fitrah Al Khafidh Aulia
  -- Jumat: @semua (23 anggota)
  (5, 'ff90eb6e-12a8-42c2-9036-546f5b70a453'), -- Jumat, Iksan Maulana
  (5, 'b53fbb62-1e21-417a-9ed4-d8166c58010b'), -- Jumat, Muhammad Ragil
  (5, '23ae66bb-b8cb-4c33-aef4-304f84b10f20'), -- Jumat, Muhammad Zafran
  (5, '9bf57105-9018-4a15-aaa2-e6e967d99e85'), -- Jumat, Nur Siti
  (5, '58ebef7f-b0fa-4e18-abed-87f240260c35'), -- Jumat, Dafa Subhan
  (5, 'd2004ddd-06d7-4917-a8f4-d9ad5d995eef'), -- Jumat, Padma Regina Putri
  (5, '34a96efd-ea91-4e02-bd2a-5a76eee403f1'), -- Jumat, Abdul Aziz Agoestian
  (5, '1a54f025-3bc5-4965-b252-4cba3037e51c'), -- Jumat, Claudia Praditaningrum
  (5, '92bfa421-2d51-409a-aeab-034df0b7be07'), -- Jumat, M. Refaldi Rizki
  (5, '98436b19-e8cc-4c60-872c-ff1928424694'), -- Jumat, Habil El Fachri
  (5, 'd0fa8695-725d-4aec-8f55-362a6d5efc16'), -- Jumat, Septa Hafidz Hafrizal
  (5, '925730f0-0c5c-47aa-9bb9-6bcbc3af073d'), -- Jumat, Jericho Marvel Bintara
  (5, '96cbf953-229e-46b5-8257-e74e92d92d0a'), -- Jumat, Zahrotul Sita
  (5, 'f4b5d448-d587-41b1-ae08-1d263ec1569c'), -- Jumat, Adila Azahra
  (5, '5984df51-03ec-46b0-b957-b54b2f034463'), -- Jumat, Abil Raifi Pramana
  (5, '5459b14c-a5ef-4660-bd36-47abcc2ac84e'), -- Jumat, M. Erlangga Lesmana
  (5, 'e7c640d9-9d68-435e-b120-f5713e62f374'), -- Jumat, Ahmad Romadhon
  (5, '52b3cae0-5409-40a0-a0af-d571f2f56662'), -- Jumat, Khanza Nurul Aulia
  (5, '873d5965-fb66-457d-b02c-d78264cf060a'), -- Jumat, Indy Ryendri
  (5, '48221c0d-9226-4730-8bc7-a8298fe64b18'), -- Jumat, Imam Cahyadi
  (5, 'dad20fbb-4976-4415-9701-78caabf8aef0'), -- Jumat, Muhammad Khadafi
  (5, 'dd2d8650-bc24-4d3a-84ea-c2a18ba4f735'), -- Jumat, Fitrah Al Khafidh Aulia
  (5, '37d6a451-5ff7-46ff-8b4c-34a7e3944158'); -- Jumat, Satiman

-- ----------------------------------------------------------------------------
-- Kas contoh: 3 transaksi masuk (iuran) dan 1 keluar (beli spidol).
-- Dicatat oleh bendahara (Khanza Nurul Aulia).
-- ----------------------------------------------------------------------------
insert into public.kas_transaksi (jenis, jumlah, keterangan, tanggal, created_by)
values
  ('masuk', 10000, 'Iuran kas November, Iksan Maulana', '2026-11-03', '52b3cae0-5409-40a0-a0af-d571f2f56662'),
  ('masuk', 10000, 'Iuran kas November, Muhammad Ragil', '2026-11-04', '52b3cae0-5409-40a0-a0af-d571f2f56662'),
  ('masuk', 10000, 'Iuran kas November, Nur Siti', '2026-11-05', '52b3cae0-5409-40a0-a0af-d571f2f56662'),
  ('keluar', 25000, 'Beli spidol whiteboard', '2026-11-10', '52b3cae0-5409-40a0-a0af-d571f2f56662');

-- ----------------------------------------------------------------------------
-- Kas iuran bulan 2026-11 untuk semua anggota. Sebagian lunas, sebagian belum.
-- ----------------------------------------------------------------------------
insert into public.kas_iuran (anggota_id, bulan, jumlah, status)
values
  ('ff90eb6e-12a8-42c2-9036-546f5b70a453', '2026-11', 10000, 'lunas'),
  ('b53fbb62-1e21-417a-9ed4-d8166c58010b', '2026-11', 10000, 'lunas'),
  ('23ae66bb-b8cb-4c33-aef4-304f84b10f20', '2026-11', 10000, 'lunas'),
  ('9bf57105-9018-4a15-aaa2-e6e967d99e85', '2026-11', 10000, 'lunas'),
  ('58ebef7f-b0fa-4e18-abed-87f240260c35', '2026-11', 10000, 'lunas'),
  ('d2004ddd-06d7-4917-a8f4-d9ad5d995eef', '2026-11', 10000, 'lunas'),
  ('34a96efd-ea91-4e02-bd2a-5a76eee403f1', '2026-11', 10000, 'belum'),
  ('1a54f025-3bc5-4965-b252-4cba3037e51c', '2026-11', 10000, 'lunas'),
  ('92bfa421-2d51-409a-aeab-034df0b7be07', '2026-11', 10000, 'belum'),
  ('98436b19-e8cc-4c60-872c-ff1928424694', '2026-11', 10000, 'belum'),
  ('d0fa8695-725d-4aec-8f55-362a6d5efc16', '2026-11', 10000, 'belum'),
  ('925730f0-0c5c-47aa-9bb9-6bcbc3af073d', '2026-11', 10000, 'belum')
on conflict (anggota_id, bulan) do nothing;

-- ----------------------------------------------------------------------------
-- Struktur organisasi SKB 25 (bagan resmi sekolah, dari foto 2026-12-08).
-- Pembina di atas, Plt. Kepala SKB 25 di bawahnya, pengurus lain di bawah Kepala.
-- ----------------------------------------------------------------------------
with pembina as (
  insert into public.struktur (nama, jabatan, parent_id, deskripsi, urutan)
  values ('Ka. Sudin Pendidikan', 'Pembina', null, 'Pembina SKB 25', 1)
  returning id
),
plt as (
  insert into public.struktur (nama, jabatan, parent_id, deskripsi, urutan)
  select 'Tanti Rahayu, M.Pd', 'Plt. Kepala SKB 25', pembina.id, 'Pelaksana tugas Kepala SKB 25', 4 from pembina
  returning id
)
insert into public.struktur (nama, jabatan, parent_id, deskripsi, urutan)
select 'Kasi. PAUD dan DIKMAS', 'Pembina', null::uuid, 'Pembina SKB 25', 2
union all select 'Penilik PAUD dan DIKMAS', 'Pembina', null::uuid, 'Pembina SKB 25', 3
union all select 'Yosli Akbar, S.M', 'Urusan Tata Usaha', plt.id, 'Urusan tata usaha', 5 from plt
union all select 'Hari Fitriyawan', 'Urusan Tata Usaha', plt.id, 'Urusan tata usaha', 6 from plt
union all select 'Siti Nurjanah, S.Pd', 'Bidang Kurikulum', plt.id, 'Kelompok jabatan fungsional — bidang kurikulum', 7 from plt
union all select 'Andika Yudistira P, S.Pd', 'Bidang Kesiswaan', plt.id, 'Kelompok jabatan fungsional — bidang kesiswaan', 8 from plt
union all select 'Nunung Norhayati, S.E', 'Koordinator Humas', plt.id, 'Kelompok jabatan fungsional — koordinator humas', 9 from plt
union all select 'Lia Yulianti, S.Kom', 'Koordinator Paket A', plt.id, 'Kelompok jabatan fungsional — koordinator Paket A', 10 from plt
union all select 'Fariz Fadhlillah, S.Kom', 'Koordinator Paket B', plt.id, 'Kelompok jabatan fungsional — koordinator Paket B', 11 from plt
union all select 'Gilang Rahman P, S.Pd', 'Koordinator Paket C', plt.id, 'Kelompok jabatan fungsional — koordinator Paket C', 12 from plt
union all select 'Peserta Didik', 'Peserta Didik', plt.id, 'Peserta didik SKB 25 — Paket A, B, dan C', 13 from plt;

-- Akhir file 001_schema.sql
