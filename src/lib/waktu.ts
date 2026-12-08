// Helper tanggal dan jam zona Asia/Jakarta (WIB).
// Semua tanggal "hari ini" di website kelas memakai zona ini, bukan zona
// perangkat, supaya konsisten untuk semua pengunjung.

const ZONA = 'Asia/Jakarta'

/** Tanggal hari ini di WIB, format 'YYYY-MM-DD'. */
export function tanggalHariIniWIB(): string {
  const bagian = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const ambil = (t: string) => bagian.find((p) => p.type === t)?.value ?? ''
  return `${ambil('year')}-${ambil('month')}-${ambil('day')}`
}

/** Hari dalam minggu di WIB: 0 = Minggu, 1 = Senin, ..., 6 = Sabtu. */
export function hariMingguWIB(): number {
  const [y, m, d] = tanggalHariIniWIB().split('-').map(Number)
  return new Date(y, m - 1, d).getDay()
}

/** Jam dan menit sekarang di WIB. */
export function jamMenitWIB(): { jam: number; menit: number } {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONA,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const [jam, menit] = fmt.format(new Date()).split(':').map(Number)
  return { jam, menit }
}

/** 'HH:MM' menjadi menit sejak tengah malam. */
export function jamKeMenit(jam: string): number {
  const [h, m] = jam.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

/** Selisih hari kalender terhadap hari ini (WIB). 0 = hari ini, 1 = besok. */
export function selisihHariWIB(tanggalIso: string): number {
  const [y, m, d] = tanggalIso.slice(0, 10).split('-').map(Number)
  const target = new Date(y, m - 1, d).getTime()
  const [ty, tm, td] = tanggalHariIniWIB().split('-').map(Number)
  const hariIni = new Date(ty, tm - 1, td).getTime()
  return Math.round((target - hariIni) / 86_400_000)
}

/** ISO instant dari tengah malam WIB pada tanggal 'YYYY-MM-DD'. */
export function awalHariWIBISO(tanggal: string): string {
  return new Date(`${tanggal}T00:00:00+07:00`).toISOString()
}

export const NAMA_HARI = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
]
