import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import Lenis from 'lenis'
import { gsap, ScrollTrigger } from '../lib/gsapSetup'

/**
 * Smooth scroll + animasi scroll (v10.63, semua halaman).
 *
 * - Lenis: smooth scroll di semua halaman (wheel desktop + sentuhan HP).
 *   Mati total kalau pengguna memilih prefers-reduced-motion.
 * - GSAP ScrollTrigger: elemen `[data-reveal]` muncul pelan saat di-scroll,
 *   elemen `[data-parallax]` bergerak pelan mengikuti scroll (scrub).
 *   Konten yang datang belakangan dari Supabase ikut ke-scan lewat
 *   MutationObserver, jadi tidak ada kartu yang kelewat.
 * - Pindah halaman: langsung ke atas + refresh trigger.
 * - Klik anchor `#...`: di-scroll Lenis dengan offset header (88px).
 *
 * Efek lama (blob ambient, ripple/touch, chime) tidak disentuh.
 */

let lenisAktif: Lenis | null = null

export function getLenis(): Lenis | null {
  return lenisAktif
}

/** Gulir ke atas seketika — lewat Lenis kalau aktif, kalau tidak pakai native. */
export function scrollKeAtasInstan() {
  if (lenisAktif) lenisAktif.scrollTo(0, { immediate: true, force: true })
  else window.scrollTo(0, 0)
}

const OFFSET_ANCHOR = 88

export default function SmoothScroll() {
  const { pathname } = useLocation()

  // Lenis + mesin reveal/parallax: sekali seumur aplikasi.
  useEffect(() => {
    const kurangiGerak = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches
    if (kurangiGerak) return

    const lenis = new Lenis({
      lerp: 0.1,
      smoothWheel: true,
      // Sentuhan HP ikut dihaluskan supaya efeknya kerasa di iPhone juga.
      // Kalau terasa lag, matikan jadi false.
      syncTouch: true,
    })
    lenisAktif = lenis

    lenis.on('scroll', ScrollTrigger.update)
    const raf = (time: number) => {
      lenis.raf(time * 1000)
    }
    gsap.ticker.add(raf)
    gsap.ticker.lagSmoothing(0)

    const triggerBuatan: ScrollTrigger[] = []

    const pasangReveal = () => {
      document
        .querySelectorAll<HTMLElement>('[data-reveal]:not([data-reveal-ok])')
        .forEach((el) => {
          el.setAttribute('data-reveal-ok', '')
          const tween = gsap.from(el, {
            opacity: 0,
            y: 24,
            duration: 0.7,
            ease: 'power3.out',
            scrollTrigger: {
              trigger: el,
              start: 'top 88%',
              once: true,
            },
          })
          if (tween.scrollTrigger) triggerBuatan.push(tween.scrollTrigger)
        })
      document
        .querySelectorAll<HTMLElement>(
          '[data-parallax]:not([data-parallax-ok])',
        )
        .forEach((el) => {
          el.setAttribute('data-parallax-ok', '')
          const tween = gsap.fromTo(
            el,
            { yPercent: -6 },
            {
              yPercent: 6,
              ease: 'none',
              scrollTrigger: {
                trigger: el,
                start: 'top bottom',
                end: 'bottom top',
                scrub: true,
              },
            },
          )
          if (tween.scrollTrigger) triggerBuatan.push(tween.scrollTrigger)
        })
    }

    pasangReveal()
    let timer = 0
    const observer = new MutationObserver(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        pasangReveal()
        ScrollTrigger.refresh()
      }, 150)
    })
    observer.observe(document.body, { childList: true, subtree: true })

    // Klik anchor: biar Lenis yang menggulir (native scrollTo mentah
    // akan berantem dengan Lenis).
    const klikAnchor = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      const a = target?.closest?.('a[href^="#"]') as HTMLAnchorElement | null
      if (!a) return
      const hash = a.getAttribute('href')
      if (!hash || hash.length < 2) return
      const tujuan = document.querySelector(hash)
      if (!tujuan) return
      e.preventDefault()
      lenis.scrollTo(tujuan as HTMLElement, { offset: -OFFSET_ANCHOR })
    }
    document.addEventListener('click', klikAnchor)

    return () => {
      document.removeEventListener('click', klikAnchor)
      observer.disconnect()
      window.clearTimeout(timer)
      triggerBuatan.forEach((t) => t.kill())
      gsap.ticker.remove(raf)
      lenis.destroy()
      lenisAktif = null
    }
  }, [])

  // Pindah halaman: ke atas + refresh trigger (konten halaman baru).
  useEffect(() => {
    scrollKeAtasInstan()
    const t = window.setTimeout(() => ScrollTrigger.refresh(), 120)
    return () => window.clearTimeout(t)
  }, [pathname])

  return null
}
