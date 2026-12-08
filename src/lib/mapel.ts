// Daftar mata pelajaran untuk dropdown filter Tugas/Materi.
// Sumber utama: jadwal_pelajaran (semua mapel yang memang diajar di kelas),
// digabung dengan mapel yang muncul di data tugas/materi (jaga-jaga ada
// mapel di luar jadwal). Bukan-mapel (istirahat, MBG, pembiasaan) dibuang.
const BUKAN_MAPEL = new Set(['istirahat', 'istirahat & makan mbg', 'makan mbg', 'pembiasaan & pemberdayaan'])

export function gabungDaftarMapel(...daftar: (string | null | undefined)[][]): string[] {
  const semua = new Set<string>()
  for (const list of daftar) {
    for (const mentah of list) {
      const nama = (mentah ?? '').trim()
      if (!nama) continue
      if (BUKAN_MAPEL.has(nama.toLowerCase())) continue
      semua.add(nama)
    }
  }
  return [...semua].sort((a, b) => a.localeCompare(b, 'id-ID'))
}
