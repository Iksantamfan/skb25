// Intro splash v10.50 — upgrade dari brief Gemini (2026-11-25):
// (1) exit antar beat ~300ms (sedangKeluar) — tanpa hard cut;
// (2) ambient glow + dot grid, shadow berlapis, kartu putih solid;
// (3) entrance springy dengan opacity: 0 + fill both (elemen ber-delay
// tidak bocor duluan); (4) kartu foto naik ke top 70% + tombol Lewati
// bottom-6; (5) progress bar tipis di atas; (6) wordmark tracking reveal.
// PENYESUAIAN KEAMANAN (keputusan teknis, bukan dari brief):
// - TANPA filter: blur(...) di semua keyframes baru — blur di animasi
//   berisiko bikin teks Bricolage render samar di Safari iOS (pelajaran
//   r2/r3 2026-11-24). Perbaikan bocor-delay hanya butuh opacity.
// - TANPA will-change di .intro-pop — r3 sengaja menghapusnya karena
//   compositing layer bikin teks intro samar di iOS.
// - Night-mode: intro dikunci TERANG (lihat intro.css) — blok night-mode
//   mengubah latar .bg-white/.bg-*-100 jadi gelap DAN teks .text-slate-*
//   jadi terang, sementara kartu intro dipaksa putih → tanpa kunci,
//   seluruh teks intro tidak terbaca saat night mode nyala.
// - Beat 4 dimajukan 7250 -> 6800 (BUKAN dari brief): dengan ambang 7250,
//   wordmark selesai ~7550ms, masih sempat terlihat sebelum intro
//   berakhir di 8000ms.
// - Tagline "We Can Grow Up Together" DIHAPUS 8 Des 2026, 15:28 WIB atas
//   permintaan Iksan ("we can grow up nya hapus").
// Tetap: tanpa hewan, tanpa gambar AI, badge pakai logo utuh
// /logo-skb25.jpg (BUKAN /icons/icon-192.png yang kekrop), foto
// guru/staf utuh (object-contain, TANPA crop), tap = skip, sekali per
// sesi (sessionStorage), prefers-reduced-motion dicek parent sebelum mount.
// Murni visual — tidak menyentuh PWA/push.
// Revisi 8 Des 2026, 15:20 WIB (permintaan Iksan): wordmark jadi
// "SANGGAR KEGIATAN BELAJAR 25" (bukan "Kelas 10"), badge pakai logo
// utuh tanpa rounded-full, ukuran badge + wordmark dibesarkan di desktop.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  CalendarDays,
  HelpCircle,
  ListChecks,
  Megaphone,
  PartyPopper,
  Wallet,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import {
  DATA_INTRO_AWAL,
  formatRp,
  formatTanggalSingkat,
  muatDataIntro,
  type DataIntro,
} from '../lib/introData'

export const INTRO_KUNCI_SESI = 'skb25-intro-sudah'
export const INTRO_DURASI_MS = 8000
const TEKS_KETIK = 'skb25.my.id'

function beat(ms: number): number {
  if (ms < 950) return 0
  if (ms < 2950) return 1
  if (ms < 4950) return 2
  if (ms < 5950) return 3
  if (ms < 6800) return 4
  return 5
}

/** Aktif ~280-320ms sebelum pindah beat agar transisi keluar mulus (anti hard cut). */
function sedangKeluar(b: number, ms: number): boolean {
  if (b === 0) return ms >= 680
  if (b === 1) return ms >= 2630
  if (b === 2) return ms >= 4630
  if (b === 3) return ms >= 6480
  return false
}

/** Aksen warna berani per kartu — seperti palet karakter referensi
 * (merah, biru, oranye, ungu, kuning) di atas background netral. */
const AKSEN = {
  biru: { ikon: 'bg-blue-100 text-blue-600', bar: 'bg-blue-500', lencana: 'bg-blue-100 text-blue-700' },
  merah: { ikon: 'bg-red-100 text-red-600', bar: 'bg-red-500', lencana: 'bg-red-100 text-red-700' },
  kuning: { ikon: 'bg-amber-100 text-amber-600', bar: 'bg-amber-500', lencana: 'bg-amber-100 text-amber-700' },
  ungu: { ikon: 'bg-violet-100 text-violet-600', bar: 'bg-violet-500', lencana: 'bg-violet-100 text-violet-700' },
  oranye: { ikon: 'bg-orange-100 text-orange-600', bar: 'bg-orange-500', lencana: 'bg-orange-100 text-orange-700' },
  mawar: { ikon: 'bg-rose-100 text-rose-600', bar: 'bg-rose-500', lencana: 'bg-rose-100 text-rose-700' },
  hijau: { ikon: 'bg-emerald-100 text-emerald-600', bar: 'bg-emerald-500', lencana: 'bg-emerald-100 text-emerald-700' },
} as const
type Aksen = keyof typeof AKSEN

interface PosisiKartu {
  left?: string
  right?: string
  top: string
  width: number
  /** Rotasi diam kartu (derajat) — arah bervariasi per kartu. */
  putar: number
  z?: number
}

/**
 * Satu kartu kaca. Rotasi diam di pembungkus posisi (tidak dianimasikan),
 * pop-in di lapisan tengah, layang + tilt lembut di lapisan dalam —
 * tiga transform terpisah supaya tidak saling menimpa.
 */
function Kartu({
  ikon: Ikon,
  label,
  aksen,
  penanda,
  posisi,
  chip,
  tundaMs = 0,
  layangDur = '3.1s',
  layangDelay = '0s',
  besar = false,
  children,
}: {
  ikon: LucideIcon
  label: string
  aksen: Aksen
  penanda: string
  posisi: PosisiKartu
  chip?: ReactNode
  tundaMs?: number
  layangDur?: string
  layangDelay?: string
  besar?: boolean
  children: ReactNode
}) {
  const a = AKSEN[aksen]
  return (
    <div
      data-testid={penanda}
      className="absolute"
      style={{
        left: posisi.left,
        right: posisi.right,
        top: posisi.top,
        width: posisi.width,
        transform: `rotate(${posisi.putar}deg)`,
        zIndex: posisi.z ?? 10,
      }}
    >
      <div className="intro-pop" style={{ animationDelay: `${tundaMs}ms` }}>
        <div
          className="intro-layang"
          style={{ '--layang-dur': layangDur, '--layang-delay': layangDelay } as CSSProperties}
        >
          <div
            className={`glass !rounded-3xl px-3.5 py-3 text-slate-900 ${
              besar ? 'intro-glow-ungu !border-violet-400/60' : ''
            }`}
          >
            <div className="flex items-center gap-2">
              <span
                className={`flex shrink-0 items-center justify-center rounded-xl ${a.ikon} ${
                  besar ? 'h-10 w-10' : 'h-8 w-8'
                }`}
              >
                <Ikon className={besar ? 'h-5 w-5' : 'h-4 w-4'} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 truncate font-display text-sm font-bold text-slate-900">
                {label}
              </span>
              {chip}
            </div>
            <div className="mt-2">{children}</div>
            <div className={`mt-2.5 h-1 rounded-full ${a.bar} opacity-85`} />
          </div>
        </div>
      </div>
    </div>
  )
}

export default function IntroSplash({ onSelesai }: { onSelesai: () => void }) {
  const [ms, setMs] = useState(0)
  const [data, setData] = useState<DataIntro>(DATA_INTRO_AWAL)
  const selesaiRef = useRef(false)
  const onSelesaiRef = useRef(onSelesai)
  onSelesaiRef.current = onSelesai

  const selesai = () => {
    if (selesaiRef.current) return
    selesaiRef.current = true
    try {
      window.sessionStorage.setItem(INTRO_KUNCI_SESI, '1')
    } catch {
      /* sessionStorage tidak tersedia — intro tetap ditutup */
    }
    onSelesaiRef.current()
  }
  const selesaiStabil = useRef(selesai)
  selesaiStabil.current = selesai

  useEffect(() => {
    let raf = 0
    const mulai = performance.now()
    const putar = (t: number) => {
      const berlalu = t - mulai
      setMs(Math.floor(berlalu / 40) * 40)
      if (berlalu >= INTRO_DURASI_MS) {
        selesaiStabil.current()
        return
      }
      raf = requestAnimationFrame(putar)
    }
    raf = requestAnimationFrame(putar)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Data asli kartu — dimuat sekali saat mount; kalau gagal/lambat,
  // kartu menampilkan teks generik (bukan data karangan).
  useEffect(() => {
    let hidup = true
    void muatDataIntro().then((d) => {
      if (hidup) setData(d)
    })
    return () => {
      hidup = false
    }
  }, [])

  const b = beat(ms)
  const keluar = sedangKeluar(b, ms)
  const progres = Math.min(100, (ms / INTRO_DURASI_MS) * 100)
  const diketik = TEKS_KETIK.slice(0, Math.min(TEKS_KETIK.length, Math.floor(ms / 48)))
  const foto = `${import.meta.env.BASE_URL}foto-kelas.jpg`
  // Logo utuh (842x817, emblem lengkap + tulisan melengkung) — bukan
  // icon-192.png yang motong laurel dan tulisan "SKB 25 JAKARTA".
  const badge = `${import.meta.env.BASE_URL}logo-skb25.jpg`
  const persenLunas =
    data.kasTotalAnak && data.kasLunasAnak !== null
      ? Math.round((data.kasLunasAnak / data.kasTotalAnak) * 100)
      : 0

  return (
    <div
      role="dialog"
      aria-label="Intro SKB 25"
      data-testid="intro-splash"
      data-beat={b}
      onClick={selesai}
      className={`intro-latar-bintik fixed inset-0 z-[200] overflow-hidden select-none ${
        b === 5 ? 'intro-zoom-keluar' : ''
      }`}
    >
      {/* Progress bar tipis di bagian atas */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-50 h-1 bg-slate-900/5">
        <div
          className="h-full bg-gradient-to-r from-violet-500 via-blue-500 to-teal-500 transition-[width] duration-75 ease-linear"
          style={{ width: `${progres}%` }}
        />
      </div>

      {/* Beat 0 — mengetik */}
      {b === 0 && (
        <div
          className={`flex h-full flex-col items-center justify-center px-6 ${
            keluar ? 'intro-beat-keluar' : ''
          }`}
        >
          <p className="intro-muncul text-center font-display text-[34px] font-bold tracking-[-0.02em] text-slate-900">
            {diketik}
            <span
              aria-hidden="true"
              className="intro-kedip ml-0.5 inline-block h-[30px] w-[3px] translate-y-[3px] rounded-full bg-teal-600"
            />
          </p>
        </div>
      )}

      {/* Beat 1 — gelombang 1: kartu MENYEBAR penuh layar */}
      {b === 1 && (
        <div className={`absolute inset-0 ${keluar ? 'intro-beat-keluar' : ''}`}>
          <Kartu
            ikon={CalendarDays}
            label="Jadwal"
            aksen="biru"
            penanda="intro-kartu-jadwal"
            posisi={{ left: '4%', top: '9%', width: 232, putar: -2.5, z: 10 }}
            chip={
              data.jadwalLabel ? (
                <span className="shrink-0 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                  {data.jadwalLabel}
                </span>
              ) : undefined
            }
            tundaMs={0}
            layangDur="3.4s"
            layangDelay="0s"
          >
            {data.jadwalBaris.length > 0 ? (
              <div className="space-y-1.5">
                {data.jadwalBaris.map((r) => (
                  <div key={`${r.jam}-${r.mapel}`} className="flex items-baseline gap-2 text-[12px]">
                    <span className="font-bold tabular-nums text-slate-800">{r.jam}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">{r.mapel}</span>
                    {r.guru && <span className="shrink-0 truncate text-[11px] text-slate-600">{r.guru}</span>}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[12px] leading-snug text-slate-600">Jadwal pelajaran minggu ini</p>
            )}
          </Kartu>

          <Kartu
            ikon={ListChecks}
            label="Tugas"
            aksen="merah"
            penanda="intro-kartu-tugas"
            posisi={{ right: '4%', top: '34%', width: 172, putar: 2, z: 20 }}
            chip={
              data.tugasAktif !== null ? (
                <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                  {data.tugasAktif} aktif
                </span>
              ) : undefined
            }
            tundaMs={120}
            layangDur="3s"
            layangDelay="0.35s"
          >
            {data.tugasAktif !== null ? (
              <div>
                <p className="font-display text-3xl font-bold leading-none text-slate-900">{data.tugasAktif}</p>
                <p className="mt-1 text-[11px] text-slate-600">tugas aktif</p>
                {data.tugasTerdekat && (
                  <div className="mt-1.5 rounded-xl bg-slate-100 px-2 py-1.5">
                    <p className="truncate text-[11px] font-semibold text-slate-900">{data.tugasTerdekat.judul}</p>
                    <p className="text-[11px] text-slate-600">
                      Deadline {formatTanggalSingkat(data.tugasTerdekat.deadline)}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[12px] leading-snug text-slate-600">Tugas dan deadline</p>
            )}
          </Kartu>

          <Kartu
            ikon={Wallet}
            label="Kas"
            aksen="kuning"
            penanda="intro-kartu-kas"
            posisi={{ left: '7%', top: '61%', width: 204, putar: -1.8, z: 10 }}
            chip={
              data.kasBulanLabel ? (
                <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                  {data.kasBulanLabel}
                </span>
              ) : undefined
            }
            tundaMs={240}
            layangDur="3.5s"
            layangDelay="0.15s"
          >
            {data.kasBelumRp !== null ? (
              <div>
                <p className="font-display text-[22px] font-bold leading-tight text-slate-900">
                  {formatRp(data.kasBelumRp)}
                </p>
                <p className="text-[11px] text-slate-600">belum dibayar</p>
                {data.kasTotalAnak !== null && data.kasTotalAnak > 0 && (
                  <>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
                      <div className="h-full rounded-full bg-amber-500" style={{ width: `${persenLunas}%` }} />
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600">
                      {data.kasLunasAnak ?? 0} dari {data.kasTotalAnak} sudah lunas
                    </p>
                  </>
                )}
              </div>
            ) : (
              <p className="text-[12px] leading-snug text-slate-600">
                Iuran {data.kasNominal ? formatRp(data.kasNominal) : 'Rp 20.000'} / bulan
              </p>
            )}
          </Kartu>
        </div>
      )}

      {/* Beat 2 — gelombang 2: Kuis/Pengumuman/Acara + foto */}
      {b === 2 && (
        <div className={`absolute inset-0 ${keluar ? 'intro-beat-keluar' : ''}`}>
          <Kartu
            ikon={HelpCircle}
            label="Kuis"
            aksen="oranye"
            penanda="intro-kartu-kuis"
            posisi={{ right: '4%', top: '6%', width: 150, putar: 2.5, z: 10 }}
            tundaMs={160}
            layangDur="2.9s"
            layangDelay="0.5s"
          >
            {data.kuisAktif !== null ? (
              <div>
                <p className="font-display text-3xl font-bold leading-none text-slate-900">{data.kuisAktif}</p>
                <p className="mt-1 text-[11px] text-slate-600">kuis aktif</p>
                <p className="mt-1 truncate text-[11px] font-semibold text-slate-700">
                  {data.kuisPertama ?? 'Belum ada kuis aktif'}
                </p>
              </div>
            ) : (
              <p className="text-[12px] leading-snug text-slate-600">Kuis online kelas</p>
            )}
          </Kartu>

          <Kartu
            ikon={Megaphone}
            label="Pengumuman"
            aksen="mawar"
            penanda="intro-kartu-pengumuman"
            posisi={{ left: '3%', top: '49%', width: 180, putar: -2.2, z: 15 }}
            chip={
              data.pengumuman?.pinned ? (
                <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                  Baru
                </span>
              ) : undefined
            }
            tundaMs={240}
            layangDur="3.4s"
            layangDelay="0.25s"
          >
            {data.pengumuman ? (
              <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-slate-900">
                {data.pengumuman.judul}
              </p>
            ) : (
              <p className="text-[12px] leading-snug text-slate-600">Info terbaru kelas</p>
            )}
          </Kartu>

          <Kartu
            ikon={PartyPopper}
            label="Acara"
            aksen="hijau"
            penanda="intro-kartu-acara"
            posisi={{ right: '4%', top: '54%', width: 158, putar: 1.8, z: 15 }}
            tundaMs={320}
            layangDur="3.1s"
            layangDelay="0.45s"
          >
            {data.acara ? (
              <div>
                <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-slate-900">{data.acara.judul}</p>
                <p className="mt-1 text-[11px] font-semibold text-slate-700">
                  {formatTanggalSingkat(data.acara.tanggal)}
                  {data.acara.lokasi ? ` · ${data.acara.lokasi}` : ''}
                </p>
              </div>
            ) : (
              <p className="text-[12px] leading-snug text-slate-600">Acara &amp; pengingat ulangan</p>
            )}
          </Kartu>

          {/* Dinaikkan ke top: 70% agar tidak nabrak tombol Lewati di bottom-6 */}
          <div
            data-testid="intro-kartu-foto"
            className="absolute"
            style={{ left: '26%', top: '70%', width: 182, transform: 'rotate(1deg)', zIndex: 10 }}
          >
            <div className="intro-pop" style={{ animationDelay: '400ms' }}>
              <div
                className="intro-layang"
                style={{ '--layang-dur': '3.6s', '--layang-delay': '0.1s' } as CSSProperties}
              >
                <div className="glass overflow-hidden !rounded-3xl p-2">
                  <img src={foto} alt="Foto bersama SKB 25" className="h-20 w-full object-contain" />
                  <p className="pb-1 pt-1.5 text-center text-[11px] font-semibold text-slate-600">
                    SKB 25, SKB
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Beat 3 — badge sendiri */}
      {b === 3 && (
        <div
          className={`flex h-full flex-col items-center justify-center px-6 ${
            keluar ? 'intro-beat-keluar' : ''
          }`}
        >
          <div className="intro-pop">
            <div
              className="intro-layang"
              style={{ '--layang-dur': '4.2s', '--layang-delay': '0s' } as CSSProperties}
            >
              <img
                src={badge}
                alt="Logo SKB 25"
                className="intro-glow h-44 w-44 object-contain md:h-64 md:w-64"
              />
            </div>
          </div>
        </div>
      )}

      {/* Beat 4 (+5 saat zoom keluar) — lockup: logo utuh di atas, wordmark
          HERO satu baris. Nama sekolah panjang (27 karakter) jadi ukuran
          pakai clamp: 72px di desktop, mengecil proporsional di HP supaya
          tetap satu baris. */}
      {(b === 4 || b === 5) && (
        <div className="flex h-full flex-col items-center justify-center px-6">
          <img
            src={badge}
            alt="Logo SKB 25"
            className="intro-pop h-20 w-20 object-contain md:h-28 md:w-28"
          />
          <span
            data-testid="intro-wordmark"
            className="intro-geser-kanan mt-3 whitespace-nowrap font-display text-[clamp(20px,5.2vw,72px)] font-bold leading-none tracking-[-0.03em] text-slate-900"
          >
            SANGGAR KEGIATAN BELAJAR 25
          </span>
        </div>
      )}

      <button
        type="button"
        data-testid="intro-lewati"
        onClick={selesai}
        className="absolute bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full border border-slate-900/10 bg-slate-900/90 px-4 py-2 text-[13px] font-semibold text-white shadow-lg transition-transform active:scale-95"
      >
        Ketuk untuk lewati
      </button>
    </div>
  )
}
