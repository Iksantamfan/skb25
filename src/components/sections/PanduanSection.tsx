import type { ReactNode } from 'react'
import {
  AlarmClock,
  BookOpen,
  Brush,
  CalendarDays,
  Camera,
  CheckCircle2,
  GraduationCap,
  Home,
  Images,
  Info,
  LayoutGrid,
  ListChecks,
  Megaphone,
  Music,
  Network,
  Send,
  Smartphone,
  User,
  Users,
  Wallet,
} from 'lucide-react'
import { SectionHeading } from './shared'

const HALAMAN = [
  { icon: Home, nama: 'Beranda', isi: 'Pengumuman terbaru, hitung mundur ulangan, dan jalan pintas.' },
  { icon: Megaphone, nama: 'Pengumuman', isi: 'Semua info penting dari kelas.' },
  { icon: Users, nama: 'Anggota', isi: 'Daftar 23 anak kelas. Klik kartu buat lihat profil dan lagu favorit.' },
  { icon: CalendarDays, nama: 'Jadwal', isi: 'Jadwal pelajaran per hari, lengkap sama jamnya.' },
  { icon: Brush, nama: 'Piket', isi: 'Jadwal piket kebersihan per hari.' },
  { icon: Wallet, nama: 'Kas', isi: 'Saldo kas, pemasukan, pengeluaran, dan status iuran.' },
  { icon: Images, nama: 'Galeri', isi: 'Foto-foto kegiatan kelas.' },
  { icon: BookOpen, nama: 'Materi', isi: 'Materi pelajaran dan soal latihan.' },
  { icon: ListChecks, nama: 'Tugas', isi: 'Daftar tugas dan deadline-nya.' },
  { icon: Network, nama: 'Struktur', isi: 'Struktur kelas: ketua, sekretaris, bendahara, dan lainnya.' },
  { icon: AlarmClock, nama: 'Ulangan', isi: 'Jadwal ulangan dan hitung mundurnya.' },
  { icon: GraduationCap, nama: 'Tentang', isi: 'Tentang kelas dan wali kelas.' },
]

function Langkah({
  nomor,
  judul,
  children,
}: {
  nomor: number
  judul: string
  children: ReactNode
}) {
  return (
    <li className="glass flex gap-3.5 px-4 py-4 sm:px-5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--teal-solid)] text-base font-extrabold text-white">
        {nomor}
      </span>
      <div>
        <p className="font-display text-base font-bold text-[var(--text)]">{judul}</p>
        <div className="mt-1 text-sm leading-relaxed text-[var(--text-muted)]">{children}</div>
      </div>
    </li>
  )
}

export default function PanduanSection() {
  return (
    <section id="panduan" className="py-6 text-[var(--text)] sm:py-8">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHeading
          eyebrow="Panduan"
          title="Cara Pakai Website Kelas"
          description="Buat anak SKB 25: cara buka website, cari info kelas, dan cara ngisi profil sendiri. Nggak perlu login."
        />

        {/* Daftar isi */}
        <div className="glass mb-6 flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:gap-4">
          <p className="font-display text-base font-bold">Isi panduan:</p>
          <div className="flex flex-wrap gap-2">
            <a
              href="#cara-pakai"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--teal-solid)] px-4 py-2 text-sm font-semibold text-white"
            >
              <Smartphone className="h-4 w-4" aria-hidden="true" />
              1. Cara Pakai Website
            </a>
            <a
              href="#isi-profil"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/70 px-4 py-2 text-sm font-semibold text-[var(--teal)] shadow-sm"
            >
              <User className="h-4 w-4" aria-hidden="true" />
              2. Cara Isi Profil
            </a>
          </div>
        </div>

        {/* Bagian 1: cara pakai website */}
        <div id="cara-pakai" className="scroll-mt-28">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--teal-solid)] text-white">
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="font-display text-2xl font-extrabold">1. Cara Pakai Website</h2>
          </div>
          <ol className="grid gap-3 lg:grid-cols-2">
            <Langkah nomor={1} judul="Buka skb25.my.id">
              Buka browser di HP (Chrome atau Safari), ketik{' '}
              <span className="font-semibold text-[var(--text)]">skb25.my.id</span>. Nggak perlu
              login, nggak perlu install aplikasi apa pun.
            </Langkah>
            <Langkah nomor={2} judul="Simpan ke layar utama (opsional)">
              Biar gampang dibuka lain kali: di Safari, tap tombol Bagikan lalu &ldquo;Tambah ke
              Layar Utama&rdquo;. Di Chrome, tap titik tiga lalu &ldquo;Tambah ke Layar
              Utama&rdquo;. Website-nya jadi ter-install kayak aplikasi: ada ikon di HP dan
              dibuka fullscreen.
            </Langkah>
            <Langkah nomor={3} judul="Pindah halaman lewat menu">
              Di HP, menu bawah ada Beranda, Info, Jadwal, Kas, dan tombol Menu buat semua
              halaman. Di laptop atau komputer, menunya ada di atas.
            </Langkah>
            <Langkah nomor={4} judul="Login admin lewat link langsung">
              Nggak ada tombol &ldquo;Masuk&rdquo; di website ini — login admin cuma lewat
              link langsung <span className="font-semibold text-[var(--text)]">skb25.my.id/login</span>.
              Anak kelas nggak perlu login buat lihat semua isi website.
            </Langkah>
            <Langkah nomor={5} judul="Aktifkan notifikasi info baru">
              Tap ikon lonceng di atas (di sebelah ikon cari), lalu tap &ldquo;Aktifkan
              notifikasi&rdquo;. Kalau ada pengumuman baru, HP kamu dapat notifikasi. Di
              iPhone, pasang dulu website-nya ke layar utama (langkah 2) baru notifikasi bisa
              diaktifkan.
            </Langkah>
          </ol>

          <h3 className="mb-3 mt-6 flex items-center gap-2 font-display text-lg font-bold">
            <LayoutGrid className="h-5 w-5 text-[var(--teal)]" aria-hidden="true" />
            Isi tiap halaman
          </h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {HALAMAN.map((item) => {
              const Icon = item.icon
              return (
                <div key={item.nama} className="glass px-4 py-4">
                  <p className="flex items-center gap-2 font-display text-base font-bold">
                    <Icon className="h-5 w-5 text-[var(--teal)]" aria-hidden="true" />
                    {item.nama}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--text-muted)]">{item.isi}</p>
                </div>
              )
            })}
          </div>

          <div className="glass mt-4 flex gap-3 px-4 py-4">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-[var(--teal)]" aria-hidden="true" />
            <p className="text-sm leading-relaxed text-[var(--text-muted)]">
              Kalau ada info yang salah atau ketinggalan (jadwal berubah, pengumuman baru,
              tugas baru), kabarin Iksan. Cuma admin yang bisa ubah isi website.
            </p>
          </div>
        </div>

        {/* Bagian 2: cara isi profil */}
        <div id="isi-profil" className="mt-10 scroll-mt-28">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--teal-solid)] text-white">
              <User className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="font-display text-2xl font-extrabold">2. Cara Isi Profil Sendiri</h2>
          </div>
          <p className="mb-4 text-sm leading-relaxed text-[var(--text-muted)] sm:text-base">
            Profil tiap anak kelas tampil di halaman Anggota. Klik kartu nama buat lihat foto,
            bio, lagu favorit, dan sosmed. Buat ngisi atau ubah profil, kirim datanya ke Iksan
            lewat WA — nanti Iksan yang masukin ke website.
          </p>
          <ol className="grid gap-3 lg:grid-cols-2">
            <Langkah nomor={1} judul="Siapin foto diri">
              <span className="flex items-start gap-1.5">
                <Camera className="mt-0.5 h-4 w-4 shrink-0 text-[var(--teal)]" aria-hidden="true" />
                Foto terbaru dari galeri HP, muka kelihatan jelas, nggak blur. Kirim sebagai
                foto biasa (bukan file dokumen) biar kualitasnya bagus.
              </span>
            </Langkah>
            <Langkah nomor={2} judul="Tulis bio singkat">
              1–2 kalimat tentang kamu: hobi, cita-cita, atau kalimat bebas. Contoh: &ldquo;Suka
              main gitar dan futsal.&rdquo;
            </Langkah>
            <Langkah nomor={3} judul="Pilih lagu favorit">
              <span className="flex items-start gap-1.5">
                <Music className="mt-0.5 h-4 w-4 shrink-0 text-[var(--teal)]" aria-hidden="true" />
                Kirim judul lagu + nama penyanyinya. Lagu ini yang tampil di profil kamu dan
                bisa diputar preview-nya.
              </span>
            </Langkah>
            <Langkah nomor={4} judul="Instagram dan TikTok (opsional)">
              Kirim username IG dan/atau TikTok kamu. Boleh dikosongin kalau nggak punya atau
              nggak mau ditampilin.
            </Langkah>
            <Langkah nomor={5} judul="Kirim semuanya ke Iksan lewat WA">
              <span className="flex items-start gap-1.5">
                <Send className="mt-0.5 h-4 w-4 shrink-0 text-[var(--teal)]" aria-hidden="true" />
                Pakai format ini biar gampang disalin:
              </span>
              <span className="mt-2 block rounded-xl bg-white/70 px-3 py-2 font-mono text-[13px] leading-relaxed text-[var(--text)]">
                Nama: [nama kamu]
                <br />
                Bio: [bio singkat]
                <br />
                Lagu: [judul — penyanyi]
                <br />
                IG: [username]
                <br />
                TikTok: [username]
                <br />
                + kirim foto kamu
              </span>
            </Langkah>
            <Langkah nomor={6} judul="Cek hasilnya di halaman Anggota">
              <span className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--teal)]" aria-hidden="true" />
                Setelah Iksan masukin, buka halaman Anggota dan klik kartu nama kamu. Kalau ada
                yang mau diubah (ganti foto, ganti lagu, ubah bio), kirim lagi ke Iksan.
              </span>
            </Langkah>
          </ol>

          <div className="glass mt-4 flex gap-3 px-4 py-4">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-[var(--teal)]" aria-hidden="true" />
            <p className="text-sm leading-relaxed text-[var(--text-muted)]">
              <span className="font-semibold text-[var(--text)]">Penting:</span> website ini
              publik — siapa aja bisa buka. Jadi jangan kirim foto atau info yang nggak mau
              dilihat orang lain. Foto, bio, lagu, dan sosmed kamu bakal tampil di halaman
              Anggota buat semua pengunjung.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
