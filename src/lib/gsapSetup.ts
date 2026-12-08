import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

// GSAP + ScrollTrigger (v10.63): didaftarkan sekali di sini, lalu dipakai
// bareng Lenis dari SmoothScroll. Jangan register di tempat lain.
gsap.registerPlugin(ScrollTrigger)

export { gsap, ScrollTrigger }
