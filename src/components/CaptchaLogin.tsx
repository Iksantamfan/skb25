import { forwardRef, useImperativeHandle, useRef, useState } from 'react'
import HCaptcha from '@hcaptcha/react-hcaptcha'

/**
 * Sitekey hCaptcha (KUNCI PUBLIK — aman dipakai di kode frontend).
 * Site "skb25.my.id", domain allowlist skb25.my.id. Secret key TIDAK
 * ada di repo: dipegang Iksan, dia yang menempelkannya sendiri ke
 * Supabase Dashboard (Authentication > Settings > Bot protection).
 */
export const HCAPTCHA_SITEKEY = '8c28080c-cbcc-404e-a044-1aec7528037a'

/** Pesan ramah saat user menekan tombol masuk sebelum menyelesaikan captcha. */
export const PESAN_CAPTCHA = "Centang dulu 'Saya bukan robot' sebelum masuk."

export interface CaptchaLoginHandle {
  /** Reset widget + bersihkan token (token hCaptcha sekali pakai). */
  reset: () => void
}

interface CaptchaLoginProps {
  onToken: (token: string | null) => void
}

/**
 * Widget hCaptcha (Checkbox biasa, tema light — cocok dengan desain mint
 * terang situs) untuk gerbang login email/password.
 *
 * Kenapa HANYA login email/password yang digerbangi (bukan Google)?
 * GoTrue TIDAK memeriksa captcha di endpoint /authorize (OAuth) — daftar
 * route yang dicek captcha di GoTrue: /signup, /recover, /resend,
 * /magiclink, /otp, /token, /sso. Login Google juga tidak butuh token
 * saat menukar ?code= (grant authorization_code/pkce tidak dicek).
 * auth-js 2.119.1 bahkan MEMBUANG opsi captchaToken di signInWithOAuth
 * (tidak diteruskan ke URL authorize). Jadi gerbang Google hanya akan
 * menambah gesekan tanpa penegakan server — login Google dibiarkan apa
 * adanya (Google punya pemeriksaan bot sendiri), dan widget ini hanya
 * menggerbang signInWithPassword yang memang dicek server di /token.
 */
const CaptchaLogin = forwardRef<CaptchaLoginHandle, CaptchaLoginProps>(
  function CaptchaLogin({ onToken }, ref) {
    const captchaRef = useRef<HCaptcha>(null)
    const [siap, setSiap] = useState(false)
    const [gagalMuat, setGagalMuat] = useState(false)

    useImperativeHandle(ref, () => ({
      reset: () => {
        try {
          captchaRef.current?.resetCaptcha()
        } catch {
          // Abaikan — widget mungkin belum siap.
        }
        onToken(null)
      },
    }))

    if (gagalMuat) {
      return (
        <p
          role="alert"
          className="rounded-xl bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700"
        >
          CAPTCHA gagal dimuat — periksa koneksi internet, lalu muat ulang
          halaman.
        </p>
      )
    }

    return (
      <div className="flex justify-center">
        <HCaptcha
          ref={captchaRef}
          sitekey={HCAPTCHA_SITEKEY}
          size="normal"
          theme="light"
          languageOverride="id"
          onVerify={(token) => onToken(token ? token : null)}
          onExpire={() => onToken(null)}
          onLoad={() => setSiap(true)}
          onError={() => {
            // Error SEBELUM widget sempat siap = script hCaptcha gagal
            // dimuat (mis. tidak ada internet): tampilkan pesan jelas
            // alih-alih membiarkan form macet tanpa penjelasan. Error
            // sesudah siap (mis. tantangan gagal) hanya membersihkan
            // token — widget me-reset dirinya sendiri.
            if (!siap) setGagalMuat(true)
            onToken(null)
          }}
        />
      </div>
    )
  },
)

export default CaptchaLogin
