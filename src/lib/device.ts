// ID perangkat acak untuk fitur per perangkat (tanpa akun): centang tugas,
// baca pengumuman, dan suara polling. Disimpan di localStorage, bukan data
// pribadi — UUID acak yang tidak bisa dilacak ke orang tertentu. Skema
// disiapkan untuk migrasi ke user_id kalau nanti ada akun per siswa.
const KUNCI = 'skb25-device-id'

function buatIdAcak(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.floor(Math.random() * 1e9)}`
}

export function getDeviceId(): string {
  try {
    const ada = localStorage.getItem(KUNCI)
    if (ada) return ada
    const baru = buatIdAcak()
    localStorage.setItem(KUNCI, baru)
    return baru
  } catch {
    return buatIdAcak()
  }
}
