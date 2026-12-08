-- 004_site_settings_keys.sql
-- Semua teks konten publik website kelas jadi bisa diubah admin dari
-- dashboard Pengaturan. Satu key per teks; nilai awal = teks yang selama
-- ini hardcoded di kode (dibaca persis dari kode, bukan dikarang).
-- ON CONFLICT DO NOTHING: nilai yang sudah diubah Iksan (hero_title dll.)
-- tidak akan pernah ketimpa. Tabel + RLS sudah ada dari migrasi 003.

insert into public.site_settings (key, value) values
  -- Header / logo
  ('logo_nama', 'SKB 25'),
  ('logo_tagline', 'Sistem Informasi dan Management'),
  -- Tab browser
  ('site_title', 'Sanggar Kegiatan Belajar 25'),
  ('site_desc', 'Website SKB 25 PKBM: satu kelas, banyak cerita. Lihat pengumuman, jadwal pelajaran, piket, galeri, dan kas kelas.'),
  -- Caption foto hero Beranda
  ('hero_caption', 'Guru dan staf SKB 25'),
  -- Beranda: bagian Cari cepat / jalan pintas
  ('pintasan_eyebrow', 'Jalan Pintas'),
  ('pintasan_title', 'Cari cepat'),
  ('pintasan_desc', 'Semua info kelas ada halamannya sendiri, tinggal pencet.'),
  ('pintasan_anggota_desc', 'Kenalan sama 23 orang di kelas'),
  ('pintasan_jadwal_desc', 'Jadwal pelajaran minggu ini'),
  ('pintasan_presensi_desc', 'Absensi siswa harian'),
  ('pintasan_piket_desc', 'Siapa piket hari ini'),
  ('pintasan_kas_desc', 'Iuran dan pemasukan kelas'),
  ('pintasan_galeri_desc', 'Momen-momen kelas'),
  ('pintasan_materi_desc', 'Materi dan bank soal'),
  ('pintasan_tugas_desc', 'Tugas dan deadline'),
  ('pintasan_prestasi_desc', 'Prestasi siswa SKB 25'),
  ('pintasan_struktur_desc', 'Siapa mengurus apa'),
  -- Seksi Pengumuman
  ('pengumuman_eyebrow', 'Pengumuman'),
  ('pengumuman_title', 'Pengumuman'),
  ('pengumuman_desc', 'Info penting dari sekolah, terbaru di atas.'),
  -- Seksi Anggota ({jumlah} = jumlah siswa)
  ('anggota_eyebrow', 'Kenali Kami'),
  ('anggota_title', 'Anggota Kelas'),
  ('anggota_desc', '{jumlah} siswa, ketuk kartu untuk melihat detail.'),
  -- Seksi Jadwal
  ('jadwal_eyebrow', 'Jadwal Pelajaran'),
  ('jadwal_title', 'Jadwal Pelajaran'),
  ('jadwal_desc', 'Jadwal kegiatan belajar mingguan'),
  -- Seksi Piket
  ('piket_eyebrow', 'Jadwal Piket'),
  ('piket_title', 'Jadwal Piket Kebersihan'),
  ('piket_desc', 'Petugas kebersihan kelas harian'),
  -- Seksi Kas ({bulan} = nama bulan berjalan)
  ('kas_eyebrow', 'Kas Kelas'),
  ('kas_title', 'Kas Kelas'),
  ('kas_desc', 'Iuran bulan {bulan}, dihitung langsung dari catatan bendahara.'),
  -- Seksi Galeri
  ('galeri_eyebrow', 'Dokumentasi'),
  ('galeri_title', 'Galeri Kenangan'),
  ('galeri_desc', 'Momen bareng SKB 25, diabadikan apa adanya.'),
  ('galeri_caption_judul', 'SKB 25 di lapangan basket'),
  ('galeri_caption_desc', 'Foto kelas pertama yang masuk ke galeri.'),
  -- Seksi Materi
  ('materi_eyebrow', 'Materi dan Bank Soal'),
  ('materi_title', 'Materi dan Bank Soal'),
  ('materi_desc', 'Rangkuman, file, dan tautan belajar dari tiap mata pelajaran.'),
  -- Seksi Tugas
  ('tugas_eyebrow', 'Daftar Tugas'),
  ('tugas_title', 'Tugas dan Deadline'),
  ('tugas_desc', 'Tugas dari guru, diurutkan dari deadline yang paling dekat.'),
  -- Seksi Struktur
  ('struktur_eyebrow', 'Organisasi'),
  ('struktur_title', 'Struktur Organisasi'),
  ('struktur_desc', 'Struktur organisasi SKB 25, dari pembina sampai peserta didik.'),
  -- Seksi Ulangan
  ('ulangan_eyebrow', 'Countdown Ulangan'),
  ('ulangan_title', 'Ulangan Terdekat'),
  ('ulangan_desc', 'Supaya tidak ada yang kaget di hari H, ini ulangan yang paling dekat.'),
  -- Halaman Tentang
  ('tentang_eyebrow', 'Tentang Kami'),
  ('tentang_title', 'Tentang SKB 25'),
  ('tentang_desc', 'Kenalan dulu sama SKB 25, kelas yang isinya rame dan nggak pernah sepi.'),
  ('tentang_paragraf_1', 'Kami SKB 25, satu kelas dengan karakter masing-masing. Ada yang rajin, ada yang hobi tidur di kelas, semuanya ada di sini. Website ini arsip kita sendiri, tempat nyimpen pengumuman, jadwal, dan semua momen yang bikin kita ketawa bareng.'),
  ('tentang_paragraf_2', 'Dipimpin oleh {nama}, Plt. Kepala SKB 25.'),
  ('stat_siswa', '187'),
  ('stat_siswa_a', '49'),
  ('stat_siswa_b', '60'),
  ('stat_siswa_c', '78'),
  ('stat_pendidik', '6'),
  ('stat_tendik', '3'),
  ('stat_kepala', '1'),
  -- Seksi Wali Kelas
  ('walikelas_eyebrow', 'Pembimbing Kelas'),
  ('walikelas_title', 'Wali Kelas Kita'),
  ('walikelas_desc', 'Yang mengurus kelas ini dari absen sampai kas.'),
  -- Footer
  ('footer_nama', 'SKB 25 - SANGGAR KEGIATAN BELAJAR 25'),
  ('footer_bantuan', 'Sistem Informasi dan Management SKB 25')
on conflict (key) do nothing;
