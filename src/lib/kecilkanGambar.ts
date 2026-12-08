// Kecilkan gambar di sisi klien sebelum diunggah: sisi terpanjang maks
// 1600px, hasil JPEG, target di bawah 500KB (kualitas diturunkan bertahap
// kalau masih kebesaran). Pola mengikuti form foto anggota (createImageBitmap
// supaya orientasi EXIF dihormati).

async function muatBitmap(
  file: File,
): Promise<{ lebar: number; tinggi: number; gambar: ImageBitmap | HTMLImageElement }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { lebar: bitmap.width, tinggi: bitmap.height, gambar: bitmap }
    } catch {
      // Lanjut ke fallback <img> di bawah.
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Gambar tidak bisa dibaca.'))
      el.src = url
    })
    return { lebar: img.naturalWidth, tinggi: img.naturalHeight, gambar: img }
  } finally {
    URL.revokeObjectURL(url)
  }
}

function keBlob(
  canvas: HTMLCanvasElement,
  kualitas: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', kualitas))
}

/** Kecilkan gambar ke maks 1600px sisi terpanjang, JPEG, target <500KB. */
export async function kecilkanGambarLampiran(file: File): Promise<Blob> {
  const { lebar, tinggi, gambar } = await muatBitmap(file)
  const skala = Math.min(1, 1600 / Math.max(lebar, tinggi))
  const w = Math.max(1, Math.round(lebar * skala))
  const h = Math.max(1, Math.round(tinggi * skala))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas tidak didukung di perangkat ini.')
  ctx.drawImage(gambar, 0, 0, w, h)
  if (gambar instanceof ImageBitmap) gambar.close()
  // Turunkan kualitas bertahap sampai di bawah 500KB (atau mentok 0.4).
  for (const kualitas of [0.85, 0.7, 0.55, 0.4]) {
    const blob = await keBlob(canvas, kualitas)
    if (!blob) throw new Error('Gambar tidak bisa diproses.')
    if (blob.size <= 500 * 1024 || kualitas === 0.4) return blob
  }
  throw new Error('Gambar tidak bisa diproses.')
}

/** Kecilkan gambar untuk SKB 25 AI (vision): maks 1024px sisi terpanjang, JPEG, target <400KB.
 *  HEIC iPhone ikut jadi JPEG di sini BILA browser bisa mendecode-nya
 *  (Safari iOS bisa; bila tidak, createImageBitmap/<img> gagal dan
 *  pemanggil menampilkan pesan ramah). */
export async function kecilkanGambarUntukAI(file: File): Promise<Blob> {
  const { lebar, tinggi, gambar } = await muatBitmap(file)
  const skala = Math.min(1, 1024 / Math.max(lebar, tinggi))
  const w = Math.max(1, Math.round(lebar * skala))
  const h = Math.max(1, Math.round(tinggi * skala))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas tidak didukung di perangkat ini.')
  ctx.drawImage(gambar, 0, 0, w, h)
  if (gambar instanceof ImageBitmap) gambar.close()
  // Turunkan kualitas bertahap sampai di bawah 400KB (atau mentok 0.35).
  for (const kualitas of [0.8, 0.65, 0.5, 0.35]) {
    const blob = await keBlob(canvas, kualitas)
    if (!blob) throw new Error('Gambar tidak bisa diproses.')
    if (blob.size <= 400 * 1024 || kualitas === 0.35) return blob
  }
  throw new Error('Gambar tidak bisa diproses.')
}

/** Blob -> data URL base64 (untuk dikirim sebagai field `foto`). */
export function blobKeDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(typeof r.result === 'string' ? r.result : '')
    r.onerror = () => reject(new Error('Foto tidak bisa dibaca.'))
    r.readAsDataURL(blob)
  })
}
