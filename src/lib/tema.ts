// SKB 25 selalu terang — mode night dihapus atas permintaan sekolah
// (8 Des 2026): tidak ada tombol tema, tidak ada tema gelap, dan latar
// putih tidak beranimasi. File ini tinggal sebagai stub supaya import
// lama yang masih merujuk ke sini tidak rusak; isinya tidak lagi
// membaca preferensi sistem atau localStorage.
export function terapkanTema(): void {
  document.documentElement.dataset.tema = 'terang'
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', '#0f766e')
}

export function useTema(): { gelap: boolean; toggle: () => void } {
  return { gelap: false, toggle: () => {} }
}
