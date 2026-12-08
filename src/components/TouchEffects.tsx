import { useEffect, useRef } from 'react'

const MAX_RIPPLES = 6
const RIPPLE_LIFETIME_MS = 800

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/**
 * Efek sentuhan untuk halaman publik: ripple grain di titik tap dan suara
 * klik pendek seperti ketikan keyboard iPhone dari WebAudio (burst noise
 * sangat pendek lewat bandpass, tanpa file audio). AudioContext dibuat
 * malas, hanya saat gestur pertama pengguna, jadi tidak ada autoplay. Di
 * iOS, resume() ditunggu sampai state "running" sebelum suara dijadwalkan,
 * supaya tap pertama tidak bisu. Saat prefers-reduced-motion aktif, ripple
 * dimatikan (diatur juga dari CSS) tapi suara tetap jalan selama tidak
 * di-mute.
 */
export default function TouchEffects({ muted }: { muted: boolean }) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const audioRef = useRef<AudioContext | null>(null)
  const mutedRef = useRef(muted)

  useEffect(() => {
    mutedRef.current = muted
  }, [muted])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const playTapSound = async () => {
      if (mutedRef.current) return
      try {
        if (!audioRef.current) {
          const Ctor =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext })
              .webkitAudioContext
          if (!Ctor) return
          audioRef.current = new Ctor()
        }
        const ctx = audioRef.current
        if (ctx.state === 'suspended') {
          await ctx.resume()
        }
        if (ctx.state !== 'running') return
        // Klik pendek seperti ketikan keyboard iPhone: burst noise sangat
        // pendek (~30 ms) lewat bandpass ~2,2 kHz dengan decay eksponensial
        // cepat. Tanpa file audio, tanpa nada.
        const durasi = 0.03
        const jumlah = Math.max(1, Math.floor(ctx.sampleRate * durasi))
        const buffer = ctx.createBuffer(1, jumlah, ctx.sampleRate)
        const data = buffer.getChannelData(0)
        for (let i = 0; i < jumlah; i += 1) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (jumlah * 0.15))
        }
        const sumber = ctx.createBufferSource()
        sumber.buffer = buffer
        const filter = ctx.createBiquadFilter()
        filter.type = 'bandpass'
        filter.frequency.value = 2200
        filter.Q.value = 1.1
        const gain = ctx.createGain()
        gain.gain.setValueAtTime(0.3, ctx.currentTime)
        gain.gain.exponentialRampToValueAtTime(
          0.0001,
          ctx.currentTime + durasi,
        )
        sumber.connect(filter)
        filter.connect(gain)
        gain.connect(ctx.destination)
        sumber.start()
      } catch {
        // Suara gagal dibuat, abaikan saja, halaman tetap jalan.
      }
    }

    const spawnRipple = (x: number, y: number) => {
      if (prefersReducedMotion()) return
      while (container.childElementCount >= MAX_RIPPLES) {
        container.firstElementChild?.remove()
      }
      const el = document.createElement('div')
      el.className = 'touch-ripple'
      el.style.left = `${x}px`
      el.style.top = `${y}px`
      container.appendChild(el)
      window.setTimeout(() => {
        el.remove()
      }, RIPPLE_LIFETIME_MS)
    }

    const onPointerDown = (e: PointerEvent) => {
      spawnRipple(e.clientX, e.clientY)
      void playTapSound()
    }

    window.addEventListener('pointerdown', onPointerDown, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      if (audioRef.current) {
        void audioRef.current.close().catch(() => undefined)
        audioRef.current = null
      }
    }
  }, [])

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[80] overflow-hidden"
    />
  )
}
