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
