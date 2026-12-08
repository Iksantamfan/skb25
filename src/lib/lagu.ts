// Helper lagu untuk website kelas.
// Pencarian lewat Edge Function itunes-search (proxy ke iTunes Search
// API, tanpa secret): fetch langsung dari browser HP ke itunes.apple.com
// gagal terus di HP Iksan, padahal API + CORS-nya hidup. Lewat fungsi
// ini pencarian jalan lewat server Supabase yang sudah pasti terjangkau.
// Kalau fungsi gagal total, fallback ke fetch langsung (jalur lama).
// Nilai yang tersimpan di kolom profiles.spotify_track berupa:
// - JSON string { source: "itunes", ... } untuk lagu iTunes, atau
// - URL Spotify lama (hanya 1 anggota yang masih memakainya) — tetap
//   didukung tampilannya lewat oEmbed Spotify di halaman detail anggota.
import { supabase } from './supabase'

export interface HasilPencarianLagu {
  id: string
  name: string
  artists: string
  album: string
  image: string | null
  url: string
  previewUrl: string | null
  collectionId: number | null
}

export interface LaguItunes {
  source: 'itunes'
  trackId: number
  collectionId: number
  trackName: string
  artistName: string
  albumName: string
  artwork: string | null
  previewUrl: string | null
  trackViewUrl: string
}

export type LaguTersimpan =
  | { kind: 'itunes'; lagu: LaguItunes }
  | { kind: 'spotify'; trackId: string }
  /** Lagu tulis-sendiri dari form Atur Profil (/profil, v10.26):
      judul + artis diketik manual, tanpa pratinjau audio. */
  | { kind: 'custom'; trackName: string; artistName: string }

function ambilString(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v : null
}

function ambilAngka(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/**
 * Baca nilai kolom lagu anggota. Kembalikan null bila kosong atau
 * tidak dikenali. Format iTunes diprioritaskan; URL Spotify lama
 * dikenali lewat pola ID track 22 karakter.
 */
export function parseLagu(nilai: string | null | undefined): LaguTersimpan | null {
  if (!nilai) return null
  const bersih = nilai.trim()
  if (!bersih) return null
  if (bersih.startsWith('{')) {
    try {
      const obj = JSON.parse(bersih) as Record<string, unknown>
      if (obj.source === 'custom') {
        const trackName = ambilString(obj.trackName)
        if (!trackName) return null
        return {
          kind: 'custom',
          trackName,
          artistName: ambilString(obj.artistName) ?? '',
        }
      }
      if (obj.source === 'itunes') {
        const trackId = ambilAngka(obj.trackId)
        const collectionId = ambilAngka(obj.collectionId)
        const trackName = ambilString(obj.trackName)
        const artistName = ambilString(obj.artistName)
        if (trackId === null || !trackName || !artistName) return null
        return {
          kind: 'itunes',
          lagu: {
            source: 'itunes',
            trackId,
            collectionId: collectionId ?? 0,
            trackName,
            artistName,
            albumName: ambilString(obj.albumName) ?? '',
            artwork: ambilString(obj.artwork),
            previewUrl: ambilString(obj.previewUrl),
            trackViewUrl: ambilString(obj.trackViewUrl) ?? '',
          },
        }
      }
    } catch {
      return null
    }
    return null
  }
  const id = bersih.match(/open\.spotify\.com\/(?:embed\/)?track\/([A-Za-z0-9]{22})/)
  if (id) return { kind: 'spotify', trackId: id[1] }
  if (/^[A-Za-z0-9]{22}$/.test(bersih)) return { kind: 'spotify', trackId: bersih }
  return null
}

/** Ubah satu hasil pencarian iTunes menjadi string JSON untuk disimpan. */
export function serialLaguItunes(hasil: HasilPencarianLagu): string {
  const data: LaguItunes = {
    source: 'itunes',
    trackId: Number(hasil.id),
    collectionId: hasil.collectionId ?? 0,
    trackName: hasil.name,
    artistName: hasil.artists,
    albumName: hasil.album,
    artwork: hasil.image,
    previewUrl: hasil.previewUrl,
    trackViewUrl: hasil.url,
  }
  return JSON.stringify(data)
}

/** Label ringkas untuk tombol pemilih lagu, misal "Komang - Raim Laode". */
export function labelLaguTersimpan(lagu: LaguTersimpan): string {
  if (lagu.kind === 'itunes') return `${lagu.lagu.trackName} - ${lagu.lagu.artistName}`
  if (lagu.kind === 'custom') {
    return lagu.artistName ? `${lagu.trackName} - ${lagu.artistName}` : lagu.trackName
  }
  return lagu.trackId
}

/**
 * Daftar lagu mentah (string tersimpan) dari satu profil (v10.57):
 * pakai spotify_tracks kalau terisi, kalau tidak jatuh ke
 * spotify_track lama (satu lagu). Maks 4, tanpa duplikat persis.
 */
export function daftarLaguMentah(p: {
  spotify_track: string | null | undefined
  spotify_tracks?: string[] | null | undefined
}): string[] {
  const mentah =
    Array.isArray(p.spotify_tracks) && p.spotify_tracks.length > 0
      ? p.spotify_tracks
      : p.spotify_track
        ? [p.spotify_track]
        : []
  const bersih: string[] = []
  for (const s of mentah) {
    if (typeof s !== 'string') continue
    const t = s.trim()
    if (t === '' || bersih.includes(t)) continue
    bersih.push(t)
  }
  return bersih.slice(0, 4)
}

/** Daftar lagu terurai dari satu profil (v10.57): maks 4, yang tidak
    dikenali dibuang. */
export function daftarLagu(p: {
  spotify_track: string | null | undefined
  spotify_tracks?: string[] | null | undefined
}): LaguTersimpan[] {
  const hasil: LaguTersimpan[] = []
  for (const s of daftarLaguMentah(p)) {
    const parsed = parseLagu(s)
    if (parsed) hasil.push(parsed)
  }
  return hasil
}

/** Lagu tulis-sendiri ("Judul — Artis") jadi JSON untuk disimpan. */
export function serialLaguCustom(judul: string, artis: string): string {
  return JSON.stringify({
    source: 'custom',
    trackName: judul.trim(),
    artistName: artis.trim(),
  })
}

/** Pecah "Judul — Artis" / "Judul - Artis" jadi [judul, artis]. */
export function pecahJudulLagu(nilai: string): [string, string] {
  const pisah = nilai.split(/—|-/)
  if (pisah.length < 2) return [nilai.trim(), '']
  const judul = pisah[0].trim()
  const artis = pisah.slice(1).join('-').trim()
  return [judul, artis]
}

const cacheCari = new Map<string, HasilPencarianLagu[]>()

/** Petakan daftar hasil mentah (fungsi / API iTunes) ke bentuk baku. */
function petakanHasil(results: unknown): HasilPencarianLagu[] | null {
  if (!Array.isArray(results)) return null
  const bersih: HasilPencarianLagu[] = []
  for (const item of results) {
    const t = item as {
      id?: unknown
      trackId?: unknown
      trackName?: unknown
      name?: unknown
      artistName?: unknown
      artists?: unknown
      collectionName?: unknown
      album?: unknown
      artworkUrl100?: unknown
      image?: unknown
      trackViewUrl?: unknown
      url?: unknown
      previewUrl?: unknown
      collectionId?: unknown
    }
    const trackId = ambilAngka(t.trackId) ?? ambilAngka(
      typeof t.id === 'string' ? Number(t.id) : t.id,
    )
    const trackName = ambilString(t.trackName) ?? ambilString(t.name)
    const artistName = ambilString(t.artistName) ?? ambilString(t.artists)
    if (trackId === null || !trackName || !artistName) continue
    const artworkRaw = ambilString(t.artworkUrl100) ?? ambilString(t.image)
    bersih.push({
      id: String(trackId),
      name: trackName,
      artists: artistName,
      album: ambilString(t.collectionName) ?? ambilString(t.album) ?? '',
      image: artworkRaw ? artworkRaw.replace('100x100bb.jpg', '600x600bb.jpg') : null,
      url: ambilString(t.trackViewUrl) ?? ambilString(t.url) ?? '',
      previewUrl: ambilString(t.previewUrl),
      collectionId: ambilAngka(t.collectionId),
    })
  }
  return bersih
}

/** Cari lewat Edge Function itunes-search. Null bila gagal. */
async function cariLewatFungsi(q: string): Promise<HasilPencarianLagu[] | null> {
  try {
    const { data, error } = await supabase.functions.invoke('itunes-search', {
      body: { q },
    })
    if (error) return null
    return petakanHasil(data)
  } catch {
    return null
  }
}

/** Cari lewat fetch langsung ke iTunes (jalur lama, 1x percobaan). */
async function cariLangsung(q: string): Promise<HasilPencarianLagu[] | null> {
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&country=ID&limit=10`
    const res = await fetch(url)
    if (!res.ok) return null
    const data = (await res.json()) as { results?: unknown }
    return petakanHasil(data.results)
  } catch {
    return null
  }
}

/**
 * Cari lagu di iTunes (country=ID supaya lagu Indonesia muncul).
 * Jalur utama: Edge Function itunes-search (coba 2x, jeda 800ms).
 * Fallback: fetch langsung ke iTunes 1x. Artwork 100x100 ke 600x600.
 */
export async function cariLaguItunes(
  q: string,
): Promise<{ status: 'ok' | 'gagal'; hasil: HasilPencarianLagu[] }> {
  const kata = q.trim()
  if (kata.length < 2) return { status: 'ok', hasil: [] }
  const kunci = kata.toLowerCase()
  const dariCache = cacheCari.get(kunci)
  if (dariCache) return { status: 'ok', hasil: dariCache }
  // Coba 2 kali lewat fungsi: jaringan HP sering putus sesaat.
  for (let percobaan = 0; percobaan < 2; percobaan++) {
    const viaFungsi = await cariLewatFungsi(kata)
    if (viaFungsi) {
      cacheCari.set(kunci, viaFungsi)
      return { status: 'ok', hasil: viaFungsi }
    }
    if (percobaan === 0) {
      await new Promise((r) => setTimeout(r, 800))
    }
  }
  // Fungsi gagal total: fallback fetch langsung 1x.
  const langsung = await cariLangsung(kata)
  if (langsung) {
    cacheCari.set(kunci, langsung)
    return { status: 'ok', hasil: langsung }
  }
  return { status: 'gagal', hasil: [] }
}
