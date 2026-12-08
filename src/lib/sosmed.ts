/**
 * Normalisasi tautan media sosial (v10.31, S5).
 *
 * Nilai instagram/tiktok di database bisa berupa handle polos
 * ("pasifus_"), "@handle", atau URL penuh — semuanya ditulis admin
 * tanpa validasi. Fungsi ini mengubahnya menjadi URL https:// yang
 * aman untuk dirender sebagai <a href>. Nilai yang sudah berupa URL
 * http(s) dipakai apa adanya (kecuali skema berbahaya, yang dibuang
 * menjadi string kosong); nilai lain dianggap handle dan dipetakan ke
 * https://instagram.com/<handle> / https://tiktok.com/@<handle>.
 * Dipakai saat simpan (Anggota.tsx) dan saat render (Profil.tsx,
 * AnggotaDetail.tsx) — pertahanan berlapis bersama CHECK DB yang
 * melarang skema javascript:/data:/vbscript: di kedua kolom.
 */
export function normalisasiInstagram(nilai: string): string {
  const bersih = nilai.trim().replace(/^@/, '')
  if (bersih === '') return ''
  if (/^\s*(javascript|data|vbscript)\s*:/i.test(bersih)) return ''
  if (/^https?:\/\//i.test(bersih)) return bersih
  const potong = bersih.replace(/^instagram\.com\//i, '').replace(/^www\./i, '')
  return `https://instagram.com/${potong}`
}

export function normalisasiTiktok(nilai: string): string {
  const bersih = nilai.trim()
  if (bersih === '') return ''
  if (/^\s*(javascript|data|vbscript)\s*:/i.test(bersih)) return ''
  if (/^https?:\/\//i.test(bersih)) return bersih
  const potong = bersih
    .replace(/^@/, '')
    .replace(/^tiktok\.com\//i, '')
    .replace(/^www\./i, '')
  return `https://tiktok.com/@${potong}`
}

/** URL yang boleh dirender sebagai <a href> — hanya https:// (atau kosong). */
export function urlHttpsAman(nilai: string | null | undefined): boolean {
  if (nilai == null || nilai.trim() === '') return true
  return nilai.trim().startsWith('https://')
}
