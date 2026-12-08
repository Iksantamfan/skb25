import SectionShell from './SectionShell'
import { SectionHeading } from '../../components/sections/shared'

const BAGIAN: { judul: string; isi: string }[] = [
  {
    judul: 'Data apa yang kami simpan?',
    isi: 'Website ini hanya menyimpan data pengelola (admin, guru, dan tendik): alamat email dan peranmu. Siswa tidak punya akun di website ini — pengunjung biasa tidak diminta login dan tidak ada data mereka yang disimpan.',
  },
  {
    judul: 'Buat apa data itu dipakai?',
    isi: 'Supaya website tahu siapa yang boleh mengelola konten: mengunggah pengumuman, jadwal, materi, prestasi, dan galeri. Emailmu hanya dipakai untuk login, bukan untuk mengirim apa pun.',
  },
  {
    judul: 'Di mana data disimpan?',
    isi: 'Data disimpan di database website sekolah (Supabase) dan hanya dipakai di dalam website ini. Data tidak dijual, tidak dibagikan ke pihak lain, dan tidak dipakai untuk iklan.',
  },
  {
    judul: 'Apa yang dilihat pengunjung lain?',
    isi: 'Pengunjung hanya melihat isi website (pengumuman, jadwal, prestasi, galeri). Alamat email pengelola TIDAK PERNAH ditampilkan di halaman publik mana pun.',
  },
  {
    judul: 'Kalau aku mau berhenti?',
    isi: 'Minta admin sekolah untuk menonaktifkan akunmu. Setelah itu kamu tidak bisa login lagi.',
  },
  {
    judul: 'Ada pertanyaan?',
    isi: 'Hubungi admin sekolah. Kalau ada data yang kamu rasa keliru, beri tahu admin supaya diperbaiki.',
  },
]

/** Halaman publik "Kebijakan Privasi" — bahasa sederhana untuk warga sekolah. */
export default function PrivasiPage() {
  return (
    <SectionShell>
      <SectionHeading
        eyebrow="Kebijakan Privasi"
        title="Kebijakan Privasi"
        description="Yang website ini simpan tentang pengelolanya, buat apa, dan bagaimana cara berhenti — ditulis sejujurnya, tanpa bahasa hukum yang berbelit."
      />
      <div className="space-y-3">
        {BAGIAN.map((b) => (
          <article
            key={b.judul}
            className="rounded-3xl border border-white/60 bg-white/60 px-5 py-4 shadow-sm backdrop-blur"
          >
            <h2 className="text-base font-bold text-[var(--text)]">{b.judul}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
              {b.isi}
            </p>
          </article>
        ))}
      </div>
      <p className="mt-5 text-center text-xs text-[var(--text-muted)]">
        Terakhir diperbarui: 8 Desember 2026.
      </p>
    </SectionShell>
  )
}
