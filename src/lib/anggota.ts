// Helper tampilan anggota bersama (v10.57) — dipakai kartu anggota,
// halaman detail anggota, dan (dulu) modal detail. Pindah dari
// MemberDetailModal.tsx supaya tidak ada duplikasi.

/** Palet avatar solid, sama seperti kartu anggota di referensi. */
export const PALET_AVATAR = [
  '#0F766E',
  '#6D28D9',
  '#C2410C',
  '#1D4ED8',
  '#DB2777',
  '#B45309',
]

export function inisial(nama: string): string {
  const kata = nama.trim().split(/\s+/).filter(Boolean)
  const huruf = kata.slice(0, 2).map((k) => k[0]?.toUpperCase() ?? '')
  return huruf.join('') || '?'
}

/** Warna avatar ditentukan dari nama, jadi kartu dan halaman detail selalu sama. */
export function warnaAvatar(nama: string): string {
  let hash = 0
  for (let i = 0; i < nama.length; i += 1) {
    hash = (hash * 31 + nama.charCodeAt(i)) >>> 0
  }
  return PALET_AVATAR[hash % PALET_AVATAR.length]
}

export function tampilJabatan(jabatan: string | null | undefined): string {
  if (!jabatan || jabatan.trim() === '') return 'Anggota'
  const bersih = jabatan.trim()
  return bersih.charAt(0).toUpperCase() + bersih.slice(1)
}
