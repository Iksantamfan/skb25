// Edge Function tugas-reminder: pengingat tugas otomatis (PWA).
//
// Dijalankan tiap 15 menit oleh pg_cron. Membaca jadwal dari site_settings
// (diatur admin di /dashboard/pengaturan):
//   reminder_tugas_aktif: '1' = nyala, '0' = mati
//   reminder_tugas_hari: hari pengiriman, angka 1=Senin .. 7=Minggu,
//     dipisah koma, misal '1,2,3,4,5'
//   reminder_tugas_jam: 'HH:MM' WIB, misal '14:04'
//   reminder_tugas_mapel: daftar mapel yang diingatkan, dipisah koma
//     (misal 'TIK,IPS'); kosong = semua mapel
// REVISI 2026-11-20: TIDAK lagi berbasis deadline. Selama pengingat nyala,
// tiap jadwal (hari+jam) dikirim SATU push berisi tugas yang masih terbuka
// (deadline >= hari ini) untuk mapel yang dipilih. Maksimal 1x per hari
// (dedupe via reminder_log). Kunci lama reminder_tugas_h_min tidak dipakai.
// Notifikasi terkirim ke SEMUA perangkat yang sudah mengaktifkan notifikasi
// (langganan anonim, bukan per siswa — "belum dikerjakan" tidak bisa
// diketahui per siswa tanpa akun).
// Keamanan: header x-reminder-secret harus sama dengan secret
// REMINDER_SECRET. verify_jwt false (pg_cron tidak punya JWT user).
// POST {} -> kirim bila waktunya. POST {"dry_run": true} -> simulasi tanpa kirim.
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const ASAL_DIIZINKAN = new Set([
  'https://skb25.my.id',
  'https://iksantamfan.github.io',
  'http://localhost:5173',
  'http://localhost:3000',
])

function corsHeaders(origin: string | null): Record<string, string> {
  const asal = origin && ASAL_DIIZINKAN.has(origin)
    ? origin
    : 'https://skb25.my.id'
  return {
    'Access-Control-Allow-Origin': asal,
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, x-reminder-secret',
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

// Waktu WIB: geser UTC +7 jam, lalu baca sebagai UTC.
function kiniWib(): Date {
  return new Date(Date.now() + 7 * 3600 * 1000)
}

function tanggalWib(d: Date): string {
  return d.toISOString().slice(0, 10)
}

function hariKe(d: Date): number {
  // 1=Senin .. 7=Minggu (JS: 0=Minggu .. 6=Sabtu).
  return ((d.getUTCDay() + 6) % 7) + 1
}

Deno.serve(async (req: Request) => {
  const headers = corsHeaders(req.headers.get('origin'))
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers })
  }
  if (req.method !== 'POST') {
    return jawab(405, { error: 'method_not_allowed' }, headers)
  }

  const secret = Deno.env.get('REMINDER_SECRET') ?? ''
  if (!secret || req.headers.get('x-reminder-secret') !== secret) {
    return jawab(401, { error: 'unauthorized' }, headers)
  }

  let body: { dry_run?: unknown } = {}
  try {
    body = await req.json()
  } catch {
    body = {}
  }
  const dryRun = body.dry_run === true

  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY') ?? ''
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY') ?? ''
  const subject = Deno.env.get('VAPID_SUBJECT') ?? 'https://skb25.my.id'
  if (!publicKey || !privateKey) {
    return jawab(503, { error: 'vapid_not_configured' }, headers)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!supabaseUrl || !serviceKey) {
    return jawab(500, { error: 'supabase_not_configured' }, headers)
  }
  const supabase = createClient(supabaseUrl, serviceKey)

  const { data: settingRows, error: settingError } = await supabase
    .from('site_settings')
    .select('key, value')
    .like('key', 'reminder_%')
  if (settingError) {
    return jawab(500, { error: 'settings_read_failed' }, headers)
  }
  const setting: Record<string, string> = {}
  for (const row of settingRows ?? []) setting[row.key] = row.value
  const aktif = (setting['reminder_tugas_aktif'] ?? '0') === '1'
  const hariList = (setting['reminder_tugas_hari'] ?? '1,2,3,4,5')
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => n >= 1 && n <= 7)
  const jam = setting['reminder_tugas_jam'] ?? '07:00'
  // Kosong / tidak ada = semua mapel.
  const mapelDipilih = (setting['reminder_tugas_mapel'] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)

  const kini = kiniWib()
  const hariIni = hariKe(kini)
  const tanggalIni = tanggalWib(kini)
  if (!aktif) return jawab(200, { status: 'nonaktif' }, headers)
  if (!hariList.includes(hariIni)) {
    return jawab(200, { status: 'bukan-hari', hari_ini: hariIni }, headers)
  }
  const [jamJam, jamMenit] = jam.split(':').map((s) => parseInt(s, 10) || 0)
  const menitKini = kini.getUTCHours() * 60 + kini.getUTCMinutes()
  if (menitKini < jamJam * 60 + jamMenit) {
    return jawab(200, { status: 'belum-jam', jam }, headers)
  }

  // Tugas masih terbuka: deadline >= awal hari ini WIB (tanpa batas atas).
  const awal = new Date(Date.UTC(
    kini.getUTCFullYear(),
    kini.getUTCMonth(),
    kini.getUTCDate(),
    0, 0, 0,
  ) - 7 * 3600 * 1000)
  const { data: tugas, error: tugasError } = await supabase
    .from('tugas')
    .select('id, judul, mapel, deadline')
    .eq('diarsipkan', false)
    .gte('deadline', awal.toISOString())
    .order('deadline', { ascending: true })
  if (tugasError) {
    return jawab(500, { error: 'tugas_read_failed' }, headers)
  }
  let terbuka = (tugas ?? []) as {
    id: string
    judul: string
    mapel: string | null
    deadline: string
  }[]
  if (mapelDipilih.length > 0) {
    terbuka = terbuka.filter((t) =>
      t.mapel !== null && mapelDipilih.includes(t.mapel)
    )
  }
  if (terbuka.length === 0) {
    return jawab(200, {
      status: 'ok',
      terkirim: 0,
      tugas: [],
      alasan: mapelDipilih.length > 0 ? 'tidak-ada-tugas-mapel-dipilih' : 'tidak-ada-tugas-terbuka',
    }, headers)
  }

  // Dedupe: maksimal 1 pengingat per hari (jadwal ini).
  const { data: sudah, error: logError } = await supabase
    .from('reminder_log')
    .select('tugas_id')
    .eq('tanggal', tanggalIni)
    .limit(1)
  if (logError) {
    return jawab(500, { error: 'reminder_log_read_failed' }, headers)
  }
  if (sudah && sudah.length > 0) {
    return jawab(200, {
      status: 'ok',
      terkirim: 0,
      tugas: [],
      sudah_dikirim: true,
    }, headers)
  }

  const { data: langganan, error: langgananError } = await supabase
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth')
  if (langgananError) {
    return jawab(500, { error: 'subscriptions_read_failed' }, headers)
  }

  // Satu push berisi daftar tugas (maks 3 judul + "dan X lagi").
  const tampil = terbuka.slice(0, 3)
  const baris = tampil.map((t) => `• ${t.judul}${t.mapel ? ` (${t.mapel})` : ''}`)
  if (terbuka.length > 3) {
    baris.push(`dan ${terbuka.length - 3} tugas lagi`)
  }
  const payload = JSON.stringify({
    title: 'Pengingat tugas',
    body: `${baris.join('\n')}\nJangan lupa dikerjakan.`,
    url: '/tugas',
  })

  webpush.setVapidDetails(subject, publicKey, privateKey)
  let terkirim = 0
  if (!dryRun) {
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
        }
      }),
    )
    if (mati.length > 0) {
      await supabase.from('push_subscriptions').delete().in('endpoint', mati)
    }
    await supabase.from('reminder_log').insert(
      terbuka.map((t) => ({ tugas_id: t.id, tanggal: tanggalIni })),
    )
  } else {
    terkirim = langganan?.length ?? 0
  }
  return jawab(200, {
    status: 'ok',
    terkirim,
    tugas: terbuka.map((t) => ({ judul: t.judul, mapel: t.mapel })),
    dry_run: dryRun,
  }, headers)
})
