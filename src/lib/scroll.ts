/** Gulir halus ke elemen daftar berdasarkan `data-item-id`.
 *
 * Dipanggil tepat setelah `muat()` selesai, tapi elemen baru belum tentu
 * sudah ada di DOM saat itu: React baru me-render ulang daftar setelah
 * state diperbarui, dan commit itu bisa datang sesudah beberapa frame.
 * Karena itu pencarian diulang sampai ~1,5 detik; kalau elemen tidak
 * pernah muncul, halaman dibiarkan di posisi semula (tidak ada lompatan).
 */
export function gulirKeItem(id: string) {
  let percobaan = 0
  const coba = () => {
    const el = document.querySelector(`[data-item-id="${CSS.escape(id)}"]`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      return
    }
    percobaan += 1
    if (percobaan < 30) window.setTimeout(coba, 50)
  }
  requestAnimationFrame(() => {
    requestAnimationFrame(coba)
  })
}
