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
