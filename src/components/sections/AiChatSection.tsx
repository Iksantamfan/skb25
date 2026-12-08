// Seksi chat SKB 25 AI (v10.41, Fase 3: Class Data Retrieval).
// Mode tamu: chat info publik, tanpa riwayat. Mode siap (login +
// nama terverifikasi): riwayat tersimpan 90 hari. Mode butuh-nama:
// arahkan ke /pilih-nama. AI dimatikan (ai_aktif=0): kartu off.
// Fase 3: AI menjawab dari data kelas terbaru lewat read tools
// (jadwal/tugas/pengumuman/kas/acara/polling) — masih belum bisa
// mengubah data apa pun (aksi menyusul di Fase 4).
// v10.54: kirim foto ke AI (vision) — foto dikompres di klien lalu
// dikirim sebagai base64; VL menjawab, riwayat hanya menyimpan
// penanda ada_foto (base64 tidak disimpan).
// v10.56: UX chat ala aplikasi chat — composer jadi bar bawah di luar
// card mana pun (di atas nav bawah), daftar pesan jadi area scroll
// sendiri setinggi sisa layar, info Fase 3 pindah ke panel lipat di
// bawah header, textarea 16px + auto-grow maks ~5 baris (tanpa
// auto-zoom iOS), jam pesan tampil di tiap gelembung.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  Bot,
  Image as ImageIcon,
  ImagePlus,
  Info,
  Plus,
  Send,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import {
  BATAS_FOTO_ASLI,
  SARAN_PROMPT,
  ambilPesan,
  daftarPercakapan,
  hapusPercakapan,
  kirimPesan,
  labelProvider,
  modeChat,
  pesanErrorAi,
  sisaKuota,
} from '../../lib/aiChat'
import { blobKeDataUrl, kecilkanGambarUntukAI } from '../../lib/kecilkanGambar'
import type { PercakapanAI, PesanAI } from '../../lib/types'
import { Button, EmptyState, LoadingSpinner } from '../ui'
import PesanMarkdown from '../PesanMarkdown'
import { SectionHeading } from './shared'

// Pesan lokal (baru dikirim) bisa membawa foto yang baru dipilih —
// data URL-nya hanya hidup di memori sesi ini, TIDAK disimpan ke DB.
type PesanLokal = PesanAI & { fotoUrl?: string }

// Textarea composer: font 16px (iOS Safari tidak auto-zoom di bawah
// 16px — Iksan benci auto-zoom, v10.32) + line-height tetap supaya
// auto-grow bisa dihitung per baris.
const textareaClass =
  'w-full rounded-2xl border border-white/70 bg-white/70 px-3 py-2.5 text-base leading-6 text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]'

// Tinggi maks textarea: 5 baris (5 × 24px) + padding vertikal (20px).
const TEXTAREA_TINGGI_MAKS = 140

/** Jam pesan 'HH.MM' (WIB) dari ISO instant; '' kalau tidak valid. */
function jamPesan(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function AiChatSection() {
  const { user, memberLogin, roles, isGuru, memberLoginChecked, loading } = useAuth()
  const isAdmin = roles.includes('admin')
  const mode = modeChat(user?.id ?? null, memberLogin, isAdmin, isGuru)

  const [daftar, setDaftar] = useState<PercakapanAI[]>([])
  const [aktifId, setAktifId] = useState<string | null>(null)
  const [pesanList, setPesanList] = useState<PesanLokal[]>([])
  const [input, setInput] = useState('')
  const [mengirim, setMengirim] = useState(false)
  const [error, setError] = useState('')
  const [aiMati, setAiMati] = useState(false)
  const [memuat, setMemuat] = useState(true)
  const [kuota, setKuota] = useState<{ terpakai: number; batas: number } | null>(null)
  const [hapusSiap, setHapusSiap] = useState(false)
  // Panel info Fase 3 (v10.56): tertutup default supaya tidak makan
  // tempat layar; dibuka lewat tombol "Tentang SKB 25 AI".
  const [infoBuka, setInfoBuka] = useState(false)
  // Foto untuk vision (v10.54): 1 foto/pesan, dikompres di klien.
  const [foto, setFoto] = useState<{ dataUrl: string; nama: string } | null>(null)
  const [fotoError, setFotoError] = useState('')
  const inputFotoRef = useRef<HTMLInputElement>(null)
  const daftarRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const muatDaftar = useCallback(async () => {
    try {
      const rows = await daftarPercakapan()
      setDaftar(rows)
      // Buka percakapan terbaru otomatis supaya riwayat langsung
      // terlihat setelah reload — sebelumnya chat tampak kosong padahal
      // riwayat ada (aktifId tetap null sampai pengguna memilih manual).
      if (rows.length > 0) setAktifId((sekarang) => sekarang ?? rows[0].id)
    } catch {
      // Abaikan — daftar kosong, chat tetap bisa dipakai.
    }
  }, [])

  useEffect(() => {
    if (loading || !memberLoginChecked) return
    setMemuat(true)
    if (mode === 'siap') {
      void Promise.all([muatDaftar(), sisaKuota().then((k) => setKuota(k))]).finally(() => setMemuat(false))
    } else {
      setMemuat(false)
    }
  }, [loading, memberLoginChecked, mode, muatDaftar])

  useEffect(() => {
    if (mode !== 'siap' || !aktifId) {
      if (mode !== 'siap') setPesanList([])
      return
    }
    let hidup = true
    void ambilPesan(aktifId)
      .then((rows) => {
        if (hidup) setPesanList(rows)
      })
      .catch(() => {
        if (hidup) setPesanList([])
      })
    return () => {
      hidup = false
    }
  }, [aktifId, mode])

  // Gulir daftar pesan ke bawah (area scroll sendiri, bukan halaman).
  // v10.64: jangan tarik paksa kalau pengguna lagi baca ke atas; saat
  // ganti percakapan langsung ke bawah tanpa animasi (smooth hanya saat
  // streaming). Foto yang telat dimuat menggeser tinggi konten — gulir
  // ulang saat foto selesai dimuat supaya ujung pesan tidak keiris.
  const dekatBawahRef = useRef(true)
  const gulirKeBawah = (halus: boolean) => {
    const el = daftarRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: halus ? 'smooth' : 'auto' })
  }
  const onScrollDaftar = () => {
    const el = daftarRef.current
    if (!el) return
    dekatBawahRef.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < 120
  }
  useEffect(() => {
    if (dekatBawahRef.current) gulirKeBawah(mengirim)
  }, [pesanList, mengirim])

  // Textarea auto-grow sampai ~5 baris, lalu scroll di dalam textarea.
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, TEXTAREA_TINGGI_MAKS)}px`
  }, [input])

  function pilihPercakapan(id: string) {
    setAktifId(id === '' ? null : id)
    setPesanList([])
    setError('')
    setHapusSiap(false)
  }

  function percakapanBaru() {
    setAktifId(null)
    setPesanList([])
    setError('')
    setHapusSiap(false)
  }

  async function hapusAktif() {
    if (!aktifId) return
    if (!hapusSiap) {
      setHapusSiap(true)
      return
    }
    const ok = await hapusPercakapan(aktifId)
    if (ok) {
      setAktifId(null)
      setPesanList([])
      void muatDaftar()
    } else {
      setError('Percakapan gagal dihapus. Coba lagi.')
    }
    setHapusSiap(false)
  }

  async function kirim(teks: string, fotoDataUrl?: string | null) {
    // Foto saja tanpa teks: pakai pertanyaan baku.
    const isi = teks.trim() || (fotoDataUrl ? 'Tolong jelaskan foto ini.' : '')
    if (!isi || mengirim || mode === 'butuh-nama' || aiMati) return
    setError('')
    setMengirim(true)
    const pesanUser: PesanLokal = {
      id: `lokal-${Date.now()}`,
      peran: 'user',
      isi,
      model: null,
      provider: null,
      dibuat_pada: new Date().toISOString(),
      ada_foto: fotoDataUrl ? true : null,
      ...(fotoDataUrl ? { fotoUrl: fotoDataUrl } : {}),
    }
    setPesanList((sebelum) => [...sebelum, pesanUser])
    setInput('')
    setFoto(null)
    const { hasil, kodeError } = await kirimPesan(
      mode === 'tamu' ? 'tamu' : 'siap',
      aktifId,
      isi,
      fotoDataUrl ?? undefined,
    )
    setMengirim(false)
    if (!hasil) {
      if (kodeError === 'ai_nonaktif') setAiMati(true)
      setError(pesanErrorAi(kodeError ?? 'server_error'))
      return
    }
    const pesanAi: PesanLokal = {
      id: hasil.pesan_id ?? `lokal-ai-${Date.now()}`,
      peran: 'assistant',
      isi: hasil.jawaban,
      model: hasil.model,
      provider: hasil.provider,
      dibuat_pada: new Date().toISOString(),
      ada_foto: null,
    }
    setPesanList((sebelum) => [...sebelum, pesanAi])
    if (hasil.terpakai !== null && hasil.batas !== null) {
      setKuota({ terpakai: hasil.terpakai, batas: hasil.batas })
    }
    if (mode === 'siap' && hasil.percakapan_id && hasil.percakapan_id !== aktifId) {
      setAktifId(hasil.percakapan_id)
      void muatDaftar()
    }
  }

  function kirimForm(e: FormEvent) {
    e.preventDefault()
    void kirim(input, foto?.dataUrl ?? null)
  }

  // Pilih foto (kamera/galeri iPhone): tolak file >5MB sebelum kompres,
  // lalu kompres ke maks 1024px JPEG target <400KB. HEIC ikut jadi JPEG
  // bila browser bisa mendecode-nya; bila tidak, pesan ramah.
  async function pilihFoto(file: File | undefined) {
    setFotoError('')
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setFotoError('File itu bukan gambar. Pilih foto JPG atau PNG.')
      return
    }
    if (file.size > BATAS_FOTO_ASLI) {
      setFotoError('Fotonya terlalu besar (maksimal 5 MB sebelum dikompres).')
      return
    }
    try {
      const blob = await kecilkanGambarUntukAI(file)
      const dataUrl = await blobKeDataUrl(blob)
      setFoto({ dataUrl, nama: file.name })
    } catch {
      setFotoError('Foto ini tidak bisa dibaca di perangkat ini. Coba kirim sebagai JPG/PNG.')
    }
  }

  if (loading || !memberLoginChecked || memuat) {
    return <LoadingSpinner label="Memuat SKB 25 AI..." />
  }

  return (
    // Layout chat ala aplikasi (v10.56): kolom setinggi sisa layar —
    // header + banner + toolbar di atas, daftar pesan mengisi tengah
    // (scroll sendiri), composer menempel di bawah. Tinggi dihitung
    // dari 100dvh supaya ikut menyusut saat keyboard iPhone kebuka
    // (composer naik di atas keyboard, bukan ketutup).
    // Mobile: kurangi header HP (60px) + tombol Beranda (64px) +
    // ruang nav bawah (~84px) + jeda; desktop: kurangi header
    // sticky (64px) + jeda bawah.
    <div className="flex h-[calc(100dvh-13rem-env(safe-area-inset-bottom))] flex-col gap-3 py-4 lg:h-[calc(100dvh-5rem)]">
      <div className="shrink-0">
        <SectionHeading
          title="SKB 25 AI"
          description="Asisten AI kelas — tanya materi, minta bantuan PR, atau latihan soal."
          aksi={
            <button
              type="button"
              aria-expanded={infoBuka}
              aria-label="Tentang SKB 25 AI"
              onClick={() => setInfoBuka((v) => !v)}
              className="flex min-h-9 min-w-9 items-center justify-center rounded-full bg-white/60 text-[var(--text-muted)] shadow-sm"
            >
              <Info className="h-4 w-4" aria-hidden="true" />
            </button>
          }
        />
        {infoBuka && (
          <p className="mt-2 rounded-2xl border border-white/60 bg-white/60 px-3 py-2.5 text-xs leading-relaxed text-[var(--text-muted)] shadow-sm">
            Fase 3: AI bisa menjawab dari data kelas terbaru (jadwal, tugas, pengumuman, kas, acara) dan belum bisa
            mengubah data apa pun. Bisa kirim 1 foto (JPG/PNG) — AI akan mendeskripsikannya.
            {mode === 'tamu'
              ? ' Chat tamu tidak disimpan.'
              : ' Riwayat tersimpan 90 hari, hanya kamu yang bisa membacanya.'}{' '}
            Jangan kirim password atau data sensitif.
          </p>
        )}
      </div>

      {mode === 'tamu' && (
        <div className="shrink-0 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-900">
          <p className="font-semibold">Kamu chat sebagai tamu.</p>
          <p className="mt-1">
            Aku hanya bisa jawab info umum dan materi pelajaran, dan chat ini tidak disimpan. Login pakai Google
            dan pilih namamu untuk tanya data pribadimu dan menyimpan riwayat chat.
          </p>
          <Link
            to="/login"
            className="mt-3 inline-flex min-h-11 items-center rounded-full bg-teal-600 px-4 py-2 text-sm font-semibold text-white"
          >
            Masuk dengan Google
          </Link>
        </div>
      )}

      {mode === 'butuh-nama' && (
        <div className="shrink-0 rounded-2xl border border-teal-200 bg-teal-50/80 p-4 text-sm text-teal-950">
          <p className="font-semibold">Satu langkah lagi: pilih namamu.</p>
          <p className="mt-1">
            Kamu sudah login, tapi belum memilih nama anggota. Pilih namamu dulu supaya aku bisa menyimpan riwayat
            chat dan membantumu dengan data pribadimu.
          </p>
          <Link
            to="/pilih-nama"
            className="mt-3 inline-flex min-h-11 items-center rounded-full bg-teal-600 px-4 py-2 text-sm font-semibold text-white"
          >
            Pilih Namaku
          </Link>
        </div>
      )}

      {aiMati && (
        <div className="shrink-0 rounded-2xl border border-slate-200 bg-white/70 p-4 text-sm text-slate-700">
          <p className="font-semibold">SKB 25 AI sedang dimatikan admin.</p>
          <p className="mt-1">Coba lagi nanti, ya.</p>
        </div>
      )}

      {mode === 'siap' && (
        <div className="flex shrink-0 flex-col gap-2">
          {/* v10.65: dropdown dikecilin (pill, tinggi 40px) + tombol jadi
              ikon saja (permintaan Iksan: '+' dan tong sampah). */}
          <select
            className="min-h-10 w-full min-w-0 rounded-full border border-white/70 bg-white/70 px-3 py-1.5 text-sm text-[var(--text)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25"
            value={aktifId ?? ''}
            onChange={(e) => pilihPercakapan(e.target.value)}
            aria-label="Pilih percakapan"
          >
            <option value="">Percakapan baru</option>
            {daftar.map((p) => (
              <option key={p.id} value={p.id}>
                {p.judul} ({p.jumlah_pesan} pesan)
              </option>
            ))}
          </select>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label="Percakapan baru"
              onClick={percakapanBaru}
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
            </Button>
            {aktifId && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={
                  hapusSiap
                    ? 'Ketuk lagi untuk menghapus percakapan'
                    : 'Hapus percakapan'
                }
                onClick={() => void hapusAktif()}
              >
                <Trash2
                  className={`h-5 w-5 ${hapusSiap ? 'text-red-600' : ''}`}
                  aria-hidden="true"
                />
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Daftar pesan: area scroll sendiri (v10.56). */}
      <div
        ref={daftarRef}
        onScroll={onScrollDaftar}
        data-lenis-prevent
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-1 pb-2 pt-3"
      >
        {pesanList.length === 0 && !mengirim ? (
          <EmptyState
            icon={<Bot className="h-8 w-8" aria-hidden="true" />}
            title="Halo! Aku SKB 25 AI."
            description={
              mode === 'tamu'
                ? 'Tanya materi pelajaran atau PR umum — tanpa login, tanpa riwayat.'
                : 'Tanya apa saja soal pelajaran. Kalau soal jadwal, tugas, atau pengumuman terbaru, aku arahkan ke halamannya (data live menyusul).'
            }
          />
        ) : (
          <>
            {pesanList.map((m) => (
              <div key={m.id} className={`flex ${m.peran === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    m.peran === 'user'
                      ? 'rounded-br-md bg-teal-600 text-white'
                      : 'rounded-bl-md bg-white/80 text-[var(--text)] shadow-sm'
                  }`}
                >
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold opacity-70">
                    {m.peran === 'user' ? (
                      <>
                        <User className="h-3 w-3" aria-hidden="true" /> Kamu
                        <span>· {jamPesan(m.dibuat_pada)}</span>
                      </>
                    ) : (
                      <>
                        <Bot className="h-3 w-3" aria-hidden="true" /> SKB 25 AI
                        {m.provider && <span>· via {labelProvider(m.provider)}</span>}
                        <span>· {jamPesan(m.dibuat_pada)}</span>
                      </>
                    )}
                  </div>
                  {m.peran === 'user' ? (
                    <div>
                      {m.fotoUrl ? (
                        <img
                          src={m.fotoUrl}
                          alt="Foto yang kamu kirim"
                          className="mb-2 max-h-56 w-full rounded-xl object-cover"
                          onLoad={() => {
                            if (dekatBawahRef.current) gulirKeBawah(false)
                          }}
                        />
                      ) : m.ada_foto ? (
                        <p className="mb-1 flex items-center gap-1 text-[11px] font-semibold opacity-70">
                          <ImageIcon className="h-3 w-3" aria-hidden="true" /> Foto terkirim
                        </p>
                      ) : null}
                      <div className="whitespace-pre-wrap">{m.isi}</div>
                    </div>
                  ) : (
                    <PesanMarkdown isi={m.isi} />
                  )}
                </div>
              </div>
            ))}
            {mengirim && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-md bg-white/80 px-3.5 py-2.5 text-sm text-[var(--text-muted)] shadow-sm">
                  <span className="animate-pulse">SKB 25 AI sedang mengetik…</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Composer: bar bawah di luar card mana pun (v10.56) — menempel
          di bawah kolom chat, di atas nav bawah. Sengaja BUKAN sticky/
          fixed: bar yang menempel saat halaman di-scroll akan menutupi
          pesan (terbukti di screenshot tes); sebagai anak flex terakhir
          ia tetap terlihat karena tinggi kolom sudah pas 100dvh. */}
      <div className="shrink-0 rounded-[28px] border border-white/70 bg-white/70 p-2 shadow-lg backdrop-blur-xl">
        {/* v10.64: counter kuota pindah ke sini (dulu di baris tombol). */}
        {kuota && mode === 'siap' && (
          <p className="px-1 pb-1 text-right text-[11px] font-semibold text-[var(--text-muted)]">
            {kuota.terpakai}/{kuota.batas} pesan hari ini
          </p>
        )}
        {/* Saran prompt cepat (v10.56): di atas composer supaya selalu
            terlihat saat chat masih kosong — sebelumnya ikut ke-scroll
            di dalam daftar pesan dan tidak kelihatan di HP. */}
        {pesanList.length === 0 && !mengirim && (
          <div className="mb-2 flex flex-wrap gap-2 px-1 pt-1">
            {SARAN_PROMPT.map((s) => (
              <button
                key={s}
                type="button"
                disabled={mode === 'butuh-nama' || aiMati}
                onClick={() => void kirim(s)}
                className="min-h-9 rounded-full border border-teal-200 bg-white/80 px-3 py-1.5 text-left text-xs font-semibold text-teal-800 disabled:opacity-50"
              >
                <Sparkles className="mr-1 inline h-3 w-3" aria-hidden="true" />
                {s}
              </button>
            ))}
          </div>
        )}
        {foto && (
          <div className="mb-2 flex items-start gap-2 rounded-2xl border border-teal-200 bg-white/70 p-2">
            <img src={foto.dataUrl} alt="Pratinjau foto" className="h-16 w-16 rounded-lg object-cover" />
            <div className="min-w-0 flex-1 text-xs text-[var(--text-muted)]">
              <p className="truncate font-semibold text-[var(--text)]">{foto.nama}</p>
              <p>Foto sudah dikompres dan siap dikirim. AI akan mendeskripsikannya.</p>
            </div>
            <button
              type="button"
              aria-label="Hapus foto"
              onClick={() => setFoto(null)}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-slate-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
        {fotoError && (
          <p className="mb-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-sm text-amber-900">
            {fotoError}
          </p>
        )}
        {error && (
          <p className="mb-2 rounded-xl border border-red-200 bg-red-50/80 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}

        <form onSubmit={kirimForm} className="flex items-end gap-1.5">
          <input
            ref={inputFotoRef}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label="Pilih foto"
            onChange={(e) => {
              void pilihFoto(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <Button
            type="button"
            variant="ghost"
            aria-label="Lampirkan foto"
            onClick={() => inputFotoRef.current?.click()}
            disabled={mode === 'butuh-nama' || aiMati || mengirim}
          >
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">Lampirkan foto</span>
          </Button>
          <textarea
            ref={textareaRef}
            data-lenis-prevent
            className={`${textareaClass} resize-none`}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void kirim(input, foto?.dataUrl ?? null)
              }
            }}
            placeholder={
              mode === 'butuh-nama'
                ? 'Pilih namamu dulu di /pilih-nama…'
                : aiMati
                  ? 'SKB 25 AI sedang dimatikan…'
                  : 'Tulis pesanmu di sini…'
            }
            disabled={mode === 'butuh-nama' || aiMati || mengirim}
            maxLength={2000}
            aria-label="Pesan untuk SKB 25 AI"
            enterKeyHint="send"
          />
          <Button
            type="submit"
            aria-label="Kirim pesan"
            disabled={mode === 'butuh-nama' || aiMati || mengirim || (input.trim().length === 0 && !foto)}
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">Kirim</span>
          </Button>
        </form>
      </div>
    </div>
  )
}
