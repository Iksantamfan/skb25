import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { AlertCircle, Lock, Mail } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { Button, Card, NotConfigured } from '../components/ui'
import CaptchaLogin, {
  PESAN_CAPTCHA,
} from '../components/CaptchaLogin'
import type { CaptchaLoginHandle } from '../components/CaptchaLogin'

export default function LoginPage() {
  const { user, loading, notConfigured, roles } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  // Token hCaptcha — HANYA untuk login email/password (lihat
  // CaptchaLogin.tsx: GoTrue tidak memeriksa captcha di /authorize).
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const captchaRef = useRef<CaptchaLoginHandle>(null)

  if (loading) return null
  // Admin/guru yang sudah login masuk ke dashboard.
  if (user)
    return (
      <Navigate
        to={roles.includes('admin') || roles.includes('guru') ? '/dashboard' : '/'}
        replace
      />
    )

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!captchaToken) {
      setError(PESAN_CAPTCHA)
      return
    }
    setSubmitting(true)
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
      options: { captchaToken },
    })
    // Token hCaptcha sekali pakai — apa pun hasilnya, minta solve baru
    // untuk percobaan berikutnya (juga mencegah token kedaluwarsa
    // dipakai ulang).
    captchaRef.current?.reset()
    setSubmitting(false)
    if (authError) {
      setError(
        authError.message === 'Invalid login credentials'
          ? 'Email atau password salah. Coba lagi.'
          : `Gagal masuk: ${authError.message}`,
      )
      return
    }
    navigate('/dashboard', { replace: true })
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-[var(--bg)] px-4 py-8">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <img
            src={`${import.meta.env.BASE_URL}logo-skb25.jpg`}
            alt="Logo SKB 25"
            className="mx-auto mb-3 h-14 w-14 rounded-2xl shadow-lg shadow-teal-900/25"
          />
          <h1 className="text-2xl font-extrabold">SKB 25</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Masuk untuk mengelola website sekolah
          </p>
        </div>

        {notConfigured ? (
          <NotConfigured />
        ) : (
          <Card>
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              {/* Input 16px (text-base): iOS Safari auto-zoom kalau font input < 16px. */}
              <div>
                <label htmlFor="email" className="mb-1.5 block text-sm font-semibold">
                  Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2.5 pl-10 pr-4 text-base placeholder:text-[var(--text-muted)] focus:border-[var(--teal)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="password" className="mb-1.5 block text-sm font-semibold">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    id="password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password kamu"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2.5 pl-10 pr-4 text-base placeholder:text-[var(--text-muted)] focus:border-[var(--teal)] focus:outline-none"
                  />
                </div>
              </div>

              {error && (
                <p
                  role="alert"
                  className="flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  {error}
                </p>
              )}

              <CaptchaLogin ref={captchaRef} onToken={setCaptchaToken} />

              <Button type="submit" size="lg" disabled={submitting} className="w-full">
                {submitting ? 'Memeriksa...' : 'Masuk'}
              </Button>
            </form>

            <p className="mt-5 text-center text-sm text-[var(--text-muted)]">
              Login ini khusus pengelola website (admin, guru, dan tendik).
              Belum punya akun? Hubungi admin sekolah.
            </p>
          </Card>
        )}
      </div>
    </div>
  )
}
