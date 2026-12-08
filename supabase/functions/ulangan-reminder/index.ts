// Edge Function ulangan-reminder: pengingat ulangan otomatis (PWA).
//
// Dijalankan tiap 15 menit oleh pg_cron (job 'ulangan-reminder').
// Membaca jadwal dari site_settings (diatur admin di /dashboard/pengaturan):
//   pengingat_ulangan_aktif: '1' = nyala, '0' = mati
//   pengingat_ulangan_jam_h1: 'HH:MM' WIB untuk jendela H-1 (sehari
//     sebelum ulangan), misal '19:00'
//   pengingat_ulangan_jam_h0: 'HH:MM' WIB untuk jendela H-0 (pagi hari H),
//     misal '07:00'
// Untuk tiap ulangan yang tanggalnya (kalender WIB) besok atau hari ini,
// dikirim SATU push per ulangan per jendela. Dedupe via tabel
// pengingat_ulangan_log (unique ulangan_id + jendela + tanggal kirim).
// Ulangan yang tanggalnya sudah lewat dilewati; tidak ada kolom arsip
// di tabel ulangan (tidak seperti tugas/materi).
// Notifikasi terkirim ke SEMUA perangkat yang sudah mengaktifkan
// notifikasi (langganan anonim, bukan per siswa).
// Keamanan: header x-reminder-secret harus sama dengan secret
// REMINDER_SECRET (sama seperti tugas-reminder). verify_jwt false
// (pg_cron tidak punya JWT user).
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

// Tanggal kalender WIB dari sebuah instant ISO (timestamptz).
function tanggalWibDariIso(iso: string): string {
  return new Date(new Date(iso).getTime() + 7 * 3600 * 1000)
    .toISOString()
    .slice(0, 10)
}

function selisihHari(tanggalIso: string, tanggalHariIni: string): number {
  const [y, m, d] = tanggalIso.split('-').map(Number)
  const [ty, tm, td] = tanggalHariIni.split('-').map(Number)
  const target = Date.UTC(y, m - 1, d)
  const hariIni = Date.UTC(ty, tm - 1, td)
  return Math.round((target - hariIni) / 86_400_000)
}

function formatTanggalPanjangWib(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function formatJamWib(iso: string): string {
  return new Date(iso).toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function jamKeMenit(jam: string): number {
  const [h, m] = jam.split(':').map((s) => parseInt(s, 10) || 0)
  return h * 60 + m
}

type Ulangan = {
  id: string
  mapel: string
  judul: string
  tanggal: string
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
    .like('key', 'pengingat_ulangan_%')
  if (settingError) {
    return jawab(500, { error: 'settings_read_failed' }, headers)
  }
  const setting: Record<string, string> = {}
  for (const row of settingRows ?? []) setting[row.key] = row.value
  const aktif = (setting['pengingat_ulangan_aktif'] ?? '0') === '1'
  const jamH1 = setting['pengingat_ulangan_jam_h1'] ?? '19:00'
  const jamH0 = setting['pengingat_ulangan_jam_h0'] ?? '07:00'

  const kini = kiniWib()
  const tanggalIni = tanggalWib(kini)
  if (!aktif) return jawab(200, { status: 'nonaktif' }, headers)
  const menitKini = kini.getUTCHours() * 60 + kini.getUTCMinutes()

  // Ulangan besok + hari ini (kalender WIB). Yang sudah lewat dilewati
  // di bawah lewat selisih hari; yang lebih dari 1 hari lagi juga.
  const { data: semua, error: ulanganError } = await supabase
    .from('ulangan')
    .select('id, mapel, judul, tanggal')
    .order('tanggal', { ascending: true })
  if (ulanganError) {
    return jawab(500, { error: 'ulangan_read_failed' }, headers)
  }
  type Due = { ulangan: Ulangan; jendela: 'h-1' | 'h-0' }
  const jatuhTempo: Due[] = []
  for (const u of (semua ?? []) as Ulangan[]) {
    const selisih = selisihHari(tanggalWibDariIso(u.tanggal), tanggalIni)
    if (selisih === 1 && menitKini >= jamKeMenit(jamH1)) {
      jatuhTempo.push({ ulangan: u, jendela: 'h-1' })
    } else if (selisih === 0 && menitKini >= jamKeMenit(jamH0)) {
      jatuhTempo.push({ ulangan: u, jendela: 'h-0' })
    }
  }
  if (jatuhTempo.length === 0) {
    return jawab(200, {
      status: 'ok',
      terkirim: 0,
      ulangan: [],
      alasan: 'tidak-ada-ulangan-jatuh-tempo',
    }, headers)
  }

  // Dedupe: satu push per ulangan per jendela per tanggal kirim.
  const { data: sudah, error: logError } = await supabase
    .from('pengingat_ulangan_log')
    .select('ulangan_id, jendela')
    .eq('tanggal', tanggalIni)
  if (logError) {
    return jawab(500, { error: 'reminder_log_read_failed' }, headers)
  }
  const sudahKirim = new Set(
    (sudah ?? []).map((r) => `${r.ulangan_id}|${r.jendela}`),
  )
  const baru = jatuhTempo.filter(
    (d) => !sudahKirim.has(`${d.ulangan.id}|${d.jendela}`),
  )
  if (baru.length === 0) {
    return jawab(200, {
      status: 'ok',
      terkirim: 0,
      ulangan: [],
      sudah_dikirim: true,
    }, headers)
  }

  const { data: langganan, error: langgananError } = await supabase
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth')
  if (langgananError) {
    return jawab(500, { error: 'subscriptions_read_failed' }, headers)
  }

  webpush.setVapidDetails(subject, publicKey, privateKey)
  let terkirim = 0
  const terkirimUntuk: { judul: string; mapel: string; jendela: string }[] = []
  for (const { ulangan: u, jendela } of baru) {
    const kapan = jendela === 'h-1'
      ? `Besok ada ulangan ${u.mapel} — ${u.judul}. ${formatTanggalPanjangWib(u.tanggal)} pukul ${formatJamWib(u.tanggal)}. Jangan lupa belajar.`
      : `Hari ini ada ulangan ${u.mapel} — ${u.judul}, pukul ${formatJamWib(u.tanggal)}. Semangat!`
    const payload = JSON.stringify({
      title: 'Pengingat ulangan',
      body: kapan,
      url: '/ulangan',
    })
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
              // Urgensi tinggi: Android menampilkan notifikasi sebagai
              // pop-up (heads-up), bukan cuma di bilah notifikasi.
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
      // Catat SETELAH percobaan kirim (pola tugas-reminder): jendela ini
      // tidak dikirim dua kali walaupun cron jalan tiap 15 menit.
      await supabase.from('pengingat_ulangan_log').insert({
        ulangan_id: u.id,
        jendela,
        tanggal: tanggalIni,
      })
    } else {
      terkirim += langganan?.length ?? 0
    }
    terkirimUntuk.push({ judul: u.judul, mapel: u.mapel, jendela })
  }
  return jawab(200, {
    status: 'ok',
    terkirim,
    ulangan: terkirimUntuk,
    dry_run: dryRun,
  }, headers)
})
