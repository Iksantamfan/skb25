// Helper Spotify untuk website kelas.
// Hanya dipakai untuk SATU URL Spotify lama yang masih tersimpan di
// profiles.spotify_track (Iksan). Pencarian lagu baru sudah pindah ke
// iTunes Search API di lib/lagu.ts. Tanpa auth: info lagu diambil
// lewat oEmbed publik Spotify.

export interface TrackMeta {
  title: string
  author: string
  thumbnail: string | null
}

const cacheMeta = new Map<string, TrackMeta | null>()

const ID_TRACK = /^[A-Za-z0-9]{22}$/

/**
 * Ambil ID track Spotify dari berbagai bentuk masukan:
 * - URL penuh: https://open.spotify.com/track/{id} (query apa pun ikut diabaikan)
 * - URL embed: https://open.spotify.com/embed/track/{id}
 * - URI: spotify:track:{id}
 * - ID mentah 22 karakter
 * Kembalikan null bila tidak ada ID valid.
 */
export function extractTrackId(input: string): string | null {
  const nilai = input.trim()
  if (!nilai) return null

  const dariUrl = nilai.match(/open\.spotify\.com\/(?:embed\/)?track\/([A-Za-z0-9]{22})/)
  if (dariUrl) return dariUrl[1]

  const dariUri = nilai.match(/^spotify:track:([A-Za-z0-9]{22})$/)
  if (dariUri) return dariUri[1]

  if (ID_TRACK.test(nilai)) return nilai

  return null
}

/**
 * Ambil info lagu (judul, artis, cover) lewat oEmbed Spotify tanpa auth.
 * Hasil di-cache in-memory per ID. Kembalikan null bila gagal,
 * pemanggil tetap boleh menampilkan embed saja.
 */
export async function fetchTrackMeta(
  trackUrlOrId: string,
): Promise<TrackMeta | null> {
  const id = extractTrackId(trackUrlOrId)
  if (!id) return null
  if (cacheMeta.has(id)) return cacheMeta.get(id) ?? null

  try {
    const res = await fetch(
      `https://open.spotify.com/oembed?url=${encodeURIComponent(
        `https://open.spotify.com/track/${id}`,
      )}`,
    )
    if (!res.ok) {
      cacheMeta.set(id, null)
      return null
    }
    const data = (await res.json()) as {
      title?: unknown
      author_name?: unknown
      thumbnail_url?: unknown
    }
    const title = typeof data.title === 'string' ? data.title : ''
    const author = typeof data.author_name === 'string' ? data.author_name : ''
    if (!title && !author) {
      cacheMeta.set(id, null)
      return null
    }
    const meta: TrackMeta = {
      title,
      author,
      thumbnail:
        typeof data.thumbnail_url === 'string' ? data.thumbnail_url : null,
    }
    cacheMeta.set(id, meta)
    return meta
  } catch {
    cacheMeta.set(id, null)
    return null
  }
}
