// Edge Function itunes-search: proxy pencarian iTunes Search API.
//
// Dipakai karena fetch langsung dari browser HP ke itunes.apple.com
// gagal terus di HP Iksan, padahal API + CORS-nya hidup (terverifikasi
// lewat curl). Lewat fungsi ini, pencarian jalan lewat server Supabase
// yang sudah pasti terjangkau dari browser.
//
// TANPA secret / env apa pun: iTunes Search API gratis dan tanpa kunci.
// POST { q } -> [{ id, name, artists, album, image, url, previewUrl,
// collectionId }] (bentuk sama dengan HasilPencarianLagu di src/lib/lagu.ts).
const ASAL_DIIZINKAN = new Set([
  'https://skb25.my.id',
  'https://iksantamfan.github.io',
  'http://localhost:5173',
  'http://localhost:3000',
])

function corsHeaders(origin: string | null): Record<string, string> {
  const asal = origin && ASAL_DIIZINKAN.has(origin)
    ? origin
    : 'https://iksantamfan.github.io'
  return {
    'Access-Control-Allow-Origin': asal,
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  }
}

function ambilString(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v : null
}

function ambilAngka(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

Deno.serve(async (req: Request) => {
  const headers = corsHeaders(req.headers.get('origin'))
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers })
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'method_not_allowed' }), {
      status: 405,
      headers: { ...headers, 'Content-Type': 'application/json' },
    })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return new Response(JSON.stringify({ error: 'q_required' }), {
      status: 400,
      headers: { ...headers, 'Content-Type': 'application/json' },
    })
  }
  const q = typeof (body as { q?: unknown })?.q === 'string'
    ? (body as { q: string }).q.trim()
    : ''
  if (q.length < 2) {
    return new Response(JSON.stringify({ error: 'q_required' }), {
      status: 400,
      headers: { ...headers, 'Content-Type': 'application/json' },
    })
  }

  let res: Response
  try {
    res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&country=ID&limit=10`,
      { headers: { 'User-Agent': 'SKB 25-iTunes-Search/1.0' } },
    )
  } catch {
    return new Response(JSON.stringify({ error: 'itunes_upstream_error' }), {
      status: 502,
      headers: { ...headers, 'Content-Type': 'application/json' },
    })
  }
  if (!res.ok) {
    return new Response(JSON.stringify({ error: 'itunes_upstream_error' }), {
      status: 502,
      headers: { ...headers, 'Content-Type': 'application/json' },
    })
  }

  let data: unknown
  try {
    data = await res.json()
  } catch {
    return new Response(JSON.stringify({ error: 'itunes_upstream_error' }), {
      status: 502,
      headers: { ...headers, 'Content-Type': 'application/json' },
    })
  }
  const results = (data as { results?: unknown }).results
  if (!Array.isArray(results)) {
    return new Response(JSON.stringify({ error: 'itunes_upstream_error' }), {
      status: 502,
      headers: { ...headers, 'Content-Type': 'application/json' },
    })
  }

  const bersih = []
  for (const item of results) {
    const t = item as {
      trackId?: unknown
      trackName?: unknown
      artistName?: unknown
      collectionName?: unknown
      artworkUrl100?: unknown
      trackViewUrl?: unknown
      previewUrl?: unknown
      collectionId?: unknown
    }
    const trackId = ambilAngka(t.trackId)
    const trackName = ambilString(t.trackName)
    const artistName = ambilString(t.artistName)
    if (trackId === null || !trackName || !artistName) continue
    const artworkRaw = ambilString(t.artworkUrl100)
    bersih.push({
      id: String(trackId),
      name: trackName,
      artists: artistName,
      album: ambilString(t.collectionName) ?? '',
      image: artworkRaw
        ? artworkRaw.replace('100x100bb.jpg', '600x600bb.jpg')
        : null,
      url: ambilString(t.trackViewUrl) ?? '',
      previewUrl: ambilString(t.previewUrl),
      collectionId: ambilAngka(t.collectionId),
    })
  }

  return new Response(JSON.stringify(bersih), {
    status: 200,
    headers: { ...headers, 'Content-Type': 'application/json' },
  })
})
