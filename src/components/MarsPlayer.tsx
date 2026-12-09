import { useEffect, useRef, useState } from 'react'
import { FileText, Music, Pause, X } from 'lucide-react'

/**
 * Mars SKB 25 — autoplay saat pertama masuk web + kontrol putar/jeda + lirik.
 * Dipasang global di Shell (App) supaya bunyi di semua rute, sekali per kunjungan.
 *
 * Catatan autoplay: browser (Chrome/Safari) memblokir suara sebelum ada
 * interaksi pengguna. Jadi: coba putar saat mount; kalau ditolak, putar
 * otomatis pada ketukan/klik pertama (termasuk ketuk "lewati" di intro).
 * Kalau pengguna menekan jeda, jangan paksa putar lagi.
 */
const LIRIK = `Chorus 1
SKB dua lima Jakarta…
Itulah tempat belajar kita…
Meningkatkan taqwa…
Wujudkan cita-cita…
Jadi manusia yang berguna…

SKB dua lima Jakarta…
Tempat ilmunya para siswa…
Slalu ajari kami…
Tentang budi pekerti…
Berakhlak mulia berdikari…

Pre-Chorus
Mari satukan tekad…
Dan semua semangat…
Untuk dapat ilmu yang bermanfaat…

Marilah berprestasi…
Harumkan negri ini…
Mewujudkan pribadi yang mandiri…

Chorus 2
Disini tempatku berbakti…
Dan slalu yang membimbing kami…
Tempat yang kucintai…
Dengan sepenuh hati…
You always the best and great for me…

Outro
Dua Lima dihati…`

export default function MarsPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [sedangPutar, setSedangPutar] = useState(false)
  const [lirikBuka, setLirikBuka] = useState(false)
  const dijedaPengguna = useRef(false)

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.volume = 0.7

    const cobaPutar = () => {
      if (dijedaPengguna.current) return
      audio.play().catch(() => {
        /* Autoplay ditolak browser sebelum interaksi — tunggu ketukan pertama. */
      })
    }

    const onPutar = () => setSedangPutar(true)
    const onJeda = () => setSedangPutar(false)
    const onSelesai = () => setSedangPutar(false)
    audio.addEventListener('play', onPutar)
    audio.addEventListener('pause', onJeda)
    audio.addEventListener('ended', onSelesai)

    // Coba langsung (berhasil kalau browser mengizinkan), kalau tidak
    // putar pada interaksi pertama pengguna di mana saja di halaman.
    cobaPutar()
    const onInteraksi = () => cobaPutar()
    window.addEventListener('pointerdown', onInteraksi)
    window.addEventListener('keydown', onInteraksi)

    return () => {
      audio.removeEventListener('play', onPutar)
      audio.removeEventListener('pause', onJeda)
      audio.removeEventListener('ended', onSelesai)
      window.removeEventListener('pointerdown', onInteraksi)
      window.removeEventListener('keydown', onInteraksi)
    }
  }, [])

  const togglePutar = () => {
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused) {
      dijedaPengguna.current = false
      audio.play().catch(() => {
        /* Tetap diam kalau browser menolak — pengguna bisa ketuk lagi. */
      })
    } else {
      dijedaPengguna.current = true
      audio.pause()
    }
  }

  return (
    <>
      <audio ref={audioRef} src="/mars-skb25.mp3" preload="auto" />
      <div className="no-print fixed bottom-24 right-4 z-40 flex flex-col items-end gap-2 lg:right-6">
        {lirikBuka && (
          <div className="glass max-h-[55vh] w-[calc(100vw-2rem)] max-w-xs overflow-y-auto rounded-3xl p-5 text-left shadow-xl">
            <div className="mb-2 flex items-start justify-between gap-2">
              <div>
                <p className="font-display text-base font-extrabold text-[var(--text)]">
                  Mars SKB 25
                </p>
                <p className="text-xs text-[var(--text-muted)]">Cipt. Fariz Fadhlillah</p>
              </div>
              <button
                type="button"
                onClick={() => setLirikBuka(false)}
                aria-label="Tutup lirik"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/60 text-[var(--text-muted)] hover:bg-white/90"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--text)]">
              {LIRIK}
            </p>
          </div>
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLirikBuka((v) => !v)}
            aria-label={lirikBuka ? 'Tutup lirik Mars SKB 25' : 'Lihat lirik Mars SKB 25'}
            aria-pressed={lirikBuka}
            title="Lirik Mars SKB 25"
            className="glass grid h-11 w-11 place-items-center !rounded-full text-[var(--text)] shadow-lg transition hover:scale-105"
          >
            <FileText className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={togglePutar}
            aria-label={sedangPutar ? 'Jeda Mars SKB 25' : 'Putar Mars SKB 25'}
            aria-pressed={sedangPutar}
            title={sedangPutar ? 'Jeda Mars SKB 25' : 'Putar Mars SKB 25'}
            className={`glass grid h-14 w-14 place-items-center !rounded-full text-[var(--teal)] shadow-lg transition hover:scale-105 ${
              sedangPutar ? 'animate-pulse' : ''
            }`}
          >
            {sedangPutar ? (
              <Pause className="h-6 w-6" aria-hidden="true" />
            ) : (
              <Music className="h-6 w-6" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </>
  )
}
