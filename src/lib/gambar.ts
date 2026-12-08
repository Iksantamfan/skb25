// Util gambar sisi klien: muat file, kecilkan di canvas, hasil JPEG.
// Dipakai form Galeri (dan pola yang sama dipakai form Anggota).
// Foto galeri dikecilkan ke maks 1600px sisi terpanjang — lebih besar
// dari foto anggota (1024px) karena foto galeri ditampilkan besar di
// carousel; kualitas JPEG 0.85 sama seperti foto anggota.

export function buatIdUnik(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
}

/** Batas ukuran file gambar mentah (sama dengan batas bucket lampiran, S7). */
export const UKURAN_GAMBAR_MAKS = 5 * 1024 * 1024;

/** Batas foto per tugas/materi (v10.42, migrasi 048): maks 10 foto. */
export const MAKS_GAMBAR_PER_ITEM = 10;

/**
 * Gabungkan foto lama (gambar_url tunggal, v10.34) + foto baru
 * (gambar_urls array, v10.42) jadi SATU daftar galeri. Foto lama
 * selalu pertama (itu sampulnya), lalu foto baru, tanpa duplikat.
 * Fungsi ini sengaja murni supaya bisa diuji dari Node.
 */
export function daftarGambarItem(
  gambarUrl: string | null | undefined,
  gambarUrls: string[] | null | undefined,
): string[] {
  const daftar: string[] = [];
  const lama = (gambarUrl ?? '').trim();
  if (lama) daftar.push(lama);
  for (const u of gambarUrls ?? []) {
    const bersih = (u ?? '').trim();
    if (bersih && !daftar.includes(bersih)) daftar.push(bersih);
  }
  return daftar;
}

/**
 * Validasi daftar foto sebelum simpan. Mengembalikan pesan error
 * (Indonesia) atau null bila daftar boleh dipakai. Dipakai
 * GambarGaleriPicker + form dashboard tugas/materi (v10.42).
 * Hanya menegakkan batas 10 di klien: keamanan URL ditegakkan
 * CHECK DB (migrasi 042 + 048, diuji lewat REST di section B) —
 * URL daftar ini hanya berasal dari getPublicUrl Storage (selalu
 * https:// di live) atau gambar_url lama yang sudah lolos CHECK
 * saat ditulis, jadi validasi URL di klien tidak punya masukan
 * jahat yang bisa ditangkap. Fungsi ini sengaja murni (tanpa API
 * browser) supaya bisa diuji dari Node.
 */
export function validasiDaftarGambar(daftar: string[]): string | null {
  if (daftar.length > MAKS_GAMBAR_PER_ITEM) {
    return `Maksimal ${MAKS_GAMBAR_PER_ITEM} foto per tugas/materi.`;
  }
  return null;
}

/**
 * Validasi file gambar sebelum diunggah. Mengembalikan pesan error
 * (Indonesia) atau null bila file boleh dipakai. Dipakai
 * GambarGaleriPicker (foto tugas/materi, v10.42). Fungsi ini
 * sengaja murni (tanpa API browser) supaya bisa diuji dari Node.
 */
export function validasiFileGambar(file: { type: string; size: number }): string | null {
  if (!file.type.startsWith('image/')) return 'Pilih file gambar (JPG/PNG).';
  if (file.size > UKURAN_GAMBAR_MAKS) return 'Ukuran gambar maksimal 5 MB.';
  return null;
}

/**
 * Jalur Storage untuk gambar sampul satu item: folder per item di
 * bucket 'lampiran' (tugas/<id>/... atau materi/<id>/...).
 */
export function jalurGambarItem(jenis: 'tugas' | 'materi', itemId: string): string {
  return `${jenis}/${itemId}/${buatIdUnik()}.jpg`;
}

/** Muat gambar dari file, pakai createImageBitmap (hormati orientasi EXIF). */
async function muatBitmap(
  file: File,
): Promise<{ lebar: number; tinggi: number; gambar: ImageBitmap | HTMLImageElement }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { lebar: bitmap.width, tinggi: bitmap.height, gambar: bitmap };
    } catch {
      // Lanjut ke fallback <img> di bawah.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gambar tidak bisa dibaca.'));
      el.src = url;
    });
    return { lebar: img.naturalWidth, tinggi: img.naturalHeight, gambar: img };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Kecilkan gambar ke maks `maksSisi` px sisi terpanjang, hasil JPEG. */
export async function kecilkanGambar(
  file: File,
  maksSisi = 1600,
  kualitas = 0.85,
): Promise<Blob> {
  const { lebar, tinggi, gambar } = await muatBitmap(file);
  const skala = Math.min(1, maksSisi / Math.max(lebar, tinggi));
  const w = Math.max(1, Math.round(lebar * skala));
  const h = Math.max(1, Math.round(tinggi * skala));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak didukung di perangkat ini.');
  ctx.drawImage(gambar, 0, 0, w, h);
  if (gambar instanceof ImageBitmap) gambar.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', kualitas),
  );
  if (!blob) throw new Error('Gambar tidak bisa diproses.');
  return blob;
}
