# DESIGN.md, Website SKB 25

Design Read: halaman publik yang terang dan santai seperti planning board
kelas, bukan dashboard, dengan foto asli kelas sebagai pembuka dan semua
info penting bisa dibaca tanpa login.

Dials: ENERGY 2 / RHYTHM 3 / MOTION 1.

## Token desain (dari referensi planning board)

- Latar halaman mint `#E8F7F5`, teks utama `#10262B`, teks redup `#3F5A60`.
- Font system-ui (-apple-system, SF Pro Display, Helvetica Neue, sans-serif).
- Judul halaman 34px, weight 700, letter-spacing -0.02em. Subjudul 15px muted.
  Label seksi 13px, weight 600, warna muted.
- Kartu kaca `.glass`: radius 28px, `rgba(255,255,255,.42)`,
  `blur(28px) saturate(180%)`, border `.5px rgba(255,255,255,.75)`,
  shadow `0 8px 32px rgba(31,60,80,.12)` plus inset highlight putih.
  Kartu kuning countdown `.glass-amber`: `rgba(250,204,21,.5)`, teks `#3B1D05`.
- Pemisah baris `.glass-divider`: `border-top .5px rgba(60,70,80,.2)`.
- Badge baru `.badge-baru`: `rgba(254,202,202,.9)`, teks `#7F1D1D`, pill 99px.
- Kolom konten max-w-2xl di tengah (desktop), full-width di HP.
  Jarak antar-seksi rapat dan konsisten, sekitar 48-64px.

## Keputusan besar

- Sistem desain kaca penuh (bukan kartu putih v2): semua kartu memakai
  `.glass` atau `.glass-amber` dari `src/index.css`, supaya builder lain
  tinggal memakai class yang sama.
- Latar ambient: 4 blob gradien pastel (teal, kuning, lavender, pink),
  blur 55px, melayang perlahan 18-26 detik, komponen
  `src/components/AmbientBackground.tsx`. Hormat prefers-reduced-motion.
- Efek sentuhan: tiap tap memunculkan ripple grain radial di titik sentuhan
  (noise SVG feTurbulence, scale-up dan fade-out sekitar 600ms, maks 6
  ripple bersamaan) dan suara pop lembut dari WebAudio (tanpa file audio,
  AudioContext dibuat malas saat gestur pertama). Tombol mute/unmute yang
  jelas di baris atas, state tersimpan di localStorage, default suara aktif
  tapi pelan. Komponen `src/components/TouchEffects.tsx`.
- Shell publik tanpa header sticky dan tanpa hamburger: baris atas kecil
  (logo "SKB 25" plus tombol "Masuk" ke /login) dan bottom nav pill kaca
  fixed di bawah (Beranda, Info, Jadwal, Tugas, Kas). Item Tugas hanya
  tampil kalau tabel tugas berisi minimal 1 baris (query count head saat
  mount). Konten diberi padding bawah supaya tidak tertutup nav.
- Landing single-scroll: judul "Satu Kelas, Banyak Cerita" DI LUAR foto,
  di atas foto, teks gelap di atas latar mint supaya terbaca sempurna.
  Foto `/foto-kelas.jpg` di dalam frame kaca aspect-video, tanpa crop paksa.
  Urutan seksi: Hero, Tentang, Countdown, Pengumuman, Wali Kelas, Struktur,
  Anggota, Jadwal, Piket, Galeri, Kas, Materi, Tugas.
- Splash gate dihapus total (file `Splash.tsx` dihapus): konten langsung
  tampil seperti referensi planning board.
- Pembatas emas GoldDivider dihapus dari semua pemakaian di file Builder A.
  Export-nya masih ada di `shared.tsx` sebagai pembatas netral supaya
  impor di seksi lain tidak rusak, dan akan dihapus setelah Builder C
  membersihkan pemakaiannya.
- Semua copy Bahasa Indonesia. Dark mode tidak ada. Tidak ada teks
  placeholder internal yang bocor ke pengunjung.

## Catatan untuk koordinator

- Judul "Satu Kelas, Banyak Cerita" saat ini dipakai dua kali: hero di
  `Landing.tsx` dan judul About di `src/components/sections/About.tsx`
  (milik Builder C, tidak saya ubah). Perlu diputuskan judul baru untuk
  About.
- Jarak antar-seksi masih didominasi padding internal tiap seksi
  (py-14 sampai py-20, milik builder lain). Supaya ritme 48-64px tercapai,
  padding itu perlu dirapikan di file seksi masing-masing.
