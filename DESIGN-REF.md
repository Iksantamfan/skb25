# DESIGN-REF — Referensi Planning Board Website Kelas

Sumber: `~/workspace/user/files/Planning_board_website_kelas.html` (bundler, 6 halaman).
Template mentah (sudah diekstrak, baca ini dulu):
`~/workspace/skb25-website/.ref-planning-board/p1-Beranda.html`
`~/workspace/skb25-website/.ref-planning-board/p2-Pengumuman.html`
`~/workspace/skb25-website/.ref-planning-board/p3-Jadwal.html`
`~/workspace/skb25-website/.ref-planning-board/p4-Tugas.html`
`~/workspace/skb25-website/.ref-planning-board/p5-Kas kelas.html`
`~/workspace/skb25-website/.ref-planning-board/p6-Anggota kelas.html`

PENTING: data di referensi itu DUMMY (Alya, Bima, Citra, 32 siswa, Fisika/Kimia,
kas Rp450.000). Jangan pakai datanya. Pakai data asli Supabase kelas Iksan.

## Token desain (persis dari referensi)

- Latar halaman: mint `#E8F7F5`; teks utama `#10262B`; teks redup `#3F5A60`.
- Font: system-ui (-apple-system, SF Pro Display, Helvetica Neue, sans-serif).
- Judul halaman: 34px, weight 700, letter-spacing -0.02em. Subjudul: 15px muted.
- Label seksi: 13px, weight 600, warna muted.
- Kartu kaca (glass): `border-radius: 28px; background: rgba(255,255,255,.42);
  backdrop-filter: blur(28px) saturate(180%); border: .5px solid
  rgba(255,255,255,.75); box-shadow: 0 8px 32px rgba(31,60,80,.12),
  inset 0 1px 0 rgba(255,255,255,.85)`.
- Kartu highlight kuning (countdown): `background: rgba(250,204,21,.5)`,
  teks `#3B1D05`. Chip angka di dalamnya: `rgba(255,255,255,.6)`,
  radius 16px, angka 24px bold.
- Blob gradien latar (animasi lambat): lingkaran blur 55px —
  teal `#2DD4BF` opacity .7, kuning `#FDE047` opacity .75,
  lavender `#A78BFA` opacity .55, pink `#F9A8D4` opacity .5.
  Keyframes: translate + scale, durasi 18-26s, ease-in-out infinite alternate.
  Wajib hormati `prefers-reduced-motion` (matikan animasi).
- Pemisah baris: `border-top: .5px solid rgba(60,70,80,.2)`.
- Badge "baru": `background: rgba(254,202,202,.9); color: #7F1D1D`,
  pill radius 99px, 12px, weight 600.
- Bottom nav (pill kaca): radius 99px, glass yang sama, padding 5px,
  tombol flex-1, min-height 44px, font 12px weight 600.
  Aktif: `background: rgba(255,255,255,.85); color: #0F766E`,
  shadow kecil. Nonaktif: transparan, teks muted.
  Item: Beranda / Info / Jadwal / Tugas / Kas.
- Kartu anggota: grid 2 kolom, kartu kaca, avatar lingkaran 58px warna solid
  (teal `#0F766E`, ungu `#6D28D9`, oranye `#C2410C`, biru `#1D4ED8`),
  inisial putih 24px, nama 15px weight 600, jabatan 12px muted.
  Subjudul halaman anggota: "N siswa, ketuk kartu untuk membalik".
- Ritme referensi: padding layar 28px 16px 14px, gap antar-kartu 12px.
  Untuk situs nyata: kolom konten max-w-2xl di tengah (desktop),
  full-width di HP; jarak antar-seksi rapat dan konsisten (~48-64px).

## Layout per halaman referensi

- Beranda: judul + tanggal, kartu kuning countdown ulangan, kartu Pengumuman
  (baris-baris), kartu Jadwal hari ini (baris-baris), bottom nav.
- Pengumuman: "Terbaru di atas", bagian Disematkan (pinned) + Lainnya (baris).
- Jadwal: pil hari Sen-Sel-Rab-Kam-Jum (hari ini disorot), baris jadwal
  (jam + mapel + ruang, badge "sekarang" untuk yang sedang berjalan),
  kartu "Piket hari ini".
- Tugas: urut deadline terdekat, chip (besok / 3 hari / selesai),
  kartu countdown ulangan di bawah.
- Kas kelas: "Saldo sekarang" besar, "Status bayar bulan ini"
  (baris nama + jumlah + pil lunas/belum).
- Anggota kelas: grid 2 kolom kartu kaca seperti di atas.

## Aturan tambahan (arahan Iksan 2026-11-19)

1. Background beranimasi: blob pastel melayang/bergeser PERLAHAN (20-30 detik,
   opacity rendah, tidak mengganggu keterbacaan). Hormati
   prefers-reduced-motion.
2. Efek sentuhan: tiap tap di halaman memunculkan noise/grain lembut di titik
   sentuhan (ripple grain radial, muncul lalu memudar ~600ms, halus,
   tidak menutupi konten). Canvas overlay atau elemen CSS, ringan, tidak lag.
3. Suara sentuhan: tiap tap memutar suara lembut (pop/chime halus, volume
   kecil), sintesis WebAudio API saja (tanpa file audio), HANYA setelah
   gestur pengguna (tanpa autoplay). Wajib ada tombol mute/unmute yang jelas
   di navbar. Volume kecil.

Ketiganya untuk landing publik. Jangan merusak performa/keterbacaan.
