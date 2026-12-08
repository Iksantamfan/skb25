// Edge Function send-push: kirim notifikasi push ke semua perangkat yang
// sudah mengaktifkan notifikasi di website (tabel push_subscriptions).
//
// Dipanggil admin/pengelola dari dashboard setelah membuat pengumuman baru.
// POST { title, body, url } -> { terkirim, gagal, dihapus }.
// Langganan yang sudah mati (endpoint 410/404) dihapus otomatis.
// Secret yang dibutuhkan (diatur lewat Management API):
// VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
// verify_jwt true: hanya user login yang bisa memanggil — DAN perannya
// diperiksa di dalam fungsi (v10.29, T2): hanya admin + pemegang aksi
// 'pengumuman' (ketua/sekretaris) yang boleh broadcast. verify_jwt saja
// TIDAK cukup: ia hanya membuktikan JWT valid, bukan bahwa pemanggil
// adalah admin (siswa biasa pun punya JWT valid).
// v10.31 (S3): URL push hanya yang diizinkan (path situs / absolut
// skb25.my.id) + batas laju 60 broadcast/jam per pemanggil (tabel
// push_broadcast_log).
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const ASAL_DIIZINKAN = new Set([
  'https://skb25.my.id',
  'https://iksantamfan.github.io',
  'http://localhost:5173',
  'http://localhost:3000',
])

// S3 (v10.31): URL yang boleh dibuka dari notifikasi — path relatif di
// situs sendiri, atau URL absolut skb25.my.id. '//evil.com' (tanpa
// protokol) dan domain lain ditolak.
function urlBoleh(u: string): boolean {
  if (u === '') return true
  if (u.startsWith('//')) return false
  if (u.startsWith('/')) return true
  return u === 'https://skb25.my.id' || u.startsWith('https://skb25.my.id/')
}

function corsHeaders(origin: string | null): Record<string, string> {
  const asal = origin && ASAL_DIIZINKAN.has(origin)
    ? origin
    : 'https://skb25.my.id'
  return {
    'Access-Control-Allow-Origin': asal,
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  }
}

function jawab(
  status: number,
  obj: unknown,
  headers: Record<string, string>,
): Response {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req: Request) => {
  const headers = corsHeaders(req.headers.get('origin'))
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers })
  }
  if (req.method !== 'POST') {
    return jawab(405, { error: 'method_not_allowed' }, headers)
  }

  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY') ?? ''
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY') ?? ''
  const subject = Deno.env.get('VAPID_SUBJECT') ?? 'https://skb25.my.id'
  if (!publicKey || !privateKey) {
    return jawab(503, { error: 'vapid_not_configured' }, headers)
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return jawab(400, { error: 'body_required' }, headers)
  }
  const judul = typeof (body as { title?: unknown })?.title === 'string'
    ? (body as { title: string }).title.trim()
    : ''
  const isi = typeof (body as { body?: unknown })?.body === 'string'
    ? (body as { body: string }).body.trim()
    : ''
  const url = typeof (body as { url?: unknown })?.url === 'string'
    ? (body as { url: string }).url
    : '/pengumuman'
  if (!judul || !isi) {
    return jawab(400, { error: 'title_body_required' }, headers)
  }
  // S3 (v10.31): URL notifikasi hanya boleh path di situs sendiri atau
  // URL absolut skb25.my.id. URL arbitrer (mis. situs phishing) ditolak
  // — service worker membukanya tanpa validasi, jadi allowlist di sini
  // adalah satu-satunya penghalang.
  if (!urlBoleh(url)) {
    return jawab(400, { error: 'url_tidak_diizinkan' }, headers)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return jawab(500, { error: 'supabase_not_configured' }, headers)
  }

  // Cek peran pemanggil (v10.29, T2): panggil RPC boleh_kirim_push
  // sebagai pemanggil sendiri (JWT-nya diteruskan), jadi auth.uid() di
  // dalam RPC adalah pemanggil. Bukan admin/ketua/sekretaris -> 403.
  // Gateway sudah memvalidasi JWT (verify_jwt true), jadi token di sini
  // tepercaya; sub-nya dicatat untuk audit.
  const otorisasi = req.headers.get('authorization') ?? ''
  let pemanggil = ''
  try {
    const payload = JSON.parse(
      atob(otorisasi.replace(/^Bearer\s+/i, '').split('.')[1] ?? ''),
    ) as { sub?: unknown }
    if (typeof payload.sub === 'string') pemanggil = payload.sub
  } catch {
    // Abaikan: RPC di bawah akan menolak bila token tidak sah.
  }
  const sebagaiPemanggil = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: otorisasi } },
  })
  const { data: boleh, error: cekError } = await sebagaiPemanggil.rpc(
    'boleh_kirim_push',
  )
  if (cekError || boleh !== true) {
    console.log(`send-push ditolak untuk ${pemanggil || 'tanpa-sub'}`)
    return jawab(403, { error: 'forbidden' }, headers)
  }
  console.log(`send-push dipanggil oleh ${pemanggil || 'tanpa-sub'}`)

  const supabase = createClient(supabaseUrl, serviceKey)
  // S3 (v10.31): batas laju — maks. 60 broadcast per jam per pemanggil.
  // Cukup untuk notifikasi paksa yang sah dari alur simpan admin (satu
  // simpan = satu push), tapi menghentikan banjir dari akun pengelola
  // yang disalahgunakan. Dicek SETELAH peran, supaya pemanggil yang
  // ditolak tidak menghabiskan kuota siapa pun.
  const satuJamLalu = new Date(Date.now() - 3600_000).toISOString()
  await supabase.from('push_broadcast_log').delete().lt('dibuat_at', satuJamLalu)
  const { count: jumlahJamIni } = await supabase
    .from('push_broadcast_log')
    .select('id', { count: 'exact', head: true })
    .eq('pemanggil', pemanggil || 'tanpa-sub')
    .gte('dibuat_at', satuJamLalu)
  if ((jumlahJamIni ?? 0) >= 60) {
    return jawab(429, { error: 'rate_limited' }, headers)
  }
  await supabase
    .from('push_broadcast_log')
    .insert({ pemanggil: pemanggil || 'tanpa-sub' })
  const { data: langganan, error } = await supabase
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth')
  if (error) {
    return jawab(500, { error: 'subscriptions_read_failed' }, headers)
  }

  webpush.setVapidDetails(subject, publicKey, privateKey)
  const payload = JSON.stringify({
    title: judul.slice(0, 120),
    body: isi.slice(0, 120),
    url,
  })
  let terkirim = 0
  let gagal = 0
  const mati: string[] = []
  await Promise.allSettled(
    (langganan ?? []).map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
          // Urgensi tinggi: Android menampilkan notifikasi sebagai pop-up
          // (heads-up) di atas layar, bukan cuma diam-diam di bilah notifikasi.
          { urgency: 'high', TTL: 86400 },
        )
        terkirim += 1
      } catch (err) {
        const status = (err as { statusCode?: number })?.statusCode
        if (status === 410 || status === 404) mati.push(sub.endpoint)
        gagal += 1
      }
    }),
  )
  if (mati.length > 0) {
    await supabase.from('push_subscriptions').delete().in('endpoint', mati)
  }
  return jawab(200, { terkirim, gagal, dihapus: mati.length }, headers)
})
