// Pesan error simpan yang ramah (v10.28).
// Pesan mentah Postgres (mis. "violates foreign key constraint ...")
// JANGAN pernah ditampilkan ke user — selalu petakan ke kalimat
// Indonesia yang bisa dipahami, tanpa teks SQL apa pun.
export function pesanSimpanRamah(e: unknown): string {
  const mentah = e instanceof Error ? e.message : ''
  const m = mentah.toLowerCase()
  if (
    m.includes('violates foreign key constraint') ||
    m.includes('23503') ||
    m.includes('foreign key')
  ) {
    return 'Gagal menyimpan. Akunmu belum terhubung dengan benar — coba keluar lalu masuk lagi. Kalau terus gagal, hubungi admin.'
  }
  if (
    m.includes('row-level security') ||
    m.includes('42501') ||
    m.includes('permission denied')
  ) {
    return 'Kamu tidak punya izin untuk menyimpan ini.'
  }
  if (m.includes('duplicate key') || m.includes('23505')) {
    return 'Data ini sudah ada.'
  }
  if (
    m.includes('failed to fetch') ||
    m.includes('load failed') ||
    m.includes('networkerror') ||
    m.includes('network request failed')
  ) {
    return 'Tidak ada koneksi. Periksa internetmu lalu coba lagi.'
  }
  return 'Gagal menyimpan, coba lagi. Kalau terus gagal, hubungi admin.'
}
