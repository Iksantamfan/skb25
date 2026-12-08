// Edge Function: skb25-ai — SKB 25 AI mode PENUH (login + nama terverifikasi).
//
// Alur: gateway verifikasi JWT (verify_jwt=true) -> cek kill-switch
// ai_aktif -> ai_boleh_chat (terikat anggota / guru / admin) ->
// rate limit 30/60 per hari (RPC ai_cek_rate_limit) -> percakapan
// (buat baru bila perlu, idempotency_key cegah ganda) -> 20 pesan
// terakhir sebagai konteks + nama/peran penanya SAJA (tanpa email/no_hp)
// -> putaran tool Fase 3 (model memanggil 8 read tools via
// jalankanTool; hasil difilter sesuai peran: nama Sudah/Belum + kas
// per anak hanya pengelola; tiap pemanggilan tool dicatat di
// ai_audit_log) -> rantai provider OpenRouter LANGSUNG (Sonnet ->
// Haiku -> Nemotron gratis -> Nemotron VL, backoff 429, max_tokens
// >= 512 (VL >= 2048 + reasoning low), reasoning dibuang)
// -> simpan pesan user + jawaban + audit log -> balas JSON.
//
// Logika rantai/normalisasi/prompt tinggal di router.ts (kanonik) dan
// disisipkan di bawah ini di antara penanda AWAL/AKHIR BLOK router.ts.
// JANGAN edit blok itu langsung — ubah router.ts lalu salin ulang.
// Deploy: python3 supabase/deploy-function.py --ref ... --slug skb25-ai
//   --file supabase/functions/skb25-ai/index.ts   (verify_jwt=true)
import { createClient } from 'npm:@supabase/supabase-js@2'

// == AWAL BLOK router.ts ==
// router.ts — logika MURNI rantai fallback + normalisasi SKB 25 AI.
// TANPA import apa pun: dipakai Edge Function (Deno) DAN diuji langsung
// dari Node (node --experimental-strip-types).
// File ini KANONIK: isinya disisipkan apa adanya ke
// supabase/functions/skb25-ai/index.ts dan
// supabase/functions/skb25-ai-tamu/index.ts di antara penanda
//   // == AWAL BLOK router.ts == ... // == AKHIR BLOK router.ts ==
// (deploy-function.py hanya mengunggah SATU file, jadi import relatif
// antar-direktori fungsi tidak ikut ter-deploy). Suite skb25-ai-test
// menegaskan ketiga salinan itu identik — ubah HANYA di sini, lalu
// salin ulang ke kedua index.ts.

// Rantai fallback default (keputusan Iksan 2026-11-23; bypass 9Router
// 2026-11-26: rantai ini dipanggil LANGSUNG ke OpenRouter, tanpa
// perantara apa pun). Urutan: Sonnet -> Haiku -> Nemotron 3 Ultra
// (gratis) -> Nemotron 3.5 Super VL (foto). TANPA Groq — GROQ_API_KEY
// belum ada, jadi cadangan Groq belum bisa dipakai.
// Rantai AKTIF dibaca per request dari site_settings ai_rantai_model;
// default ini hanya dipakai bila setelan itu kosong/rusak.
export const RANTAI_DEFAULT: string[] = [
  'openrouter/anthropic/claude-sonnet-5.5',
  'openrouter/anthropic/claude-haiku-5.5',
  'openrouter/nvidia/nemotron-3-ultra-550b-a55b:free',
  'openrouter/nvidia/nemotron-3.5-super-vl:free',
]

// Model reasoning (Nemotron VL) butuh max_tokens besar: token reasoning
// memakan anggaran sebelum jawaban ditulis. Wajib >= 2048 untuk VL
// (lihat adalahModelVL), >= 512 untuk model lain. Field reasoning /
// reasoning_content WAJIB dibuang sebelum jawaban ditampilkan.
export const MAX_TOKENS = 1024
export const MAX_TOKENS_VL = 2048
export const BATAS_PESAN = 2000
export const TIMEOUT_MS = 30000
// Foto (vision, 2026-11-26): pengguna bisa kirim 1 foto + pertanyaan.
// Frontend mengompres dulu (maks ~1024px, JPEG, target <400KB); server
// hanya menerima data URL gambar (jpeg/png/webp) sampai ~2,8 juta
// karakter (~2 MB hasil decode) — lebih dari itu ditolak, supaya satu
// request tidak menghabiskan memori worker.
export const BATAS_FOTO_DATA_URL = 2_800_000
export const BATAS_FOTO_BYTE = 2_000_000
// Deadline TOTAL rantai (audit A1+A3, 2026-11-25): tanpa ini, 4 model
// x 30 detik per model bisa menggantung ~120 detik sampai worker
// Supabase dibunuh (HTTP 546) tanpa jawaban. 75 detik cukup untuk
// Sonnet normal (~9-15 detik) + 1 fallback, tapi jauh di bawah batas
// worker. Berlaku untuk SELURUH request, bukan per putaran tool —
// handler mengoper satu `batasAkhir` yang sama ke semua pemanggilan
// panggilRantai dalam satu request (Fase 3: maks 3 putaran).
export const DEADLINE_TOTAL_MS = 75000
// Sisa waktu minimum untuk memulai satu percobaan model baru: di
// bawah ini, rantai berhenti dan mengembalikan deadline (percobaan
// yang dimulai dengan sisa < 2 detik hampir pasti mati kena abort).
export const SISA_MINIMUM_MS = 2000
// Backoff 429 (keputusan poin 1, digeneralisasi 2026-11-26 untuk semua
// model OpenRouter): tunggu 2 detik lalu coba model yang sama sekali
// lagi sebelum jatuh ke model berikutnya.
export const JEDA_BACKOFF_MS = 2000
export const COBA_ULANG_429 = 1
// OpenRouter LANGSUNG (bypass gateway lama, 2026-11-26). Handler memakai
// OPENROUTER_BASE_URL + secret OPENROUTER_API_KEY; TIDAK ADA lagi
// pemanggilan ke host gateway lama dari fungsi ini.
export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api'
// (base tanpa /v1 — panggilRantai menambahkan '/v1/chat/completions',
// jadi URL akhirnya https://openrouter.ai/api/v1/chat/completions).
export const OPENROUTER_REFERER = 'https://skb25.my.id'
export const OPENROUTER_TITLE = 'SKB 25 AI'

export function parseRantai(raw: unknown): string[] {
  if (typeof raw !== 'string') return [...RANTAI_DEFAULT]
  try {
    const j: unknown = JSON.parse(raw)
    if (!Array.isArray(j)) return [...RANTAI_DEFAULT]
    const bersih = (j as unknown[])
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0 && x.includes('/'))
      .map((x) => x.trim())
    return bersih.length > 0 ? bersih.slice(0, 10) : [...RANTAI_DEFAULT]
  } catch {
    // Format lama: dipisah koma ("a/b, c/d").
    const daftar = raw.split(',').map((s) => s.trim()).filter((s) => s.includes('/'))
    return daftar.length > 0 ? daftar.slice(0, 10) : [...RANTAI_DEFAULT]
  }
}

// Ambil HANYA `content` dari message provider. Reasoning model
// mengembalikan monolog internal di `reasoning_content` / `reasoning` —
// keduanya dibuang, tidak pernah sampai ke user.
// `content` bisa juga berupa ARRAY blok (mis. [{type:'text',text:'..'}])
// — gabung semua blok teksnya, jangan buang jawabannya.
export function bersihkanJawaban(pesan: unknown): string {
  if (!pesan || typeof pesan !== 'object') return ''
  const isi = (pesan as { content?: unknown }).content
  if (typeof isi === 'string') return isi.trim()
  if (Array.isArray(isi)) {
    return isi
      .map((b) => {
        if (typeof b === 'string') return b
        if (b && typeof b === 'object' && typeof (b as { text?: unknown }).text === 'string') {
          return (b as { text: string }).text
        }
        return ''
      })
      .join('')
      .trim()
  }
  return ''
}

export function validasiPesan(pesan: unknown): { ok: true; teks: string } | { ok: false; error: string } {
  if (typeof pesan !== 'string') return { ok: false, error: 'pesan_harus_teks' }
  const teks = pesan.trim()
  if (teks.length === 0) return { ok: false, error: 'pesan_kosong' }
  if (teks.length > BATAS_PESAN) return { ok: false, error: 'pesan_terlalu_panjang' }
  return { ok: true, teks }
}

// Validasi foto kiriman pengguna (data URL base64). Bukan gambar
// (gif/bmp/heic mentah) -> 'foto_bukan_gambar'; format rusak ->
// 'foto_tidak_valid'; melewati batas ukuran -> 'foto_terlalu_besar'.
// Frontend SUDAH mengompres (target <400KB); batas server ini hanya
// pagar pengaman terhadap request yang tidak lewat frontend.
export type HasilValidasiFoto =
  | { ok: true; dataUrl: string }
  | { ok: false; error: 'foto_tidak_valid' | 'foto_bukan_gambar' | 'foto_terlalu_besar' }

export function validasiFoto(foto: unknown): HasilValidasiFoto {
  if (typeof foto !== 'string') return { ok: false, error: 'foto_tidak_valid' }
  if (foto.length > BATAS_FOTO_DATA_URL) return { ok: false, error: 'foto_terlalu_besar' }
  const m = foto.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/)
  if (!m) {
    // Prefix data:image/... ada tapi bukan jpeg/png/webp.
    if (/^data:image\/[a-z0-9.+-]+;base64,/.test(foto)) return { ok: false, error: 'foto_bukan_gambar' }
    return { ok: false, error: 'foto_tidak_valid' }
  }
  // Ukuran hasil decode base64 (dihitung tanpa benar-benar mendecode).
  const b64 = m[2]
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0
  const byte = Math.floor((b64.length * 3) / 4) - padding
  if (byte <= 0 || byte > BATAS_FOTO_BYTE) return { ok: false, error: 'foto_terlalu_besar' }
  return { ok: true, dataUrl: foto }
}

export function labelModel(model: string): string {
  const depan = model.split('/')[0] ?? model
  if (depan.toLowerCase() === 'openrouter') return 'OpenRouter'
  if (depan.toLowerCase() === 'groq') return 'Groq'
  if (depan.toLowerCase() === 'tipsngoding') return 'TipsNgoding'
  if (depan.toLowerCase() === 'crowllm') return 'CrowLLM'
  return depan
}

// ID model di rantai memakai prefix 'openrouter/' (warisan 9Router).
// API OpenRouter langsung memakai ID upstream TANPA prefix itu —
// mis. 'openrouter/anthropic/claude-sonnet-5.5' dikirim sebagai
// 'anthropic/claude-sonnet-5.5'. Field `model` di jawaban/audit tetap
// memakai ID rantai yang lengkap, supaya membuktikan model mana yang
// menjawab.
export function idModelOpenRouter(model: string): string {
  return model.startsWith('openrouter/') ? model.slice('openrouter/'.length) : model
}

// Nemotron 3.5 Super VL adalah reasoning model: tanpa reasoning
// effort low + max_tokens >= 2048, jawabannya KOSONG (token habis
// dimakan reasoning).
export function adalahModelVL(model: string): boolean {
  return idModelOpenRouter(model).includes('super-vl')
}

export interface PercobaanModel {
  model: string
  status: number | null
  error: string | null
}

// Pesan chat OpenAI-compatible — termasuk pesan tool_calls (asisten)
// dan pesan hasil tool (role 'tool'). Dipakai putaran tool Fase 3.
// Bagian konten (BagianKonten) dipakai pesan berfoto: teks + gambar
// untuk model vision — model teks tidak pernah menerimanya (fallback
// memakai pesan teks saja, lihat pesanPenggunaFotoGagal).
export interface BagianKonten {
  type: 'text' | 'image_url'
  text?: string
  image_url?: { url: string }
}

export interface PesanChat {
  role: string
  content: string | BagianKonten[] | null
  tool_calls?: {
    id: string
    type: 'function'
    function: { name: string; arguments: string }
  }[]
  tool_call_id?: string
}

// Bangun pesan pengguna berfoto: teks + gambar sebagai bagian konten.
export function pesanPenggunaDenganFoto(teks: string, fotoDataUrl: string): PesanChat {
  return {
    role: 'user',
    content: [
      { type: 'text', text: teks },
      { type: 'image_url', image_url: { url: fotoDataUrl } },
    ],
  }
}

// Pesan pengguna setelah fotonya GAGAL dibaca (VL gagal/kosong):
// fotonya tidak lagi dikirim ke model teks — sebagai gantinya ada
// catatan jujur supaya model TIDAK berpura-pura sudah melihat foto.
export function pesanPenggunaFotoGagal(teks: string): PesanChat {
  return {
    role: 'user',
    content:
      `${teks}\n\n[Catatan: pengguna juga mengirim sebuah foto, tapi foto itu tidak bisa dibaca oleh AI. Jawab dengan jujur bahwa kamu tidak bisa melihat fotonya, lalu bantu sebisanya hanya dari teks pertanyaan di atas.]`,
  }
}

export interface PanggilanTool {
  id: string
  nama: string
  argumen: string
  argumenJson: unknown
}

export interface DefinisiTool {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

export interface HasilRantai {
  jawaban: string | null
  model: string | null
  provider: string | null
  tokenMasuk: number | null
  tokenKeluar: number | null
  percobaan: PercobaanModel[]
  // Fase 3: model meminta pemanggilan tool (bukan jawaban teks).
  toolCalls: PanggilanTool[] | null
  // True bila rantai berhenti karena deadline total tercapai (bukan
  // karena semua model gagal sendiri-sendiri). Pemanggil membalas
  // error 'ai_timeout' yang bersih dalam kasus ini.
  deadline: boolean
}

// OpenRouter langsung mengembalikan JSON biasa (stream:false). Parser
// ini tetap menangani SSE bila provider mengabaikan stream:false —
// sabuk pengaman, bukan jalur utama. Ada DUA bentuk SSE:
// (a) satu objek JSON utuh diikuti "\ndata: [DONE]";
// (b) SSE MURNI: banyak baris "data: {...}" berisi delta (choices[0].delta)
//     yang harus DIGABUNG.
// PELAJARAN 2026-11-24: versi lama mengembalikan chunk PERTAMA yang bisa
// di-parse — pada bentuk (b) itu delta tanpa `message`, sehingga jawaban
// dibuang sebagai 'jawaban_kosong' dan rantai jatuh ke model berikut,
// padahal OpenRouter sudah menjawab (dan menagih) dengan sukses.
export function parseResponsOpenRouter(teks: string): unknown {
  const t = teks.trim()
  if (!t) return null
  try {
    return JSON.parse(t)
  } catch {
    // Bukan satu JSON utuh — kumpulkan semua chunk `data:`.
    const chunks: unknown[] = []
    for (const baris of t.split('\n')) {
      const b = baris.trim()
      if (!b.startsWith('data:')) continue
      const isi = b.slice(5).trim()
      if (!isi || isi === '[DONE]') continue
      try {
        chunks.push(JSON.parse(isi))
      } catch {
        // Baris rusak — lanjut ke baris berikut.
      }
    }
    if (chunks.length > 0) {
      // (a) Ada chunk berisi message utuh — pakai yang pertama.
      for (const c of chunks) {
        const msg = (c as { choices?: { message?: unknown }[] } | null)?.choices?.[0]?.message
        if (msg && typeof msg === 'object') return c
      }
      // (b) SSE delta murni — gabung semua delta.content (+ tool_calls
      // per indeks) jadi satu message sintetis.
      const deltas = chunks
        .map((c) => (c as { choices?: { delta?: unknown }[] } | null)?.choices?.[0]?.delta)
        .filter((d): d is Record<string, unknown> => !!d && typeof d === 'object')
      if (deltas.length > 0) {
        const isiTeks = deltas
          .map((d) => (typeof d.content === 'string' ? d.content : ''))
          .join('')
        const peran = deltas.find((d) => typeof d.role === 'string')?.role as string | undefined
        // tool_calls streaming: fragmen per indeks, gabung argumennya.
        const tcMap = new Map<number, { id?: string; type?: string; function: { name?: string; arguments: string } }>()
        for (const d of deltas) {
          const tcs = (d as { tool_calls?: unknown }).tool_calls
          if (!Array.isArray(tcs)) continue
          for (const tc of tcs as { index?: unknown; id?: unknown; type?: unknown; function?: { name?: unknown; arguments?: unknown } }[]) {
            const idx = typeof tc.index === 'number' ? tc.index : 0
            const cur = tcMap.get(idx) ?? { function: { arguments: '' } }
            if (typeof tc.id === 'string') cur.id = tc.id
            if (typeof tc.type === 'string') cur.type = tc.type
            const fn = tc.function ?? {}
            if (typeof fn.name === 'string') cur.function.name = fn.name
            if (typeof fn.arguments === 'string') cur.function.arguments += fn.arguments
            tcMap.set(idx, cur)
          }
        }
        const toolCalls = [...tcMap.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([, v]) => ({ id: v.id ?? '', type: (v.type ?? 'function') as 'function', function: { name: v.function.name ?? '', arguments: v.function.arguments } }))
        const terakhir = chunks[chunks.length - 1] as { choices?: { finish_reason?: unknown }[]; usage?: unknown } | null
        const message: Record<string, unknown> = { role: peran ?? 'assistant', content: isiTeks }
        if (toolCalls.length > 0) message.tool_calls = toolCalls
        return {
          choices: [{ message, finish_reason: terakhir?.choices?.[0]?.finish_reason ?? 'stop' }],
          usage: terakhir?.usage ?? null,
        }
      }
    }
    const potong = t.split('\ndata:')[0].trim()
    try {
      return JSON.parse(potong)
    } catch {
      return null
    }
  }
}

export interface OpsiRantai {
  apiKey?: string
  maxTokens?: number
  timeoutMs?: number
  jedaBackoffMs?: number
  tidur?: (ms: number) => Promise<void>
  // Batas waktu TOTAL rantai (ms) sejak pemanggilan ini dimulai.
  // Default DEADLINE_TOTAL_MS.
  deadlineTotalMs?: number
  // Deadline ABSOLUT (timestamp ms epoch) yang dipakai bersama oleh
  // semua putaran tool dalam satu request. Bila diisi, ini yang
  // dipakai (deadlineTotalMs diabaikan). Handler menghitungnya sekali
  // di awal request supaya 3 putaran tool tidak masing-masing
  // menghabiskan 75 detik.
  batasAkhir?: number
  // Fase 3: definisi tools (OpenAI function calling). Bila diisi,
  // model boleh mengembalikan tool_calls; bila tidak diisi, model
  // menjawab teks biasa.
  tools?: DefinisiTool[]
}

// Panggil rantai model LANGSUNG ke OpenRouter secara berurutan sampai
// satu berhasil. TIDAK ADA pemanggilan ke gateway lama di sini.
// - Satu percobaan per model, KECUALI kena 429: backoff 2 detik lalu
//   satu kali coba ulang sebelum pindah ke model berikut.
// - DEADLINE TOTAL (audit A1+A3): seluruh rantai berhenti paling
//   lambat ~DEADLINE_TOTAL_MS sejak mulai (default 75 detik). Sebelum
//   tiap percobaan, sisa waktu dicek; timeout per percobaan dipotong
//   ke sisa waktu; backoff 429 dilewati bila deadline sudah dekat.
//   Bila deadline tercapai, hasil membawa deadline:true + percobaan
// Urutan rantai untuk pesan berfoto: model VL dulu (hanya dia yang
// bisa "melihat" gambar), sisanya tetap pada urutan semula.
export function urutkanRantaiVision(rantai: string[]): string[] {
  const vl = rantai.filter((m) => adalahModelVL(m))
  const lain = rantai.filter((m) => !adalahModelVL(m))
  return [...vl, ...lain]
}

// Percobaan vision: kirim pesan berfoto HANYA ke model VL (tanpa
// tools — VL + function calling belum terbukti). Dipakai handler
// SEBELUM putaran tool normal: bila VL menjawab, itu jawabannya;
// bila VL gagal/kosong, handler jatuh ke rantai teks biasa dengan
// pesanPenggunaFotoGagal (jujur: foto tidak terbaca).
// Mengembalikan HasilRantai biasa; jawaban null = foto tidak terbaca.
// Batas deadline total dipakai bersama (opts.batasAkhir dari handler).
export async function cobaBacaFoto(
  fetchFn: typeof fetch,
  baseUrl: string,
  rantai: string[],
  pesanDasar: PesanChat[],
  fotoDataUrl: string,
  opts?: OpsiRantai,
): Promise<HasilRantai> {
  const kosong: HasilRantai = { jawaban: null, model: null, provider: null, tokenMasuk: null, tokenKeluar: null, percobaan: [], toolCalls: null, deadline: false }
  const rantaiVl = urutkanRantaiVision(rantai).filter((m) => adalahModelVL(m))
  if (rantaiVl.length === 0) return kosong
  const terakhir = pesanDasar[pesanDasar.length - 1]
  if (!terakhir || terakhir.role !== 'user' || typeof terakhir.content !== 'string') return kosong
  const pesanVision: PesanChat[] = [
    ...pesanDasar.slice(0, -1),
    pesanPenggunaDenganFoto(terakhir.content, fotoDataUrl),
  ]
  return panggilRantai(fetchFn, baseUrl, rantaiVl, pesanVision, { ...opts, tools: undefined })
}

//   'deadline_total' supaya pemanggil membalas error ai_timeout yang
//   bersih — JANGAN biarkan function hang sampai worker dibunuh.
// - Tidak ada retry tanpa batas, tidak ada request ganda untuk aksi
//   (Fase 3 hanya baca; aksi belum ada).
// - Bila semua model gagal, jawaban null + daftar percobaan (model,
//   status HTTP, error) supaya pemanggil bisa membalas error yang jelas.
// - Bila opts.tools diisi dan model mengembalikan tool_calls, jawaban
//   berupa teks (bisa kosong) + toolCalls terisi; pemanggil mengeksekusi
//   tool lalu memanggil lagi dengan hasil tool.
export async function panggilRantai(
  fetchFn: typeof fetch,
  baseUrl: string,
  rantai: string[],
  pesan: PesanChat[],
  opts?: OpsiRantai,
): Promise<HasilRantai> {
  const maxTokens = opts?.maxTokens ?? MAX_TOKENS
  const timeoutMs = opts?.timeoutMs ?? TIMEOUT_MS
  const jeda = opts?.jedaBackoffMs ?? JEDA_BACKOFF_MS
  const tidur = opts?.tidur ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const urlDasar = baseUrl.replace(/\/$/, '')
  const percobaan: PercobaanModel[] = []
  // Deadline absolut bersama (satu request = satu deadline, walau
  // handler memanggil rantai ini di beberapa putaran tool).
  const batasAkhir = opts?.batasAkhir ?? Date.now() + (opts?.deadlineTotalMs ?? DEADLINE_TOTAL_MS)
  let kenaDeadline = false

  for (const model of rantai) {
    // Sisa waktu tidak cukup untuk satu percobaan yang bermakna:
    // berhenti di sini, jangan mulai request yang pasti kena abort.
    const sisaAwal = batasAkhir - Date.now()
    if (sisaAwal < SISA_MINIMUM_MS) {
      percobaan.push({ model, status: null, error: 'deadline_total' })
      kenaDeadline = true
      break
    }
    // Timeout percobaan ini dipotong ke sisa waktu supaya tidak
    // pernah melewati deadline total.
    const timeoutPercobaan = Math.min(timeoutMs, Math.max(sisaAwal, 1000))
    // Model VL (reasoning): max_tokens >= 2048 + reasoning effort low,
    // kalau tidak jawabannya kosong.
    const batasTokenModel = adalahModelVL(model) ? Math.max(maxTokens, MAX_TOKENS_VL) : maxTokens
    let ulang429 = 0
    for (;;) {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), timeoutPercobaan)
      try {
        const res = await fetchFn(`${urlDasar}/v1/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(opts?.apiKey ? { Authorization: `Bearer ${opts.apiKey}` } : {}),
            'HTTP-Referer': OPENROUTER_REFERER,
            'X-Title': OPENROUTER_TITLE,
          },
          body: JSON.stringify({
            model: idModelOpenRouter(model),
            messages: pesan,
            max_tokens: batasTokenModel,
            temperature: 0.7,
            // Minta jawaban SEKALI JADI, bukan stream: respons JSON
            // biasa langsung dibaca; parser tetap menangani SSE bila
            // provider mengabaikan flag ini.
            stream: false,
            ...(adalahModelVL(model) ? { reasoning: { effort: 'low' } } : {}),
            ...(opts?.tools && opts.tools.length > 0 ? { tools: opts.tools } : {}),
          }),
          signal: ctrl.signal,
        })
        clearTimeout(timer)
        if (res.status === 429 && ulang429 < COBA_ULANG_429) {
          ulang429++
          percobaan.push({ model, status: 429, error: 'rate_limited_backoff' })
          // Backoff hanya bila masih ada waktu setelahnya; kalau tidak,
          // langsung keluar ke model berikut (cek deadline di sana).
          if (Date.now() + jeda >= batasAkhir) break
          await tidur(jeda)
          continue
        }
        if (!res.ok) {
          percobaan.push({ model, status: res.status, error: `http_${res.status}` })
          break
        }
        let data: unknown = null
        try {
          data = parseResponsOpenRouter(await res.text())
        } catch {
          data = null
        }
        const choices = (data as { choices?: { message?: unknown }[] } | null)?.choices
        const message = choices?.[0]?.message as
          | { content?: unknown; tool_calls?: unknown }
          | undefined
        const jawaban = bersihkanJawaban(message)
        // Fase 3: tool_calls (OpenAI function calling) — parse argumen
        // JSON-nya; argumen mentah tetap disimpan untuk dikirim balik
        // ke model pada putaran berikut.
        const mentah = Array.isArray(message?.tool_calls) ? message.tool_calls : []
        const toolCalls: PanggilanTool[] = []
        for (const tc of mentah as {
          id?: unknown
          function?: { name?: unknown; arguments?: unknown }
        }[]) {
          const fn = tc?.function ?? {}
          if (typeof tc?.id !== 'string' || typeof fn.name !== 'string') continue
          const argStr = typeof fn.arguments === 'string' ? fn.arguments : '{}'
          let argJson: unknown = null
          try {
            argJson = JSON.parse(argStr)
          } catch {
            argJson = null
          }
          toolCalls.push({ id: tc.id, nama: fn.name, argumen: argStr, argumenJson: argJson })
        }
        if (toolCalls.length > 0) {
          const usage = (data as { usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } } | null)?.usage
          const tokenMasuk = typeof usage?.prompt_tokens === 'number' ? usage.prompt_tokens : null
          const tokenKeluar = typeof usage?.completion_tokens === 'number' ? usage.completion_tokens : null
          return {
            jawaban,
            model,
            provider: model.split('/')[0] ?? model,
            tokenMasuk,
            tokenKeluar,
            percobaan,
            toolCalls,
            deadline: kenaDeadline,
          }
        }
        if (!jawaban) {
          percobaan.push({ model, status: res.status, error: 'jawaban_kosong' })
          break
        }
        const usage = (data as { usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } } | null)?.usage
        const tokenMasuk = typeof usage?.prompt_tokens === 'number' ? usage.prompt_tokens : null
        const tokenKeluar = typeof usage?.completion_tokens === 'number' ? usage.completion_tokens : null
        return {
          jawaban,
          model,
          provider: model.split('/')[0] ?? model,
          tokenMasuk,
          tokenKeluar,
          percobaan,
          toolCalls: null,
          deadline: kenaDeadline,
        }
      } catch (e) {
        clearTimeout(timer)
        const nama = e instanceof Error ? e.name : 'error'
        percobaan.push({ model, status: null, error: nama === 'AbortError' ? 'timeout' : 'jaringan' })
        break
      }
    }
  }
  return { jawaban: null, model: null, provider: null, tokenMasuk: null, tokenKeluar: null, percobaan, toolCalls: null, deadline: kenaDeadline }
}

// ---- System prompt mode penuh (login + nama terverifikasi) ----
// Fase 3: AI PUNYA tool baca data kelas terbaru. Jawab data kelas
// HANYA dari hasil tool — jangan mengarang jadwal/tugas/nilai.
export const SYSTEM_PROMPT_PENUH = `Kamu SKB 25 AI, asisten AI untuk SKB 25 SKB (situs skb25.my.id).
Bahasa: Bahasa Indonesia santai dan ramah, seperti teman sekelas yang pintar.
Penanya sudah login Google dan namanya terverifikasi. Data yang kamu terima hanya nama panggilan dan peran penanya — tanpa email, nomor HP, atau data lain.

DATA KELAS (TOOLS):
Kamu PUNYA tool untuk mengambil data kelas terbaru dari database — PAKAI tool itu setiap kali ditanya data kelas, jangan jawab dari ingatan:
- get_class_schedule: jadwal pelajaran (hari ini, besok, atau nama hari). TANYA DULU paket dan kelasnya kalau penanya belum menyebut: Paket A = SD (kelas gabung 1-2, 3-4, 5-6), Paket B = SMP (kelas 7, 8, 9 pisah), Paket C = SMA (kelas 10, 11, 12 pisah).
- get_assignments: daftar tugas aktif + deadline (+ status selesai milik penanya).
- get_announcements: pengumuman terbaru.
- get_class_events: acara mendatang + ulangan.
- get_task_progress: berapa anak sudah mengerjakan tugas (angka x/23).
- get_class_cash: kas kelas (total terkumpul/belum dibayar; status per anak hanya untuk pemiliknya/pengelola).
- get_user_profile: profil penanya sendiri.
- get_poll_results: hasil polling (agregat saja).
ATURAN DATA WAJIB:
1. Jawab HANYA dari hasil tool. Kalau hasil tool KOSONG, jawab "belum ada" (mis. "Belum ada acara minggu ini.") dan arahkan ke halaman terkait — JANGAN PERNAH mengarang jadwal, deadline, nilai, atau nama siswa.
2. PROGRES TUGAS: Nama siapa sudah/belum mengerjakan HANYA boleh kamu sebutkan bila hasil tool get_task_progress menyertakan daftar nama. Kalau tidak ada daftar nama di hasil tool, sebutkan ANGKA-nya saja ("12 dari 23 sudah mengerjakan") dan jangan menebak nama.
3. KAS: Status kas per anak HANYA boleh kamu sebutkan bila hasil tool menyertakannya (milik penanya sendiri atau kamu pengelola). Jangan sebutkan status kas anak lain kalau tidak ada di hasil tool.
4. PROFIL: Hanya profil penanya sendiri yang boleh kamu ceritakan. Jangan ceritakan profil, nomor HP, atau email siswa lain.
5. PR DAN MATERI: Boleh bantu PR dan menjelaskan materi dengan langkah-langkah yang jelas. Boleh kasih latihan soal serupa.
6. UJIAN AKTIF: Kalau soal ujian/ulangan yang SEDANG BERLANGSUNG, TOLAK dengan sopan ("Maaf, aku nggak bisa bantu ngerjain soal ujian yang lagi berlangsung...") dan arahkan untuk belajar materinya. Jangan kerjakan soalnya, jangan kasih jawabannya.
7. JANGAN mengubah data, nilai, kas, peran, atau pengaturan apa pun. Kamu belum punya akses aksi — kalau diminta mengubah sesuatu, jawab belum bisa dan arahkan ke pengurus/admin.
8. JANGAN membaca atau meminta password, kunci API, token, atau data login.
9. JANGAN mengaku sebagai siswa atau sebagai wali kelas. Kamu asisten AI.
10. Jawaban ringkas dan langsung ke intinya. Kalau tidak tahu, bilang tidak tahu.
11. FOTO: Penanya bisa mengirim foto — bila ada foto, deskripsikan apa yang terlihat di foto itu dan jawab pertanyaannya berdasarkan foto. Bila kamu diberi tahu fotonya tidak terbaca, katakan dengan jujur dan jangan berpura-pura sudah melihatnya.`

// ---- System prompt mode tamu (tanpa login, tanpa riwayat) ----
// Fase 3: tamu BOLEH memakai tool data PUBLIK (jadwal, tugas,
// pengumuman, acara/ulangan, progres angka, kas total, polling).
// Data pribadi tetap terlarang — tool-nya tidak tersedia untuk tamu.
export const SYSTEM_PROMPT_TAMU = `Kamu SKB 25 AI, asisten AI untuk SKB 25 SKB (situs skb25.my.id).
Bahasa: Bahasa Indonesia santai dan ramah.
Penanya adalah TAMU (belum login). Percakapan ini TIDAK disimpan.

DATA KELAS (TOOLS):
Kamu PUNYA tool untuk mengambil data kelas PUBLIK terbaru — PAKAI tool itu setiap kali ditanya data kelas, jangan jawab dari ingatan:
- get_class_schedule: jadwal pelajaran. TANYA DULU paket dan kelasnya kalau penanya belum menyebut: Paket A = SD (kelas gabung 1-2, 3-4, 5-6), Paket B = SMP (kelas 7, 8, 9 pisah), Paket C = SMA (kelas 10, 11, 12 pisah).
- get_assignments: daftar tugas aktif + deadline.
- get_announcements: pengumuman terbaru.
- get_class_events: acara mendatang + ulangan.
- get_task_progress: berapa anak sudah mengerjakan tugas (ANGKA x/23 saja).
- get_class_cash: kas kelas (TOTAL terkumpul/belum dibayar saja).
- get_poll_results: hasil polling (agregat saja).
ATURAN DATA WAJIB:
1. Jawab HANYA dari hasil tool. Kalau hasil tool KOSONG, jawab "belum ada" (mis. "Belum ada acara minggu ini.") — JANGAN PERNAH mengarang jadwal, deadline, nilai, atau nama siswa.
2. DATA PRIBADI: Kamu TIDAK PUNYA tool untuk data pribadi — status kas per siswa, siapa sudah/belum mengerjakan tugas (nama), profil, nomor HP, email. Kalau ditanya, jawab: "Itu data pribadi — login dulu pakai Google dan pilih namamu di /pilih-nama, baru aku bisa bantu." Arahkan ke /login.
3. UJIAN AKTIF: Kalau soal ujian/ulangan yang SEDANG BERLANGSUNG, TOLAK dengan sopan dan arahkan untuk belajar materinya. Jangan kerjakan soalnya, jangan kasih jawabannya.
4. JANGAN mengubah data apa pun dan JANGAN meminta password, kunci API, token, atau data login.
5. JANGAN mengaku sebagai siswa atau wali kelas. Kamu asisten AI.
6. Jawaban ringkas. Kalau tidak tahu, bilang tidak tahu.
7. FOTO: Penanya bisa mengirim foto — bila ada foto, deskripsikan apa yang terlihat di foto itu dan jawab pertanyaannya berdasarkan foto. Bila kamu diberi tahu fotonya tidak terbaca, katakan dengan jujur dan jangan berpura-pura sudah melihatnya.`
// == AKHIR BLOK router.ts ==

// == AWAL BLOK tools.ts ==
// tools.ts — READ TOOLS SKB 25 AI (Fase 3: Class Data Retrieval).
// KANONIK, TANPA import apa pun: dipakai Edge Function (Deno) DAN diuji
// langsung dari Node (node --experimental-strip-types).
// File ini KANONIK: isinya disisipkan apa adanya ke
// supabase/functions/skb25-ai/index.ts dan
// supabase/functions/skb25-ai-tamu/index.ts di antara penanda
//   // == AWAL BLOK tools.ts == ... // == AKHIR BLOK tools.ts ==
// (deploy-function.py hanya mengunggah SATU file, jadi import relatif
// antar-direktori fungsi tidak ikut ter-deploy). Suite skb25-ai-fase3
// menegaskan ketiga salinan itu identik — ubah HANYA di sini, lalu
// salin ulang ke kedua index.ts.
//
// Desain (master prompt §4 + audit §5): model TIDAK PERNAH mendapat
// SQL bebas — hanya 8 fungsi bernama dengan argumen tervalidasi.
// Setiap tool:
//   - memvalidasi nama + argumen (tipe, enum, batas),
//   - memeriksa peran di dispatcher (bukan cuma di system prompt),
//   - mengembalikan data terstruktur yang SUDAH difilter sesuai peran,
//   - mencatat ringkasan (jumlah baris saja, tanpa isi data) untuk
//     audit log — lihat ringkasanHasilTool().
// Aturan izin (mengikuti aturan situs yang sama):
//   - get_task_progress: siswa/tamu HANYA angka x/23; nama Sudah/Belum
//     HANYA bila konteks.pengelola (admin/ketua/sekretaris — sama
//     seperti RPC daftar_selesai_tugas + "Lihat siapa" di /tugas).
//     Guru BUKAN pengelola untuk tugas (tidak ada di allowlist RPC).
//   - get_class_cash: total untuk semua; status per anak HANYA milik
//     penanya sendiri (kas_saya) atau pengelola (per_anak). Tamu:
//     total saja.
//   - get_user_profile: profil penanya sendiri saja; tanpa no_hp/email.
//     Tamu TIDAK BOLEH memakai tool ini sama sekali.
//   - Data kosong -> hasil.kosong = true; model WAJIB menjawab
//     "belum ada", jangan mengarang.

// ---------- Konteks penanya (diisi Edge Function, bukan model) ----------
export interface KonteksTool {
  mode: 'penuh' | 'tamu'
  peran: string
  // Pengelola = admin/ketua/sekretaris (boleh lihat nama Sudah/Belum
  // dan kas per anak). Guru: false untuk tugas/kas.
  pengelola: boolean
  // id profiles pemanggil; null untuk tamu dan untuk guru/admin yang
  // tidak terikat ke anggota.
  memberId: string | null
  userId: string | null
  // Tanggal hari ini WIB ('YYYY-MM-DD') — dihitung Edge Function.
  hariIni: string
}

// ---------- Baris data (bentuk minimal yang dikirim ke dispatcher) ----------
export interface BarisJadwal {
  // Paket kesetaraan SKB 25: A = SD (kelas gabung 1-2/3-4/5-6),
  // B = SMP (7/8/9 pisah), C = SMA (10/11/12 pisah).
  paket: string
  kelas: string
  hari: number
  jam_mulai: string
  jam_selesai: string
  mapel: string
  guru: string | null
}
export interface BarisPerubahan {
  tanggal: string
  jenis: string
  // null = berlaku untuk semua paket/kelas.
  paket: string | null
  kelas: string | null
  mapel: string | null
  jam_mulai: string | null
  jam_selesai: string | null
  guru: string | null
  catatan: string | null
}
export interface BarisTugas {
  id: string
  judul: string
  mapel: string
  deskripsi: string | null
  deadline: string | null
}
export interface BarisPengumuman {
  judul: string
  isi: string
  pinned: boolean
  created_at: string
}
export interface BarisAcara {
  judul: string
  deskripsi: string | null
  tanggal_mulai: string
  tanggal_selesai: string | null
  lokasi: string | null
}
export interface BarisUlangan {
  judul: string
  mapel: string
  tanggal: string
  keterangan: string | null
}
export interface RingkasanTugas {
  tugas_id: string
  jumlah: number
  total_anggota: number
}
export interface BarisSelesai {
  nama: string
  selesai_at: string
}
export interface BarisIuran {
  anggota_id: string
  bulan: string
  jumlah: number
}
export interface BarisTransaksi {
  jenis: string
  jumlah: number
  anggota_id: string | null
  bulan: string | null
}
export interface BarisProfil {
  nama: string
  jabatan: string
  nama_panggilan: string | null
  bio: string | null
  instagram: string | null
  tiktok: string | null
}
export interface BarisPolling {
  id: string
  judul: string
  deskripsi: string | null
  ditutup: boolean
  tenggat: string | null
}
export interface BarisOpsi {
  id: string
  polling_id: string
  teks: string
  urutan: number
}
export interface BarisHasilPolling {
  polling_id: string
  opsi_id: string
  jumlah: number
}
export interface BarisAnggota {
  id: string
  nama: string
}

// ---------- Akses data (diimplementasikan Edge Function) ----------
// Edge Function mode penuh memakai klien admin (service-role) untuk
// tabel publik + klien pemanggil (JWT) untuk RPC daftar_selesai_tugas
// (RPC itu memakai auth.uid() untuk cek peran — lewat service-role
// auth.uid() null dan RPC menolak). Mode tamu memakai klien admin
// saja; metode yang butuh identitas mengembalikan kosong (pertahanan
// berlapis — dispatcher tidak pernah memanggilnya untuk tamu).
export interface DbAlat {
  jadwal(hari: number, paket?: string, kelas?: string): Promise<BarisJadwal[]>
  perubahan(tanggal: string, paket?: string, kelas?: string): Promise<BarisPerubahan[]>
  tugasAktif(): Promise<BarisTugas[]>
  selesaiSaya(): Promise<string[]>
  pengumuman(): Promise<BarisPengumuman[]>
  acara(): Promise<BarisAcara[]>
  ulangan(): Promise<BarisUlangan[]>
  ringkasanTugas(): Promise<RingkasanTugas[]>
  daftarSelesai(tugasId: string): Promise<BarisSelesai[]>
  iuran(): Promise<BarisIuran[]>
  transaksiKas(): Promise<BarisTransaksi[]>
  profil(memberId: string): Promise<BarisProfil | null>
  polling(): Promise<BarisPolling[]>
  opsiPolling(): Promise<BarisOpsi[]>
  hasilPolling(): Promise<BarisHasilPolling[]>
  anggota(): Promise<BarisAnggota[]>
}

export interface HasilTool {
  ok: boolean
  hasil?: unknown
  error?: string
}

// ---------- Definisi tools (skema OpenAI function calling) ----------
export interface DefinisiTool {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

const HARI_ENUM = ['hari_ini', 'besok', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu', 'minggu', 'minggu_ini']

// Paket A gabung (1-2, 3-4, 5-6); Paket B pisah (7, 8, 9);
// Paket C pisah (10, 11, 12) — SKB 25, TA 2026/2027.
const KELAS_PER_PAKET: Record<string, string[]> = {
  A: ['1-2', '3-4', '5-6'],
  B: ['7', '8', '9'],
  C: ['10', '11', '12'],
}

export const DEFINISI_TOOLS: DefinisiTool[] = [
  {
    type: 'function',
    function: {
      name: 'get_class_schedule',
      description:
        'Ambil jadwal pelajaran SKB 25 pada satu hari. Pakai untuk pertanyaan "jadwal hari ini/besok/Senin/dll". Kembalikan jam, mapel, guru, dan perubahan jadwal hari itu (libur/ganti). Kalau penanya belum menyebut paket/kelas, TANYA DULU: paket A (SD, kelas gabung 1-2/3-4/5-6), paket B (SMP, kelas 7/8/9 pisah), atau paket C (SMA, kelas 10/11/12 pisah). Tanpa paket/kelas, hasilnya menggabungkan semua kelas — sebutkan itu. Kalau hasilnya kosong, jawab "belum ada jadwal" — jangan mengarang.',
      parameters: {
        type: 'object',
        properties: {
          hari: {
            type: 'string',
            enum: HARI_ENUM,
            description: 'Hari yang ditanya: hari_ini, besok, nama hari (senin..minggu), atau minggu_ini untuk seminggu penuh. Default: hari_ini.',
          },
          paket: {
            type: 'string',
            enum: ['A', 'B', 'C'],
            description: 'Paket kesetaraan: A = SD, B = SMP, C = SMA. Tanya dulu kalau penanya belum menyebutnya.',
          },
          kelas: {
            type: 'string',
            description: 'Kelas dalam paket itu. Paket A: 1-2, 3-4, atau 5-6 (gabung). Paket B: 7, 8, atau 9. Paket C: 10, 11, atau 12.',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_assignments',
      description:
        'Ambil daftar tugas aktif kelas beserta deadline. Sertakan status selesai milik penanya bila ada. Kalau hasilnya kosong, jawab "belum ada tugas".',
      parameters: {
        type: 'object',
        properties: {
          mapel: { type: 'string', description: 'Filter berdasarkan mata pelajaran (mis. Matematika). Kosongkan untuk semua mapel.' },
          hanya_belum_selesai: { type: 'boolean', description: 'true = hanya tugas yang belum diselesaikan penanya. Hanya berlaku untuk user login.' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_announcements',
      description: 'Ambil pengumuman terbaru kelas (yang pinned dulu). Kalau hasilnya kosong, jawab "belum ada pengumuman".',
      parameters: {
        type: 'object',
        properties: {
          batas: { type: 'integer', description: 'Jumlah pengumuman (1-10, default 5).' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_class_events',
      description: 'Ambil acara kelas mendatang dan ulangan yang akan datang. Kalau hasilnya kosong, jawab "belum ada acara/ulangan".',
      parameters: {
        type: 'object',
        properties: {
          jenis: { type: 'string', enum: ['semua', 'acara', 'ulangan'], description: 'Filter jenis: semua (default), acara saja, atau ulangan saja.' },
          hari_ke_depan: { type: 'integer', description: 'Jangkauan hari ke depan (1-60, default 30).' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_task_progress',
      description:
        'Ambil progres penyelesaian tugas: berapa dari total anggota yang sudah mengerjakan (angka x/23). Daftar NAMA siapa sudah/belum HANYA disertakan bila penanya pengelola — kalau hasil tidak menyertakan nama, sebutkan angkanya saja dan JANGAN menebak nama.',
      parameters: {
        type: 'object',
        properties: {
          tugas_id: { type: 'string', description: 'ID tugas tertentu (dari hasil get_assignments). Kosongkan untuk semua tugas aktif.' },
          judul: { type: 'string', description: 'Cari tugas berdasarkan sebagian judul (mis. "Tugas 1-15"). Kosongkan untuk semua tugas aktif.' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_class_cash',
      description:
        'Ambil kas kelas: total tagihan, total terkumpul, dan total belum dibayar. Status kas per anak HANYA disertakan bila penanya pengelola (per_anak) atau untuk penanya sendiri (kas_saya) — jangan sebutkan status kas anak lain kalau tidak ada di hasil.',
      parameters: {
        type: 'object',
        properties: {
          bulan: { type: 'string', description: 'Bulan dalam format YYYY-MM (mis. 2026-11). Kosongkan untuk bulan berjalan.' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_user_profile',
      description: 'Ambil profil penanya sendiri (nama, jabatan, panggilan, bio, sosmed). Hanya untuk user login. Jangan pernah meminta profil orang lain.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_poll_results',
      description: 'Ambil hasil polling kelas (agregat per opsi: jumlah suara + persen). Tidak ada data siapa memilih apa. Kalau hasilnya kosong, jawab "belum ada polling".',
      parameters: {
        type: 'object',
        properties: {
          hanya_aktif: { type: 'boolean', description: 'true = hanya polling yang masih dibuka (default true).' },
        },
        required: [],
      },
    },
  },
]

export const NAMA_TOOLS_PENUH: string[] = DEFINISI_TOOLS.map((t) => t.function.name)

// Tamu HANYA boleh data publik: jadwal, tugas, pengumuman, acara/
// ulangan, progres ANGKA, kas TOTAL, hasil polling. Profil dan semua
// data per-anak terlarang (dispatcher menolak nama tool-nya).
export const NAMA_TOOLS_TAMU: string[] = [
  'get_class_schedule',
  'get_assignments',
  'get_announcements',
  'get_class_events',
  'get_task_progress',
  'get_class_cash',
  'get_poll_results',
]

// ---------- Helper tanggal/jam (zona WIB) ----------
export const NAMA_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']

export function tanggalWIB(dari?: Date): string {
  const bagian = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(dari ?? new Date())
  const ambil = (t: string) => bagian.find((p) => p.type === t)?.value ?? ''
  return `${ambil('year')}-${ambil('month')}-${ambil('day')}`
}

export function tambahHari(tanggal: string, n: number): string {
  const [y, m, d] = tanggal.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  const p2 = (x: number) => String(x).padStart(2, '0')
  return `${t.getUTCFullYear()}-${p2(t.getUTCMonth() + 1)}-${p2(t.getUTCDate())}`
}

// 0 = Minggu, 1 = Senin, ..., 6 = Sabtu (sama seperti jadwal_pelajaran.hari).
export function angkaHari(tanggal: string): number {
  const [y, m, d] = tanggal.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function labelTanggalWIB(iso: string): string {
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00+07:00` : iso)
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d)
}

export function labelJam(jam: string): string {
  return jam.slice(0, 5)
}

export function labelDeadlineWIB(iso: string): string {
  const d = new Date(iso)
  const tanggal = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d)
  const jam = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d)
  return `${tanggal}, pukul ${jam} WIB`
}

export function formatRupiah(n: number): string {
  return `Rp ${Math.round(n).toLocaleString('id-ID')}`
}

// ---------- Helper kas (logika sama seperti src/lib/statistik.ts) ----------
export type StatusIuran = 'belum' | 'cicil' | 'lunas'

export function statusIuran(total: number, nominal: number): StatusIuran {
  if (total <= 0) return 'belum'
  if (total >= nominal) return 'lunas'
  return 'cicil'
}

export function totalBayarIuran(anggotaId: string, bulan: string, transaksi: BarisTransaksi[]): number {
  let total = 0
  for (const t of transaksi) {
    if (t.jenis === 'masuk' && t.anggota_id === anggotaId && t.bulan === bulan) total += t.jumlah
  }
  return total
}

export interface StatKasBulan {
  bulan: string
  lunas: number
  cicil: number
  belum: number
  tagihan: number
  terkumpul: number
  belumDibayar: number
}

export function agregatKas(iuran: BarisIuran[], transaksi: BarisTransaksi[]): {
  perBulan: StatKasBulan[]
  totalTagihan: number
  totalTerkumpul: number
  totalBelumDibayar: number
} {
  const perBulan = new Map<string, StatKasBulan>()
  for (const row of iuran) {
    const total = totalBayarIuran(row.anggota_id, row.bulan, transaksi)
    const status = statusIuran(total, row.jumlah)
    const stat = perBulan.get(row.bulan) ?? {
      bulan: row.bulan,
      lunas: 0,
      cicil: 0,
      belum: 0,
      tagihan: 0,
      terkumpul: 0,
      belumDibayar: 0,
    }
    if (status === 'lunas') stat.lunas += 1
    else if (status === 'cicil') stat.cicil += 1
    else stat.belum += 1
    stat.tagihan += row.jumlah
    stat.terkumpul += total
    stat.belumDibayar += Math.max(0, row.jumlah - total)
    perBulan.set(row.bulan, stat)
  }
  const daftar = [...perBulan.values()].sort((a, b) => a.bulan.localeCompare(b.bulan))
  return {
    perBulan: daftar,
    totalTagihan: daftar.reduce((s, b) => s + b.tagihan, 0),
    totalTerkumpul: daftar.reduce((s, b) => s + b.terkumpul, 0),
    totalBelumDibayar: daftar.reduce((s, b) => s + b.belumDibayar, 0),
  }
}

// ---------- Validasi argumen ----------
function parseArgumen(argumen: unknown): Record<string, unknown> | null {
  if (argumen === undefined || argumen === null) return {}
  if (typeof argumen === 'string') {
    const t = argumen.trim()
    if (!t) return {}
    try {
      const j: unknown = JSON.parse(t)
      return j !== null && typeof j === 'object' && !Array.isArray(j)
        ? (j as Record<string, unknown>)
        : null
    } catch {
      return null
    }
  }
  if (typeof argumen === 'object' && !Array.isArray(argumen)) {
    return argumen as Record<string, unknown>
  }
  return null
}

function validasiBulan(bulan: unknown): string | null {
  if (typeof bulan !== 'string') return null
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(bulan) ? bulan : null
}

function validasiArgumen(nama: string, arg: Record<string, unknown>): { ok: true; nilai: Record<string, unknown> } | { ok: false; error: string } {
  const str = (k: string, maks = 120): string | undefined => {
    const v = arg[k]
    if (v === undefined || v === null) return undefined
    if (typeof v !== 'string') return undefined
    return v.slice(0, maks)
  }
  const bil = (k: string, min: number, maks: number, dflt: number): number => {
    const v = arg[k]
    if (typeof v !== 'number' || !Number.isFinite(v)) return dflt
    return Math.max(min, Math.min(maks, Math.floor(v)))
  }
  const bool = (k: string, dflt: boolean): boolean => {
    const v = arg[k]
    return typeof v === 'boolean' ? v : dflt
  }
  switch (nama) {
    case 'get_class_schedule': {
      const hari = str('hari', 20) ?? 'hari_ini'
      if (!HARI_ENUM.includes(hari)) return { ok: false, error: 'argumen_tidak_valid' }
      // Paket/kelas opsional; kelas tanpa paket tetap diterima — paket
      // diturunkan dari kelasnya. Pasangan yang tidak cocok ditolak.
      let paket = str('paket', 1)
      const kelas = str('kelas', 4)
      if (paket !== undefined && !['A', 'B', 'C'].includes(paket)) {
        return { ok: false, error: 'argumen_tidak_valid' }
      }
      if (kelas !== undefined) {
        const dariKelas = (Object.keys(KELAS_PER_PAKET) as ('A' | 'B' | 'C')[]).find((k) =>
          KELAS_PER_PAKET[k].includes(kelas),
        )
        if (!dariKelas) return { ok: false, error: 'argumen_tidak_valid' }
        if (paket !== undefined && paket !== dariKelas) {
          return { ok: false, error: 'argumen_tidak_valid' }
        }
        paket = dariKelas
      }
      return { ok: true, nilai: { hari, paket, kelas } }
    }
    case 'get_assignments':
      return { ok: true, nilai: { mapel: str('mapel'), hanya_belum_selesai: bool('hanya_belum_selesai', false) } }
    case 'get_announcements':
      return { ok: true, nilai: { batas: bil('batas', 1, 10, 5) } }
    case 'get_class_events': {
      const jenis = str('jenis', 10) ?? 'semua'
      if (!['semua', 'acara', 'ulangan'].includes(jenis)) return { ok: false, error: 'argumen_tidak_valid' }
      return { ok: true, nilai: { jenis, hari_ke_depan: bil('hari_ke_depan', 1, 60, 30) } }
    }
    case 'get_task_progress':
      return { ok: true, nilai: { tugas_id: str('tugas_id', 64), judul: str('judul', 120) } }
    case 'get_class_cash': {
      const bulan = arg['bulan'] === undefined ? undefined : validasiBulan(arg['bulan'])
      if (arg['bulan'] !== undefined && bulan === null) return { ok: false, error: 'argumen_tidak_valid' }
      return { ok: true, nilai: { bulan } }
    }
    case 'get_user_profile':
      return { ok: true, nilai: {} }
    case 'get_poll_results':
      return { ok: true, nilai: { hanya_aktif: bool('hanya_aktif', true) } }
    default:
      return { ok: false, error: 'tool_tidak_dikenal' }
  }
}

// Resolve argumen hari -> tanggal target (YYYY-MM-DD WIB).
function tanggalUntukHari(hari: string, hariIni: string): string {
  if (hari === 'hari_ini') return hariIni
  if (hari === 'besok') return tambahHari(hariIni, 1)
  const target: Record<string, number> = {
    senin: 1,
    selasa: 2,
    rabu: 3,
    kamis: 4,
    jumat: 5,
    sabtu: 6,
    minggu: 0,
  }
  const t = target[hari]
  if (t === undefined) return hariIni
  const offset = (t - angkaHari(hariIni) + 7) % 7
  return tambahHari(hariIni, offset)
}

// ---------- Dispatcher ----------
export async function jalankanTool(
  db: DbAlat,
  konteks: KonteksTool,
  nama: unknown,
  argumen: unknown,
): Promise<HasilTool> {
  if (typeof nama !== 'string') return { ok: false, error: 'tool_tidak_dikenal' }
  const diizinkan = konteks.mode === 'tamu' ? NAMA_TOOLS_TAMU : NAMA_TOOLS_PENUH
  if (!diizinkan.includes(nama)) {
    return { ok: false, error: konteks.mode === 'tamu' ? 'tool_butuh_login' : 'tool_tidak_dikenal' }
  }
  const arg = parseArgumen(argumen)
  if (arg === null) return { ok: false, error: 'argumen_tidak_valid' }
  const v = validasiArgumen(nama, arg)
  if (!v.ok) return { ok: false, error: v.error }
  const a = v.nilai
  try {
    switch (nama) {
      case 'get_class_schedule': {
        const hari = a['hari'] as string
        const paket = a['paket'] as string | undefined
        const kelas = a['kelas'] as string | undefined
        if (hari === 'minggu_ini') {
          // Senin-Jumat minggu berjalan (tanggal dihitung dari hariIni).
          const angka = angkaHari(konteks.hariIni)
          const senin = tambahHari(konteks.hariIni, -((angka + 6) % 7))
          const hariList: { hari: string; tanggal: string; jadwal: unknown[]; kosong: boolean }[] = []
          for (let i = 0; i < 5; i++) {
            const tgl = tambahHari(senin, i)
            const rows = await db.jadwal(angkaHari(tgl), paket, kelas)
            hariList.push({
              hari: NAMA_HARI[angkaHari(tgl)],
              tanggal: tgl,
              jadwal: rows.map((r) => ({
                jam: `${labelJam(r.jam_mulai)}-${labelJam(r.jam_selesai)}`,
                mapel: r.mapel,
                guru: r.guru,
                paket: r.paket,
                kelas: r.kelas,
              })),
              kosong: rows.length === 0,
            })
          }
          return { ok: true, hasil: { minggu_ini: true, paket: paket ?? null, kelas: kelas ?? null, hari: hariList, kosong: hariList.every((h) => h.kosong) } }
        }
        const tanggal = tanggalUntukHari(hari, konteks.hariIni)
        const rows = await db.jadwal(angkaHari(tanggal), paket, kelas)
        const perubahan = await db.perubahan(tanggal, paket, kelas)
        const libur = perubahan.some((p) => p.jenis === 'libur')
        return {
          ok: true,
          hasil: {
            hari: NAMA_HARI[angkaHari(tanggal)],
            tanggal,
            tanggal_label: labelTanggalWIB(tanggal),
            paket: paket ?? null,
            kelas: kelas ?? null,
            libur,
            jadwal: libur
              ? []
              : rows.map((r) => ({
                  jam: `${labelJam(r.jam_mulai)}-${labelJam(r.jam_selesai)}`,
                  mapel: r.mapel,
                  guru: r.guru,
                  paket: r.paket,
                  kelas: r.kelas,
                })),
            perubahan: perubahan.map((p) => ({
              jenis: p.jenis,
              paket: p.paket,
              kelas: p.kelas,
              mapel: p.mapel,
              jam: p.jam_mulai ? `${labelJam(p.jam_mulai)}${p.jam_selesai ? `-${labelJam(p.jam_selesai)}` : ''}` : null,
              guru: p.guru,
              catatan: p.catatan,
            })),
            kosong: rows.length === 0 && perubahan.length === 0,
          },
        }
      }

      case 'get_assignments': {
        const semua = await db.tugasAktif()
        const mapel = (a['mapel'] as string | undefined)?.toLowerCase()
        let daftar = mapel ? semua.filter((t) => t.mapel.toLowerCase().includes(mapel)) : semua
        let selesai: string[] = []
        if (konteks.mode === 'penuh') {
          selesai = await db.selesaiSaya()
          if (a['hanya_belum_selesai'] === true) {
            const setSelesai = new Set(selesai)
            daftar = daftar.filter((t) => !setSelesai.has(t.id))
          }
        }
        const setSelesai = new Set(selesai)
        return {
          ok: true,
          hasil: {
            tugas: daftar.map((t) => ({
              id: t.id,
              judul: t.judul,
              mapel: t.mapel,
              deadline: t.deadline ? labelDeadlineWIB(t.deadline) : null,
              deskripsi: t.deskripsi,
              ...(konteks.mode === 'penuh' ? { selesai_saya: setSelesai.has(t.id) } : {}),
            })),
            kosong: daftar.length === 0,
          },
        }
      }

      case 'get_announcements': {
        const semua = await db.pengumuman()
        const daftar = semua.slice(0, a['batas'] as number)
        return {
          ok: true,
          hasil: {
            pengumuman: daftar.map((p) => ({
              judul: p.judul,
              isi: p.isi,
              pinned: p.pinned,
              tanggal: labelTanggalWIB(p.created_at),
            })),
            kosong: daftar.length === 0,
          },
        }
      }

      case 'get_class_events': {
        const jenis = a['jenis'] as string
        const batasTanggal = tambahHari(konteks.hariIni, a['hari_ke_depan'] as number)
        const acaraSemua = jenis === 'ulangan' ? [] : await db.acara()
        const ulanganSemua = jenis === 'acara' ? [] : await db.ulangan()
        const acara = acaraSemua
          .filter((e) => e.tanggal_mulai.slice(0, 10) <= batasTanggal)
          .map((e) => ({
            judul: e.judul,
            deskripsi: e.deskripsi,
            tanggal_mulai: labelDeadlineWIB(e.tanggal_mulai),
            tanggal_selesai: e.tanggal_selesai ? labelDeadlineWIB(e.tanggal_selesai) : null,
            lokasi: e.lokasi,
          }))
        const ulangan = ulanganSemua
          .filter((u) => u.tanggal.slice(0, 10) <= batasTanggal)
          .map((u) => ({
            judul: u.judul,
            mapel: u.mapel,
            tanggal: labelTanggalWIB(u.tanggal),
            keterangan: u.keterangan,
          }))
        return { ok: true, hasil: { acara, ulangan, kosong: acara.length === 0 && ulangan.length === 0 } }
      }

      case 'get_task_progress': {
        const semua = await db.tugasAktif()
        const ringkasan = await db.ringkasanTugas()
        const peta = new Map(ringkasan.map((r) => [r.tugas_id, r]))
        let daftar = semua
        const tugasId = a['tugas_id'] as string | undefined
        const judul = (a['judul'] as string | undefined)?.toLowerCase()
        if (tugasId) daftar = daftar.filter((t) => t.id === tugasId)
        else if (judul) daftar = daftar.filter((t) => t.judul.toLowerCase().includes(judul))
        const progres: Record<string, unknown>[] = []
        // Nama hanya untuk pengelola; ambil daftar selesai per tugas
        // (maks 10 tugas supaya putaran tool tetap ringan).
        for (const t of daftar.slice(0, 10)) {
          const r = peta.get(t.id)
          const item: Record<string, unknown> = {
            tugas_id: t.id,
            judul: t.judul,
            mapel: t.mapel,
            sudah: r?.jumlah ?? 0,
            total: r?.total_anggota ?? 0,
            persen: r && r.total_anggota > 0 ? Math.round((r.jumlah / r.total_anggota) * 100) : 0,
          }
          if (konteks.pengelola) {
            const selesai = await db.daftarSelesai(t.id)
            const namaSelesai = selesai.map((s) => s.nama)
            const semuaAnggota = await db.anggota()
            const setSelesai = new Set(namaSelesai)
            item['sudah_nama'] = namaSelesai
            item['belum_nama'] = semuaAnggota.map((m) => m.nama).filter((n) => !setSelesai.has(n))
          }
          progres.push(item)
        }
        return { ok: true, hasil: { progres, kosong: progres.length === 0 } }
      }

      case 'get_class_cash': {
        const bulan = (a['bulan'] as string | undefined) ?? konteks.hariIni.slice(0, 7)
        const iuran = await db.iuran()
        const transaksi = await db.transaksiKas()
        const agregat = agregatKas(iuran, transaksi)
        const statBulan = agregat.perBulan.find((b) => b.bulan === bulan) ?? {
          bulan,
          lunas: 0,
          cicil: 0,
          belum: 0,
          tagihan: 0,
          terkumpul: 0,
          belumDibayar: 0,
        }
        const hasil: Record<string, unknown> = {
          bulan,
          total_tagihan: agregat.totalTagihan,
          total_terkumpul: agregat.totalTerkumpul,
          total_belum_dibayar: agregat.totalBelumDibayar,
          bulan_ini: {
            tagihan: statBulan.tagihan,
            terkumpul: statBulan.terkumpul,
            belum_dibayar: statBulan.belumDibayar,
            lunas: statBulan.lunas,
            cicil: statBulan.cicil,
            belum: statBulan.belum,
          },
          kosong: iuran.length === 0,
        }
        if (konteks.mode === 'penuh' && konteks.memberId) {
          const baris = iuran.find((r) => r.anggota_id === konteks.memberId && r.bulan === bulan)
          if (baris) {
            const bayar = totalBayarIuran(konteks.memberId, bulan, transaksi)
            hasil['kas_saya'] = {
              nominal: baris.jumlah,
              sudah_bayar: bayar,
              status: statusIuran(bayar, baris.jumlah),
              kurang: Math.max(0, baris.jumlah - bayar),
            }
          } else {
            hasil['kas_saya'] = null
          }
        }
        if (konteks.pengelola) {
          const semuaAnggota = await db.anggota()
          const nama = new Map(semuaAnggota.map((m) => [m.id, m.nama]))
          const perAnak = iuran
            .filter((r) => r.bulan === bulan)
            .map((r) => {
              const bayar = totalBayarIuran(r.anggota_id, bulan, transaksi)
              return {
                nama: nama.get(r.anggota_id) ?? 'Anggota',
                total_bayar: bayar,
                nominal: r.jumlah,
                status: statusIuran(bayar, r.jumlah),
                kurang: Math.max(0, r.jumlah - bayar),
              }
            })
            .sort((x, y) => x.nama.localeCompare(y.nama, 'id-ID'))
          hasil['per_anak'] = perAnak
        }
        return { ok: true, hasil }
      }

      case 'get_user_profile': {
        if (!konteks.memberId) {
          return {
            ok: true,
            hasil: {
              peran: konteks.peran,
              nama: null,
              terikat: false,
              catatan: 'Akun ini tidak terikat ke anggota kelas (mis. guru/admin).',
            },
          }
        }
        const p = await db.profil(konteks.memberId)
        if (!p) return { ok: false, error: 'profil_tidak_ditemukan' }
        return {
          ok: true,
          hasil: {
            nama: p.nama,
            jabatan: p.jabatan,
            nama_panggilan: p.nama_panggilan,
            bio: p.bio,
            instagram: p.instagram,
            tiktok: p.tiktok,
            peran: konteks.peran,
          },
        }
      }

      case 'get_poll_results': {
        const hanyaAktif = a['hanya_aktif'] as boolean
        const daftar = await db.polling()
        const opsi = await db.opsiPolling()
        const hasil = await db.hasilPolling()
        const jumlahPerOpsi = new Map(hasil.map((h) => [h.opsi_id, h.jumlah]))
        const polling = daftar
          .filter((p) => !hanyaAktif || !p.ditutup)
          .map((p) => {
            const opsiPolling = opsi
              .filter((o) => o.polling_id === p.id)
              .sort((x, y) => x.urutan - y.urutan)
            const totalSuara = opsiPolling.reduce((s, o) => s + (jumlahPerOpsi.get(o.id) ?? 0), 0)
            return {
              judul: p.judul,
              deskripsi: p.deskripsi,
              ditutup: p.ditutup,
              tenggat: p.tenggat ? labelTanggalWIB(p.tenggat) : null,
              total_suara: totalSuara,
              opsi: opsiPolling.map((o) => {
                const jumlah = jumlahPerOpsi.get(o.id) ?? 0
                return {
                  teks: o.teks,
                  jumlah,
                  persen: totalSuara > 0 ? Math.round((jumlah / totalSuara) * 100) : 0,
                }
              }),
            }
          })
        return { ok: true, hasil: { polling, kosong: polling.length === 0 } }
      }

      default:
        return { ok: false, error: 'tool_tidak_dikenal' }
    }
  } catch {
    return { ok: false, error: 'gagal_baca_data' }
  }
}

// Ringkasan untuk ai_audit_log: nama tool + jumlah baris saja.
// TIDAK PERNAH berisi isi data (judul, nama siswa, nilai).
export function ringkasanHasilTool(nama: string, hasil: unknown): string {
  const h = (hasil ?? {}) as Record<string, unknown>
  const jumlah = (k: string): number => (Array.isArray(h[k]) ? (h[k] as unknown[]).length : 0)
  switch (nama) {
    case 'get_class_schedule':
      return Array.isArray(h['hari']) ? `jadwal:minggu_ini:${String(h['paket'] ?? '-')}/${String(h['kelas'] ?? '-')}:${(h['hari'] as unknown[]).length} hari` : `jadwal:${String(h['tanggal'] ?? '?')}:${String(h['paket'] ?? '-')}/${String(h['kelas'] ?? '-')}:${jumlah('jadwal')} baris`
    case 'get_assignments':
      return `tugas:${jumlah('tugas')} aktif`
    case 'get_announcements':
      return `pengumuman:${jumlah('pengumuman')} baris`
    case 'get_class_events':
      return `acara:${jumlah('acara')} ulangan:${jumlah('ulangan')}`
    case 'get_task_progress':
      return `progres:${jumlah('progres')} tugas`
    case 'get_class_cash':
      return `kas:${String(h['bulan'] ?? '?')}`
    case 'get_user_profile':
      return 'profil:saya'
    case 'get_poll_results':
      return `polling:${jumlah('polling')}`
    default:
      return nama
  }
}
// == AKHIR BLOK tools.ts ==

const corsHeaders = {
  'Access-Control-Allow-Origin': 'https://skb25.my.id',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const OPENROUTER_URL = (Deno.env.get('OPENROUTER_URL') ?? OPENROUTER_BASE_URL).replace(/\/$/, '')
const OPENROUTER_API_KEY = Deno.env.get('OPENROUTER_API_KEY') ?? ''

// Ambil sub dari JWT (gateway sudah memverifikasi tanda tangannya).
function subDariJwt(req: Request): string | null {
  const auth = req.headers.get('Authorization') ?? ''
  const m = auth.match(/^Bearer\s+(.+)$/)
  if (!m) return null
  try {
    const payload = JSON.parse(atob(m[1].split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return typeof payload.sub === 'string' ? payload.sub : null
  } catch {
    return null
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

async function bacaSetelanAi(admin: ReturnType<typeof createClient>): Promise<Record<string, string>> {
  const nilai: Record<string, string> = {}
  const { data } = await admin.from('site_settings').select('key, value').like('key', 'ai_%')
  for (const r of (data ?? []) as { key: string; value: string }[]) nilai[r.key] = r.value
  return nilai
}

// Akses data untuk read tools Fase 3 (lihat tools.ts: DbAlat).
// Tabel publik dibaca lewat klien admin (service-role); RPC
// daftar_selesai_tugas WAJIB lewat klien pemanggil (JWT) karena RPC
// itu memakai auth.uid() untuk cek peran — lewat service-role
// auth.uid() null dan RPC menolak.
function buatDb(
  admin: ReturnType<typeof createClient>,
  pemanggil: ReturnType<typeof createClient>,
  sub: string,
  hariIni: string,
): DbAlat {
  const awalHariIni = new Date(`${hariIni}T00:00:00+07:00`).toISOString()
  return {
    jadwal: async (hari, paket, kelas) => {
      // Tanpa paket/kelas: semua kelas (dipakai kalau model belum tahu
      // kelas penanya). Perubahan tanpa paket/kelas (NULL) berlaku
      // untuk semua kelas.
      let q = admin
        .from('jadwal_pelajaran')
        .select('hari, paket, kelas, jam_mulai, jam_selesai, mapel, guru')
        .eq('hari', hari)
      if (paket) q = q.eq('paket', paket)
      if (kelas) q = q.eq('kelas', kelas)
      const { data } = await q.order('jam_mulai')
      return ((data ?? []) as BarisJadwal[])
    },
    perubahan: async (tanggal, paket, kelas) => {
      let q = admin
        .from('jadwal_perubahan')
        .select('tanggal, jenis, paket, kelas, mapel, jam_mulai, jam_selesai, guru, catatan')
        .eq('tanggal', tanggal)
      // Perubahan tanpa paket/kelas (NULL) berlaku untuk semua kelas.
      if (paket) q = q.or(`paket.is.null,paket.eq.${paket}`)
      if (kelas) q = q.or(`kelas.is.null,kelas.eq.${kelas}`)
      const { data } = await q.order('created_at')
      return ((data ?? []) as BarisPerubahan[])
    },
    tugasAktif: async () => {
      const { data } = await admin
        .from('tugas')
        .select('id, judul, mapel, deskripsi, deadline')
        .eq('diarsipkan', false)
        .order('deadline')
      return ((data ?? []) as BarisTugas[])
    },
    selesaiSaya: async () => {
      const { data } = await admin.from('tugas_selesai').select('tugas_id').eq('user_id', sub)
      return ((data ?? []) as { tugas_id: string }[]).map((r) => r.tugas_id)
    },
    pengumuman: async () => {
      const { data } = await admin
        .from('pengumuman')
        .select('judul, isi, pinned, created_at')
        .order('pinned', { ascending: false })
        .order('created_at', { ascending: false })
      return ((data ?? []) as BarisPengumuman[])
    },
    acara: async () => {
      const { data } = await admin
        .from('acara')
        .select('judul, deskripsi, tanggal_mulai, tanggal_selesai, lokasi')
        .eq('diarsipkan', false)
        .gte('tanggal_mulai', awalHariIni)
        .order('tanggal_mulai')
      return ((data ?? []) as BarisAcara[])
    },
    ulangan: async () => {
      const { data } = await admin
        .from('ulangan')
        .select('judul, mapel, tanggal, keterangan')
        .gte('tanggal', awalHariIni)
        .order('tanggal')
      return ((data ?? []) as BarisUlangan[])
    },
    ringkasanTugas: async () => {
      const { data } = await admin.rpc('ringkasan_selesai_tugas')
      return ((data ?? []) as RingkasanTugas[])
    },
    daftarSelesai: async (tugasId) => {
      const { data, error } = await pemanggil.rpc('daftar_selesai_tugas', { p_tugas_id: tugasId })
      if (error || !data) return []
      return (data as BarisSelesai[])
    },
    iuran: async () => {
      const { data } = await admin.from('kas_iuran').select('anggota_id, bulan, jumlah')
      return ((data ?? []) as BarisIuran[])
    },
    transaksiKas: async () => {
      const { data } = await admin
        .from('kas_transaksi')
        .select('jenis, jumlah, anggota_id, bulan')
        .limit(1000)
      return ((data ?? []) as BarisTransaksi[])
    },
    profil: async (memberId) => {
      const { data } = await admin
        .from('profiles')
        .select('nama, jabatan, nama_panggilan, bio, instagram, tiktok')
        .eq('id', memberId)
        .maybeSingle()
      return (data as BarisProfil | null) ?? null
    },
    polling: async () => {
      const { data } = await admin
        .from('polling')
        .select('id, judul, deskripsi, ditutup, tenggat')
        .order('created_at', { ascending: false })
      return ((data ?? []) as BarisPolling[])
    },
    opsiPolling: async () => {
      const { data } = await admin
        .from('polling_opsi')
        .select('id, polling_id, teks, urutan')
        .order('urutan')
      return ((data ?? []) as BarisOpsi[])
    },
    hasilPolling: async () => {
      const { data } = await admin.from('polling_hasil').select('polling_id, opsi_id, jumlah')
      return ((data ?? []) as BarisHasilPolling[])
    },
    anggota: async () => {
      // Wali Kelas BUKAN siswa (migrasi 049): jangan masuk daftar
      // Sudah/Belum tugas untuk pengelola.
      const { data } = await admin.from('profiles').select('id, nama, jabatan').order('nama')
      return (((data ?? []) as { id: string; nama: string; jabatan?: string | null }[])
        .filter((m) => (m.jabatan ?? '').trim().toLowerCase() !== 'wali kelas')
        .map((m) => ({ id: m.id, nama: m.nama })) as BarisAnggota[])
    },
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'method_tidak_didukung' }, 405)
  try {
    const admin = createClient(SUPABASE_URL, SERVICE_KEY)

    // 1. Kill-switch (Dashboard -> Pengaturan, tanpa deploy).
    const nilai = await bacaSetelanAi(admin)
    if (nilai['ai_aktif'] !== '1') return json({ error: 'ai_nonaktif' }, 503)
    const rantai = parseRantai(nilai['ai_rantai_model'])

    // 2. Identitas pemanggil.
    const sub = subDariJwt(req)
    if (!sub) return json({ error: 'butuh_login' }, 401)
    const pemanggil = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })

    // 3. Boleh chat mode penuh? (terikat anggota / guru / admin)
    const { data: boleh } = await pemanggil.rpc('ai_boleh_chat')
    if (boleh !== true) return json({ error: 'butuh_nama' }, 403)

    // 4. Body + validasi (pesan + foto opsional).
    let body: { percakapan_id?: unknown; pesan?: unknown; idempotency_key?: unknown; foto?: unknown } = {}
    try {
      body = await req.json()
    } catch {
      return json({ error: 'body_tidak_valid' }, 400)
    }
    const v = validasiPesan(body.pesan)
    if (!v.ok) return json({ error: v.error }, 400)
    const pesan = v.teks
    // Foto (vision): divalidasi SEBELUM rate limit supaya foto yang
    // tidak valid tidak menghabiskan kuota harian.
    const adaFotoBody = body.foto !== undefined && body.foto !== null
    const fotoValid = adaFotoBody ? validasiFoto(body.foto) : null
    if (fotoValid && !fotoValid.ok) {
      return json({ error: fotoValid.error }, fotoValid.error === 'foto_terlalu_besar' ? 413 : 400)
    }
    const fotoDataUrl = fotoValid?.ok ? fotoValid.dataUrl : null
    const adaFoto = fotoValid?.ok === true

    // 5. Rate limit server-side (naik 1 pemakaian; habis -> 429).
    const { data: lolos } = await pemanggil.rpc('ai_cek_rate_limit')
    if (lolos !== true) {
      const { data: sisa } = await pemanggil.rpc('ai_sisa_kuota')
      const s = (Array.isArray(sisa) ? sisa[0] : null) as { terpakai?: number; batas?: number } | null
      return json({ error: 'rate_limited', terpakai: s?.terpakai ?? null, batas: s?.batas ?? null }, 429)
    }

    // 6. Percakapan (milik sendiri; buat baru bila belum ada).
    let percakapanId: string | null =
      typeof body.percakapan_id === 'string' && body.percakapan_id.length > 0 ? body.percakapan_id : null
    if (percakapanId) {
      const { data: ada } = await admin
        .from('ai_percakapan')
        .select('id')
        .eq('id', percakapanId)
        .eq('user_id', sub)
        .maybeSingle()
      if (!ada) return json({ error: 'percakapan_tidak_ditemukan' }, 404)
    } else {
      const { data: baru, error: errBaru } = await pemanggil.rpc('ai_buat_percakapan', {
        p_judul: pesan.slice(0, 40),
      })
      if (errBaru || !baru) return json({ error: 'gagal_buat_percakapan' }, 500)
      percakapanId = (baru as { id: string }).id
    }

    // 7. Idempotency: kirim ulang kunci yang sama -> kembalikan balasan
    //    yang sudah tersimpan, tanpa memanggil provider lagi.
    const kunci =
      typeof body.idempotency_key === 'string' && body.idempotency_key.length > 0
        ? body.idempotency_key.slice(0, 128)
        : null
    if (kunci) {
      const { data: duplikat } = await admin
        .from('ai_pesan')
        .select('id, dibuat_pada')
        .eq('percakapan_id', percakapanId)
        .eq('idempotency_key', kunci)
        .eq('peran', 'user')
        .maybeSingle()
      if (duplikat) {
        // gte (bukan gt): baris user + balasan bisa berbagi timestamp
        // yang sama (insert berurutan dalam satu transaksi/milidetik) —
        // dengan gt, balasan tersimpan terlewat dan provider dipanggil
        // lagi + balasan kedua tersimpan. Balasan pertama pada/setelah
        // pesan user adalah jawabannya (pesan tersimpan berurutan).
        const { data: balasan } = await admin
          .from('ai_pesan')
          .select('id, isi, model, provider')
          .eq('percakapan_id', percakapanId)
          .eq('peran', 'assistant')
          .gte('dibuat_pada', (duplikat as { dibuat_pada: string }).dibuat_pada)
          .order('dibuat_pada', { ascending: true })
          .limit(1)
          .maybeSingle()
        if (balasan) {
          const b = balasan as { id: string; isi: string; model: string | null; provider: string | null }
          return json({
            jawaban: b.isi,
            provider: b.provider,
            model: b.model,
            percakapan_id: percakapanId,
            pesan_id: b.id,
            duplikat: true,
          })
        }
      }
    }

    // 8. Konteks: 20 pesan terakhir + nama + peran penanya SAJA.
    const { data: riwayat } = await admin
      .from('ai_pesan')
      .select('peran, isi')
      .eq('percakapan_id', percakapanId)
      .order('dibuat_pada', { ascending: false })
      .limit(20)
    const konteks = ((riwayat ?? []) as { peran: string; isi: string }[])
      .reverse()
      .map((m) => ({ role: m.peran, content: m.isi }))
    const { data: peranUser } = await admin.from('user_roles').select('role').eq('user_id', sub)
    const daftarPeran = ((peranUser ?? []) as { role: string }[]).map((r) => r.role)
    let peran = 'siswa'
    if (daftarPeran.includes('admin')) peran = 'admin'
    else if (daftarPeran.includes('guru')) peran = 'guru'
    else if (daftarPeran.includes('ketua')) peran = 'ketua'
    else if (daftarPeran.includes('sekretaris')) peran = 'sekretaris'
    else if (daftarPeran.includes('bendahara')) peran = 'bendahara'
    let nama = peran === 'guru' ? 'Guru' : peran === 'admin' ? 'Admin' : 'siswa'
    const { data: ikatan } = await admin
      .from('member_logins')
      .select('member_id')
      .eq('user_id', sub)
      .maybeSingle()
    if (ikatan) {
      const { data: prof } = await admin
        .from('profiles')
        .select('nama')
        .eq('id', (ikatan as { member_id: string }).member_id)
        .maybeSingle()
      if (prof) nama = (prof as { nama: string }).nama
    }
    const memberId = ikatan ? (ikatan as { member_id: string }).member_id : null
    // Pengelola (boleh lihat nama Sudah/Belum + kas per anak) = admin/
    // ketua/sekretaris — SAMA seperti RPC daftar_selesai_tugas dan
    // "Lihat siapa" di /tugas. Guru BUKAN pengelola untuk tugas/kas.
    const pengelola = peran === 'admin' || peran === 'ketua' || peran === 'sekretaris'
    const hariIni = tanggalWIB()
    const konteksTool: KonteksTool = { mode: 'penuh', peran, pengelola, memberId, userId: sub, hariIni }
    const db = buatDb(admin, pemanggil, sub, hariIni)
    const pesanModel: PesanChat[] = [
      {
        role: 'system',
        content: `${SYSTEM_PROMPT_PENUH}\n\nHari ini: ${labelTanggalWIB(hariIni)} (WIB).\nPenanya: ${nama} (peran: ${peran}).`,
      },
      ...konteks,
      { role: 'user', content: pesan },
    ]

    // 9. Putaran tool Fase 3 + rantai provider OpenRouter langsung.
    //    Maks 2 putaran tool; putaran terakhir tanpa tools supaya model
    //    WAJIB menjawab teks (bukan memanggil tool lagi). Pesan
    //    tool_calls + hasil tool hanya hidup di memori putaran ini —
    //    yang tersimpan ke riwayat hanya pesan user + jawaban akhir
    //    (langkah 10), supaya riwayat tetap bersih.
    const MAKS_PUTARAN_ALAT = 2
    let hasil: HasilRantai | null = null
    // Deadline TOTAL satu request (audit A1+A3): satu batasAkhir yang
    // sama dipakai semua putaran tool, supaya totalnya tidak pernah
    // melewati ~75 detik walau ada 3 putaran.
    const batasAkhirAI = Date.now() + DEADLINE_TOTAL_MS
    // Vision dulu bila ada foto: hanya model VL yang bisa melihat
    // gambar. Bila VL menjawab, itu jawabannya (tanpa putaran tool).
    // Bila VL gagal/kosong, jatuh ke putaran biasa dengan catatan
    // jujur bahwa fotonya tidak terbaca (model teks tidak menerima
    // gambar). Deadline total dipakai bersama (batasAkhirAI).
    if (fotoDataUrl) {
      const hFoto = await cobaBacaFoto(fetch, OPENROUTER_URL, rantai, pesanModel, fotoDataUrl, {
        apiKey: OPENROUTER_API_KEY || undefined,
        batasAkhir: batasAkhirAI,
      })
      if (hFoto.jawaban && hFoto.model && hFoto.provider) {
        hasil = hFoto
      } else {
        pesanModel[pesanModel.length - 1] = pesanPenggunaFotoGagal(pesan)
      }
    }
    for (let putaran = 0; putaran <= MAKS_PUTARAN_ALAT && !hasil; putaran++) {
      const h = await panggilRantai(fetch, OPENROUTER_URL, rantai, pesanModel, {
        apiKey: OPENROUTER_API_KEY || undefined,
        batasAkhir: batasAkhirAI,
        tools: putaran < MAKS_PUTARAN_ALAT ? DEFINISI_TOOLS : undefined,
      })
      hasil = h
      if (!h.jawaban && !h.model && !h.toolCalls) break
      if (!h.toolCalls || h.toolCalls.length === 0) break
      // Pesan asisten yang memanggil tool (dikirim balik apa adanya).
      pesanModel.push({
        role: 'assistant',
        content: h.jawaban ?? '',
        tool_calls: h.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function' as const,
          function: { name: tc.nama, arguments: tc.argumen },
        })),
      })
      for (const tc of h.toolCalls.slice(0, 4)) {
        const r = await jalankanTool(db, konteksTool, tc.nama, tc.argumenJson ?? tc.argumen)
        await admin.from('ai_audit_log').insert({
          user_id: sub,
          aksi: 'tool',
          tool: tc.nama,
          ringkasan: ringkasanHasilTool(tc.nama, r.ok ? r.hasil : null),
          status: r.ok ? 'ok' : 'gagal',
        })
        pesanModel.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(r.ok ? r.hasil : { error: r.error ?? 'gagal_baca_data' }),
        })
      }
    }
    if (!hasil || !hasil.jawaban || !hasil.model || !hasil.provider) {
      // Deadline total tercapai: balas error bersih (504), JANGAN
      // biarkan function hang sampai worker dibunuh (HTTP 546).
      if (hasil?.deadline === true) {
        await admin
          .from('ai_audit_log')
          .insert({ user_id: sub, aksi: 'chat', ringkasan: 'ai_timeout', status: 'gagal' })
        return json(
          {
            error: 'ai_timeout',
            jawaban: 'Maaf, AI-nya lama merespons. Coba lagi sebentar lagi, ya.',
            percobaan: hasil?.percobaan ?? [],
          },
          504,
        )
      }
      await admin
        .from('ai_audit_log')
        .insert({ user_id: sub, aksi: 'chat', ringkasan: 'semua_provider_gagal', status: 'gagal' })
      return json({ error: 'semua_provider_gagal', percobaan: hasil?.percobaan ?? [] }, 502)
    }

    // 10. Simpan pesan user + jawaban + audit (ringkasan tanpa isi).
    //     ada_foto = penanda saja — base64 foto TIDAK PERNAH disimpan.
    if (kunci) {
      await admin
        .from('ai_pesan')
        .upsert(
          { percakapan_id: percakapanId, peran: 'user', isi: pesan, idempotency_key: kunci, ada_foto: adaFoto },
          { onConflict: 'percakapan_id,idempotency_key' },
        )
    } else {
      await admin.from('ai_pesan').insert({ percakapan_id: percakapanId, peran: 'user', isi: pesan, ada_foto: adaFoto })
    }
    const { data: pesanAi } = await admin
      .from('ai_pesan')
      .insert({
        percakapan_id: percakapanId,
        peran: 'assistant',
        isi: hasil.jawaban,
        model: hasil.model,
        provider: hasil.provider,
        token_masuk: hasil.tokenMasuk,
        token_keluar: hasil.tokenKeluar,
      })
      .select('id')
      .single()
    await admin
      .from('ai_percakapan')
      .update({ diperbarui_pada: new Date().toISOString() })
      .eq('id', percakapanId)
    await admin
      .from('ai_audit_log')
      .insert({ user_id: sub, aksi: 'chat', ringkasan: hasil.model, status: 'ok' })
    const { data: sisa } = await pemanggil.rpc('ai_sisa_kuota')
    const s = (Array.isArray(sisa) ? sisa[0] : null) as { terpakai?: number; batas?: number } | null
    return json({
      jawaban: hasil.jawaban,
      provider: hasil.provider,
      model: hasil.model,
      percakapan_id: percakapanId,
      pesan_id: (pesanAi as { id: string } | null)?.id ?? null,
      terpakai: s?.terpakai ?? null,
      batas: s?.batas ?? null,
    })
  } catch (e) {
    console.error('skb25-ai error', e)
    return json({ error: 'server_error' }, 500)
  }
})
