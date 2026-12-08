// Bagikan ke WhatsApp (v10.38): pesan + URL wa.me untuk pengumuman & tugas.
//
// Murni share link — dibuka user di tab/aplikasi baru, user yang memilih
// sendiri grup WA kelasnya. Tanpa WhatsApp API, tanpa group ID, tanpa
// kirim otomatis. Isi pesan hanya data yang memang sudah tampil di
// halaman publik (judul, isi, mapel, deadline) — tidak ada data sensitif
// (email, no_hp, kas) yang ikut ke dalam pesan.

export const URL_SITUS_KELAS = 'https://skb25.my.id'

/** Isi/deskripsi dipotong supaya pesan WA tetap ringkas. */
const MAKS_ISI_PESAN = 300

/** Potong teks panjang (rapikan spasi dulu); teks pendek dikembalikan utuh. */
export function potongTeks(teks: string, maks: number = MAKS_ISI_PESAN): string {
  const rapi = teks.replace(/\s+/g, ' ').trim()
  if (rapi.length <= maks) return rapi
  return `${rapi.slice(0, maks).trimEnd()}…`
}

/** Deadline ISO -> "Senin, 15 Desember 2026, pukul 10.00 WIB". */
export function formatDeadlineWIB(deadlineIso: string): string {
  const d = new Date(deadlineIso)
  if (Number.isNaN(d.getTime())) return deadlineIso
  const tanggal = d.toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const jam = d.toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
  })
  return `${tanggal}, pukul ${jam} WIB`
}

/** Pesan WA untuk satu pengumuman. */
export function pesanPengumuman(pengumuman: { judul: string; isi: string }): string {
  return [
    '📢 Pengumuman SKB 25',
    '',
    pengumuman.judul.trim(),
    '',
    potongTeks(pengumuman.isi),
    '',
    'Lihat di website kelas:',
    `${URL_SITUS_KELAS}/pengumuman`,
  ].join('\n')
}

/** Pesan WA untuk satu tugas (mapel + deadline selalu ikut). */
export function pesanTugas(tugas: {
  judul: string
  mapel: string
  deadline: string
  deskripsi?: string | null
}): string {
  const baris = [
    '📝 Tugas SKB 25',
    '',
    tugas.judul.trim(),
    '',
    `Mapel: ${tugas.mapel.trim()}`,
    `Deadline: ${formatDeadlineWIB(tugas.deadline)}`,
  ]
  if (tugas.deskripsi?.trim()) {
    baris.push('', potongTeks(tugas.deskripsi))
  }
  baris.push('', 'Lihat di website kelas:', `${URL_SITUS_KELAS}/tugas`)
  return baris.join('\n')
}

/** URL wa.me siap dibuka — pesan di-encode utuh dengan encodeURIComponent. */
export function urlBagikanWA(pesan: string): string {
  return `https://wa.me/?text=${encodeURIComponent(pesan)}`
}
