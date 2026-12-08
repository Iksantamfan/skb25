// Regenerasi public/llms.txt dan public/llms-full.txt dari data publik live.
// Hanya membaca data PUBLIK lewat anon key (jadwal, pengumuman, tugas,
// galeri, nama anggota). TIDAK PERNAH mengambil email, nomor HP, status
// kas per siswa, atau data login apa pun.
// Jalankan: node scripts/generate-llms.mjs
//   (membaca VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY dari .env)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC = path.join(ROOT, 'public')

function bacaEnv() {
  const env = {}
  for (const f of ['.env']) {
    const p = path.join(ROOT, f)
    if (!fs.existsSync(p)) continue
    for (const baris of fs.readFileSync(p, 'utf8').split('\n')) {
      const m = baris.match(/^([A-Z0-9_]+)=(.*)$/)
      if (m) env[m[1]] = m[2].trim()
    }
  }
  return {
    url: process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL,
    anon: process.env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY,
  }
}

// Struktur kelas (peran) — data dokumentasi kelas, jarang berubah.
// Nama anggota diambil live dari profiles; peran dipetakan dari sini.
const PERAN = {
  'Imam Cahyadi': 'Ketua Kelas',
  Satiman: 'Wakil Ketua Kelas',
  'Dafa Subhan': 'Sekretaris',
  'Zahrotul Sita': 'Sekretaris',
  'Khanza Nurul Aulia': 'Bendahara',
  'Padma Regina Putri': 'Bendahara',
  'Abdul Aziz Agoestian': 'Tim Media',
  'Abil Raifi Pramana': 'Tim Media',
  'Habil El Fachri': 'Kebersihan',
  'Ahmad Romadhon': 'Kebersihan',
  'Iksan Maulana': 'Keamanan, Pembuat Website',
  'Jericho Marvel Bintara': 'Keamanan',
  'Fariz Fadhlillah': 'Wali Kelas',
}
// Nama tampilan di DB bisa berbeda dari nama lengkap dokumentasi.
const NAMA_TAMPIL = {
  'odon kalcer': 'Ahmad Romadhon',
  'Septa Hafidz': 'Septa Hafidz',
}

const HARI = { 1: 'Senin', 2: 'Selasa', 3: 'Rabu', 4: 'Kamis', 5: 'Jumat', 6: 'Sabtu', 7: 'Minggu' }

async function ambil(base, tabel, query) {
  const r = await fetch(`${base}/rest/v1/${tabel}?${query}`, {
    headers: { apikey: globalThis.__anon, Authorization: `Bearer ${globalThis.__anon}` },
  })
  if (!r.ok) throw new Error(`REST ${tabel} gagal: ${r.status}`)
  return r.json()
}

function potongJam(j) {
  return String(j || '').slice(0, 5)
}

async function main() {
  const { url, anon } = bacaEnv()
  if (!url || !anon) throw new Error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY tidak ditemukan di .env')
  globalThis.__anon = anon
  const base = url.replace(/\/$/, '')
  const [jadwal, pengumuman, tugasSemua, galeri, profil] = await Promise.all([
    ambil(base, 'jadwal_pelajaran', 'select=hari,jam_mulai,jam_selesai,mapel,guru&order=hari.asc,jam_mulai.asc'),
    ambil(base, 'pengumuman', 'select=judul,isi&order=created_at.desc'),
    ambil(base, 'tugas', 'select=judul,mapel,deadline,diarsipkan&order=deadline.asc'),
    ambil(base, 'galeri', 'select=judul'),
    ambil(base, 'profiles', 'select=nama&order=nama.asc'),
  ])
  // Hanya tugas yang TIDAK diarsipkan (yang diarsipkan Iksan saat tes tidak tampil).
  const tugas = tugasSemua.filter((t) => t.diarsipkan !== true)

  const tanggal = new Date().toISOString().slice(0, 10)
  // Wali Kelas BUKAN siswa: tidak masuk daftar siswa (tetap 23) dan tidak
  // dihitung di piket Jumat ("semua 23 siswa"). Dia tetap disebut sebagai
  // wali kelas di teks template llms.
  const namaSiswa = profil
    .map((p) => NAMA_TAMPIL[p.nama] || p.nama)
    .filter((nama) => PERAN[nama] !== 'Wali Kelas' && nama !== 'Fariz Fadhlillah')
  const peran = (nama) => PERAN[nama] || 'Anggota'

  // --- jadwal per hari (gabung slot berurutan yang mapel+gurunya sama) ---
  const perHari = {}
  for (const j of jadwal) {
    const h = HARI[j.hari] || `Hari ${j.hari}`
    perHari[h] = perHari[h] || []
    const guru = j.guru ? (j.mapel.includes('(') ? ` — ${j.guru}` : ` (${j.guru})`) : ''
    const slot = { label: `${j.mapel}${guru}`, mulai: potongJam(j.jam_mulai), selesai: potongJam(j.jam_selesai) }
    const terakhir = perHari[h][perHari[h].length - 1]
    if (terakhir && terakhir.label === slot.label && terakhir.selesai === slot.mulai) {
      terakhir.selesai = slot.selesai
    } else {
      perHari[h].push(slot)
    }
  }
  const jadwalTeks = Object.entries(perHari)
    .map(([h, isi]) => {
      const tambahan = h === 'Jumat' ? ` (piket Jumat: semua ${namaSiswa.length} siswa)` : ''
      return `- ${h}: ${isi.map((s) => `${s.label} ${s.mulai}–${s.selesai}`).join('; ')}.${tambahan}`
    })
    .join('\n')

  const pengumumanTeks =
    pengumuman.length === 0
      ? '- (Tidak ada pengumuman aktif saat ini.)'
      : pengumuman.map((p) => `- ${p.judul} — ${p.isi}`).join('\n')

  const tugasTeks =
    tugas.length === 0
      ? '- (Tidak ada tugas aktif saat ini.)'
      : tugas
          .map((t) => `- ${t.judul} (${t.mapel}) — tenggat ${String(t.deadline || '').slice(0, 10)}.`)
          .join('\n')

  const daftarSiswa = namaSiswa.map((n, i) => `${i + 1}. ${n} — ${peran(n)}`).join('\n')

  const llms = `# SKB25 — Website Kelas 10 SKB

> Website resmi SKB25 (kelas 10) di SKB, dibuat oleh Iksan Maulana.
> Berisi pengumuman, jadwal pelajaran, piket, kas kelas, tugas, materi,
> galeri foto, struktur kelas, dan polling. Dipakai oleh ${namaSiswa.length} siswa sekelas.
> Wali kelas: Fariz Fadhlillah, S.Kom. Slogan kelas:
> "Kelas 10, We Can Grow Up Together".

## Halaman publik

- [Beranda](https://skb25.my.id/): Ringkasan kelas, pengumuman terbaru, dan jalan pintas ke semua halaman.
- [Pengumuman](https://skb25.my.id/pengumuman): Pengumuman resmi kelas dari pengurus.
- [Anggota](https://skb25.my.id/anggota): Daftar ${namaSiswa.length} siswa SKB25 beserta peran dan profilnya.
- [Jadwal](https://skb25.my.id/jadwal): Jadwal pelajaran mingguan, Senin–Jumat.
- [Piket](https://skb25.my.id/piket): Jadwal piket kebersihan kelas harian.
- [Kas](https://skb25.my.id/kas): Iuran kas kelas Rp20.000 per bulan per siswa, dengan status Belum/Cicil/Lunas.
- [Galeri](https://skb25.my.id/galeri): Foto-foto kegiatan kelas.
- [Materi](https://skb25.my.id/materi): Materi pelajaran yang dibagikan pengurus.
- [Tugas](https://skb25.my.id/tugas): Daftar tugas kelas beserta tenggatnya.
- [Struktur](https://skb25.my.id/struktur): Struktur organisasi kelas.
- [Ulangan](https://skb25.my.id/ulangan): Jadwal ulangan dan pengingatnya.
- [Acara](https://skb25.my.id/acara): Acara dan kegiatan kelas.
- [Kuis](https://skb25.my.id/kuis): Kuis online dengan penilaian otomatis.
- [SKB25 AI](https://skb25.my.id/ai): Asisten AI kelas — tanya materi dan PR (tamu boleh tanya info umum; data pribadi butuh login Google).
- [Tentang](https://skb25.my.id/tentang): Tentang kelas dan website ini.
- [Panduan](https://skb25.my.id/panduan): Panduan memakai website dan memasang aplikasi (PWA).
- [Layar](https://skb25.my.id/layar): Tampilan layar kelas.
- [Presentasi](https://skb25.my.id/presentasi): Status presentasi kelompok per mata pelajaran.
- [Kritik & Saran](https://skb25.my.id/kritik-saran): Kotak kritik dan saran untuk kelas.
- [Privasi](https://skb25.my.id/privasi): Kebijakan privasi website.

## Struktur kelas

- Ketua Kelas: Imam Cahyadi
- Wakil Ketua Kelas: Satiman
- Sekretaris: Dafa Subhan, Zahrotul Sita
- Bendahara: Khanza Nurul Aulia, Padma Regina Putri
- Tim Media: Abdul Aziz Agoestian, Abil Raifi Pramana
- Kebersihan: Habil El Fachri, Ahmad Romadhon
- Keamanan: Iksan Maulana, Jericho Marvel Bintara
- Pembuat website: Iksan Maulana

## Halaman yang TIDAK publik

Halaman berikut butuh login Google dan tidak tercantum di file ini:
dashboard admin/pengurus, halaman login, pilih nama, dan profil pribadi.

## Optional

- [Versi lengkap (llms-full.txt)](https://skb25.my.id/llms-full.txt): Ringkasan lengkap dengan jadwal pelajaran per hari, pengumuman aktif, tugas aktif, dan daftar lengkap ${namaSiswa.length} siswa.
- [Peta situs (sitemap.xml)](https://skb25.my.id/sitemap.xml): Daftar semua halaman publik.
`

  const llmsFull = `# SKB25 — Website Kelas 10 SKB (versi lengkap)

> Website resmi SKB25 (kelas 10) di SKB, dibuat oleh Iksan Maulana.
> Berisi pengumuman, jadwal pelajaran, piket, kas kelas, tugas, materi,
> galeri foto, struktur kelas, dan polling. Dipakai oleh ${namaSiswa.length} siswa sekelas.
> Wali kelas: Fariz Fadhlillah, S.Kom. Slogan kelas:
> "Kelas 10, We Can Grow Up Together".
> Data di bawah ini diambil dari website per ${tanggal}.
> Halaman yang butuh login (dashboard, login, pilih nama, profil pribadi)
> tidak tercantum di sini.

## Tentang kelas

SKB25 adalah kelas 10 di SKB (Sanggar Kegiatan Belajar) dengan
${namaSiswa.length} siswa. Website ini adalah inisiatif siswa sendiri dan sudah disetujui
wali kelas. Fungsinya bukan sekadar brosur: kelas memakai website ini untuk
mencatat kas, tugas, pengumuman, jadwal, dan polling.

## Struktur kelas

- Wali Kelas: Fariz Fadhlillah, S.Kom.
- Ketua Kelas: Imam Cahyadi
- Wakil Ketua Kelas: Satiman
- Sekretaris: Dafa Subhan, Zahrotul Sita
- Bendahara: Khanza Nurul Aulia, Padma Regina Putri
- Tim Media: Abdul Aziz Agoestian, Abil Raifi Pramana
- Kebersihan: Habil El Fachri, Ahmad Romadhon
- Keamanan: Iksan Maulana, Jericho Marvel Bintara
- Pembuat website: Iksan Maulana

## Daftar ${namaSiswa.length} siswa

${daftarSiswa}

## Jadwal pelajaran

${jadwalTeks}
- Pulang: 15.00 (Senin–Kamis).

## Kas kelas

Iuran Rp20.000 per bulan per siswa. Status per siswa: Belum, Cicil, atau
Lunas. Bendahara mencatat pembayaran; riwayat per siswa dan laporan
tersedia di halaman kas. (Status bayar per siswa tidak ditulis di sini.)

## Pengumuman aktif

${pengumumanTeks}

## Tugas aktif

${tugasTeks}

## Galeri

${galeri.length} foto kegiatan kelas, termasuk foto kelas bersama dan foto Hari Pahlawan.

## Fitur lain

- Polling kelas: satu suara per akun Google yang sudah login.
- Presentasi: status kelompok presentasi per mata pelajaran (IPA, PPKn);
  kelompok yang tampil mengubah statusnya sendiri dari halaman publik.
- Materi: materi pelajaran yang dibagikan pengurus.
- Kritik & Saran: kotak masukan, bisa bernama atau anonim.
- Login: semua siswa login dengan akun Google masing-masing; peran
  (ketua/sekretaris/bendahara) menentukan apa yang bisa diubah.
- Aplikasi: website bisa dipasang sebagai aplikasi (PWA) dari Safari/Chrome
  dan mengirim notifikasi pengingat tugas.

## Halaman publik

- Beranda: https://skb25.my.id/
- Pengumuman: https://skb25.my.id/pengumuman
- Anggota: https://skb25.my.id/anggota
- Jadwal: https://skb25.my.id/jadwal
- Piket: https://skb25.my.id/piket
- Kas: https://skb25.my.id/kas
- Galeri: https://skb25.my.id/galeri
- Materi: https://skb25.my.id/materi
- Tugas: https://skb25.my.id/tugas
- Struktur: https://skb25.my.id/struktur
- Ulangan: https://skb25.my.id/ulangan
- Acara: https://skb25.my.id/acara
- Kuis: https://skb25.my.id/kuis
- SKB25 AI: https://skb25.my.id/ai
- Tentang: https://skb25.my.id/tentang
- Panduan: https://skb25.my.id/panduan
- Layar: https://skb25.my.id/layar
- Presentasi: https://skb25.my.id/presentasi
- Kritik & Saran: https://skb25.my.id/kritik-saran
- Privasi: https://skb25.my.id/privasi
`

  fs.writeFileSync(path.join(PUBLIC, 'llms.txt'), llms)
  fs.writeFileSync(path.join(PUBLIC, 'llms-full.txt'), llmsFull)
  console.log(`OK: llms.txt + llms-full.txt ditulis (${namaSiswa.length} siswa, ${jadwal.length} slot jadwal, ${pengumuman.length} pengumuman, ${tugas.length} tugas, ${galeri.length} foto)`)
}

main().catch((e) => {
  console.error('GAGAL:', e.message)
  process.exit(1)
})
